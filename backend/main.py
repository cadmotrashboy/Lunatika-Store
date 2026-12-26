import hashlib
import hmac
import html
import logging
import os
import re
import sys
import time
import uuid
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import quote

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Query, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException as StarletteHTTPException
from supabase import Client, create_client

import mensagens
from email_service import (
    build_campaign_email_html,
    build_order_confirmation_email_html,
    build_welcome_email_html,
    delete_email_message,
    enviar_email_smtp,
    fetch_email_message,
    fetch_inbox_emails,
    send_campaign_emails,
)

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
STORE_ORIGIN_CEP = re.sub(r"\D", "", os.getenv("STORE_ORIGIN_CEP", ""))
ORIGEM_CEP_VALIDA = len(STORE_ORIGIN_CEP) == 8
if not ORIGEM_CEP_VALIDA:
    # Sem fallback: um CEP de origem errado geraria cotação e etiqueta com o remetente errado.
    logging.getLogger("lunatika-backend").error(
        "STORE_ORIGIN_CEP ausente ou inválido (precisa de 8 dígitos): cotação de frete e etiquetas "
        "ficam bloqueadas até corrigir o .env e recriar o contêiner."
    )


def exigir_cep_origem() -> str:
    if not ORIGEM_CEP_VALIDA:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="CEP de origem da loja não configurado no servidor (STORE_ORIGIN_CEP).",
        )
    return STORE_ORIGIN_CEP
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


class FreteItem(BaseModel):
    produto_id: str
    quantity: int = Field(1, ge=1)


class CalcularFreteRequest(BaseModel):
    cep_destino: str = Field(..., description="CEP de destino (somente dígitos ou com hífen)")
    itens: Optional[list[FreteItem]] = Field(
        None, description="Itens do carrinho; peso/dimensões vêm do catálogo do servidor (recomendado)"
    )
    produtos: Optional[list[FreteProduto]] = Field(
        None, description="Alternativa avançada: produtos com peso/dimensões explícitos"
    )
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
    phone: Optional[str] = None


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


class PedidoItemPayload(BaseModel):
    produto_id: str
    nome: str
    variacao: Optional[str] = None
    quantidade: int = Field(1, ge=1)
    preco_unitario: float = Field(..., ge=0)
    ncm: Optional[str] = "61091000"
    cfop: Optional[str] = "5102"
    peso_kg: Optional[float] = 0.3


# Catálogo autoritativo (preço, peso e dimensões): backend/catalogo.json.
# É a MESMA fonte lida pelo frontend (src/data/products.ts) — não há duplicação para dessincronizar.
# O backend NUNCA confia em preços/dimensões enviados pelo navegador.
def carregar_catalogo() -> dict[str, dict[str, Any]]:
    import json
    from pathlib import Path

    caminho = Path(__file__).resolve().parent / "catalogo.json"
    produtos = json.loads(caminho.read_text(encoding="utf-8"))["produtos"]
    if not produtos:
        raise RuntimeError("catalogo.json sem produtos.")
    for pid, dados in produtos.items():
        for campo in ("preco", "peso_kg", "altura_cm", "largura_cm", "comprimento_cm"):
            if not isinstance(dados.get(campo), (int, float)) or dados[campo] <= 0:
                raise RuntimeError(f"catalogo.json inválido: '{pid}.{campo}' deve ser > 0.")
        if not dados.get("nome"):
            raise RuntimeError(f"catalogo.json inválido: '{pid}' sem nome.")
    return produtos


CATALOGO: dict[str, dict[str, Any]] = carregar_catalogo()


def produtos_frete_do_catalogo(itens: list[tuple[str, int]]) -> list[dict[str, Any]]:
    """Converte [(produto_id, quantidade)] no formato de produtos do SuperFrete (kg/cm)."""
    resultado: list[dict[str, Any]] = []
    for pid, qtd in itens:
        d = CATALOGO.get(pid)
        if not d:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"As forças ocultas recusaram esta transação: relíquia desconhecida ({pid}).",
            )
        resultado.append(
            {
                "quantity": qtd,
                "weight": d["peso_kg"],
                "height": d["altura_cm"],
                "width": d["largura_cm"],
                "length": d["comprimento_cm"],
            }
        )
    return resultado


class ProcessarPagamentoRequest(BaseModel):
    billingType: str = Field(
        ...,
        pattern="^(PIX|CREDIT_CARD)$",
        description="Forma de pagamento obrigatória: PIX ou CREDIT_CARD",
    )
    tipo_pessoa: str = Field("PF", pattern="^(PF|PJ)$")
    nome_completo: str = Field(..., min_length=2)
    cpf: str = Field(..., description="CPF ou CNPJ do cliente")
    inscricao_estadual: Optional[str] = Field(None, description="IE para PJ ou ISENTO")
    email: str = Field(..., description="E-mail do cliente")
    telefone: str = Field(..., description="WhatsApp do cliente com DDD")
    # Endereço de Entrega e Faturamento
    cep: str = Field(..., description="CEP com 8 dígitos")
    logradouro: str = Field(..., min_length=2)
    numero: str = Field(..., min_length=1)
    complemento: Optional[str] = None
    bairro: str = Field(..., min_length=2)
    cidade: str = Field(..., min_length=2)
    uf: str = Field(..., min_length=2, max_length=2)
    codigo_ibge: Optional[str] = None
    # Valores e Frete
    subtotal: Optional[float] = Field(None, ge=0)
    valor_frete: float = Field(0.0, ge=0)
    desconto: float = Field(0.0, ge=0)
    valor: float = Field(..., gt=0, description="Valor total do pedido em BRL")
    transportadora: Optional[str] = None
    prazo_entrega_dias: Optional[int] = None
    descricao: str = Field("Pedido Lunátika Store", description="Resumo dos itens")
    user_id: Optional[str] = Field(None, description="UUID do usuário Supabase")
    servico_id: Optional[int] = Field(None, description="Serviço SuperFrete escolhido (1=PAC, 2=SEDEX...)")
    pacote_ideal: Optional[dict[str, Any]] = Field(None, description="Pacote retornado pela cotação")
    itens: list[PedidoItemPayload] = Field(default_factory=list)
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


def is_valid_cpf(raw_cpf: str) -> bool:
    cpf = sanitize_digits(raw_cpf)
    if len(cpf) != 11 or cpf == cpf[0] * 11:
        return False
    for pos in (9, 10):
        total = sum(int(cpf[i]) * (pos + 1 - i) for i in range(pos))
        digit = (total * 10) % 11
        if digit == 10:
            digit = 0
        if digit != int(cpf[pos]):
            return False
    return True


def is_valid_cnpj(raw_cnpj: str) -> bool:
    cnpj = sanitize_digits(raw_cnpj)
    if len(cnpj) != 14 or cnpj == cnpj[0] * 14:
        return False
    weights_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    weights_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    for weights, pos in ((weights_1, 12), (weights_2, 13)):
        total = sum(int(cnpj[i]) * weights[i] for i in range(pos))
        rem = total % 11
        digit = 0 if rem < 2 else 11 - rem
        if digit != int(cnpj[pos]):
            return False
    return True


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


def normalizar_pacote(pacote: Any) -> Optional[dict[str, float]]:
    """Normaliza o `package` da cotação SuperFrete para {weight, height, width, length} (kg/cm)."""
    if not isinstance(pacote, dict):
        return None
    dims = pacote.get("dimensions") if isinstance(pacote.get("dimensions"), dict) else pacote
    try:
        resultado = {
            "weight": float(pacote.get("weight") or dims.get("weight")),
            "height": float(dims.get("height")),
            "width": float(dims.get("width")),
            "length": float(dims.get("length")),
        }
    except (TypeError, ValueError):
        return None
    return resultado if all(v > 0 for v in resultado.values()) else None


def pacote_do_catalogo(itens: list[tuple[str, int]]) -> dict[str, float]:
    """Fallback: caixa que comporta os itens (empilha na altura; maior largura/comprimento)."""
    peso = altura = largura = comprimento = 0.0
    for pid, qtd in itens:
        d = CATALOGO.get(pid)
        if not d:
            continue
        peso += d["peso_kg"] * qtd
        altura += d["altura_cm"] * qtd
        largura = max(largura, d["largura_cm"])
        comprimento = max(comprimento, d["comprimento_cm"])
    return {
        "weight": round(peso, 3) or 0.5,
        "height": altura or 12,
        "width": largura or 16,
        "length": comprimento or 24,
    }


