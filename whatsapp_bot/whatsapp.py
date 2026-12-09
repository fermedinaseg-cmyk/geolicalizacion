"""Cliente mínimo de la WhatsApp Cloud API."""
import hashlib
import hmac
import os

import requests

GRAPH = "https://graph.facebook.com/v21.0"


def _post(payload):
    r = requests.post(
        f"{GRAPH}/{os.environ['WHATSAPP_PHONE_ID']}/messages",
        headers={"Authorization": f"Bearer {os.environ['WHATSAPP_TOKEN']}"},
        json={"messaging_product": "whatsapp", **payload},
        timeout=20,
    )
    r.raise_for_status()


def enviar_texto(tel, texto):
    _post({"to": tel, "type": "text", "text": {"body": texto, "preview_url": True}})


def enviar_documento(tel, url, nombre_archivo, caption=""):
    _post({"to": tel, "type": "document",
           "document": {"link": url, "filename": nombre_archivo, "caption": caption}})


def marcar_leido(wamid):
    try:
        _post({"status": "read", "message_id": wamid})
    except requests.RequestException:
        pass


def firma_valida(cuerpo: bytes, cabecera: str) -> bool:
    """Valida X-Hub-Signature-256 con el App Secret de Meta."""
    secreto = os.getenv("WHATSAPP_APP_SECRET", "")
    if not secreto:
        return False
    esperada = "sha256=" + hmac.new(secreto.encode(), cuerpo, hashlib.sha256).hexdigest()
    return hmac.compare_digest(esperada, cabecera or "")


def enviar_imagen(tel, png_bytes, caption=""):
    """Sube el PNG a Meta y lo envía como imagen."""
    r = requests.post(
        f"{GRAPH}/{os.environ['WHATSAPP_PHONE_ID']}/media",
        headers={"Authorization": f"Bearer {os.environ['WHATSAPP_TOKEN']}"},
        data={"messaging_product": "whatsapp", "type": "image/png"},
        files={"file": ("qr.png", png_bytes, "image/png")}, timeout=30)
    r.raise_for_status()
    _post({"to": tel, "type": "image", "image": {"id": r.json()["id"], "caption": caption}})


def avisar_dueno(texto):
    dueno = os.getenv("OWNER_PHONE")
    if dueno:
        try:
            enviar_texto(dueno, texto)
        except Exception:
            pass
