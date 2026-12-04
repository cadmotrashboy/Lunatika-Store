import logging
import os
import re
import sys
from typing import Any, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from supabase import Client, create_client

# ---------------------------------------------------------------------------
# Configuração de Logs (stdout para visualização via `docker logs`)
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger("lunatika-backend")

# Carrega variáveis do .env em ambiente local (em Docker, injeta via env_file / -e)
load_dotenv()

# Supabase
SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "").strip()

# Evolution API v2.x
EVOLUTION_API_URL = os.getenv("EVOLUTION_API_URL", "").strip().rstrip("/")
EVOLUTION_API_KEY = os.getenv("EVOLUTION_API_KEY", "").strip()
EVOLUTION_INSTANCE_NAME = os.getenv("EVOLUTION_INSTANCE_NAME", "").strip()

# SuperFrete
SUPERFRETE_TOKEN = os.getenv("SUPERFRETE_TOKEN", "").strip()
SUPERFRETE_ENV = os.getenv("SUPERFRETE_ENV", "sandbox").strip().lower()
SUPERFRETE_USER_AGENT = os.getenv(
    "SUPERFRETE_USER_AGENT", "LunatikaStore/1.0 (contato@lunatika.com.br)"
).strip()
SUPERFRETE_BASE_URL = (
    "https://api.superfrete.com"
    if SUPERFRETE_ENV == "production"
    else "https://sandbox.superfrete.com"
)

# Endereço de origem da Lunátika Store (Remetente SuperFrete)
STORE_ORIGIN_CEP = re.sub(r"\D", "", os.getenv("STORE_ORIGIN_CEP", "01153000"))
STORE_SENDER_NAME = os.getenv("STORE_SENDER_NAME", "Lunatika Store").strip()
STORE_SENDER_ADDRESS = os.getenv("STORE_SENDER_ADDRESS", "Rua Exemplo").strip()
STORE_SENDER_NUMBER = os.getenv("STORE_SENDER_NUMBER", "100").strip()
STORE_SENDER_DISTRICT = os.getenv("STORE_SENDER_DISTRICT", "Centro").strip()
STORE_SENDER_CITY = os.getenv("STORE_SENDER_CITY", "Sao Paulo").strip()
STORE_SENDER_STATE = os.getenv("STORE_SENDER_STATE", "SP").strip().upper()

# E-mail Transacional (Resend)
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip()
EMAIL_FROM = os.getenv(
    "EMAIL_FROM", "Lunatika Store <santuario@lunatika.com.br>"
).strip()

# Gateway de Pagamento Asaas (v3)
ASAAS_API_KEY = os.getenv("ASAAS_API_KEY", "").strip()
ASAAS_ENV = os.getenv("ASAAS_ENV", "production").strip().lower()
ASAAS_WEBHOOK_TOKEN = os.getenv("ASAAS_WEBHOOK_TOKEN", "").strip()
ASAAS_BASE_URL = (
    "https://api-sandbox.asaas.com/v3"
    if ASAAS_ENV == "sandbox"
    else "https://api.asaas.com/v3"
)


def get_supabase_client() -> Client:
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise RuntimeError(
            "Variáveis SUPABASE_URL e SUPABASE_KEY são obrigatórias."
        )
    return create_client(SUPABASE_URL, SUPABASE_KEY)


