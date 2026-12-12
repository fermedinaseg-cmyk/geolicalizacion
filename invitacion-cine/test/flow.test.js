const test = require('node:test');
const assert = require('node:assert');
const { openDb } = require('../src/db');
const mock = require('../src/payments/mock');
const { createApp } = require('../src/app');

const config = { publicBaseUrl: 'http://x', priceBob: '35.00', qrExpiresMin: 30 };

async function withServer(fn, provider = mock) {
  const app = createApp({ db: openDb(':memory:'), provider, config });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { server.close(); }
}

const valid = {
  characterId: 'genio', audience: 'pareja', senderName: 'Ana', recipientName: 'Luis',
  message: '¿Vamos al cine el sábado?', email: 'ana@example.com', whatsapp: '+591 70000000',
  showAt: new Date(Date.now() + 86400000).toISOString(),
};
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('rechaza datos inválidos', () => withServer(async (base) => {
  const r = await post(`${base}/api/orders`, { ...valid, email: 'no', message: 'x'.repeat(401) });
  assert.equal(r.status, 400);
  const { errors } = await r.json();
  assert.ok(errors.includes('Correo no válido'));
  assert.ok(errors.some((e) => e.includes('400')));
}));

test('flujo completo: QR -> pago -> invitación -> sí, quiero', () => withServer(async (base) => {
  const order = await (await post(`${base}/api/orders`, valid)).json();
  assert.match(order.qrImage, /^data:image\/png;base64,/);
  assert.equal(order.amountBob, '35.00');

  let st = await (await fetch(`${base}/api/orders/${order.orderId}/status`)).json();
  assert.equal(st.status, 'pending');
  const slugBefore = await fetch(`${base}/api/invitations/whatever`);
  assert.equal(slugBefore.status, 404);

  await post(`${base}/api/dev/simular-pago/${order.orderId}`, {});
  st = await (await fetch(`${base}/api/orders/${order.orderId}/status`)).json();
  assert.equal(st.status, 'ready');
  const slug = st.link.split('/').pop();

  const inv = await (await fetch(`${base}/api/invitations/${slug}`)).json();
  assert.equal(inv.recipientName, 'Luis');
  assert.equal(inv.whatsapp, '+59170000000');
  assert.equal(inv.email, undefined, 'no expone el correo del comprador');

  await post(`${base}/api/invitations/${slug}/accept`, {});
  assert.equal((await (await fetch(`${base}/api/invitations/${slug}`)).json()).accepted, true);
}));

test('webhook confirma con el banco antes de marcar pagado', async () => {
  const created = [];
  const spy = { ...mock, createQr: async (a) => { const r = await mock.createQr(a); created.push(r.qrId); return r; } };
  await withServer(async (base) => {
    const order = await (await post(`${base}/api/orders`, valid)).json();
    const qrId = created[0];
    const status = async () => (await (await fetch(`${base}/api/orders/${order.orderId}/status`)).json()).status;

    // Aviso sin pago confirmado por el banco: sigue pendiente
    await post(`${base}/api/webhooks/bancoeconomico`, { qrId });
    assert.equal(await status(), 'pending');

    // El banco confirma el pago y llega el aviso: queda lista
    mock.markPaid(qrId);
    await post(`${base}/api/webhooks/bancoeconomico`, { qrId });
    assert.equal(await status(), 'ready');
  }, spy);
});

test('sugerencias con IA: valida datos y devuelve 7 mensajes', async () => {
  let received = null;
  const fakeSuggest = async (args) => { received = args; return Array.from({ length: 7 }, (_, i) => `Mensaje ${i + 1}`); };
  const app = createApp({ db: openDb(':memory:'), provider: mock, config, suggest: fakeSuggest });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await post(`${base}/api/messages/suggest`, { recipientName: 'Luis' });
    assert.equal(r.status, 400);
    r = await post(`${base}/api/messages/suggest`, { characterId: 'trueno', audience: 'pareja', recipientName: 'Luis', showAt: 'basura' });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).messages.length, 7);
    assert.equal(received.character.id, 'trueno');
    assert.equal(received.showAt, '', 'descarta fechas inválidas');
  } finally { server.close(); }
});

test('suggestMessages arma la solicitud y lee la respuesta', async () => {
  const { suggestMessages } = require('../src/ai');
  let req = null;
  const client = { beta: { messages: { create: async (r) => { req = r; return {
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: JSON.stringify({ messages: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] }) }],
  }; } } } };
  const out = await suggestMessages({ character: { name: 'El Dios del Trueno', tagline: 'Épico' }, audience: 'hijo', recipientName: 'Sofi' }, { client });
  assert.equal(out.length, 7);
  assert.equal(req.model, 'claude-opus-5-5');
  assert.match(req.messages[0].content, /Sofi/);
  assert.match(req.messages[0].content, /apto para niños/);
});
