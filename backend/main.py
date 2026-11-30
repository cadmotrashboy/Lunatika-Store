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

# Dados de origem da Lunátika Store (Remetente SuperFrete)
STORE_ORIGIN_CEP = re.sub(r"\D", "", os.getenv("STORE_ORIGIN_CEP", "01153000"))
STORE_SENDER_NAME = os.getenv("STORE_SENDER_NAME", "Lunatika Store").strip()
STORE_SENDER_ADDRESS = os.getenv("STORE_SENDER_ADDRESS", "Rua Exemplo").strip()
STORE_SENDER_NUMBER = os.getenv("STORE_SENDER_NUMBER", "100").strip()
STORE_SENDER_DISTRICT = os.getenv("STORE_SENDER_DISTRICT", "Centro").strip()
STORE_SENDER_CITY = os.getenv("STORE_SENDER_CITY", "Sao Paulo").strip()
STORE_SENDER_STATE = os.getenv("STORE_SENDER_STATE", "SP").strip().upper()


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
    externalReference: Optional[str] = Field(
        None, description="Telefone de contato (WhatsApp)"
    )
    value: float = Field(..., description="Valor pago")
    status: Optional[str] = Field("RECEIVED", description="Status do pagamento")
    # Campos opcionais enviados na criação da cobrança / metadata para emissão automática
    shipping_service_id: Optional[int] = Field(
        1, description="ID do serviço SuperFrete escolhido (padrão: 1=PAC)"
    )
    shipping_address: Optional[ShippingAddress] = None
    package: Optional[PackageVolume] = None
    items: Optional[list[dict[str, Any]]] = None

    model_config = {"extra": "allow"}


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


# ---------------------------------------------------------------------------
# Endpoint 2: Webhook Asaas -> SuperFrete -> Supabase -> Evolution API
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

    if payload.event != "PAYMENT_RECEIVED":
        logger.info(
            "Evento '%s' ignorado (aguardando apenas PAYMENT_RECEIVED).",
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

    # 2. Persistência no Supabase (tabela: vendas_lunatika)
    venda_record = {
        "transaction_id": transaction_id,
        "customer_name": customer_name,
        "phone": phone_number,
        "value": paid_value,
        "status": payment_status,
        "rastreio": rastreio,
    }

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

    return {
        "status": "processed",
        "transaction_id": transaction_id,
        "customer_name": customer_name,
        "phone": phone_number,
        "value": paid_value,
        "rastreio": rastreio,
        "superfrete_warning": superfrete_erro,
    }
