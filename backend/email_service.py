import asyncio
import email
import imaplib
import logging
import os
import re
from email.header import decode_header
from email.message import EmailMessage
from email.utils import formataddr, parsedate_to_datetime
from typing import Any, Optional

import aiosmtplib
from supabase import Client

logger = logging.getLogger("lunatika.email_service")

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.hostinger.com").strip()
SMTP_PORT = int(os.getenv("SMTP_PORT", "465").strip() or "465")
SMTP_USER = os.getenv("SMTP_USER", "marketing@lunatika.com.br").strip()
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").strip()
SMTP_FROM_NAME = os.getenv("SMTP_FROM_NAME", "Lunátika Store").strip()
IMAP_HOST = os.getenv("IMAP_HOST", "imap.hostinger.com").strip()
IMAP_PORT = int(os.getenv("IMAP_PORT", "993").strip() or "993")


def build_welcome_email_html(nome: str) -> str:
    """Template HTML responsivo de Boas-vindas (Identidade Visual Lunátika)."""
    safe_nome = nome or "Iniciado(a)"
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Seu pacto foi selado — Lunátika Store</title>
</head>
<body style="margin:0;padding:0;background-color:#000000;color:#F5F5DC;font-family:Georgia,'Times New Roman',serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#000000;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#0A0A0A;border:1px solid #D30000;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:32px 28px;text-align:center;border-bottom:2px solid #D30000;background-color:#000000;">
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:4px;text-transform:uppercase;color:#FFD700;">LUNÁTIKA STORE • SANTUÁRIO</p>
              <h1 style="margin:14px 0 0;font-size:26px;font-weight:bold;letter-spacing:2px;color:#F5F5DC;">SEU PACTO FOI SELADO</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#F5F5DC;">
              <p style="margin:0 0 16px;">Olá, <strong style="color:#FFD700;">{safe_nome}</strong>.</p>
              <p style="margin:0 0 16px;">Bem-vindo à <strong>Lunátika Store</strong>. Seu pacto foi selado nas sombras e as portas do nosso santuário agora estão abertas para você.</p>
              <p style="margin:0 0 24px;color:#F5F5DC;">No seu Santuário, você poderá acompanhar cada invocação no Grimório de Pedidos e consultar o rastreio das suas relíquias em tempo real.</p>
              <div style="text-align:center;margin:28px 0;">
                <a href="https://lunatika.com.br" style="display:inline-block;background-color:#FFD700;color:#000000;text-decoration:none;padding:14px 30px;font-size:13px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;border-radius:3px;border:1px solid #D30000;">EXPLORAR A NOITE</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 28px;text-align:center;border-top:1px solid #D30000;background-color:#000000;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#F5F5DC;opacity:0.75;">
              © Lunátika Store — Artefatos forjados sob a luz da lua.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def build_order_confirmation_email_html(
    nome: str,
    transaction_id: str,
    formatted_value: str,
    rastreio: Optional[str],
) -> str:
    """Template HTML responsivo de Confirmação de Pedido + Rastreio SuperFrete."""
    safe_nome = nome or "Cliente"
    rastreio_block = (
        f"""
        <div style="margin:24px 0;padding:18px;background-color:#000000;border:1px solid #D30000;border-radius:4px;text-align:center;">
          <p style="margin:0 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#FFD700;">CÓDIGO DE RASTREIO SUPERFRETE</p>
          <p style="margin:0 0 12px;font-family:monospace;font-size:20px;font-weight:bold;color:#F5F5DC;letter-spacing:2px;">{rastreio}</p>
          <a href="https://app.superfrete.com/#/tracking/{rastreio}" style="display:inline-block;background-color:#FFD700;color:#000000;text-decoration:none;padding:10px 20px;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;border-radius:3px;">RASTREAR ENVIO</a>
        </div>
        """
        if rastreio
        else """
        <div style="margin:24px 0;padding:16px;background-color:#000000;border:1px solid #D30000;border-radius:4px;text-align:center;">
          <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#F5F5DC;">Sua etiqueta está sendo preparada pela nossa forja. Assim que emitida, o código de rastreio aparecerá no seu Grimório de Pedidos.</p>
        </div>
        """
    )

    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Pedido #{transaction_id} confirmado — Lunátika Store</title>
