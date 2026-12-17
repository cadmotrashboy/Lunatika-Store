"""Mensagens de pós-compra via WhatsApp (Evolution API v2) e aviso automático de rastreio.

A copy fica toda aqui: para mudar um texto, edite as funções `msg_*`.
"""
import asyncio
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Optional

import httpx

logger = logging.getLogger("lunatika-backend")


def link_rastreio(codigo: str) -> str:
    return f"https://app.superfrete.com/#/tracking/{codigo}"


def primeiro_nome(nome: Optional[str]) -> str:
    partes = (nome or "").split()
    return partes[0].capitalize() if partes else "alma noturna"


def numero_whatsapp(telefone: str) -> str:
    """Garante o DDI 55: o checkout salva só DDD + número (10 ou 11 dígitos)."""
    digitos = re.sub(r"\D", "", telefone or "").lstrip("0")
    return f"55{digitos}" if len(digitos) in (10, 11) else digitos


def msg_pagamento_confirmado(nome: str, valor: str, rastreio: Optional[str]) -> str:
    topo = (
        f"🦇 *Seu pacto foi selado, {primeiro_nome(nome)}.*\n\n"
        f"Recebemos o seu pagamento de *R$ {valor}*. "
        "De todas as almas que vagam por aí, foi a sua que escolheu essas relíquias.\n\n"
    )
    if rastreio:
        meio = (
            "O portal de entrega já está aberto:\n"
            f"📦 Código: *{rastreio}*\n"
            f"🔮 Acompanhe: {link_rastreio(rastreio)}\n\n"
        )
    else:
        meio = (
            "Agora elas entram no ritual de preparação. "
            "Assim que o código de rastreio surgir das sombras, ele chega aqui, neste mesmo WhatsApp.\n\n"
        )
    return topo + meio + "Qualquer coisa, é só responder esta mensagem.\n— *Lunátika* 🌑"


def msg_rastreio_disponivel(nome: str, numero_pedido: str, rastreio: str) -> str:
    return (
        f"🌘 *{primeiro_nome(nome)}, suas relíquias ganharam um caminho.*\n\n"
        f"O rastreio do pedido *{numero_pedido}* acabou de surgir das sombras:\n"
        f"📦 Código: *{rastreio}*\n"
        f"🔮 Acompanhe: {link_rastreio(rastreio)}\n\n"
        "A transportadora pode levar até 1 dia útil para mostrar a primeira movimentação. "
        "Se o portal parecer vazio, não é maldição.\n\n"
        "— *Lunátika* 🦇"
    )


async def enviar_whatsapp(telefone: str, texto: str) -> None:
    """Envia texto pela Evolution API. Levanta exceção se faltar configuração ou o envio falhar."""
    url = os.getenv("EVOLUTION_API_URL", "").strip().rstrip("/")
    chave = os.getenv("EVOLUTION_API_KEY", "").strip()
    instancia = os.getenv("EVOLUTION_INSTANCE_NAME", "").strip()
    if not (url and chave and instancia):
        raise RuntimeError("configuração da Evolution API incompleta")
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{url}/message/sendText/{instancia}",
            json={"number": numero_whatsapp(telefone), "text": texto},
            headers={"apikey": chave, "Content-Type": "application/json"},
        )
        resp.raise_for_status()


async def avisar_rastreios_pendentes(
    supabase: Any, base_url: str, headers: dict[str, str]
) -> int:
    """Procura pedidos pagos com etiqueta e sem rastreio; quando o código existir, avisa o cliente.

    `codigo_rastreio` vazio = cliente ainda não avisado. Retorna quantos avisos foram enviados.
    """
    agora = datetime.now(timezone.utc)
    pedidos = (
        supabase.table("pedidos_lunatika")
        .select("id,numero_pedido,nome_completo,telefone,superfrete_order_id")
        .in_("status_pedido", ["pago", "em_producao", "enviado"])
        .not_.is_("superfrete_order_id", "null")
        .is_("codigo_rastreio", "null")
        # margem para não disputar com um webhook do Asaas ainda em andamento
        .lt("atualizado_em", (agora - timedelta(minutes=10)).isoformat())
        .gt("criado_em", (agora - timedelta(days=60)).isoformat())
        .limit(50)
        .execute()
    ).data or []

    enviados = 0
    for pedido in pedidos:
        numero = pedido.get("numero_pedido")
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(
                    f"{base_url}/api/v0/order/info/{pedido['superfrete_order_id']}",
                    headers=headers,
                )
                resp.raise_for_status()
                info = resp.json()
        except Exception as exc:
            logger.warning("Rastreio: falha ao consultar o pedido %s na SuperFrete: %s", numero, exc)
            continue

        codigo = info.get("tracking")
        if not codigo or info.get("status") in ("cancelled", "canceled"):
            continue

        # Reserva o pedido antes de enviar (só atualiza se ninguém preencheu nesse meio-tempo).
        reservado = (
            supabase.table("pedidos_lunatika")
            .update({"codigo_rastreio": codigo, "link_rastreio": link_rastreio(codigo)})
            .eq("id", pedido["id"])
            .is_("codigo_rastreio", "null")
            .execute()
        ).data
        if not reservado:
            continue

        try:
            await enviar_whatsapp(
                pedido["telefone"],
                msg_rastreio_disponivel(pedido.get("nome_completo") or "", numero, codigo),
            )
            enviados += 1
            logger.info("Rastreio enviado por WhatsApp | pedido=%s", numero)
        except Exception as exc:
            logger.error("[INTERVENÇÃO MANUAL - WHATSAPP] Rastreio não enviado | pedido=%s | %s", numero, exc)
            # Devolve para a fila: tenta de novo no próximo ciclo.
            supabase.table("pedidos_lunatika").update(
                {"codigo_rastreio": None, "link_rastreio": None}
            ).eq("id", pedido["id"]).eq("codigo_rastreio", codigo).execute()
    return enviados


async def loop_rastreios(
    obter_supabase: Callable[[], Any],
    base_url: str,
    obter_headers: Callable[[], dict[str, str]],
) -> None:
    intervalo = max(5, int(os.getenv("RASTREIO_INTERVALO_MIN", "30")))
    logger.info("Aviso automático de rastreio ligado | intervalo=%s min", intervalo)
    while True:
        try:
            await avisar_rastreios_pendentes(obter_supabase(), base_url, obter_headers())
        except Exception as exc:
            logger.exception("Rastreio: ciclo falhou: %s", exc)
        await asyncio.sleep(intervalo * 60)