def montar_etiqueta_do_pedido(
    pedido: dict[str, Any],
) -> tuple[ShippingAddress, PackageVolume, list[dict[str, Any]], int, str]:
    """Monta os dados da etiqueta SuperFrete a partir da linha de `pedidos_lunatika`."""
    nome = " ".join(str(pedido.get("nome_completo") or "").split())
    if len(nome.split(" ")) < 2:
        nome = f"{nome} Cliente".strip()
    telefone = sanitize_digits(str(pedido.get("telefone") or ""))
    endereco = ShippingAddress(
        address=str(pedido["logradouro"])[:50],
        number=str(pedido.get("numero") or "")[:10],
        district=(str(pedido.get("bairro") or "").strip() or "NA")[:50],
        city=str(pedido["cidade"])[:50],
        state_abbr=str(pedido["uf"]).upper(),
        postal_code=sanitize_digits(str(pedido["cep"])),
        complement=str(pedido.get("complemento") or "")[:20],
        email=pedido.get("email"),
        document=sanitize_digits(str(pedido.get("cpf_cnpj") or "")),
        phone=telefone if len(telefone) == 11 else None,
    )
    itens = pedido.get("itens") or []
    pacote = normalizar_pacote(pedido.get("pacote_ideal")) or pacote_do_catalogo(
        [(str(i.get("produto_id")), int(i.get("quantidade") or 1)) for i in itens]
    )
    produtos = [
        {
            "name": str(i.get("nome") or "Artefato Lunátika")[:50],
            "quantity": int(i.get("quantidade") or 1),
            "unitary_value": round(float(i.get("preco_unitario") or 0), 2),
        }
        for i in itens
    ] or None
    return endereco, PackageVolume(**pacote), produtos or [], int(pedido["servico_id"]), nome[:50]


async def emitir_etiqueta_superfrete(
    transaction_id: str,
    customer_name: str,
    paid_value: float,
    service_id: int,
    address: ShippingAddress,
    package: PackageVolume,
    items: Optional[list[dict[str, Any]]] = None,
    existing_order_id: Optional[str] = None,
    on_cart_created: Optional[Any] = None,
    nfe_chave: Optional[str] = None,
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
            "postal_code": exigir_cep_origem(),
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
            **({"phone": sanitize_digits(address.phone)} if address.phone else {}),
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
            # Sem NF-e emitida usa declaração de conteúdo; com chave de acesso envia a nota.
            **(
                {"invoice": {"number": nfe_chave, "key": nfe_chave}}
                if nfe_chave
                else {"non_commercial": True}
            ),
        },
        "platform": "LunatikaStore",
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        # Passo 1: Criar etiqueta no carrinho (/api/v0/cart) — pulado se já existir (idempotência)
        if existing_order_id:
            order_id = existing_order_id
        else:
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
            if on_cart_created:
                await on_cart_created(str(order_id))

        logger.info(
            "SuperFrete etiqueta pronta | transaction_id=%s | order_id=%s",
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
    version="2.1.0",
    # /docs e /openapi.json são servidos por rotas protegidas por DOCS_TOKEN (ver fim do arquivo)
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.on_event("startup")
async def iniciar_aviso_de_rastreio() -> None:
    # Desligado por padrão: envia WhatsApp a clientes reais. Ligue com RASTREIO_AUTO=true.
    if os.getenv("RASTREIO_AUTO", "false").strip().lower() != "true":
        return
    import asyncio

    app.state.tarefa_rastreio = asyncio.create_task(
        mensagens.loop_rastreios(get_supabase_client, SUPERFRETE_BASE_URL, get_superfrete_headers)
    )

IDEMPOTENCIA_LIMPEZA_INTERVALO_S = 6 * 3600


def limpar_idempotencia_expirada() -> None:
    """Apaga chaves de idempotência além do TTL (24 h); a tabela só serve para repetições recentes."""
    limite = (datetime.now(timezone.utc) - IDEMPOTENCIA_TTL).isoformat()
    get_supabase_client().table("idempotencia_lunatika").delete().lt("criado_em", limite).execute()


async def loop_limpeza_idempotencia() -> None:
    import asyncio

    while True:
        try:
            await asyncio.to_thread(limpar_idempotencia_expirada)
        except Exception as exc:
            logger.warning("Limpeza de idempotência falhou (tenta de novo no próximo ciclo): %s", str(exc))
        await asyncio.sleep(IDEMPOTENCIA_LIMPEZA_INTERVALO_S)


@app.on_event("startup")
async def iniciar_limpeza_idempotencia() -> None:
    import asyncio

    app.state.tarefa_limpeza_idempotencia = asyncio.create_task(loop_limpeza_idempotencia())


# CORS restrito ao site da loja (a autenticação usa Bearer token, não cookies).
# Sobrescreva com CORS_ORIGINS="https://a.com,https://b.com" (ex.: domínio de preview da Vercel).
CORS_ORIGINS = [
    origem.strip().rstrip("/")
    for origem in os.getenv(
        "CORS_ORIGINS", "https://lunatika.com.br,https://www.lunatika.com.br"
    ).split(",")
    if origem.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",  # desenvolvimento local
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Cache-Control", "Idempotency-Key"],
    expose_headers=["Idempotent-Replay", "Retry-After", "X-Request-ID"],
)


# ---------------------------------------------------------------------------
# Erros padronizados: {"detail": "<mensagem>", "error": {code, message, status, details?, request_id}}
# `detail` (texto) continua presente para os clientes que já o leem.
# ---------------------------------------------------------------------------
ERROR_CODES = {
    400: "REQUISICAO_INVALIDA",
    401: "NAO_AUTORIZADO",
    403: "ACESSO_NEGADO",
    404: "NAO_ENCONTRADO",
    405: "METODO_NAO_PERMITIDO",
    409: "CONFLITO",
    422: "DADOS_INVALIDOS",
    429: "LIMITE_EXCEDIDO",
    500: "ERRO_INTERNO",
    502: "SERVICO_EXTERNO_INDISPONIVEL",
    503: "SERVICO_INDISPONIVEL",
}


def build_error_response(
    request: Request,
    status_code: int,
    message: str,
    details: Optional[list[dict[str, str]]] = None,
    headers: Optional[dict[str, str]] = None,
) -> JSONResponse:
    request_id = getattr(request.state, "request_id", None)
    error: dict[str, Any] = {
        "code": ERROR_CODES.get(status_code, f"HTTP_{status_code}"),
        "message": message,
        "status": status_code,
        "request_id": request_id,
    }
    if details:
        error["details"] = details
    out_headers = dict(headers or {})
    if request_id:
        out_headers["X-Request-ID"] = request_id
    return JSONResponse(
        status_code=status_code,
        content={"detail": message, "error": error},
        headers=out_headers,
    )


@app.middleware("http")
async def adicionar_request_id(request: Request, call_next):
    request.state.request_id = f"req_{uuid.uuid4().hex[:12]}"
    response = await call_next(request)
    response.headers.setdefault("X-Request-ID", request.state.request_id)
    return response


@app.exception_handler(StarletteHTTPException)
async def tratar_http_exception(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    message = exc.detail if isinstance(exc.detail, str) else "Requisição recusada."
    return build_error_response(request, exc.status_code, message, headers=exc.headers)


@app.exception_handler(RequestValidationError)
async def tratar_validacao(request: Request, exc: RequestValidationError) -> JSONResponse:
    details = [
        {
            "field": ".".join(str(parte) for parte in err.get("loc", ()) if parte != "body"),
            "issue": str(err.get("msg", "valor inválido")),
        }
        for err in exc.errors()
    ]
    resumo = "; ".join(f"{d['field'] or 'corpo'}: {d['issue']}" for d in details[:3])
    message = f"As forças ocultas recusaram esta transação: dados inválidos ({resumo})."
    return build_error_response(request, 422, message, details=details)


# ---------------------------------------------------------------------------
# Rate limiting simples (janela deslizante, em memória, por IP)
# ---------------------------------------------------------------------------
_RATE_BUCKETS: dict[str, deque[float]] = {}


def client_ip(request: Request) -> str:
    # Atrás do Caddy/Vercel o último item de X-Forwarded-For é o IP visto pelo proxy confiável.
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[-1].strip() or "unknown"
    return request.client.host if request.client else "unknown"


def rate_limit(nome: str, max_requisicoes: int, janela_s: int = 60):
    async def verificar(request: Request) -> None:
        agora = time.monotonic()
        chave = f"{nome}:{client_ip(request)}"
        fila = _RATE_BUCKETS.setdefault(chave, deque())
        while fila and agora - fila[0] > janela_s:
            fila.popleft()
        if len(fila) >= max_requisicoes:
            logger.warning("Rate limit excedido | rota=%s | ip=%s", nome, chave.split(":", 1)[1])
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="As forças ocultas pedem calma: muitas tentativas. Aguarde um instante.",
                headers={"Retry-After": str(janela_s)},
            )
        fila.append(agora)
        if len(_RATE_BUCKETS) > 5000:  # evita crescimento indefinido
            for k in [k for k, v in _RATE_BUCKETS.items() if not v or agora - v[-1] > janela_s]:
                _RATE_BUCKETS.pop(k, None)

    return verificar


@app.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    """Endpoint leve para healthcheck de VPS/Docker."""
    return {
        "status": "ok",
        "service": "lunatika-post-sales",
        "superfrete_env": SUPERFRETE_ENV,
        "origem_cep": "ok" if ORIGEM_CEP_VALIDA else "invalido",
    }


# ---------------------------------------------------------------------------
# Endpoint 1: Cálculo de Frete (SuperFrete /api/v0/calculator)
# ---------------------------------------------------------------------------
async def cotar_frete_superfrete(
    cep_destino: str,
    produtos: list[dict[str, Any]],
    services: str = "1,2,17,31",
    insurance_value: float = 0.0,
) -> list[dict[str, Any]]:
    """Cota o frete na SuperFrete (calculator). Todos os produtos precisam de peso e dimensões."""
    calculator_body = {
        "from": {"postal_code": exigir_cep_origem()},
        "to": {"postal_code": cep_destino},
        "services": services,
        "options": {
            "own_hand": False,
            "receipt": False,
            "insurance_value": insurance_value,
            "use_insurance_value": insurance_value > 0,
        },
        "products": produtos,
    }
    headers = get_superfrete_headers()
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{SUPERFRETE_BASE_URL}/api/v0/calculator",
            json=calculator_body,
            headers=headers,
        )
        resp.raise_for_status()
        raw_quotes = resp.json()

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
    return opcoes