</head>
<body style="margin:0;padding:0;background-color:#000000;color:#F5F5DC;font-family:Georgia,'Times New Roman',serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#000000;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#0A0A0A;border:1px solid #D30000;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:32px 28px;text-align:center;border-bottom:2px solid #D30000;background-color:#000000;">
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:4px;text-transform:uppercase;color:#FFD700;">LUNÁTIKA STORE • CONFIRMAÇÃO</p>
              <h1 style="margin:14px 0 0;font-size:24px;font-weight:bold;letter-spacing:2px;color:#F5F5DC;">PAGAMENTO CONFIRMADO</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#F5F5DC;">
              <p style="margin:0 0 14px;">Olá, <strong style="color:#FFD700;">{safe_nome}</strong>!</p>
              <p style="margin:0 0 18px;">Confirmamos o pagamento da sua invocação na <strong>Lunátika Store</strong>.</p>
              <table role="presentation" width="100%" cellpadding="12" cellspacing="0" style="background-color:#000000;border:1px solid #D30000;margin:16px 0;font-size:13px;">
                <tr>
                  <td style="color:#F5F5DC;opacity:0.8;">Transação</td>
                  <td align="right" style="color:#FFD700;font-family:monospace;font-weight:bold;">#{transaction_id}</td>
                </tr>
                <tr>
                  <td style="color:#F5F5DC;opacity:0.8;border-top:1px solid #2A0A0A;">Valor Pago</td>
                  <td align="right" style="color:#F5F5DC;font-weight:bold;border-top:1px solid #2A0A0A;">R$ {formatted_value}</td>
                </tr>
              </table>
              {rastreio_block}
              <div style="text-align:center;margin-top:24px;">
                <a href="https://lunatika.com.br" style="display:inline-block;background-color:#FFD700;color:#000000;text-decoration:none;padding:14px 28px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;border-radius:3px;border:1px solid #D30000;">ACESSAR O SANTUÁRIO</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 28px;text-align:center;border-top:1px solid #D30000;background-color:#000000;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#F5F5DC;opacity:0.75;">
              © Lunátika Store — Forjado nas sombras.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def build_campaign_email_html(assunto: str, conteudo_html: str) -> str:
    """Envolve o conteúdo da campanha manual no layout padrão da Lunátika Store."""
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{assunto}</title>
</head>
<body style="margin:0;padding:0;background-color:#000000;color:#F5F5DC;font-family:Georgia,'Times New Roman',serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#000000;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#0A0A0A;border:1px solid #D30000;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:28px;text-align:center;border-bottom:2px solid #D30000;background-color:#000000;">
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:4px;text-transform:uppercase;color:#FFD700;">LUNÁTIKA STORE</p>
              <h1 style="margin:12px 0 0;font-size:22px;font-weight:bold;letter-spacing:1.5px;color:#F5F5DC;">{assunto}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#F5F5DC;">
              {conteudo_html}
              <div style="text-align:center;margin-top:28px;">
                <a href="https://lunatika.com.br" style="display:inline-block;background-color:#FFD700;color:#000000;text-decoration:none;padding:13px 26px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;border-radius:3px;border:1px solid #D30000;">VISITAR A LOJA</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 28px;text-align:center;border-top:1px solid #D30000;background-color:#000000;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#F5F5DC;opacity:0.75;">
              © Lunátika Store — Artefatos forjados sob a luz da lua.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def _registrar_log_email(
    supabase: Optional[Client],
    destinatario: str,
    assunto: str,
    tipo: str,
    status_envio: str,
    erro_detalhe: Optional[str] = None,
) -> None:
    """Registra o resultado do disparo na tabela `logs_emails_lunatika`."""
    if supabase is None:
        return
    try:
        supabase.table("logs_emails_lunatika").insert(
            {
                "destinatario": destinatario,
                "assunto": assunto,
                "tipo": tipo,
                "status": status_envio,
                "erro_detalhe": erro_detalhe,
            }
        ).execute()
    except Exception as exc:
        logger.warning(
            "Falha ao registrar log de e-mail no Supabase | to=%s | erro=%s",
            destinatario,
            str(exc),
        )


