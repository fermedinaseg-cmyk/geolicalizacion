"""Cobro con QR bancario y entrega del ebook."""
import logging
import secrets

import banco_qr
import db
import whatsapp


def iniciar_cobro(tel, p, negocio):
    """Genera y envía el cobro. Devuelve el texto que se le pasa a Claude."""
    if not banco_qr.configurado():  # modo simple: link de pago fijo
        whatsapp.enviar_texto(tel, f"Aquí tienes tu link de pago para *{p['nombre']}* "
                                   f"({negocio['moneda']} {p['precio']}):\n{p.get('link_pago', '')}")
        db.registrar_venta(tel, p["id"], "link_enviado")
        return "Link de pago enviado al cliente."
    ref = secrets.token_hex(5).upper()
    try:
        png = banco_qr.generar_qr(ref, p["precio"], negocio["moneda"], f"Ebook {p['nombre']}"[:60])
        whatsapp.enviar_imagen(tel, png, f"QR para pagar *{p['nombre']}*: {negocio['moneda']} {p['precio']}. "
                                         "Escanéalo desde la app de tu banco; el monto ya viene fijo.")
    except Exception as e:
        whatsapp.avisar_dueno(f"⚠️ Falló la generación del QR para {tel}: {e}")
        return "No se pudo generar el QR. Pide disculpas, di que lo atenderán enseguida."
    db.crear_pago(ref, tel, p["id"], p["precio"])
    db.registrar_venta(tel, p["id"], "qr_enviado")
    whatsapp.avisar_dueno(f"🛒 QR enviado a {tel}: {p['nombre']} ({ref})")
    return ("QR enviado. Dile que apenas pague recibirá el ebook automáticamente "
            "(1-2 minutos) y que el QR vence en pocos minutos.")


def entregar(tel, p):
    whatsapp.enviar_texto(tel, f"¡Pago confirmado, gracias! 🎉 Aquí está tu ebook *{p['nombre']}*:")
    whatsapp.enviar_documento(tel, p["archivo_url"], p["nombre"].replace(" ", "_") + ".pdf")
    db.registrar_venta(tel, p["id"], "pagado")
    whatsapp.avisar_dueno(f"💰 Venta cerrada: {p['nombre']} → {tel}")


def verificar_pago(ref, productos):
    """Consulta al banco una referencia pendiente y actúa. Devuelve el estado final."""
    pago = db.obtener_pago(ref)
    if not pago or pago[4] != "pendiente":
        return pago[4] if pago else "desconocido"
    estado = banco_qr.consultar_estado(ref)
    if estado == "pagado" and db.cambiar_estado(ref, "pendiente", "pagado"):
        entregar(pago[1], productos[pago[2]])
    elif estado == "expirado" and db.cambiar_estado(ref, "pendiente", "expirado"):
        whatsapp.enviar_texto(pago[1], "Tu QR venció 😅 Si aún lo quieres, dime y te genero uno nuevo.")
    return estado


def verificar_pendientes(productos):
    for ref, *_ in db.pagos_pendientes():
        try:
            verificar_pago(ref, productos)
        except Exception:
            logging.getLogger("bot").exception("Error verificando %s", ref)
