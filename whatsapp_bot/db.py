"""Memoria de conversaciones y registro de ventas (SQLite)."""
import json
import os
import sqlite3
import time


def conectar():
    con = sqlite3.connect(os.getenv("DB_PATH", "bot.db"))
    con.execute("CREATE TABLE IF NOT EXISTS mensajes (id INTEGER PRIMARY KEY, tel TEXT, rol TEXT, contenido TEXT, ts REAL)")
    con.execute("CREATE TABLE IF NOT EXISTS vistos (wamid TEXT PRIMARY KEY)")
    con.execute("CREATE TABLE IF NOT EXISTS ventas (id INTEGER PRIMARY KEY, tel TEXT, producto TEXT, estado TEXT, ts REAL)")
    con.execute("CREATE TABLE IF NOT EXISTS pausados (tel TEXT PRIMARY KEY)")
    return con


def ya_procesado(wamid):
    """True si el mensaje ya se procesó (Meta reintenta webhooks)."""
    with conectar() as con:
        try:
            con.execute("INSERT INTO vistos VALUES (?)", (wamid,))
            return False
        except sqlite3.IntegrityError:
            return True


def guardar(tel, rol, contenido):
    with conectar() as con:
        con.execute("INSERT INTO mensajes (tel, rol, contenido, ts) VALUES (?,?,?,?)",
                    (tel, rol, json.dumps(contenido), time.time()))


def historial(tel, limite=30):
    with conectar() as con:
        filas = con.execute("SELECT rol, contenido FROM mensajes WHERE tel=? ORDER BY id DESC LIMIT ?",
                            (tel, limite)).fetchall()
    msgs = [{"role": r, "content": json.loads(c)} for r, c in reversed(filas)]
    # La API exige empezar con un mensaje de usuario de texto (no a mitad de un tool_use)
    while msgs and not (msgs[0]["role"] == "user" and isinstance(msgs[0]["content"], str)):
        msgs.pop(0)
    return msgs


def registrar_venta(tel, producto, estado):
    with conectar() as con:
        con.execute("INSERT INTO ventas (tel, producto, estado, ts) VALUES (?,?,?,?)",
                    (tel, producto, estado, time.time()))


def pausar(tel):
    with conectar() as con:
        con.execute("INSERT OR IGNORE INTO pausados VALUES (?)", (tel,))


def reanudar(tel):
    with conectar() as con:
        con.execute("DELETE FROM pausados WHERE tel=?", (tel,))


def esta_pausado(tel):
    with conectar() as con:
        return con.execute("SELECT 1 FROM pausados WHERE tel=?", (tel,)).fetchone() is not None


# ---------- Pagos con QR ----------
def crear_pago(ref, tel, producto, monto):
    with conectar() as con:
        con.execute("CREATE TABLE IF NOT EXISTS pagos (ref TEXT PRIMARY KEY, tel TEXT, producto TEXT, monto REAL, estado TEXT, ts REAL)")
        # un solo cobro vigente por cliente
        con.execute("UPDATE pagos SET estado='reemplazado' WHERE tel=? AND estado='pendiente'", (tel,))
        con.execute("INSERT INTO pagos VALUES (?,?,?,?,'pendiente',?)", (ref, tel, producto, monto, time.time()))


def _asegurar_pagos(con):
    con.execute("CREATE TABLE IF NOT EXISTS pagos (ref TEXT PRIMARY KEY, tel TEXT, producto TEXT, monto REAL, estado TEXT, ts REAL)")


def pagos_pendientes():
    with conectar() as con:
        _asegurar_pagos(con)
        return con.execute("SELECT ref, tel, producto, monto, ts FROM pagos WHERE estado='pendiente'").fetchall()


def obtener_pago(ref):
    with conectar() as con:
        _asegurar_pagos(con)
        return con.execute("SELECT ref, tel, producto, monto, estado FROM pagos WHERE ref=?", (ref,)).fetchone()


def cambiar_estado(ref, desde, hacia):
    """Cambio atómico: True solo para quien lo logra (evita entregar dos veces)."""
    with conectar() as con:
        _asegurar_pagos(con)
        return con.execute("UPDATE pagos SET estado=? WHERE ref=? AND estado=?", (hacia, ref, desde)).rowcount == 1