async def enviar_email_smtp(
    to_email: str,
    subject: str,
    html_body: str,
    tipo: str = "transacional",
    supabase: Optional[Client] = None,
    in_reply_to: Optional[str] = None,
) -> dict[str, Any]:
    """Dispara e-mail assíncrono via SMTP Hostinger (SSL/TLS) e registra log no Supabase."""
    if not SMTP_PASSWORD:
        erro_msg = "SMTP_PASSWORD não configurada no ambiente."
        logger.warning("%s E-mail '%s' para %s não enviado.", erro_msg, subject, to_email)
        _registrar_log_email(supabase, to_email, subject, tipo, "erro", erro_msg)
        return {"status": "erro", "destinatario": to_email, "erro": erro_msg}

    msg = EmailMessage()
    msg["From"] = formataddr((SMTP_FROM_NAME, SMTP_USER))
    msg["To"] = to_email
    msg["Subject"] = subject
    if in_reply_to:
        msg["In-Reply-To"] = in_reply_to
        msg["References"] = in_reply_to
    msg.set_content("Visualize este e-mail em um cliente compatível com HTML.")
    msg.add_alternative(html_body, subtype="html")

    use_tls = SMTP_PORT == 465

    try:
        await aiosmtplib.send(
            msg,
            hostname=SMTP_HOST,
            port=SMTP_PORT,
            username=SMTP_USER,
            password=SMTP_PASSWORD,
            use_tls=use_tls,
            start_tls=not use_tls,
            timeout=20,
        )
        logger.info("E-mail enviado via SMTP | to=%s | subject=%s", to_email, subject)
        _registrar_log_email(supabase, to_email, subject, tipo, "enviado", None)
        return {"status": "enviado", "destinatario": to_email}
    except Exception as exc:
        erro_msg = str(exc)
        logger.exception(
            "Erro ao enviar e-mail via SMTP | to=%s | subject=%s | erro=%s",
            to_email,
            subject,
            erro_msg,
        )
        _registrar_log_email(supabase, to_email, subject, tipo, "erro", erro_msg)
        return {"status": "erro", "destinatario": to_email, "erro": erro_msg}


async def send_campaign_emails(
    destinatarios: list[str],
    assunto: str,
    conteudo_html: str,
    supabase: Optional[Client] = None,
    delay_seconds: float = 0.5,
) -> dict[str, Any]:
    """Dispara campanha em lote com pequeno delay para respeitar limites da Hostinger."""
    html_final = build_campaign_email_html(assunto=assunto, conteudo_html=conteudo_html)
    enviados = 0
    erros = 0
    detalhes: list[dict[str, Any]] = []

    for idx, email in enumerate(destinatarios):
        resultado = await enviar_email_smtp(
            to_email=email,
            subject=assunto,
            html_body=html_final,
            tipo="marketing",
            supabase=supabase,
        )
        if resultado["status"] == "enviado":
            enviados += 1
        else:
            erros += 1
        detalhes.append(resultado)

        if idx < len(destinatarios) - 1 and delay_seconds > 0:
            await asyncio.sleep(delay_seconds)

    return {
        "total": len(destinatarios),
        "enviados": enviados,
        "erros": erros,
        "detalhes": detalhes,
    }


