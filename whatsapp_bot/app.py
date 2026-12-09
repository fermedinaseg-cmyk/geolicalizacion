"""Servidor Flask: webhook de WhatsApp + confirmación de pago."""
import hmac
import logging
import os
import threading
import time

from dotenv import load_dotenv
from flask import Flask, abort, request

load_dotenv()

import agente  # noqa: E402
import db  # noqa: E402
import pagos  # noqa: E402
import whatsapp  # noqa: E402

app = Flask(__name__)
log = logging.getLogger("bot")


avisar_dueno = whatsapp.avisar_dueno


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


def _autorizado():
    secreto = os.getenv("PAYMENT_WEBHOOK_SECRET", "")
    return bool(secreto) and hmac.compare_digest(request.headers.get("X-Secret", ""), secreto)


@app.post("/webhook/banco")
def aviso_banco():
    """Aviso (opcional) del banco: JSON {"referencia": "..."}.

    No se confía en el cuerpo: se vuelve a preguntar el estado a la API del banco.
    """
    if not _autorizado():
        abort(403)
    ref = (request.get_json(force=True) or {}).get("referencia", "")
    return {"estado": pagos.verificar_pago(ref, agente.PRODUCTOS)}


@app.post("/webhook/pago")
def pago_manual():
    """Respaldo: confirmar a mano un pago. JSON {"telefono": "...", "producto_id": "..."}."""
    if not _autorizado():
        abort(403)
    datos = request.get_json(force=True)
    producto = agente.PRODUCTOS.get(datos.get("producto_id"))
    if not producto or not datos.get("telefono"):
        abort(400)
    pagos.entregar(datos["telefono"], producto)
    return {"ok": True}


def _bucle_verificador(cada):
    while True:
        time.sleep(cada)
        pagos.verificar_pendientes(agente.PRODUCTOS)


if os.getenv("VERIFICAR_CADA_SEG"):  # corre con UN solo worker de gunicorn
    threading.Thread(target=_bucle_verificador, args=(int(os.environ["VERIFICAR_CADA_SEG"]),),
                     daemon=True).start()


if __name__ == "__main__":
    app.run(port=int(os.getenv("PORT", 5000)))
