"""Conector con la API de QR del Banco Económico.

!! AJUSTAR a la documentación real del banco !!
Aquí está TODO lo específico del banco: URL, autenticación, campos de la petición
y de la respuesta. El resto del bot solo usa generar_qr() y consultar_estado().
"""
import base64
import os

import requests

PAGADO = {"PAGADO", "PAID", "COMPLETADO", "CONFIRMADO", "APROBADO"}
EXPIRADO = {"EXPIRADO", "VENCIDO", "EXPIRED", "CANCELADO", "ANULADO"}


def configurado():
    return bool(os.getenv("BANCO_API_URL"))


def _headers():
    return {os.getenv("BANCO_AUTH_HEADER", "Authorization"):
            os.getenv("BANCO_AUTH_PREFIX", "Bearer ") + os.environ["BANCO_API_KEY"]}


def _url(ruta):
    return os.environ["BANCO_API_URL"].rstrip("/") + "/" + ruta.lstrip("/")


def generar_qr(referencia, monto, moneda, glosa):
    """Crea un QR de cobro por monto exacto y devuelve la imagen PNG (bytes)."""
    r = requests.post(
        _url(os.getenv("BANCO_RUTA_GENERAR", "/qr/generar")),
        headers=_headers(), timeout=20,
        json={"referencia": referencia, "monto": monto, "moneda": moneda, "glosa": glosa,
              "vigencia_minutos": int(os.getenv("QR_VIGENCIA_MIN", 30))})
    r.raise_for_status()
    datos = r.json()
    # Respuesta supuesta: {"qr": "<PNG en base64>"}  o  {"qr_url": "https://..."}
    if datos.get("qr"):
        b64 = datos["qr"].split(",")[-1]
        return base64.b64decode(b64)
    if datos.get("qr_url"):
        return requests.get(datos["qr_url"], timeout=20).content
    raise RuntimeError(f"Respuesta del banco sin QR: {list(datos)}")


def consultar_estado(referencia):
    """Devuelve 'pagado', 'expirado' o 'pendiente' para la referencia."""
    r = requests.get(_url(os.getenv("BANCO_RUTA_ESTADO", "/qr/estado") + "/" + referencia),
                     headers=_headers(), timeout=20)
    r.raise_for_status()
    # Respuesta supuesta: {"estado": "PAGADO"}
    estado = str(r.json().get("estado", "")).upper()
    if estado in PAGADO:
        return "pagado"
    if estado in EXPIRADO:
        return "expirado"
    return "pendiente"