# ---------------------------------------------------------------------------
# Leitura e Gerenciamento via IMAP (Hostinger)
# ---------------------------------------------------------------------------
def _decode_mime_words(raw_value: Optional[str]) -> str:
    if not raw_value:
        return ""
    decoded_parts: list[str] = []
    for part, charset in decode_header(raw_value):
        if isinstance(part, bytes):
            enc = charset or "utf-8"
            try:
                decoded_parts.append(part.decode(enc, errors="replace"))
            except LookupError:
                decoded_parts.append(part.decode("utf-8", errors="replace"))
        else:
            decoded_parts.append(str(part))
    return "".join(decoded_parts).strip()


def _extract_bodies(msg: email.message.Message) -> tuple[str, str]:
    """Extrai (texto_plano, html) de um objeto email.message.Message."""
    plain_parts: list[str] = []
    html_parts: list[str] = []

    if msg.is_multipart():
        for part in msg.walk():
            content_disposition = str(part.get("Content-Disposition") or "")
            if "attachment" in content_disposition.lower():
                continue
            ctype = part.get_content_type()
            payload = part.get_payload(decode=True)
            if payload is None:
                continue
            charset = part.get_content_charset() or "utf-8"
            try:
                text = payload.decode(charset, errors="replace")
            except LookupError:
                text = payload.decode("utf-8", errors="replace")

            if ctype == "text/plain":
                plain_parts.append(text)
            elif ctype == "text/html":
                html_parts.append(text)
    else:
        payload = msg.get_payload(decode=True)
        if payload is not None:
            charset = msg.get_content_charset() or "utf-8"
            try:
                text = payload.decode(charset, errors="replace")
            except LookupError:
                text = payload.decode("utf-8", errors="replace")
            if msg.get_content_type() == "text/html":
                html_parts.append(text)
            else:
                plain_parts.append(text)

    return "\n".join(plain_parts).strip(), "\n".join(html_parts).strip()


def _connect_imap() -> imaplib.IMAP4_SSL:
    if not SMTP_PASSWORD:
        raise RuntimeError("SMTP_PASSWORD não configurada para autenticação IMAP.")
    client = imaplib.IMAP4_SSL(IMAP_HOST, IMAP_PORT)
    client.login(SMTP_USER, SMTP_PASSWORD)
    return client


def _parse_imap_folders(raw_list: list[Any]) -> list[str]:
    folders: list[str] = []
    for item in raw_list or []:
        if not isinstance(item, bytes):
            continue
        decoded = item.decode("utf-8", errors="ignore")
        # Exemplo Dovecot/Hostinger: (\HasNoChildren) "." "INBOX" ou (\Sent) "." INBOX.Sent
        match = re.search(r'"([^"]+)"\s*$', decoded)
        if match:
            name = match.group(1)
        else:
            parts = decoded.split()
            name = parts[-1].strip('"') if parts else ""
        if name and name not in folders:
            folders.append(name)
    return folders