def get_superfrete_headers() -> dict[str, str]:
    """Headers obrigatórios pela documentação oficial da SuperFrete."""
    if not SUPERFRETE_TOKEN:
        raise RuntimeError("Variável SUPERFRETE_TOKEN não configurada.")
    return {
        "Authorization": f"Bearer {SUPERFRETE_TOKEN}",
        "User-Agent": SUPERFRETE_USER_AGENT,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


# ---------------------------------------------------------------------------
# Schemas Pydantic — Cálculo de Frete
# ---------------------------------------------------------------------------
class FreteProduto(BaseModel):
    quantity: int = Field(1, ge=1, description="Quantidade do item")
    weight: float = Field(..., gt=0, description="Peso unitário em kg (ex: 0.35)")
    height: float = Field(..., gt=0, description="Altura em cm")
    width: float = Field(..., gt=0, description="Largura em cm")
    length: float = Field(..., gt=0, description="Comprimento em cm")


class CalcularFreteRequest(BaseModel):
    cep_destino: str = Field(..., description="CEP de destino (somente dígitos ou com hífen)")
    produtos: list[FreteProduto] = Field(..., min_length=1)
    services: str = Field(
        "1,2,17,31",
        description="IDs dos serviços SuperFrete separados por vírgula (1=PAC, 2=SEDEX, 17=Mini Envios, 31=Loggi)",
    )
    insurance_value: float = Field(0.0, ge=0, description="Valor segurado opcional")


# ---------------------------------------------------------------------------
# Schemas Pydantic — Webhook do Asaas + Dados de Entrega
# ---------------------------------------------------------------------------
class ShippingAddress(BaseModel):
    address: str
    number: str
    district: str
    city: str
    state_abbr: str
    postal_code: str
    complement: Optional[str] = ""
    email: Optional[str] = None
    document: Optional[str] = None


class PackageVolume(BaseModel):
    height: float = Field(12, gt=0)
    width: float = Field(16, gt=0)
    length: float = Field(24, gt=0)
    weight: float = Field(0.5, gt=0)


class AsaasPayment(BaseModel):
    id: str = Field(..., description="ID da transação no Asaas")
    customerName: Optional[str] = Field(None, description="Nome do cliente")
    customerEmail: Optional[str] = Field(None, description="E-mail do cliente")
    externalReference: Optional[str] = Field(
        None, description="Telefone de contato (WhatsApp)"
    )
    value: float = Field(..., description="Valor pago")
    status: Optional[str] = Field("RECEIVED", description="Status do pagamento")
    # Vínculo opcional com usuário autenticado no Supabase Auth (UUID)
    user_id: Optional[str] = Field(
        None, description="UUID do usuário autenticado (auth.users)"
    )
    # Campos opcionais enviados na criação da cobrança / metadata para emissão automática
    shipping_service_id: Optional[int] = Field(
        1, description="ID do serviço SuperFrete escolhido (padrão: 1=PAC)"
    )
    shipping_address: Optional[ShippingAddress] = None
    package: Optional[PackageVolume] = None
    items: Optional[list[dict[str, Any]]] = None

    model_config = {"extra": "allow"}


class WelcomeEmailRequest(BaseModel):
    email: str = Field(..., description="E-mail do novo usuário")
    nome_completo: str = Field("Viajante Noturno", description="Nome completo")


class CreditCardData(BaseModel):
    holderName: str = Field(..., min_length=2, description="Nome impresso no cartão")
    number: str = Field(..., min_length=13, description="Número do cartão")
    expiryMonth: str = Field(..., min_length=1, max_length=2, description="Mês de validade (MM)")
    expiryYear: str = Field(..., min_length=4, max_length=4, description="Ano de validade (YYYY)")
    ccv: str = Field(..., min_length=3, max_length=4, description="Código de segurança (CVV/CCV)")


class CreditCardHolderInfo(BaseModel):
    name: str = Field(..., min_length=2)
    email: str = Field(...)
    cpfCnpj: str = Field(...)
    postalCode: str = Field(...)
    addressNumber: str = Field(...)
    phone: str = Field(...)
    addressComplement: Optional[str] = None


class ProcessarPagamentoRequest(BaseModel):
    billingType: str = Field(
        ...,
        pattern="^(PIX|CREDIT_CARD)$",
        description="Forma de pagamento obrigatória: PIX ou CREDIT_CARD",
    )
    nome_completo: str = Field(..., min_length=2)
    cpf: str = Field(..., description="CPF ou CNPJ do cliente")
    email: str = Field(..., description="E-mail do cliente")
    telefone: str = Field(..., description="WhatsApp do cliente com DDD")
    valor: float = Field(..., gt=0, description="Valor total do carrinho em BRL")
    descricao: str = Field("Pedido Lunátika Store", description="Resumo dos itens")
    user_id: Optional[str] = Field(None, description="UUID do usuário Supabase")
    # Obrigatórios apenas quando billingType == "CREDIT_CARD"
    creditCard: Optional[CreditCardData] = None
    creditCardHolderInfo: Optional[CreditCardHolderInfo] = None


class AsaasWebhookPayload(BaseModel):
    event: str = Field(..., description="Tipo do evento enviado pelo Asaas")
    payment: Optional[AsaasPayment] = Field(
        None, description="Objeto de pagamento"
    )

    model_config = {"extra": "allow"}


# ---------------------------------------------------------------------------
# Utilitários
# ---------------------------------------------------------------------------
def sanitize_digits(raw: str) -> str:
    """Remove caracteres não numéricos (usado para telefone e CEP)."""
    return re.sub(r"\D", "", raw or "")


def format_brl_value(value: float) -> str:
    """Formata float para padrão monetário brasileiro (ex: 169,90)."""
    return f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def build_welcome_email_html(nome: str) -> str:
    """Template HTML temático de Boas-vindas (Dark Mode / Prata Lunar)."""
    return f"""
    <!DOCTYPE html>
    <html lang="pt-BR">
    <body style="margin:0;padding:0;background-color:#000000;color:#F5F5DC;font-family:Georgia,serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#000000;padding:40px 16px;">
        <tr>
          <td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#121212;border:1px solid #2A2F3A;border-radius:4px;overflow:hidden;">
              <tr>
                <td style="padding:36px 32px;text-align:center;border-bottom:1px solid #2A2F3A;background:linear-gradient(180deg,#0B0F19 0%,#121212 100%);">
                  <p style="margin:0;font-size:11px;letter-spacing:4px;text-transform:uppercase;color:#E0E6ED;">LUNÁTIKA STORE • NOCTURNE</p>
                  <h1 style="margin:14px 0 0;font-size:26px;font-weight:600;letter-spacing:2px;color:#F5F5DC;">SEU PACTO FOI SELADO</h1>
                </td>
              </tr>
              <tr>
                <td style="padding:32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#F5F5DC;">
                  <p style="margin:0 0 16px;">Olá, <strong>{nome}</strong>.</p>
                  <p style="margin:0 0 16px;">Bem-vindo à <strong>Lunátika</strong>. Seu pacto foi selado nas sombras e as portas do nosso santuário agora estão abertas para você.</p>
                  <p style="margin:0 0 24px;color:#E0E6ED;">No seu Santuário, você poderá acompanhar cada invocação no Grimório de Pedidos e consultar o rastreio das suas relíquias em tempo real.</p>
                  <div style="text-align:center;margin:28px 0;">
                    <a href="https://lunatika.com.br" style="display:inline-block;background-color:#6A0DAD;color:#FFFFFF;text-decoration:none;padding:14px 28px;font-size:12px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;border:1px solid #E0E6ED;">EXPLORAR A NOITE</a>
                  </div>
                </td>
              </tr>
              <tr>
                <td style="padding:20px 32px;text-align:center;border-top:1px solid #2A2F3A;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#8C96A6;">
                  © Lunátika Store — Artefatos forjados sob a luz da lua.
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
    """


def build_order_confirmation_email_html(
    nome: str,
    transaction_id: str,
    formatted_value: str,
    rastreio: Optional[str],
) -> str:
    """Template HTML temático de Confirmação de Pedido + Rastreio SuperFrete."""
    rastreio_block = (
        f"""
        <div style="margin:24px 0;padding:18px;background-color:#0B0F19;border:1px solid #6A0DAD;border-radius:4px;text-align:center;">
          <p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#E0E6ED;">CÓDIGO DE RASTREIO SUPERFRETE</p>
          <p style="margin:0;font-family:monospace;font-size:20px;font-weight:bold;color:#FFFFFF;letter-spacing:2px;">{rastreio}</p>
        </div>
        """
        if rastreio
        else """
        <div style="margin:24px 0;padding:16px;background-color:#0B0F19;border:1px solid #2A2F3A;border-radius:4px;text-align:center;">
          <p style="margin:0;font-size:13px;color:#E0E6ED;">Sua etiqueta está sendo preparada pela nossa forja. Assim que emitida, o rastreio aparecerá no seu Grimório de Pedidos.</p>
        </div>
        """
    )

    return f"""
    <!DOCTYPE html>
    <html lang="pt-BR">
    <body style="margin:0;padding:0;background-color:#000000;color:#F5F5DC;font-family:Georgia,serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#000000;padding:40px 16px;">
        <tr>
          <td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#121212;border:1px solid #2A2F3A;border-radius:4px;overflow:hidden;">
              <tr>
                <td style="padding:36px 32px;text-align:center;border-bottom:1px solid #2A2F3A;background:linear-gradient(180deg,#0B0F19 0%,#121212 100%);">
                  <p style="margin:0;font-size:11px;letter-spacing:4px;text-transform:uppercase;color:#E0E6ED;">LUNÁTIKA STORE • CONFIRMAÇÃO</p>
                  <h1 style="margin:14px 0 0;font-size:24px;font-weight:600;letter-spacing:2px;color:#F5F5DC;">PAGAMENTO CONFIRMADO</h1>
                </td>
              </tr>
              <tr>
                <td style="padding:32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#F5F5DC;">
                  <p style="margin:0 0 14px;">Olá, <strong>{nome}</strong>! 🦇</p>
                  <p style="margin:0 0 18px;">Confirmamos o pagamento da sua invocação na <strong>Lunátika Store</strong>.</p>
                  <table width="100%" cellpadding="10" cellspacing="0" style="background-color:#08090D;border:1px solid #2A2F3A;margin:16px 0;font-size:13px;">
                    <tr>
                      <td style="color:#8C96A6;">Transação</td>
                      <td align="right" style="color:#E0E6ED;font-family:monospace;">#{transaction_id}</td>
                    </tr>
                    <tr>
                      <td style="color:#8C96A6;border-top:1px solid #1E222B;">Valor Pago</td>
                      <td align="right" style="color:#F5F5DC;font-weight:bold;border-top:1px solid #1E222B;">R$ {formatted_value}</td>
                    </tr>
                  </table>
                  {rastreio_block}
                  <div style="text-align:center;margin-top:24px;">
                    <a href="https://lunatika.com.br" style="display:inline-block;background-color:#8A0303;color:#F5F5DC;text-decoration:none;padding:13px 26px;font-size:12px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;border:1px solid #E0E6ED;">ACESSAR O SANTUÁRIO</a>
                  </div>
                </td>
              </tr>
              <tr>
                <td style="padding:20px 32px;text-align:center;border-top:1px solid #2A2F3A;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#8C96A6;">
                  © Lunátika Store — Forjado nas sombras.
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
    """


async def enviar_email_resend(to_email: str, subject: str, html_body: str) -> None:
    """Dispara e-mail transacional assíncrono via Resend API."""
    if not RESEND_API_KEY:
        logger.warning(
            "RESEND_API_KEY não configurada; e-mail '%s' para %s ignorado.",
            subject,
            to_email,
        )
        return

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {RESEND_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "from": EMAIL_FROM,
                "to": [to_email],
                "subject": subject,
                "html": html_body,
            },
        )
        resp.raise_for_status()
        logger.info("E-mail enviado via Resend | to=%s | subject=%s", to_email, subject)