@app.post(
    "/frete/calcular",
    status_code=status.HTTP_200_OK,
    tags=["Frete"],
    dependencies=[Depends(rate_limit("frete", 30))],
)
@app.post(
    "/calcular-frete",
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(rate_limit("frete", 30))],
)
async def calcular_frete(payload: CalcularFreteRequest) -> dict[str, Any]:
    """
    Calcula opções de frete (PAC, SEDEX, Mini Envios, Loggi) via SuperFrete.
    Envie `itens` (produto_id + quantity): peso e dimensões vêm do catálogo do servidor.
    """
    cep_destino = sanitize_digits(payload.cep_destino)
    if len(cep_destino) != 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CEP de destino inválido. Informe 8 dígitos.",
        )

    if payload.itens:
        produtos = produtos_frete_do_catalogo([(i.produto_id, i.quantity) for i in payload.itens])
    elif payload.produtos:
        produtos = [item.model_dump() for item in payload.produtos]
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe `itens` (ou `produtos` com peso e dimensões) para cotar o frete.",
        )

    try:
        opcoes = await cotar_frete_superfrete(
            cep_destino, produtos, payload.services, payload.insurance_value
        )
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


IDEMPOTENCIA_TTL = timedelta(hours=24)
IDEMPOTENCY_KEY_RE = re.compile(r"^[A-Za-z0-9_.:-]{8,128}$")


def parse_timestamp(valor: str) -> datetime:
    """ISO 8601 do Postgres (fração com 1-6 dígitos, 'Z' ou offset) -> datetime com fuso."""
    texto = str(valor).strip().replace("Z", "+00:00")
    achou = re.match(r"^(.*?T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(.*)$", texto)
    if achou:
        base, fracao, resto = achou.groups()
        texto = f"{base}.{(fracao or '0').ljust(6, '0')[:6]}{resto}"
    dt = datetime.fromisoformat(texto)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def reservar_idempotencia(escopo: str, chave: str, hash_corpo: str) -> Optional[dict[str, Any]]:
    """
    Reserva a chave antes de cobrar. Retorna None quando o fluxo pode seguir, ou a resposta
    guardada quando é uma repetição legítima. Se a tabela estiver indisponível, segue sem
    idempotência (nunca bloqueia uma venda por falha desse mecanismo).
    """
    try:
        supabase = get_supabase_client()
        tabela = supabase.table("idempotencia_lunatika")
        linha = {"chave": chave, "escopo": escopo, "hash_corpo": hash_corpo}
        try:
            tabela.insert(linha).execute()
            return None
        except Exception:
            existente = tabela.select("*").eq("chave", chave).limit(1).execute().data
            if not existente:
                raise
            reg = existente[0]
            criado_em = parse_timestamp(reg["criado_em"])
            if datetime.now(timezone.utc) - criado_em > IDEMPOTENCIA_TTL:
                tabela.delete().eq("chave", chave).execute()
                tabela.insert(linha).execute()
                return None
            if reg.get("escopo") != escopo or reg.get("hash_corpo") != hash_corpo:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Esta Idempotency-Key já foi usada em outro pedido. Gere uma nova chave.",
                )
            if reg.get("resposta") is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Este pedido ainda está sendo processado. Aguarde alguns segundos.",
                )
            return reg["resposta"]
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Idempotência indisponível; seguindo sem proteção: %s", str(exc))
        return None


def finalizar_idempotencia(chave: str, resposta: Optional[dict[str, Any]]) -> None:
    """Grava a resposta (sucesso) ou libera a chave (falha) para permitir nova tentativa."""
    try:
        tabela = get_supabase_client().table("idempotencia_lunatika")
        if resposta is None:
            tabela.delete().eq("chave", chave).execute()
        else:
            tabela.update({"resposta": resposta}).eq("chave", chave).execute()
    except Exception as exc:
        logger.warning("Falha ao finalizar idempotência (%s): %s", chave, str(exc))


@app.post(
    "/pagamento/processar",
    status_code=status.HTTP_200_OK,
    tags=["Pagamentos"],
    dependencies=[Depends(rate_limit("pagamento", 10))],
)
async def processar_pagamento(
    payload: ProcessarPagamentoRequest,
    request: Request,
    response: Response,
    idempotency_key: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    """Cria a cobrança; com o header Idempotency-Key, repetir a chamada não cobra duas vezes."""
    if idempotency_key is None:
        return await _processar_pagamento(payload, request)

    chave = idempotency_key.strip()
    if not IDEMPOTENCY_KEY_RE.match(chave):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Idempotency-Key inválida: use de 8 a 128 caracteres (letras, números, _ . : -).",
        )
    hash_corpo = hashlib.sha256(payload.model_dump_json().encode("utf-8")).hexdigest()
    guardada = reservar_idempotencia("pagamento", chave, hash_corpo)
    if guardada is not None:
        response.headers["Idempotent-Replay"] = "true"
        return guardada
    try:
        resultado = await _processar_pagamento(payload, request)
    except BaseException:
        finalizar_idempotencia(chave, None)
        raise
    finalizar_idempotencia(chave, resultado)
    return resultado