def _fetch_inbox_sync(
    limit: int, folder: str = "INBOX", before_uid: Optional[int] = None
) -> dict[str, Any]:
    client = _connect_imap()
    try:
        folders: list[str] = []
        try:
            st_list, list_data = client.list()
            if st_list == "OK" and list_data:
                folders = _parse_imap_folders(list_data)
        except Exception:
            pass

        target_folder = (folder or "INBOX").strip()
        # Quota nomes com espaço ou ponto se necessário
        select_arg = f'"{target_folder}"' if (" " in target_folder and not target_folder.startswith('"')) else target_folder
        status_sel, sel_data = client.select(select_arg, readonly=True)
        if status_sel != "OK":
            raise RuntimeError(f"Não foi possível abrir a pasta IMAP '{target_folder}'.")

        total_exists = 0
        if sel_data and sel_data[0]:
            try:
                total_exists = int(sel_data[0].decode("utf-8", errors="ignore").strip())
            except Exception:
                total_exists = 0

        status_search, data = client.uid("search", None, "ALL")
        if status_search != "OK" or not data or not data[0]:
            return {
                "items": [],
                "meta": {
                    "account": SMTP_USER,
                    "imap_host": IMAP_HOST,
                    "folder": target_folder,
                    "total_in_folder": total_exists,
                    "folders": folders,
                    "has_more": False,
                    "next_before_uid": None,
                },
            }

        raw_uids = [u for u in data[0].split() if u.isdigit()]
        sorted_uids = sorted(raw_uids, key=lambda u: int(u))
        total_in_folder = len(sorted_uids)
        if before_uid is not None:  # paginação por cursor: só UIDs anteriores ao cursor
            sorted_uids = [u for u in sorted_uids if int(u) < before_uid]
        janela = sorted_uids[-limit:]
        has_more = len(sorted_uids) > len(janela)
        next_before_uid = int(janela[0]) if (has_more and janela) else None
        recent_uids = list(reversed(janela))
        items: list[dict[str, Any]] = []

        for uid_bytes in recent_uids:
            uid_str = uid_bytes.decode("utf-8", errors="ignore")
            # RFC 3501 simples e 100% compatível com Dovecot/Hostinger: pega FLAGS + HEADER completo
            status_fetch, msg_data = client.uid("fetch", uid_bytes, "(FLAGS BODY.PEEK[HEADER])")
            if status_fetch != "OK" or not msg_data:
                continue

            flags_line = ""
            header_bytes = b""
            for entry in msg_data:
                if isinstance(entry, tuple):
                    flags_line += " " + entry[0].decode("utf-8", errors="ignore")
                    if isinstance(entry[1], bytes) and len(entry[1]) > len(header_bytes):
                        header_bytes = entry[1]
                elif isinstance(entry, bytes):
                    flags_line += " " + entry.decode("utf-8", errors="ignore")

            if not header_bytes:
                continue

            msg = email.message_from_bytes(header_bytes)
            raw_date = _decode_mime_words(msg.get("Date"))
            sort_ts = 0.0
            formatted_date = raw_date
            if raw_date:
                try:
                    dt = parsedate_to_datetime(raw_date)
                    sort_ts = dt.timestamp()
                    formatted_date = dt.strftime("%d/%m/%Y %H:%M")
                except Exception:
                    pass

            # Resumo opcional rápido (não descarta mensagem se falhar)
            resumo = ""
            try:
                st_txt, txt_data = client.uid("fetch", uid_bytes, "(BODY.PEEK[TEXT]<0.500>)")
                if st_txt == "OK" and txt_data:
                    for entry in txt_data:
                        if isinstance(entry, tuple) and isinstance(entry[1], bytes):
                            raw_preview = entry[1].decode("utf-8", errors="replace")
                            preview_clean = re.sub(r"<[^>]+>", " ", raw_preview)
                            resumo = " ".join(preview_clean.split())[:140]
                            break
            except Exception:
                pass

            items.append(
                {
                    "uid": uid_str,
                    "remetente": _decode_mime_words(msg.get("From")),
                    "assunto": _decode_mime_words(msg.get("Subject")) or "(Sem assunto)",
                    "data": formatted_date,
                    "lido": "\\Seen" in flags_line,
                    "resumo": resumo,
                    "_sort_ts": sort_ts,
                }
            )

        items.sort(key=lambda item: (item["_sort_ts"], int(item["uid"])), reverse=True)
        for item in items:
            item.pop("_sort_ts", None)

        return {
            "items": items,
            "meta": {
                "account": SMTP_USER,
                "imap_host": IMAP_HOST,
                "folder": target_folder,
                "total_in_folder": total_in_folder,
                "folders": folders,
                "has_more": has_more,
                "next_before_uid": next_before_uid,
            },
        }
    finally:
        try:
            client.logout()
        except Exception:
            pass