async def emitir_etiqueta_superfrete(
    transaction_id: str,
    customer_name: str,
    paid_value: float,
    service_id: int,
    address: ShippingAddress,
    package: PackageVolume,
    items: Optional[list[dict[str, Any]]] = None,
) -> tuple[Optional[str], Optional[str]]:
    """
    Executa o fluxo oficial da SuperFrete:
    1. POST /api/v0/cart     -> cria etiqueta pendente
    2. POST /api/v0/checkout -> paga usando saldo da carteira
    3. GET  /api/v0/order/info/{id} -> fallback caso tracking ainda não venha no checkout

    Retorna: (rastreio, superfrete_order_id).
    """
    headers = get_superfrete_headers()

    products_payload = items or [
        {
            "name": "Artefato Lunatika Store",
            "quantity": 1,
            "unitary_value": round(paid_value, 2),
        }
    ]

    cart_payload: dict[str, Any] = {
        "from": {
            "name": STORE_SENDER_NAME,
            "address": STORE_SENDER_ADDRESS,
            "number": STORE_SENDER_NUMBER,
            "district": STORE_SENDER_DISTRICT,
            "city": STORE_SENDER_CITY,
            "state_abbr": STORE_SENDER_STATE,
            "postal_code": STORE_ORIGIN_CEP,
        },
        "to": {
            "name": customer_name,
            "address": address.address,
            "number": address.number,
            "complement": address.complement or "",
            "district": address.district,
            "city": address.city,
            "state_abbr": address.state_abbr.upper(),
            "postal_code": sanitize_digits(address.postal_code),
            **({"email": address.email} if address.email else {}),
            **({"document": sanitize_digits(address.document)} if address.document else {}),
        },
        "service": service_id,
        "products": products_payload,
        "volumes": {
            "height": package.height,
            "width": package.width,
            "length": package.length,
            "weight": package.weight,
        },
        "options": {
            "insurance_value": None,
            "receipt": False,
            "own_hand": False,
        },
        "platform": "LunatikaStore",
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        # Passo 1: Criar etiqueta no carrinho (/api/v0/cart)
        cart_resp = await client.post(
            f"{SUPERFRETE_BASE_URL}/api/v0/cart",
            json=cart_payload,
            headers=headers,
        )
        cart_resp.raise_for_status()
        cart_data = cart_resp.json()
        order_id = cart_data.get("id")

        if not order_id:
            raise RuntimeError(
                f"SuperFrete /cart não retornou 'id' da etiqueta: {cart_data}"
            )

        logger.info(
            "SuperFrete etiqueta criada | transaction_id=%s | order_id=%s",
            transaction_id,
            order_id,
        )

        # Passo 2: Pagar etiqueta com saldo da carteira (/api/v0/checkout)
        checkout_resp = await client.post(
            f"{SUPERFRETE_BASE_URL}/api/v0/checkout",
            json={"orders": [order_id]},
            headers=headers,
        )
        checkout_resp.raise_for_status()
        checkout_data = checkout_resp.json()

        tracking: Optional[str] = None
        orders = checkout_data.get("purchase", {}).get("orders", [])
        if orders and isinstance(orders, list):
            tracking = orders[0].get("tracking") or None

        # Passo 3: Fallback via /api/v0/order/info/{id} caso tracking ainda venha vazio
        if not tracking:
            info_resp = await client.get(
                f"{SUPERFRETE_BASE_URL}/api/v0/order/info/{order_id}",
                headers=headers,
            )
            if info_resp.is_success:
                info_data = info_resp.json()
                tracking = info_data.get("tracking") or None

        logger.info(
            "SuperFrete checkout concluído | transaction_id=%s | order_id=%s | rastreio=%s",
            transaction_id,
            order_id,
            tracking,
        )
        return tracking, order_id


# ---------------------------------------------------------------------------
# Aplicação FastAPI
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Lunátika Store — Microsserviço de Pós-Venda & Frete",
    description=(
        "Automação de frete (SuperFrete) e pós-venda: "
        "Webhook Asaas (PIX) -> SuperFrete -> Supabase -> Evolution API v2.x"
    ),
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    """Endpoint leve para healthcheck de VPS/Docker."""
    return {
        "status": "ok",
        "service": "lunatika-post-sales",
        "superfrete_env": SUPERFRETE_ENV,
    }


# ---------------------------------------------------------------------------
# Endpoint 1: Cálculo de Frete (SuperFrete /api/v0/calculator)
# ---------------------------------------------------------------------------
@app.post("/frete/calcular", status_code=status.HTTP_200_OK, tags=["Frete"])
async def calcular_frete(payload: CalcularFreteRequest) -> dict[str, Any]:
    """
    Calcula opções de frete (PAC, SEDEX, Mini Envios, Loggi) via SuperFrete
    a partir do CEP de destino e lista de produtos com dimensões/peso.
    """
    cep_destino = sanitize_digits(payload.cep_destino)
    if len(cep_destino) != 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CEP de destino inválido. Informe 8 dígitos.",
        )

    calculator_body = {
        "from": {"postal_code": STORE_ORIGIN_CEP},
        "to": {"postal_code": cep_destino},
        "services": payload.services,
        "options": {
            "own_hand": False,
            "receipt": False,
            "insurance_value": payload.insurance_value,
            "use_insurance_value": payload.insurance_value > 0,
        },
        "products": [item.model_dump() for item in payload.produtos],
    }

    try:
        headers = get_superfrete_headers()
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{SUPERFRETE_BASE_URL}/api/v0/calculator",
                json=calculator_body,
                headers=headers,
            )
            resp.raise_for_status()
            raw_quotes = resp.json()
    except httpx.HTTPStatusError as exc:
        logger.error(
            "SuperFrete /calculator retornou erro HTTP | status=%s | body=%s",
            exc.response.status_code,
            exc.response.text,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Falha ao consultar cotação de frete na SuperFrete.",
        ) from exc
    except Exception as exc:
        logger.exception("Erro inesperado ao calcular frete na SuperFrete: %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna ao calcular frete.",
        ) from exc

    opcoes = []
    for quote in raw_quotes if isinstance(raw_quotes, list) else []:
        if quote.get("has_error"):
            continue
        opcoes.append(
            {
                "id": quote.get("id"),
                "nome": quote.get("name"),
                "transportadora": quote.get("company", {}).get("name"),
                "preco": quote.get("price"),
                "prazo_dias": quote.get("delivery_time"),
                "pacote_ideal": (quote.get("packages") or [None])[0],
            }
        )

    return {
        "cep_origem": STORE_ORIGIN_CEP,
        "cep_destino": cep_destino,
        "opcoes": opcoes,
    }


