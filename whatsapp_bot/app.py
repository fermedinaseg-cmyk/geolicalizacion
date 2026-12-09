"""Servidor Flask: webhook de WhatsApp + confirmación de pago."""
import hmac
import logging
import os

from dotenv import load_dotenv
from flask import Flask, abort, request

load_dotenv()

import agente  # noqa: E402
import db  # noqa: E402
import whatsapp  # noqa: E402

app = Flask(__name__)
log = logging.getLogger("bot")


def avisar_dueno(texto):
    dueno = os.getenv("OWNER_PHONE")
    if dueno:
        try:
            whatsapp.enviar_texto(dueno, texto)
        except Exception:
            log.exception("No se pudo avisar al dueño")


@app.get("/webhook")
def verificar():
    ok = (request.args.get("hub.mode") == "subscribe"
          and request.args.get("hub.verify_token") == os.getenv("WHATSAPP_VERIFY_TOKEN"))
    return (request.args.get("hub.challenge", ""), 200) if ok else abort(403)


@app.post("/webhook")
def recibir():
    if not whatsapp.firma_valida(request.get_data(), request.headers.get("X-Hub-Signature-256")):
        abort(403)
    for entrada in request.json.get("entry", []):
        for cambio in entrada.get("changes", []):
            for msg in cambio.get("value", {}).get("messages", []):
                try:
                    procesar(msg)
                except Exception:
                    log.exception("Error procesando mensaje")
    return "ok", 200  # siempre 200 para que Meta no reintente en bucle


def procesar(msg):
    tel, wamid = msg["from"], msg["id"]
    if db.ya_procesado(wamid):
        return
    if tel == os.getenv("OWNER_PHONE") and msg.get("type") == "text":
        comando = msg["text"]["body"].strip().split()
        if len(comando) == 2 and comando[0].lower() == "/reanudar":
            db.reanudar(comando[1])
            whatsapp.enviar_texto(tel, f"Bot reactivado para {comando[1]}")
            return
    if db.esta_pausado(tel):
        return  # atiende el humano
    whatsapp.marcar_leido(wamid)
    if msg.get("type") != "text":
        whatsapp.enviar_texto(tel, "Por ahora solo puedo leer mensajes de texto 🙂 ¿Qué ebook te interesa?")
        return
    texto = agente.responder(tel, msg["text"]["body"], whatsapp.enviar_texto, avisar_dueno)
    if texto:
        whatsapp.enviar_texto(tel, texto)


@app.post("/webhook/pago")
def pago_confirmado():
    """Tu pasarela (o tú) llama aquí al confirmarse un pago.

    Cabecera X-Secret: PAYMENT_WEBHOOK_SECRET. JSON: {"telefono": "57300...", "producto_id": "ebook-finanzas"}
    """
    secreto = os.getenv("PAYMENT_WEBHOOK_SECRET", "")
    if not secreto or not hmac.compare_digest(request.headers.get("X-Secret", ""), secreto):
        abort(403)
    datos = request.get_json(force=True)
    producto = agente.PRODUCTOS.get(datos.get("producto_id"))
    tel = datos.get("telefono")
    if not producto or not tel:
        abort(400)
    nombre = producto["nombre"].replace(" ", "_") + ".pdf"
    whatsapp.enviar_texto(tel, f"¡Pago confirmado, gracias! 🎉 Aquí está tu ebook *{producto['nombre']}*:")
    whatsapp.enviar_documento(tel, producto["archivo_url"], nombre)
    db.registrar_venta(tel, producto["id"], "pagado")
    avisar_dueno(f"💰 Venta cerrada: {producto['nombre']} → {tel}")
    return {"ok": True}


if __name__ == "__main__":
    app.run(port=int(os.getenv("PORT", 5000)))