async def fetch_inbox_emails(
    limit: int = 30, folder: str = "INBOX", before_uid: Optional[int] = None
) -> dict[str, Any]:
    safe_limit = max(1, min(limit, 100))
    return await asyncio.to_thread(_fetch_inbox_sync, safe_limit, folder, before_uid)


def _fetch_message_sync(uid: str, folder: str = "INBOX") -> dict[str, Any]:
    client = _connect_imap()
    try:
        target_folder = (folder or "INBOX").strip()
        select_arg = f'"{target_folder}"' if (" " in target_folder and not target_folder.startswith('"')) else target_folder
        client.select(select_arg, readonly=False)
        status_fetch, msg_data = client.uid("fetch", uid.encode("utf-8"), "(RFC822)")
        if status_fetch != "OK" or not msg_data or not isinstance(msg_data[0], tuple):
            raise ValueError(f"E-mail UID {uid} não encontrado.")

        raw_email = msg_data[0][1]
        msg = email.message_from_bytes(raw_email)
        plain, html = _extract_bodies(msg)

        # Marca como lido
        client.uid("store", uid.encode("utf-8"), "+FLAGS", "(\\Seen)")

        return {
            "uid": uid,
            "remetente": _decode_mime_words(msg.get("From")),
            "assunto": _decode_mime_words(msg.get("Subject")) or "(Sem assunto)",
            "data": _decode_mime_words(msg.get("Date")),
            "message_id": _decode_mime_words(msg.get("Message-ID")),
            "texto": plain,
            "html": html,
        }
    finally:
        try:
            client.logout()
        except Exception:
            pass


async def fetch_email_message(uid: str, folder: str = "INBOX") -> dict[str, Any]:
    return await asyncio.to_thread(_fetch_message_sync, uid, folder)


def _quote_folder(name: str) -> str:
    return f'"{name}"' if (" " in name and not name.startswith('"')) else name


def _is_trash_folder(name: str) -> bool:
    return bool(re.search(r"(trash|lixeira)", name, re.IGNORECASE))


def _delete_message_sync(uid: str, folder: str = "INBOX") -> None:
    """Move o e-mail para a lixeira. Nunca apaga definitivamente: sem lixeira ou dentro dela, recusa."""
    origem = (folder or "INBOX").strip()
    if _is_trash_folder(origem):
        raise ValueError("Este e-mail já está na lixeira; a exclusão definitiva não é permitida.")
    client = _connect_imap()
    try:
        lixeiras: list[str] = []
        try:
            st_list, list_data = client.list()
            if st_list == "OK" and list_data:
                lixeiras = [f for f in _parse_imap_folders(list_data) if _is_trash_folder(f)]
        except Exception:
            pass
        candidatas = lixeiras or ["Trash", "INBOX.Trash"]

        status_sel, _ = client.select(_quote_folder(origem), readonly=False)
        if status_sel != "OK":
            raise RuntimeError(f"Não foi possível abrir a pasta IMAP '{origem}'.")
        uid_bytes = uid.encode("utf-8")
        copiado = False
        for destino in candidatas:
            res, _ = client.uid("copy", uid_bytes, _quote_folder(destino))
            if res == "OK":
                copiado = True
                break
        if not copiado:
            raise RuntimeError("Não foi possível copiar o e-mail para a lixeira; nada foi apagado.")

        client.uid("store", uid_bytes, "+FLAGS", "(\\Deleted)")
        # UID EXPUNGE remove só esta mensagem (UIDPLUS); sem suporte, cai no EXPUNGE comum
        res_exp, _ = client.uid("expunge", uid_bytes)
        if res_exp != "OK":
            client.expunge()
    finally:
        try:
            client.logout()
        except Exception:
            pass


async def delete_email_message(uid: str, folder: str = "INBOX") -> None:
    await asyncio.to_thread(_delete_message_sync, uid, folder)