def extract_asaas_error_description(response: httpx.Response) -> str:
    """Extrai o campo `description` do primeiro erro retornado pela API v3 do Asaas."""
    try:
        data = response.json()
        errors = data.get("errors")
        if isinstance(errors, list) and errors:
            desc = errors[0].get("description")
            if desc:
                return str(desc)
        if isinstance(data, dict) and data.get("message"):
            return str(data["message"])
    except Exception:
        pass
    return response.text or "Transação não autorizada pelo emissor."


@app.post("/pagamento/processar", status_code=status.HTTP_200_OK, tags=["Pagamentos"])
async def processar_pagamento(
    payload: ProcessarPagamentoRequest, request: Request
) -> dict[str, Any]:
    """
    Rota híbrida de pagamento Asaas (API v3) para PIX e Cartão de Crédito:
    - billingType == "PIX": cria cobrança PIX, consulta /pixQrCode e retorna encodedImage, payload e id.
    - billingType == "CREDIT_CARD": envia creditCard + creditCardHolderInfo para captura imediata
      e retorna status (CONFIRMED, AUTHORIZED, DECLINED, etc.) e id.
    Sempre envia `externalReference` com o telefone limpo do cliente para o webhook pós-venda.
    """
    if not ASAAS_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="ASAAS_API_KEY não configurada no servidor.",
        )

    from datetime import datetime, timedelta

    cpf_clean = sanitize_digits(payload.cpf)
    phone_clean = sanitize_digits(payload.telefone)
    if len(cpf_clean) not in (11, 14):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="As forças ocultas recusaram esta transação: CPF/CNPJ inválido.",
        )

    if payload.billingType == "CREDIT_CARD":
        if not payload.creditCard or not payload.creditCardHolderInfo:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "As forças ocultas recusaram esta transação: "
                    "dados do cartão (creditCard e creditCardHolderInfo) são obrigatórios."
                ),
            )

    asaas_headers = {
        "access_token": ASAAS_API_KEY,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            # 1. Busca cliente existente por CPF/CNPJ ou cria um novo no Asaas
            search_resp = await client.get(
                f"{ASAAS_BASE_URL}/customers",
                params={"cpfCnpj": cpf_clean},
                headers=asaas_headers,
            )
            search_resp.raise_for_status()
            existing = search_resp.json().get("data", [])

            if existing:
                customer_id = existing[0]["id"]
            else:
                create_cust_resp = await client.post(
                    f"{ASAAS_BASE_URL}/customers",
                    headers=asaas_headers,
                    json={
                        "name": payload.nome_completo,
                        "cpfCnpj": cpf_clean,
                        "email": payload.email,
                        "mobilePhone": phone_clean,
                    },
                )
                create_cust_resp.raise_for_status()
                customer_id = create_cust_resp.json()["id"]

            # 2. Monta payload da cobrança (externalReference = telefone do cliente para o Webhook)
            due_date = (datetime.utcnow() + timedelta(days=1)).strftime("%Y-%m-%d")
            payment_body: dict[str, Any] = {
                "customer": customer_id,
                "billingType": payload.billingType,
                "value": round(payload.valor, 2),
                "dueDate": due_date,
                "description": payload.descricao[:500],
                "externalReference": phone_clean,
            }

            if payload.billingType == "CREDIT_CARD" and payload.creditCard and payload.creditCardHolderInfo:
                cc = payload.creditCard
                holder = payload.creditCardHolderInfo
                payment_body["creditCard"] = {
                    "holderName": cc.holderName.strip(),
                    "number": sanitize_digits(cc.number),
                    "expiryMonth": cc.expiryMonth.zfill(2),
                    "expiryYear": cc.expiryYear,
                    "ccv": sanitize_digits(cc.ccv),
                }
                payment_body["creditCardHolderInfo"] = {
                    "name": holder.name.strip(),
                    "email": holder.email.strip(),
                    "cpfCnpj": sanitize_digits(holder.cpfCnpj),
                    "postalCode": sanitize_digits(holder.postalCode),
                    "addressNumber": holder.addressNumber.strip(),
                    "phone": sanitize_digits(holder.phone),
                    **(
                        {"addressComplement": holder.addressComplement}
                        if holder.addressComplement
                        else {}
                    ),
                }
                if request.client and request.client.host:
                    payment_body["remoteIp"] = request.client.host

            # 3. Cria a cobrança no Asaas (POST /payments)
            pay_resp = await client.post(
                f"{ASAAS_BASE_URL}/payments",
                headers=asaas_headers,
                json=payment_body,
            )
            pay_resp.raise_for_status()
            payment_data = pay_resp.json()

            payment_id = payment_data.get("id")
            payment_status = payment_data.get("status", "PENDING")

            # Regra 1: PIX -> busca QR Code e Copia e Cola
            if payload.billingType == "PIX":
                qr_resp = await client.get(
                    f"{ASAAS_BASE_URL}/payments/{payment_id}/pixQrCode",
                    headers=asaas_headers,
                )
                qr_resp.raise_for_status()
                qr_data = qr_resp.json()

                logger.info(
                    "Cobrança PIX gerada | id=%s | valor=%.2f",
                    payment_id,
                    payload.valor,
                )
                return {
                    "id": payment_id,
                    "billingType": "PIX",
                    "status": payment_status,
                    "encodedImage": qr_data.get("encodedImage"),
                    "payload": qr_data.get("payload"),
                    "invoiceUrl": payment_data.get("invoiceUrl"),
                }

            # Regra 2: CREDIT_CARD -> retorna status imediato da captura e id
            logger.info(
                "Cobrança Cartão processada | id=%s | status=%s | valor=%.2f",
                payment_id,
                payment_status,
                payload.valor,
            )
            return {
                "id": payment_id,
                "billingType": "CREDIT_CARD",
                "status": payment_status,
                "invoiceUrl": payment_data.get("invoiceUrl"),
            }

    except httpx.HTTPStatusError as exc:
        motivo = extract_asaas_error_description(exc.response)
        logger.warning(
            "Asaas recusou pagamento (%s) | HTTP %s | motivo=%s",
            payload.billingType,
            exc.response.status_code,
            motivo,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"As forças ocultas recusaram esta transação: {motivo}",
        ) from exc
    except Exception as exc:
        logger.exception("Erro inesperado ao processar pagamento no Asaas: %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna ao processar pagamento na Lunátika Store.",
        ) from exc


@app.post("/emails/boas-vindas", status_code=status.HTTP_200_OK, tags=["E-mails"])
async def enviar_boas_vindas(payload: WelcomeEmailRequest) -> dict[str, str]:
    """Dispara o e-mail temático de boas-vindas ao criar conta na Lunátika Store."""
    try:
        html = build_welcome_email_html(payload.nome_completo)
        await enviar_email_resend(
            to_email=payload.email,
            subject="Bem-vindo à Lunátika — Seu pacto foi selado 🦇",
            html_body=html,
        )
        return {"status": "sent", "email": payload.email}
    except Exception as exc:
        logger.exception("Falha ao enviar e-mail de boas-vindas: %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna ao enviar e-mail de boas-vindas.",
        ) from exc


# ---------------------------------------------------------------------------
# Endpoint 2: Webhook Asaas -> SuperFrete -> Supabase -> Evolution API + E-mail
# ---------------------------------------------------------------------------
@app.post("/webhook/asaas", status_code=status.HTTP_200_OK, tags=["Webhooks"])
async def asaas_webhook(
    payload: AsaasWebhookPayload, request: Request
) -> dict[str, Any]:
    """
    Fluxo completo de pós-venda ao receber PAYMENT_RECEIVED:
    1. Valida evento e extrai cliente, endereço e pacote.
    2. Solicita emissão + checkout da etiqueta na SuperFrete (resiliente a falta de saldo).
    3. Salva venda + código de rastreio no Supabase (`vendas_lunatika`).
    4. Dispara WhatsApp via Evolution API v2.x (com ou sem rastreio).
    """
    logger.info(
        "Webhook Asaas recebido | event=%s | client_ip=%s",
        payload.event,
        request.client.host if request.client else "unknown",
    )

    # Validação opcional do token de segurança configurado no Webhook do Asaas
    if ASAAS_WEBHOOK_TOKEN:
        incoming_token = request.headers.get("asaas-access-token", "").strip()
        if incoming_token != ASAAS_WEBHOOK_TOKEN:
            logger.warning("Webhook Asaas rejeitado: token inválido.")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token de autenticação do Webhook inválido.",
            )

    # Aceita PIX/Débito (PAYMENT_RECEIVED) e Cartão de Crédito aprovado (PAYMENT_CONFIRMED)
    if payload.event not in ("PAYMENT_RECEIVED", "PAYMENT_CONFIRMED"):
        logger.info(
            "Evento '%s' ignorado (aguardando PAYMENT_RECEIVED ou PAYMENT_CONFIRMED).",
            payload.event,
        )
        return {
            "status": "ignored",
            "reason": f"Evento '{payload.event}' não processado.",
        }

    if not payload.payment:
        logger.error("Payload PAYMENT_RECEIVED recebido sem objeto 'payment'.")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Objeto 'payment' ausente no payload.",
        )

    payment = payload.payment
    transaction_id = payment.id
    customer_name = (payment.customerName or "Cliente Lunátika").strip()
    phone_number = sanitize_digits(payment.externalReference or "")
    paid_value = float(payment.value)
    payment_status = payment.status or "RECEIVED"

    if not phone_number:
        logger.error(
            "Telefone (externalReference) ausente ou inválido | transaction_id=%s",
            transaction_id,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Campo 'externalReference' (telefone) é obrigatório.",
        )

    # 1. Emissão automática da etiqueta SuperFrete (resiliente: não bloqueia venda nem WhatsApp)
    rastreio: Optional[str] = None
    superfrete_erro: Optional[str] = None

    if payment.shipping_address:
        try:
            rastreio, _ = await emitir_etiqueta_superfrete(
                transaction_id=transaction_id,
                customer_name=customer_name,
                paid_value=paid_value,
                service_id=payment.shipping_service_id or 1,
                address=payment.shipping_address,
                package=payment.package or PackageVolume(),
                items=payment.items,
            )
        except httpx.HTTPStatusError as exc:
            superfrete_erro = (
                f"HTTP {exc.response.status_code}: {exc.response.text}"
            )
            if exc.response.status_code == 409:
                logger.error(
                    "[INTERVENÇÃO MANUAL - SEM SALDO SUPERFRETE] transaction_id=%s | detalhes=%s",
                    transaction_id,
                    superfrete_erro,
                )
            else:
                logger.error(
                    "[INTERVENÇÃO MANUAL - ERRO SUPERFRETE] transaction_id=%s | detalhes=%s",
                    transaction_id,
                    superfrete_erro,
                )
        except Exception as exc:
            superfrete_erro = str(exc)
            logger.exception(
                "[INTERVENÇÃO MANUAL - FALHA SUPERFRETE] transaction_id=%s | erro=%s",
                transaction_id,
                superfrete_erro,
            )
    else:
        logger.warning(
            "Endereço de entrega não informado no payload Asaas | transaction_id=%s | Etiqueta será emitida manualmente.",
            transaction_id,
        )

    # 2. Persistência no Supabase (tabela: vendas_lunatika, vinculando user_id se logado)
    venda_record: dict[str, Any] = {
        "transaction_id": transaction_id,
        "customer_name": customer_name,
        "phone": phone_number,
        "value": paid_value,
        "status": payment_status,
        "rastreio": rastreio,
    }
    if payment.user_id:
        venda_record["user_id"] = payment.user_id

    try:
        supabase = get_supabase_client()
        db_response = (
            supabase.table("vendas_lunatika").insert(venda_record).execute()
        )
        logger.info(
            "Venda persistida no Supabase | transaction_id=%s | rastreio=%s | data=%s",
            transaction_id,
            rastreio,
            db_response.data,
        )
    except Exception as exc:
        logger.exception(
            "Falha ao persistir venda no Supabase | transaction_id=%s | erro=%s",
            transaction_id,
            str(exc),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna ao registrar venda no banco de dados (Supabase).",
        ) from exc

    # 3. Disparo de Mensagem via Evolution API v2.x
    if not (EVOLUTION_API_URL and EVOLUTION_API_KEY and EVOLUTION_INSTANCE_NAME):
        logger.error("Variáveis da Evolution API não configuradas corretamente.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna: configuração da Evolution API incompleta.",
        )

    formatted_value = format_brl_value(paid_value)
    if rastreio:
        message_text = (
            f"Olá, {customer_name}! Seu pacto foi selado. 🦇 "
            f"Confirmamos o pagamento de R$ {formatted_value} na Lunátika Store. "
            "A transportadora já foi acionada. "
            f"Acompanhe a invocação dos seus artefatos por aqui: {rastreio}"
        )
    else:
        message_text = (
            f"Olá, {customer_name}! Seu pacto foi selado. 🦇 "
            f"Confirmamos o pagamento de R$ {formatted_value} na Lunátika Store. "
            "Seus artefatos já estão sendo invocados e logo enviaremos o rastreio das relíquias!"
        )

    evolution_endpoint = (
        f"{EVOLUTION_API_URL}/message/sendText/{EVOLUTION_INSTANCE_NAME}"
    )
    evolution_headers = {
        "apikey": EVOLUTION_API_KEY,
        "Content-Type": "application/json",
    }
    evolution_payload = {
        "number": phone_number,
        "text": message_text,
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            evo_response = await client.post(
                evolution_endpoint,
                json=evolution_payload,
                headers=evolution_headers,
            )
            evo_response.raise_for_status()

        logger.info(
            "Mensagem WhatsApp enviada via Evolution API | transaction_id=%s | number=%s | com_rastreio=%s",
            transaction_id,
            phone_number,
            bool(rastreio),
        )
    except httpx.HTTPStatusError as exc:
        logger.error(
            "Evolution API retornou erro HTTP | status=%s | body=%s | transaction_id=%s",
            exc.response.status_code,
            exc.response.text,
            transaction_id,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna ao enviar notificação via Evolution API.",
        ) from exc
    except Exception as exc:
        logger.exception(
            "Erro ao acionar Evolution API | transaction_id=%s | erro=%s",
            transaction_id,
            str(exc),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna ao notificar cliente via WhatsApp.",
        ) from exc

    # 4. E-mail transacional de confirmação de pedido (resiliente)
    if payment.customerEmail:
        try:
            order_html = build_order_confirmation_email_html(
                nome=customer_name,
                transaction_id=transaction_id,
                formatted_value=formatted_value,
                rastreio=rastreio,
            )
            await enviar_email_resend(
                to_email=payment.customerEmail,
                subject=f"Pedido #{transaction_id} confirmado — Lunátika Store 🦇",
                html_body=order_html,
            )
        except Exception as exc:
            logger.exception(
                "Falha ao enviar e-mail de confirmação | transaction_id=%s | erro=%s",
                transaction_id,
                str(exc),
            )

    return {
        "status": "processed",
        "transaction_id": transaction_id,
        "user_id": payment.user_id,
        "customer_name": customer_name,
        "phone": phone_number,
        "value": paid_value,
        "rastreio": rastreio,
        "superfrete_warning": superfrete_erro,
    }