async def _processar_pagamento(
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


    cpf_clean = sanitize_digits(payload.cpf)
    phone_clean = sanitize_digits(payload.telefone)
    cep_clean = sanitize_digits(payload.cep)
    uf_clean = payload.uf.strip().upper()

    if payload.tipo_pessoa == "PJ":
        if not is_valid_cnpj(cpf_clean):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="CNPJ inválido. Verifique os 14 dígitos informados.",
            )
    else:
        if not is_valid_cpf(cpf_clean):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="CPF inválido. Verifique os 11 dígitos informados.",
            )

    if len(cep_clean) != 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CEP inválido. Informe os 8 dígitos do CEP de entrega.",
        )

    if len(phone_clean) not in (10, 11):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telefone/WhatsApp inválido. Informe DDD + número.",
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

    # Recalcula o total no servidor a partir do catálogo (ignora preços/desconto do cliente)
    if not payload.itens:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="As forças ocultas recusaram esta transação: o pedido não contém relíquias.",
        )
    itens_validados: list[dict[str, Any]] = []
    subtotal_calc = 0.0
    for item in payload.itens:
        catalogo = CATALOGO.get(item.produto_id)
        if not catalogo:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "As forças ocultas recusaram esta transação: "
                    f"relíquia desconhecida ({item.produto_id})."
                ),
            )
        preco_real = float(catalogo["preco"])
        dados_item = item.model_dump()
        dados_item["nome"] = catalogo["nome"]
        dados_item["preco_unitario"] = preco_real
        dados_item["peso_kg"] = catalogo["peso_kg"]
        dados_item["ncm"] = catalogo.get("ncm") or dados_item.get("ncm")
        itens_validados.append(dados_item)
        subtotal_calc += preco_real * item.quantidade
    subtotal_calc = round(subtotal_calc, 2)
    valor_frete_calc = round(payload.valor_frete, 2)
    valor_total_calc = round(subtotal_calc + valor_frete_calc, 2)

    # Frete: nunca abaixo da cotação real da SuperFrete (peso/dimensões do catálogo)
    pacote_final: Optional[dict[str, float]] = normalizar_pacote(payload.pacote_ideal)
    try:
        cotacoes = await cotar_frete_superfrete(
            cep_clean,
            produtos_frete_do_catalogo([(i.produto_id, i.quantidade) for i in payload.itens]),
        )
        precos = [float(c["preco"]) for c in cotacoes if c.get("preco")]
        escolhida = next(
            (c for c in cotacoes if payload.servico_id is not None and str(c.get("id")) == str(payload.servico_id)),
            None,
        )
        if escolhida and escolhida.get("preco"):
            precos = [float(escolhida["preco"])]
            # O pacote da recotação (servidor) prevalece sobre o enviado pelo navegador
            pacote_final = normalizar_pacote(escolhida.get("pacote_ideal")) or pacote_final
        if precos and valor_frete_calc + 0.01 < min(precos):
            logger.warning(
                "Frete abaixo da cotação real | enviado=%.2f | minimo=%.2f | cep=%s",
                valor_frete_calc,
                min(precos),
                cep_clean,
            )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "As forças ocultas recusaram esta transação: "
                    "o frete informado não confere com a cotação. Recalcule o frete e tente novamente."
                ),
            )
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Cotação de conferência indisponível; frete não validado: %s", str(exc))

    if abs(valor_total_calc - round(payload.valor, 2)) > 0.01:
        logger.warning(
            "Total divergente no checkout | enviado=%.2f | calculado=%.2f | cpf=%s",
            payload.valor,
            valor_total_calc,
            cpf_clean,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "As forças ocultas recusaram esta transação: "
                "o valor do pedido não confere com o catálogo. Recarregue a página e tente novamente."
            ),
        )

    # 0. Cria o pedido em `pedidos_lunatika` com status `aguardando_pagamento`
    supabase = get_supabase_client()
    pedido_insert: dict[str, Any] = {
        "user_id": payload.user_id,
        "tipo_pessoa": payload.tipo_pessoa,
        "nome_completo": payload.nome_completo.strip(),
        "cpf_cnpj": cpf_clean,
        "inscricao_estadual": (payload.inscricao_estadual or "").strip() or None,
        "email": payload.email.strip().lower(),
        "telefone": phone_clean,
        "cep": cep_clean,
        "logradouro": payload.logradouro.strip(),
        "numero": payload.numero.strip(),
        "complemento": (payload.complemento or "").strip() or None,
        "bairro": payload.bairro.strip(),
        "cidade": payload.cidade.strip(),
        "uf": uf_clean,
        "codigo_ibge": (payload.codigo_ibge or "").strip() or None,
        "status_pedido": "aguardando_pagamento",
        "metodo_pagamento": payload.billingType,
        "subtotal": subtotal_calc,
        "valor_frete": valor_frete_calc,
        "desconto": 0,
        "valor_total": valor_total_calc,
        "transportadora": (payload.transportadora or "").strip() or None,
        "prazo_entrega_dias": payload.prazo_entrega_dias,
        "nfe_status": "pendente",
        "itens": itens_validados,
        "servico_id": payload.servico_id,
        "pacote_ideal": pacote_final
        or pacote_do_catalogo([(i.produto_id, i.quantidade) for i in payload.itens]),
    }

    try:
        pedido_resp = supabase.table("pedidos_lunatika").insert(pedido_insert).execute()
        pedido_row = (pedido_resp.data or [None])[0]
        if not pedido_row or not pedido_row.get("id"):
            raise RuntimeError("Supabase não retornou o ID do pedido criado.")
        pedido_id = str(pedido_row["id"])
        numero_pedido = str(pedido_row.get("numero_pedido") or pedido_id[:8])
    except Exception as exc:
        logger.exception("Erro ao criar pedido em pedidos_lunatika: %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao registrar pedido no banco de dados (verifique a tabela pedidos_lunatika).",
        ) from exc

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
                        "name": payload.nome_completo.strip(),
                        "cpfCnpj": cpf_clean,
                        "email": payload.email.strip().lower(),
                        "mobilePhone": phone_clean,
                        "postalCode": cep_clean,
                        "address": payload.logradouro.strip(),
                        "addressNumber": payload.numero.strip(),
                        "province": payload.bairro.strip(),
                    },
                )
                create_cust_resp.raise_for_status()
                customer_id = create_cust_resp.json()["id"]

            # 2. Monta payload da cobrança (externalReference = UUID do pedido)
            due_date = (datetime.utcnow() + timedelta(days=1)).strftime("%Y-%m-%d")
            payment_body: dict[str, Any] = {
                "customer": customer_id,
                "billingType": payload.billingType,
                "value": valor_total_calc,
                "dueDate": due_date,
                "description": f"[{numero_pedido}] {payload.descricao}"[:500],
                "externalReference": pedido_id,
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

            # Salva o asaas_payment_id no pedido criado
            try:
                supabase.table("pedidos_lunatika").update(
                    {"asaas_payment_id": payment_id}
                ).eq("id", pedido_id).execute()
            except Exception as upd_exc:
                logger.warning(
                    "Não foi possível vincular asaas_payment_id=%s ao pedido=%s: %s",
                    payment_id,
                    pedido_id,
                    str(upd_exc),
                )

            # Regra 1: PIX -> busca QR Code e Copia e Cola
            if payload.billingType == "PIX":
                qr_resp = await client.get(
                    f"{ASAAS_BASE_URL}/payments/{payment_id}/pixQrCode",
                    headers=asaas_headers,
                )
                qr_resp.raise_for_status()
                qr_data = qr_resp.json()

                logger.info(
                    "Cobrança PIX gerada | pedido=%s | id=%s | valor=%.2f",
                    numero_pedido,
                    payment_id,
                    payload.valor,
                )
                return {
                    "id": payment_id,
                    "pedido_id": pedido_id,
                    "numero_pedido": numero_pedido,
                    "billingType": "PIX",
                    "status": payment_status,
                    "encodedImage": qr_data.get("encodedImage"),
                    "payload": qr_data.get("payload"),
                    "invoiceUrl": payment_data.get("invoiceUrl"),
                }

            # Regra 2: CREDIT_CARD -> retorna status imediato da captura e id
            logger.info(
                "Cobrança Cartão processada | pedido=%s | id=%s | status=%s | valor=%.2f",
                numero_pedido,
                payment_id,
                payment_status,
                payload.valor,
            )
            return {
                "id": payment_id,
                "pedido_id": pedido_id,
                "numero_pedido": numero_pedido,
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


WELCOME_SUBJECT = "Bem-vindo à Lunátika — Seu pacto foi selado 🦇"


@app.post(
    "/emails/boas-vindas",
    status_code=status.HTTP_200_OK,
    tags=["E-mails"],
    dependencies=[Depends(rate_limit("boas-vindas", 5))],
)
async def enviar_boas_vindas(payload: WelcomeEmailRequest) -> dict[str, Any]:
    """
    Dispara o e-mail de boas-vindas ao criar conta. Rota pública, então só envia quando o e-mail
    pertence a uma conta criada há poucos minutos e ainda não recebeu a mensagem; em qualquer
    outro caso responde "ignored" (resposta neutra, sem revelar se a conta existe).
    """
    email = payload.email.strip().lower()
    ignorado = {"status": "ignored"}
    try:
        supabase = get_supabase_client()
        try:
            conta = supabase.rpc(
                "usuario_recente_por_email", {"p_email": email, "p_minutos": 30}
            ).execute()
        except Exception as exc:
            logger.warning("Boas-vindas: verificação de conta indisponível: %s", str(exc))
            return ignorado
        if not conta.data:
            logger.info("Boas-vindas ignorado: sem conta recente para o e-mail informado.")
            return ignorado

        ja_enviado = (
            supabase.table("logs_emails_lunatika")
            .select("id")
            .eq("destinatario", email)
            .eq("assunto", WELCOME_SUBJECT)
            .eq("status", "enviado")
            .limit(1)
            .execute()
        )
        if ja_enviado.data:
            return ignorado

        registro = conta.data[0]
        nome_conta = registro.get("nome_completo") if isinstance(registro, dict) else registro
        nome = html.escape((nome_conta or payload.nome_completo or "").strip()[:120])
        resultado = await enviar_email_smtp(
            to_email=email,
            subject=WELCOME_SUBJECT,
            html_body=build_welcome_email_html(nome),
            tipo="transacional",
            supabase=supabase,
        )
        if resultado["status"] != "enviado":
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=resultado.get("erro", "Falha ao enviar e-mail via SMTP."),
            )
        return {"status": "sent"}
    except HTTPException:
        raise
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
    external_ref = (payment.externalReference or "").strip()
    customer_name = (payment.customerName or "Cliente Lunátika").strip()
    paid_value = float(payment.value)
    payment_status = payment.status or "RECEIVED"

    # 0. Localiza pedido em `pedidos_lunatika` (por externalReference UUID ou asaas_payment_id) e marca como 'pago'
    supabase = get_supabase_client()
    pedido_row: Optional[dict[str, Any]] = None
    try:
        if external_ref and len(external_ref) == 36 and "-" in external_ref:
            ped_resp = (
                supabase.table("pedidos_lunatika")
                .select("*")
                .eq("id", external_ref)
                .limit(1)
                .execute()
            )
            if ped_resp.data:
                pedido_row = ped_resp.data[0]
        if not pedido_row:
            ped_resp = (
                supabase.table("pedidos_lunatika")
                .select("*")
                .eq("asaas_payment_id", transaction_id)
                .limit(1)
                .execute()
            )
            if ped_resp.data:
                pedido_row = ped_resp.data[0]

        # Idempotência: Asaas pode enviar PAYMENT_CONFIRMED e PAYMENT_RECEIVED (e reenvios)
        dup_resp = (
            supabase.table("vendas_lunatika")
            .select("transaction_id")
            .eq("transaction_id", transaction_id)
            .limit(1)
            .execute()
        )
        if dup_resp.data:
            logger.info(
                "Webhook duplicado ignorado | event=%s | transaction_id=%s",
                payload.event,
                transaction_id,
            )
            return {
                "status": "ignored",
                "reason": "Venda já processada para esta transação.",
                "transaction_id": transaction_id,
            }

        # Confere o valor efetivamente cobrado com o total do pedido
        if pedido_row and abs(
            float(pedido_row.get("valor_total") or 0) - paid_value
        ) > 0.01:
            logger.error(
                "[INTERVENÇÃO MANUAL - VALOR DIVERGENTE] transaction_id=%s | pedido=%s | "
                "esperado=%s | pago=%.2f",
                transaction_id,
                pedido_row.get("numero_pedido"),
                pedido_row.get("valor_total"),
                paid_value,
            )
            return {
                "status": "rejected",
                "reason": "Valor pago diverge do total do pedido; verificação manual necessária.",
                "transaction_id": transaction_id,
            }

        if pedido_row:
            supabase.table("pedidos_lunatika").update(
                {"status_pedido": "pago", "asaas_payment_id": transaction_id}
            ).eq("id", pedido_row["id"]).execute()
            logger.info(
                "Pedido atualizado para 'pago' em pedidos_lunatika | pedido_id=%s | numero=%s",
                pedido_row["id"],
                pedido_row.get("numero_pedido"),
            )
    except Exception as exc:
        logger.warning(
            "Aviso ao consultar/atualizar pedidos_lunatika no webhook | transaction_id=%s | erro=%s",
            transaction_id,
            str(exc),
        )

    if pedido_row:
        if not payment.customerName and pedido_row.get("nome_completo"):
            customer_name = str(pedido_row["nome_completo"]).strip()
        if not payment.customerEmail and pedido_row.get("email"):
            payment.customerEmail = str(pedido_row["email"]).strip()
        if not payment.user_id and pedido_row.get("user_id"):
            payment.user_id = str(pedido_row["user_id"])

    phone_number = (
        sanitize_digits(str(pedido_row.get("telefone") or ""))
        if pedido_row
        else sanitize_digits(external_ref)
    )

    if not phone_number:
        logger.error(
            "Telefone ausente (nem em pedidos_lunatika nem em externalReference) | transaction_id=%s",
            transaction_id,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telefone do cliente ausente no pedido e no externalReference.",
        )

    # 1. Emissão automática da etiqueta SuperFrete (resiliente: não bloqueia venda nem WhatsApp)
    rastreio: Optional[str] = None
    superfrete_erro: Optional[str] = None

    if pedido_row and pedido_row.get("codigo_rastreio"):
        # Etiqueta já emitida em tentativa anterior: reaproveita e não gera outra
        rastreio = str(pedido_row["codigo_rastreio"])
    elif pedido_row and pedido_row.get("servico_id"):
        try:
            endereco, volume, produtos, servico, nome_dest = montar_etiqueta_do_pedido(pedido_row)

            async def salvar_order_id(order_id: str) -> None:
                try:
                    supabase.table("pedidos_lunatika").update(
                        {"superfrete_order_id": order_id}
                    ).eq("id", pedido_row["id"]).execute()
                except Exception as upd_exc:
                    logger.error(
                        "[INTERVENÇÃO MANUAL] Etiqueta %s criada mas não salva no pedido %s: %s",
                        order_id,
                        pedido_row.get("numero_pedido"),
                        str(upd_exc),
                    )

            rastreio, _ = await emitir_etiqueta_superfrete(
                transaction_id=transaction_id,
                customer_name=nome_dest,
                paid_value=paid_value,
                service_id=servico,
                address=endereco,
                package=volume,
                items=produtos,
                existing_order_id=pedido_row.get("superfrete_order_id") or None,
                on_cart_created=salvar_order_id,
                nfe_chave=pedido_row.get("nfe_chave_acesso") or None,
            )
        except httpx.HTTPStatusError as exc:
            superfrete_erro = f"HTTP {exc.response.status_code}: {exc.response.text}"
            logger.error(
                "[INTERVENÇÃO MANUAL - ERRO SUPERFRETE%s] transaction_id=%s | detalhes=%s",
                " - SEM SALDO" if exc.response.status_code == 409 else "",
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
    elif payment.shipping_address:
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
            "[INTERVENÇÃO MANUAL] Pedido sem servico_id (frete padrão/offline) | transaction_id=%s | Etiqueta deve ser emitida manualmente.",
            transaction_id,
        )

    if pedido_row and rastreio:
        try:
            supabase.table("pedidos_lunatika").update(
                {
                    "codigo_rastreio": rastreio,
                    "link_rastreio": f"https://app.superfrete.com/#/tracking/{rastreio}",
                }
            ).eq("id", pedido_row["id"]).execute()
        except Exception as exc:
            logger.warning("Aviso ao atualizar rastreio em pedidos_lunatika: %s", str(exc))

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
    # A venda já está persistida: falha no WhatsApp NÃO pode retornar 500 (o Asaas reenviaria o webhook).
    whatsapp_erro: Optional[str] = None
    if not (EVOLUTION_API_URL and EVOLUTION_API_KEY and EVOLUTION_INSTANCE_NAME):
        whatsapp_erro = "configuração da Evolution API incompleta"
        logger.error(
            "[INTERVENÇÃO MANUAL - WHATSAPP] Variáveis da Evolution API não configuradas | transaction_id=%s",
            transaction_id,
        )

    formatted_value = format_brl_value(paid_value)
    message_text = mensagens.msg_pagamento_confirmado(customer_name, formatted_value, rastreio)

    evolution_endpoint = (
        f"{EVOLUTION_API_URL}/message/sendText/{EVOLUTION_INSTANCE_NAME}"
    )
    evolution_headers = {
        "apikey": EVOLUTION_API_KEY,
        "Content-Type": "application/json",
    }
    evolution_payload = {
        "number": mensagens.numero_whatsapp(phone_number),
        "text": message_text,
    }

    if not whatsapp_erro:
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
        except Exception as exc:
            whatsapp_erro = str(exc)
            logger.exception(
                "[INTERVENÇÃO MANUAL - WHATSAPP] Falha ao acionar Evolution API | transaction_id=%s | erro=%s",
                transaction_id,
                whatsapp_erro,
            )

    # 4. E-mail transacional de confirmação de pedido (resiliente)
    if payment.customerEmail:
        try:
            order_html = build_order_confirmation_email_html(
                nome=customer_name,
                transaction_id=transaction_id,
                formatted_value=formatted_value,
                rastreio=rastreio,
            )
            await enviar_email_smtp(
                to_email=payment.customerEmail,
                subject=f"Pedido #{transaction_id} confirmado — Lunátika Store 🦇",
                html_body=order_html,
                tipo="transacional",
                supabase=supabase,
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
        "whatsapp_warning": whatsapp_erro,
    }


# ---------------------------------------------------------------------------
# Painel Administrativo de E-mails (/admin/emails/*)
# ---------------------------------------------------------------------------
class CampaignEmailRequest(BaseModel):
    assunto: str = Field(..., min_length=1, max_length=200)
    conteudo: str = Field(..., min_length=1)
    modo: str = Field(default="teste", pattern="^(teste|todos)$")
    email_teste: Optional[str] = None


ADMIN_EMAILS = {
    email_addr.strip().lower()
    for email_addr in os.getenv(
        "ADMIN_EMAILS", "marketing@lunatika.com.br"
    ).split(",")
    if email_addr.strip()
}


def _is_email_authorized_admin(supabase: Client, email_addr: str) -> bool:
    normalized = email_addr.strip().lower()
    if not normalized:
        return False
    if normalized in ADMIN_EMAILS:
        return True
    try:
        resp = (
            supabase.table("admins_lunatika")
            .select("email")
            .eq("email", normalized)
            .limit(1)
            .execute()
        )
        return bool(resp.data)
    except Exception as exc:
        logger.warning("Tabela admins_lunatika indisponível na verificação: %s", str(exc))
        return False


async def verify_admin_user(authorization: Optional[str] = Header(default=None)) -> str:
    """Valida o token JWT do usuário administrador autenticado no Supabase."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de autorização ausente ou inválido.",
        )

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de autorização vazio.",
        )

    try:
        supabase = get_supabase_client()
        user_resp = supabase.auth.get_user(token)
        if not user_resp or not user_resp.user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sessão inválida ou expirada.",
            )
        user_email = (user_resp.user.email or "").strip().lower()
        if not _is_email_authorized_admin(supabase, user_email):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Acesso restrito ao e-mail administrador.",
            )
        return user_email or user_resp.user.id
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Falha na validação JWT do admin: %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Não foi possível validar o token de administrador.",
        ) from exc


@app.post("/admin/emails/disparar", status_code=status.HTTP_200_OK, tags=["Admin E-mails"])
async def disparar_campanha_emails(
    payload: CampaignEmailRequest,
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Dispara campanha de e-mail para um destinatário de teste ou para toda a base `perfis_lunatika`."""
    supabase = get_supabase_client()

    if payload.modo == "teste":
        if not payload.email_teste or "@" not in payload.email_teste:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Informe um e-mail de teste válido.",
            )
        destinatarios = [payload.email_teste.strip()]
    else:
        resp = supabase.table("perfis_lunatika").select("email").execute()
        rows = resp.data or []
        destinatarios = sorted(
            {
                row["email"].strip()
                for row in rows
                if isinstance(row.get("email"), str) and "@" in row["email"]
            }
        )
        if not destinatarios:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Nenhum e-mail válido encontrado na tabela perfis_lunatika.",
            )

    resumo = await send_campaign_emails(
        destinatarios=destinatarios,
        assunto=payload.assunto,
        conteudo_html=payload.conteudo,
        supabase=supabase,
        delay_seconds=0.5,
    )
    return resumo


