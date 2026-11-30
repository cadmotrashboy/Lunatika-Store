import logging
import os
import re
import sys
from typing import Any, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, status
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

SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "").strip()
EVOLUTION_API_URL = os.getenv("EVOLUTION_API_URL", "").strip().rstrip("/")
EVOLUTION_API_KEY = os.getenv("EVOLUTION_API_KEY", "").strip()
EVOLUTION_INSTANCE_NAME = os.getenv("EVOLUTION_INSTANCE_NAME", "").strip()


def get_supabase_client() -> Client:
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise RuntimeError(
            "Variáveis SUPABASE_URL e SUPABASE_KEY são obrigatórias."
        )
    return create_client(SUPABASE_URL, SUPABASE_KEY)


# ---------------------------------------------------------------------------
# Schemas Pydantic para o Webhook do Asaas
# ---------------------------------------------------------------------------
class AsaasPayment(BaseModel):
    id: str = Field(..., description="ID da transação no Asaas")
    customerName: Optional[str] = Field(None, description="Nome do cliente")
    externalReference: Optional[str] = Field(
        None, description="Telefone de contato (WhatsApp)"
    )
    value: float = Field(..., description="Valor pago")
    status: Optional[str] = Field("RECEIVED", description="Status do pagamento")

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
def sanitize_phone(raw_phone: str) -> str:
    """Remove caracteres não numéricos do telefone para envio na Evolution API."""
    return re.sub(r"\D", "", raw_phone or "")


def format_brl_value(value: float) -> str:
    """Formata float para padrão monetário brasileiro (ex: 169,90)."""
    return f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


# ---------------------------------------------------------------------------
# Aplicação FastAPI
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Lunátika Store — Microsserviço de Pós-Venda",
    description=(
        "Automação de pós-venda: Webhook Asaas (PIX) -> Supabase -> Evolution API v2.x"
    ),
    version="1.0.0",
)


@app.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    """Endpoint leve para healthcheck de VPS/Docker."""
    return {"status": "ok", "service": "lunatika-post-sales"}


@app.post("/webhook/asaas", status_code=status.HTTP_200_OK, tags=["Webhooks"])
async def asaas_webhook(
    payload: AsaasWebhookPayload, request: Request
) -> dict[str, Any]:
    """
    Recebe eventos assíncronos do Asaas e executa o fluxo estrito de pós-venda:
    1. Validação do evento (`PAYMENT_RECEIVED`)
    2. Extração dos dados (`customerName`, `externalReference`, `value`)
    3. Persistência no Supabase (`vendas_lunatika`)
    4. Disparo de mensagem via Evolution API v2.x
    """
    logger.info(
        "Webhook Asaas recebido | event=%s | client_ip=%s",
        payload.event,
        request.client.host if request.client else "unknown",
    )

    # 1. Validação do Evento
    if payload.event != "PAYMENT_RECEIVED":
        logger.info(
            "Evento '%s' ignorado (aguardando apenas PAYMENT_RECEIVED).",
            payload.event,
        )
        return {
            "status": "ignored",
            "reason": f"Evento '{payload.event}' não processado.",
        }

    # 2. Extração de Dados
    if not payload.payment:
        logger.error("Payload PAYMENT_RECEIVED recebido sem objeto 'payment'.")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Objeto 'payment' ausente no payload.",
        )

    payment = payload.payment
    transaction_id = payment.id
    customer_name = (payment.customerName or "Cliente Lunátika").strip()
    phone_number = sanitize_phone(payment.externalReference or "")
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

    logger.info(
        "Dados extraídos | transaction_id=%s | cliente=%s | telefone=%s | valor=%.2f",
        transaction_id,
        customer_name,
        phone_number,
        paid_value,
    )

    # 3. Persistência no Supabase (tabela: vendas_lunatika)
    venda_record = {
        "transaction_id": transaction_id,
        "customer_name": customer_name,
        "phone": phone_number,
        "value": paid_value,
        "status": payment_status,
    }

    try:
        supabase = get_supabase_client()
        db_response = (
            supabase.table("vendas_lunatika").insert(venda_record).execute()
        )
        logger.info(
            "Venda persistida no Supabase com sucesso | transaction_id=%s | data=%s",
            transaction_id,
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

    # 4. Disparo de Mensagem via Evolution API v2.x
    if not (EVOLUTION_API_URL and EVOLUTION_API_KEY and EVOLUTION_INSTANCE_NAME):
        logger.error(
            "Variáveis da Evolution API não configuradas corretamente."
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna: configuração da Evolution API incompleta.",
        )

    formatted_value = format_brl_value(paid_value)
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
            "Mensagem WhatsApp enviada via Evolution API | transaction_id=%s | number=%s | status=%s",
            transaction_id,
            phone_number,
            evo_response.status_code,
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
    except httpx.RequestError as exc:
        logger.exception(
            "Erro de conexão com a Evolution API | url=%s | transaction_id=%s | erro=%s",
            evolution_endpoint,
            transaction_id,
            str(exc),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna de conexão com a Evolution API.",
        ) from exc
    except Exception as exc:
        logger.exception(
            "Erro inesperado ao acionar Evolution API | transaction_id=%s | erro=%s",
            transaction_id,
            str(exc),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna inesperada ao notificar cliente.",
        ) from exc

    return {
        "status": "processed",
        "transaction_id": transaction_id,
        "customer_name": customer_name,
        "phone": phone_number,
        "value": paid_value,
    }
