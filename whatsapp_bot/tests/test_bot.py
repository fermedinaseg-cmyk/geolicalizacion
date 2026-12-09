import hashlib
import hmac
import json
import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
os.environ.update(WHATSAPP_APP_SECRET="s3", WHATSAPP_VERIFY_TOKEN="tok", PAYMENT_WEBHOOK_SECRET="pg",
                  OWNER_PHONE="999", WHATSAPP_TOKEN="t", WHATSAPP_PHONE_ID="1")

import pytest  # noqa: E402

import agente, app as appmod, banco_qr, db, pagos, whatsapp  # noqa: E402,E401


@pytest.fixture(autouse=True)
def entorno(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "t.db"))
    enviados = []
    monkeypatch.setattr(whatsapp, "enviar_texto", lambda t, x: enviados.append((t, x)))
    monkeypatch.setattr(whatsapp, "enviar_documento", lambda t, u, n, c="": enviados.append((t, u)))
    monkeypatch.setattr(whatsapp, "marcar_leido", lambda w: None)
    monkeypatch.setattr(whatsapp, "enviar_imagen", lambda t, png, c="": enviados.append((t, "QR")))
    return enviados


def bloque(**kw):
    kw.setdefault("model_dump", lambda exclude_none=True, _k=dict(kw): dict(_k))
    return SimpleNamespace(**kw)


def test_firma():
    cuerpo = b"{}"
    firma = "sha256=" + hmac.new(b"s3", cuerpo, hashlib.sha256).hexdigest()
    assert whatsapp.firma_valida(cuerpo, firma)
    assert not whatsapp.firma_valida(cuerpo, "sha256=mal")


def test_verificacion():
    c = appmod.app.test_client()
    assert c.get("/webhook?hub.mode=subscribe&hub.verify_token=tok&hub.challenge=77").data == b"77"
    assert c.get("/webhook?hub.mode=subscribe&hub.verify_token=x&hub.challenge=77").status_code == 403


def test_cierre_de_venta(entorno, monkeypatch):
    monkeypatch.delenv("BANCO_API_URL", raising=False)
    respuestas = iter([
        SimpleNamespace(content=[bloque(type="tool_use", id="u1", name="generar_cobro",
                                        input={"producto_id": "ebook-finanzas"})]),
        SimpleNamespace(content=[bloque(type="text", text="¡Listo! Avísame si necesitas ayuda.")]),
    ])
    fake = SimpleNamespace(messages=SimpleNamespace(create=lambda **k: next(respuestas)))
    monkeypatch.setattr(agente, "_cliente", lambda: fake)
    texto = agente.responder("57300", "lo quiero", whatsapp.enviar_texto, appmod.avisar_dueno)
    assert "Listo" in texto
    assert any("pago.ejemplo.com/finanzas" in m for _, m in entorno)
    assert db.historial("57300")[0]["content"] == "lo quiero"


def test_entrega_manual(entorno):
    c = appmod.app.test_client()
    r = c.post("/webhook/pago", json={"telefono": "57300", "producto_id": "ebook-finanzas"},
               headers={"X-Secret": "pg"})
    assert r.status_code == 200
    assert any(m.endswith("finanzas.pdf") for _, m in entorno)
    assert c.post("/webhook/pago", json={}, headers={"X-Secret": "mal"}).status_code == 403


def test_mensajes_duplicados(entorno, monkeypatch):
    monkeypatch.setattr(agente, "responder", lambda *a: "hola")
    msg = {"from": "57300", "id": "w1", "type": "text", "text": {"body": "hola"}}
    appmod.procesar(msg)
    appmod.procesar(msg)
    assert len([e for e in entorno if e[1] == "hola"]) == 1


def test_qr_pago_y_entrega_automatica(entorno, monkeypatch):
    monkeypatch.setenv("BANCO_API_URL", "https://banco.test")
    monkeypatch.setattr(banco_qr, "generar_qr", lambda *a: b"png")
    estado = {"v": "pendiente"}
    monkeypatch.setattr(banco_qr, "consultar_estado", lambda ref: estado["v"])
    p = agente.PRODUCTOS["ebook-finanzas"]
    pagos.iniciar_cobro("57300", p, agente.CATALOGO["negocio"])
    assert ("57300", "QR") in entregar_lista(entorno)
    pagos.verificar_pendientes(agente.PRODUCTOS)           # aún no paga
    assert not any(m.endswith(".pdf") for _, m in entorno)
    estado["v"] = "pagado"
    pagos.verificar_pendientes(agente.PRODUCTOS)
    pagos.verificar_pendientes(agente.PRODUCTOS)           # no debe entregar dos veces
    assert len([m for _, m in entorno if m.endswith("finanzas.pdf")]) == 1


def test_qr_vencido(entorno, monkeypatch):
    monkeypatch.setenv("BANCO_API_URL", "https://banco.test")
    monkeypatch.setattr(banco_qr, "generar_qr", lambda *a: b"png")
    monkeypatch.setattr(banco_qr, "consultar_estado", lambda ref: "expirado")
    pagos.iniciar_cobro("57300", agente.PRODUCTOS["ebook-finanzas"], agente.CATALOGO["negocio"])
    pagos.verificar_pendientes(agente.PRODUCTOS)
    assert any("venció" in m for _, m in entorno)
    assert db.pagos_pendientes() == []


def entregar_lista(x):
    return x