@app.get("/admin/emails/historico", status_code=status.HTTP_200_OK, tags=["Admin E-mails"])
async def listar_historico_emails(
    limit: int = 100,
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Retorna o histórico de e-mails disparados registrado em `logs_emails_lunatika`."""
    supabase = get_supabase_client()
    safe_limit = max(1, min(limit, 500))
    resp = (
        supabase.table("logs_emails_lunatika")
        .select("id, destinatario, assunto, tipo, status, erro_detalhe, enviado_em")
        .order("enviado_em", desc=True)
        .limit(safe_limit)
        .execute()
    )
    return {"items": resp.data or []}


# ---------------------------------------------------------------------------
# Webmail Administrativo (/mail/*)
# ---------------------------------------------------------------------------
class WebmailSendRequest(BaseModel):
    destinatario: str = Field(..., min_length=3)
    assunto: str = Field(..., min_length=1, max_length=250)
    corpo: str = Field(..., min_length=1)
    usar_template_lunatika: bool = True
    in_reply_to: Optional[str] = None


@app.get("/mail/inbox", status_code=status.HTTP_200_OK, tags=["Webmail"])
async def webmail_inbox(
    limit: int = 30,
    folder: str = "INBOX",
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Lista os últimos e-mails recebidos na pasta IMAP solicitada (padrão INBOX)."""
    try:
        return await fetch_inbox_emails(limit=limit, folder=folder)
    except Exception as exc:
        logger.exception("Erro ao ler pasta IMAP '%s': %s", folder, str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Falha ao conectar no IMAP: {exc}",
        ) from exc


@app.get("/mail/message/{uid}", status_code=status.HTTP_200_OK, tags=["Webmail"])
async def webmail_get_message(
    uid: str,
    folder: str = "INBOX",
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Busca o conteúdo completo de um e-mail pelo UID e marca como lido."""
    try:
        return await fetch_email_message(uid, folder=folder)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Erro ao buscar mensagem UID %s via IMAP: %s", uid, str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Falha ao ler mensagem: {exc}",
        ) from exc


@app.get("/mail/sent", status_code=status.HTTP_200_OK, tags=["Webmail"])
async def webmail_sent(
    limit: int = 50,
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Retorna os e-mails enviados registrados na tabela logs_emails_lunatika."""
    supabase = get_supabase_client()
    safe_limit = max(1, min(limit, 200))
    resp = (
        supabase.table("logs_emails_lunatika")
        .select("id, destinatario, assunto, tipo, status, erro_detalhe, enviado_em")
        .order("enviado_em", desc=True)
        .limit(safe_limit)
        .execute()
    )
    return {"items": resp.data or []}


@app.post("/mail/send", status_code=status.HTTP_200_OK, tags=["Webmail"])
async def webmail_send(
    payload: WebmailSendRequest,
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Envia um novo e-mail ou resposta via SMTP e registra em logs_emails_lunatika."""
    supabase = get_supabase_client()
    html_body = (
        build_campaign_email_html(assunto=payload.assunto, conteudo_html=payload.corpo)
        if payload.usar_template_lunatika
        else payload.corpo
    )
    resultado = await enviar_email_smtp(
        to_email=payload.destinatario.strip(),
        subject=payload.assunto.strip(),
        html_body=html_body,
        tipo="transacional",
        supabase=supabase,
        in_reply_to=payload.in_reply_to,
    )
    if resultado["status"] != "enviado":
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=resultado.get("erro", "Falha ao enviar e-mail via SMTP."),
        )
    return resultado


@app.delete("/mail/message/{uid}", status_code=status.HTTP_200_OK, tags=["Webmail"])
async def webmail_delete_message(
    uid: str,
    folder: str = Query("INBOX", description="Pasta IMAP de origem"),
    _admin: str = Depends(verify_admin_user),
) -> dict[str, str]:
    """Move o e-mail para a lixeira (Trash) no IMAP. Não há exclusão definitiva."""
    try:
        await delete_email_message(uid, folder)
        return {"status": "deleted", "uid": uid, "folder": folder}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Erro ao excluir mensagem UID %s via IMAP: %s", uid, str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Falha ao excluir mensagem: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# Gerenciamento de E-mails Administradores (/admin/admins)
# ---------------------------------------------------------------------------
class AdminUserCreateRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=200)
    nome: Optional[str] = Field(default=None, max_length=120)
    senha: Optional[str] = Field(default=None, min_length=6, max_length=128)


@app.get("/admin/admins", status_code=status.HTTP_200_OK, tags=["Admin E-mails"])
async def listar_admins(
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Lista todos os e-mails administradores autorizados."""
    supabase = get_supabase_client()
    items_by_email: dict[str, dict[str, Any]] = {}

    for fixed_email in sorted(ADMIN_EMAILS):
        items_by_email[fixed_email] = {
            "email": fixed_email,
            "nome": "Administrador Padrão",
            "criado_por": "env",
            "criado_em": None,
            "fixo": True,
        }

    try:
        resp = (
            supabase.table("admins_lunatika")
            .select("id, email, nome, criado_por, criado_em")
            .order("criado_em", desc=False)
            .execute()
        )
        for row in resp.data or []:
            em = (row.get("email") or "").strip().lower()
            if not em:
                continue
            items_by_email[em] = {
                "id": row.get("id"),
                "email": em,
                "nome": row.get("nome") or "Administrador",
                "criado_por": row.get("criado_por"),
                "criado_em": row.get("criado_em"),
                "fixo": em in ADMIN_EMAILS,
            }
    except Exception as exc:
        logger.warning("Não foi possível ler admins_lunatika: %s", str(exc))

    return {"items": list(items_by_email.values())}


@app.post("/admin/admins", status_code=status.HTTP_201_CREATED, tags=["Admin E-mails"])
async def criar_admin(
    payload: AdminUserCreateRequest,
    admin_email: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Autoriza um novo e-mail como administrador e, opcionalmente, cria a conta no Supabase Auth."""
    novo_email = payload.email.strip().lower()
    if "@" not in novo_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe um e-mail válido.",
        )

    supabase = get_supabase_client()
    try:
        supabase.table("admins_lunatika").upsert(
            {
                "email": novo_email,
                "nome": (payload.nome or "").strip() or None,
                "criado_por": admin_email,
            },
            on_conflict="email",
        ).execute()
    except Exception as exc:
        logger.exception("Erro ao salvar admin em admins_lunatika: %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao salvar administrador na tabela admins_lunatika. Verifique se a migration foi executada.",
        ) from exc

    auth_status = "permissao_concedida"
    if payload.senha:
        try:
            supabase.auth.admin.create_user(
                {
                    "email": novo_email,
                    "password": payload.senha,
                    "email_confirm": True,
                }
            )
            auth_status = "usuario_criado_no_auth"
        except Exception as exc:
            logger.warning(
                "Admin salvo, mas create_user no Auth retornou aviso para %s: %s",
                novo_email,
                str(exc),
            )
            auth_status = f"admin_salvo_auth_aviso: {exc}"

    return {
        "status": "ok",
        "email": novo_email,
        "auth_status": auth_status,
    }


@app.delete("/admin/admins/{email}", status_code=status.HTTP_200_OK, tags=["Admin E-mails"])
async def remover_admin(
    email: str,
    admin_email: str = Depends(verify_admin_user),
) -> dict[str, str]:
    """Remove um e-mail da tabela de administradores autorizados."""
    alvo = email.strip().lower()
    if alvo == admin_email.strip().lower():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Você não pode remover o seu próprio e-mail administrador.",
        )
    if alvo in ADMIN_EMAILS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="E-mail administrador padrão não pode ser removido por aqui.",
        )

    supabase = get_supabase_client()
    try:
        supabase.table("admins_lunatika").delete().ilike("email", alvo).execute()
    except Exception as exc:
        logger.exception("Erro ao remover admin %s: %s", alvo, str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao remover administrador.",
        ) from exc

    return {"status": "removed", "email": alvo}


# ---------------------------------------------------------------------------
# Gestão de Pedidos Administrativos (/admin/pedidos)
# ---------------------------------------------------------------------------
class AdminPedidoUpdateRequest(BaseModel):
    status_pedido: Optional[str] = Field(
        default=None,
        pattern="^(aguardando_pagamento|pago|em_producao|enviado|entregue|cancelado)$",
    )
    codigo_rastreio: Optional[str] = None
    link_rastreio: Optional[str] = None
    nfe_status: Optional[str] = Field(
        default=None,
        pattern="^(pendente|emitida|cancelada)$",
    )
    nfe_numero: Optional[str] = None
    nfe_chave_acesso: Optional[str] = None
    nfe_pdf_url: Optional[str] = None
    nfe_xml_url: Optional[str] = None


@app.get("/admin/pedidos", status_code=status.HTTP_200_OK, tags=["Admin Pedidos"])
async def listar_pedidos_admin(
    status_pedido: Optional[str] = None,
    nfe_status: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = 100,
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Lista pedidos de `pedidos_lunatika` com filtros opcionais por status, NF-e e busca."""
    supabase = get_supabase_client()
    safe_limit = max(1, min(limit, 300))

    try:
        query = (
            supabase.table("pedidos_lunatika")
            .select("*")
            .order("criado_em", desc=True)
            .limit(safe_limit)
        )
        if status_pedido and status_pedido != "all":
            query = query.eq("status_pedido", status_pedido)
        if nfe_status and nfe_status != "all":
            query = query.eq("nfe_status", nfe_status)

        resp = query.execute()
        items = resp.data or []
    except Exception as exc:
        logger.exception("Erro ao listar pedidos em pedidos_lunatika: %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao consultar tabela pedidos_lunatika.",
        ) from exc

    if q and q.strip():
        needle = q.strip().lower()
        needle_digits = sanitize_digits(needle)
        filtered = []
        for item in items:
            nome = str(item.get("nome_completo") or "").lower()
            numero = str(item.get("numero_pedido") or "").lower()
            cpf_cnpj = sanitize_digits(str(item.get("cpf_cnpj") or ""))
            email = str(item.get("email") or "").lower()
            if (
                needle in nome
                or needle in numero
                or needle in email
                or (needle_digits and needle_digits in cpf_cnpj)
            ):
                filtered.append(item)
        items = filtered

    return {"items": items}


@app.patch("/admin/pedidos/{pedido_id}", status_code=status.HTTP_200_OK, tags=["Admin Pedidos"])
async def atualizar_pedido_admin(
    pedido_id: str,
    payload: AdminPedidoUpdateRequest,
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    """Atualiza status, rastreio e dados de NF-e de um pedido específico."""
    updates: dict[str, Any] = {}
    for field_name in (
        "status_pedido",
        "codigo_rastreio",
        "link_rastreio",
        "nfe_status",
        "nfe_numero",
        "nfe_chave_acesso",
        "nfe_pdf_url",
        "nfe_xml_url",
    ):
        value = getattr(payload, field_name)
        if value is not None:
            updates[field_name] = value.strip() if isinstance(value, str) else value

    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nenhum campo válido enviado para atualização.",
        )

    supabase = get_supabase_client()
    try:
        resp = (
            supabase.table("pedidos_lunatika")
            .update(updates)
            .eq("id", pedido_id)
            .execute()
        )
        updated = (resp.data or [None])[0]
        if not updated:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Pedido não encontrado.",
            )
        return {"status": "updated", "pedido": updated}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Erro ao atualizar pedido %s: %s", pedido_id, str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao atualizar pedido no Supabase.",
        ) from exc


# ===========================================================================
# API v1 — paginação {data, meta}, filtros/ordenação padronizados e OpenAPI
# As rotas antigas continuam como estão; /v1 reaproveita os mesmos handlers.
# ===========================================================================
class ErroDetalhe(BaseModel):
    field: str
    issue: str


class ErroCorpo(BaseModel):
    code: str
    message: str
    status: int
    request_id: Optional[str] = None
    details: Optional[list[ErroDetalhe]] = None


class ErroResposta(BaseModel):
    detail: str
    error: ErroCorpo


class PaginaMeta(BaseModel):
    total: int
    page: int
    per_page: int
    total_pages: int


class PaginaRegistros(BaseModel):
    data: list[dict[str, Any]]
    meta: PaginaMeta


class CaixaMeta(BaseModel):
    account: str
    imap_host: str
    folder: str
    folders: list[str]
    total_in_folder: int
    limit: int
    has_more: bool
    next_before_uid: Optional[int] = None


class CaixaMensagens(BaseModel):
    data: list[dict[str, Any]]
    meta: CaixaMeta


ERROS_PADRAO: dict[int | str, dict[str, Any]] = {
    401: {"model": ErroResposta, "description": "Token ausente ou inválido"},
    422: {"model": ErroResposta, "description": "Parâmetros inválidos"},
    429: {"model": ErroResposta, "description": "Limite de requisições excedido"},
    500: {"model": ErroResposta, "description": "Erro interno"},
}

STATUS_PEDIDO_VALIDOS = {
    "aguardando_pagamento", "pago", "em_producao", "enviado", "entregue", "cancelado",
}
NFE_STATUS_VALIDOS = {"pendente", "emitida", "cancelada"}


class Paginacao:
    def __init__(self, page: int, per_page: int) -> None:
        self.page = page
        self.per_page = per_page
        self.inicio = (page - 1) * per_page
        self.fim = self.inicio + per_page - 1

    def meta(self, total: int) -> dict[str, int]:
        return {
            "total": total,
            "page": self.page,
            "per_page": self.per_page,
            "total_pages": max(1, -(-total // self.per_page)),
        }


def paginacao(
    page: int = Query(1, ge=1, le=100_000, description="Página (começa em 1)"),
    per_page: int = Query(30, ge=1, le=100, description="Itens por página (máx. 100)"),
) -> Paginacao:
    return Paginacao(page, per_page)


def ordenacao(valor: Optional[str], permitidos: set[str], padrao: str) -> tuple[str, bool]:
    """'-campo' = decrescente, 'campo' = crescente. Retorna (campo, descendente)."""
    texto = (valor or padrao).strip()
    desc = texto.startswith("-")
    campo = texto.lstrip("+-")
    if campo not in permitidos:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Ordenação inválida. Campos aceitos: {', '.join(sorted(permitidos))}.",
        )
    return campo, desc


def exigir_valor(nome: str, valor: Optional[str], validos: set[str]) -> Optional[str]:
    if valor in (None, "", "all"):
        return None
    if valor not in validos:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{nome} inválido. Valores aceitos: {', '.join(sorted(validos))}.",
        )
    return valor


def termo_de_busca(q: Optional[str]) -> str:
    """Remove caracteres que quebrariam a sintaxe do filtro `or` do PostgREST."""
    return re.sub(r'[,()%*"\\]', " ", (q or "").strip())[:80].strip()


v1 = APIRouter(prefix="/v1")


@v1.get(
    "/admin/pedidos",
    response_model=PaginaRegistros,
    operation_id="listarPedidos",
    tags=["Admin Pedidos"],
    summary="Lista pedidos com paginação, filtros e ordenação",
    responses=ERROS_PADRAO,
)
async def v1_listar_pedidos(
    status_pedido: Optional[str] = Query(None, description="Status do pedido"),
    nfe_status: Optional[str] = Query(None, description="Status da NF-e"),
    q: Optional[str] = Query(None, description="Busca em nome, nº do pedido, e-mail e CPF/CNPJ"),
    sort: Optional[str] = Query(None, description="Campo; prefixe com '-' para decrescente. Padrão: -criado_em"),
    pag: Paginacao = Depends(paginacao),
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    status_ok = exigir_valor("status_pedido", status_pedido, STATUS_PEDIDO_VALIDOS)
    nfe_ok = exigir_valor("nfe_status", nfe_status, NFE_STATUS_VALIDOS)
    campo, desc = ordenacao(
        sort, {"criado_em", "valor_total", "status_pedido", "numero_pedido", "nome_completo"}, "-criado_em"
    )
    termo = termo_de_busca(q)
    digitos = sanitize_digits(termo)
    try:
        query = get_supabase_client().table("pedidos_lunatika").select("*", count="exact")
        if status_ok:
            query = query.eq("status_pedido", status_ok)
        if nfe_ok:
            query = query.eq("nfe_status", nfe_ok)
        if termo:
            filtros = [
                f"nome_completo.ilike.*{termo}*",
                f"numero_pedido.ilike.*{termo}*",
                f"email.ilike.*{termo}*",
            ]
            if len(digitos) >= 3:
                filtros.append(f"cpf_cnpj.ilike.*{digitos}*")
            query = query.or_(",".join(filtros))
        resp = query.order(campo, desc=desc).order("id").range(pag.inicio, pag.fim).execute()
    except Exception as exc:
        logger.exception("Erro ao listar pedidos (v1): %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao consultar tabela pedidos_lunatika.",
        ) from exc
    return {"data": resp.data or [], "meta": pag.meta(resp.count or 0)}


def _listar_logs_email(
    tipo: Optional[str], status_envio: Optional[str], q: Optional[str], sort: Optional[str], pag: Paginacao
) -> dict[str, Any]:
    tipo_ok = exigir_valor("tipo", tipo, {"transacional", "marketing"})
    status_ok = exigir_valor("status", status_envio, {"enviado", "erro"})
    campo, desc = ordenacao(sort, {"enviado_em", "status", "tipo", "destinatario"}, "-enviado_em")
    termo = termo_de_busca(q)
    try:
        query = (
            get_supabase_client()
            .table("logs_emails_lunatika")
            .select("id, destinatario, assunto, tipo, status, erro_detalhe, enviado_em", count="exact")
        )
        if tipo_ok:
            query = query.eq("tipo", tipo_ok)
        if status_ok:
            query = query.eq("status", status_ok)
        if termo:
            query = query.or_(f"destinatario.ilike.*{termo}*,assunto.ilike.*{termo}*")
        resp = query.order(campo, desc=desc).order("id").range(pag.inicio, pag.fim).execute()
    except Exception as exc:
        logger.exception("Erro ao listar logs de e-mail (v1): %s", str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao consultar tabela logs_emails_lunatika.",
        ) from exc
    return {"data": resp.data or [], "meta": pag.meta(resp.count or 0)}


@v1.get(
    "/admin/campanhas",
    response_model=PaginaRegistros,
    operation_id="listarEnvios",
    tags=["Admin E-mails"],
    summary="Histórico de e-mails enviados (paginado)",
    responses=ERROS_PADRAO,
)
async def v1_listar_envios(
    tipo: Optional[str] = Query(None, description="transacional | marketing"),
    status_envio: Optional[str] = Query(None, alias="status", description="enviado | erro"),
    q: Optional[str] = Query(None, description="Busca em destinatário e assunto"),
    sort: Optional[str] = Query(None, description="Padrão: -enviado_em"),
    pag: Paginacao = Depends(paginacao),
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    return _listar_logs_email(tipo, status_envio, q, sort, pag)


@v1.get(
    "/admin/mail/enviados",
    response_model=PaginaRegistros,
    operation_id="listarEnviadosWebmail",
    tags=["Webmail"],
    summary="E-mails enviados pelo webmail (paginado)",
    responses=ERROS_PADRAO,
)
async def v1_listar_enviados(
    q: Optional[str] = Query(None),
    sort: Optional[str] = Query(None),
    pag: Paginacao = Depends(paginacao),
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    return _listar_logs_email(None, None, q, sort, pag)


@v1.get(
    "/admin/mail/mensagens",
    response_model=CaixaMensagens,
    operation_id="listarMensagens",
    tags=["Webmail"],
    summary="Mensagens de uma pasta IMAP, com cursor `before_uid`",
    responses=ERROS_PADRAO,
)
async def v1_listar_mensagens(
    folder: str = Query("INBOX", description="Pasta IMAP"),
    limit: int = Query(30, ge=1, le=100),
    before_uid: Optional[int] = Query(None, ge=1, description="Cursor: traz só UIDs menores que este"),
    _admin: str = Depends(verify_admin_user),
) -> dict[str, Any]:
    try:
        resultado = await fetch_inbox_emails(limit=limit, folder=folder, before_uid=before_uid)
    except Exception as exc:
        logger.exception("Erro ao ler pasta IMAP '%s' (v1): %s", folder, str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Falha ao conectar no IMAP: {exc}",
        ) from exc
    meta = dict(resultado["meta"])
    meta["limit"] = limit
    return {"data": resultado["items"], "meta": meta}


# Aliases: mesmos handlers das rotas antigas, agora sob /v1
def _alias(caminho: str, funcao: Any, metodo: str, nome: str, tags: list[str], codigo: int = 200,
           dependencias: Optional[list[Any]] = None) -> None:
    v1.add_api_route(
        caminho,
        funcao,
        methods=[metodo],
        status_code=codigo,
        operation_id=nome,
        tags=tags,
        responses=ERROS_PADRAO,
        dependencies=dependencias,
    )


_alias("/cotacoes-frete", calcular_frete, "POST", "cotarFrete", ["Frete"],
       dependencias=[Depends(rate_limit("frete", 30))])
_alias("/pagamentos", processar_pagamento, "POST", "criarPagamento", ["Pagamentos"], 201,
       [Depends(rate_limit("pagamento", 10))])
_alias("/webhooks/asaas", asaas_webhook, "POST", "receberWebhookAsaas", ["Webhooks"])
_alias("/emails/boas-vindas", enviar_boas_vindas, "POST", "enviarBoasVindas", ["E-mails"],
       dependencias=[Depends(rate_limit("boas-vindas", 5))])
_alias("/admin/admins", listar_admins, "GET", "listarAdmins", ["Admin E-mails"])
_alias("/admin/admins", criar_admin, "POST", "criarAdmin", ["Admin E-mails"], 201)
_alias("/admin/admins/{email}", remover_admin, "DELETE", "removerAdmin", ["Admin E-mails"])
_alias("/admin/pedidos/{pedido_id}", atualizar_pedido_admin, "PATCH", "atualizarPedido", ["Admin Pedidos"])
_alias("/admin/campanhas", disparar_campanha_emails, "POST", "dispararCampanha", ["Admin E-mails"])
_alias("/admin/mail/mensagens", webmail_send, "POST", "enviarMensagem", ["Webmail"])
_alias("/admin/mail/mensagens/{uid}", webmail_get_message, "GET", "lerMensagem", ["Webmail"])
_alias("/admin/mail/mensagens/{uid}", webmail_delete_message, "DELETE", "excluirMensagem", ["Webmail"])


# Rota nova com a pasta no caminho: um backend antigo responde 404 aqui (e não apaga da INBOX por engano)
@v1.delete(
    "/admin/mail/pastas/{folder:path}/mensagens/{uid}",
    operation_id="excluirMensagemDaPasta",
    tags=["Webmail"],
    summary="Move a mensagem de uma pasta para a lixeira",
    responses=ERROS_PADRAO,
)
async def v1_excluir_mensagem_da_pasta(
    folder: str, uid: str, _admin: str = Depends(verify_admin_user)
) -> dict[str, str]:
    return await webmail_delete_message(uid=uid, folder=folder, _admin=_admin)
_alias("/health", health_check, "GET", "verificarSaude", ["Health"])

app.include_router(v1)


# ---------------------------------------------------------------------------
# Documentação OpenAPI protegida: só abre com DOCS_TOKEN (header X-Docs-Token ou ?token=)
# Sem DOCS_TOKEN configurado, /docs e /openapi.json respondem 404.
# ---------------------------------------------------------------------------
DOCS_TOKEN = os.getenv("DOCS_TOKEN", "").strip()


def _autorizar_docs(request: Request) -> str:
    enviado = request.headers.get("x-docs-token") or request.query_params.get("token") or ""
    if not DOCS_TOKEN or not hmac.compare_digest(enviado, DOCS_TOKEN):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    return enviado


@app.get("/openapi.json", include_in_schema=False)
async def openapi_protegido(request: Request) -> JSONResponse:
    _autorizar_docs(request)
    return JSONResponse(app.openapi())


@app.get("/docs", include_in_schema=False)
async def docs_protegido(request: Request):
    token = _autorizar_docs(request)
    return get_swagger_ui_html(
        openapi_url=f"openapi.json?token={quote(token, safe='')}",
        title=f"{app.title} — Docs",
    )
