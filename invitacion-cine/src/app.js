const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const characters = require('./characters');
const { sendEmail } = require('./notify');
const ai = require('./ai');

const AUDIENCES = {
  pareja: 'Mi pareja', crush: 'Mi crush', hijo: 'Mi hijo o hija', hijos: 'Mis hijos', amigos: 'Mis amigos',
};

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Celulares bolivianos de 8 dígitos (6xxxxxxx / 7xxxxxxx) se completan con +591.
function normalizeWhatsapp(v) {
  const d = v.replace(/[^\d+]/g, '');
  if (!d) return null;
  if (/^[67]\d{7}$/.test(d)) return '+591' + d;
  return d;
}

function validate(body) {
  const o = {
    character_id: str(body.characterId, 20),
    audience: str(body.audience, 20),
    sender_name: str(body.senderName, 40),
    recipient_name: str(body.recipientName, 40),
    recipient_phonetic: str(body.recipientPhonetic, 40) || null,
    movie: str(body.movie, 80) || null,
    show_at: str(body.showAt, 25) || null,
    cinema: str(body.cinema, 80) || null,
    seats: str(body.seats, 40) || null,
    message: str(body.message, 400),
    email: str(body.email, 120).toLowerCase(),
    whatsapp: normalizeWhatsapp(str(body.whatsapp, 20)),
  };
  const errors = [];
  if (!characters.some((c) => c.id === o.character_id)) errors.push('Elige un personaje');
  if (!AUDIENCES[o.audience]) errors.push('Elige para quién es la invitación');
  if (!o.sender_name) errors.push('Escribe tu nombre');
  if (!o.recipient_name) errors.push('Escribe el nombre de quien recibe');
  if (!o.message) errors.push('Escribe el mensaje');
  if (typeof body.message === 'string' && body.message.trim().length > 400) errors.push('El mensaje admite hasta 400 caracteres');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) errors.push('Correo no válido');
  if (o.show_at && Number.isNaN(Date.parse(o.show_at))) errors.push('Fecha de función no válida');
  return { order: o, errors };
}

const FONDOS_DIR = path.join(__dirname, '..', 'public', 'fondos');
// Busca public/fondos/<nombre>.(jpg|jpeg|png|webp) y devuelve su URL pública.
function background(name) {
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
    if (fs.existsSync(path.join(FONDOS_DIR, `${name}.${ext}`))) return `/fondos/${name}.${ext}`;
  }
  return null;
}

function createApp({ db, provider, config, suggest = ai.suggestMessages }) {
  const app = express();
  app.use(express.json({ limit: '50kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const getOrder = db.prepare('SELECT * FROM orders WHERE id = ?');
  const getBySlug = db.prepare('SELECT * FROM orders WHERE slug = ?');
  const getByQr = db.prepare('SELECT * FROM orders WHERE qr_id = ?');
  const lastCheck = new Map();

  const linkFor = (o) => `${config.publicBaseUrl}/i/${o.slug}`;

  async function markPaid(order) {
    // Actualización condicional: si llegan aviso del banco y consulta a la vez, solo uno gana.
    const r = db.prepare("UPDATE orders SET status = 'ready', paid_at = datetime('now') WHERE id = ? AND status = 'pending'").run(order.id);
    if (r.changes === 0) return;
    // Aquí se encolaría la generación de voz con el proveedor TTS (ver README).
    await sendEmail(order.email, '¡Tu invitación al cine está lista!',
      `Hola ${order.sender_name}, recibimos tu pago de Bs ${order.amount_bob}.\nComparte este enlace con ${order.recipient_name}: ${linkFor(order)}`);
  }

  async function refreshStatus(order) {
    if (order.status !== 'pending') return order;
    if (order.qr_expires_at && Date.parse(order.qr_expires_at) < Date.now()) {
      db.prepare("UPDATE orders SET status = 'expired' WHERE id = ? AND status = 'pending'").run(order.id);
      return getOrder.get(order.id);
    }
    const prev = lastCheck.get(order.id) || 0;
    if (Date.now() - prev < 4000) return order; // no saturar la API del banco
    lastCheck.set(order.id, Date.now());
    const s = await provider.getStatus(order.qr_id);
    if (s === 'paid') await markPaid(order);
    if (s === 'expired') db.prepare("UPDATE orders SET status = 'expired' WHERE id = ? AND status = 'pending'").run(order.id);
    return getOrder.get(order.id);
  }

  app.get('/api/config', (req, res) => {
    res.json({ priceBob: config.priceBob, characters, audiences: AUDIENCES, testMode: provider.name === 'mock', background: background('general'),
      supportWhatsapp: config.supportWhatsapp || null, premiere: config.premiere || null });
  });

  // 7 mensajes con IA en la voz del personaje (máx. 8 pedidos por hora por IP).
  const aiHits = new Map();
  app.post('/api/messages/suggest', async (req, res) => {
    const b = req.body || {};
    const character = characters.find((c) => c.id === b.characterId);
    const recipientName = str(b.recipientName, 40);
    if (!character) return res.status(400).json({ errors: ['Primero elige una voz (paso 1)'] });
    if (!recipientName) return res.status(400).json({ errors: ['Escribe el nombre de quien recibe (paso 3)'] });
    const now = Date.now();
    const hits = (aiHits.get(req.ip) || []).filter((t) => now - t < 3600000);
    if (hits.length >= 8) return res.status(429).json({ errors: ['Generaste muchos mensajes. Intenta en un rato.'] });
    aiHits.set(req.ip, [...hits, now]);
    try {
      const showAt = str(b.showAt, 25);
      const messages = await suggest({
        character, recipientName,
        audience: str(b.audience, 20), senderName: str(b.senderName, 40),
        movie: str(b.movie, 80), cinema: str(b.cinema, 80),
        showAt: showAt && !Number.isNaN(Date.parse(showAt)) ? showAt : '',
      });
      res.json({ messages });
    } catch (e) {
      console.error('ia', e);
      res.status(502).json({ errors: ['No se pudieron generar mensajes ahora. Escribe el tuyo o intenta de nuevo.'] });
    }
  });

  app.post('/api/orders', async (req, res, next) => {
    try {
      const { order, errors } = validate(req.body || {});
      if (errors.length) return res.status(400).json({ errors });
      const id = crypto.randomUUID();
      const slug = crypto.randomBytes(6).toString('base64url');
      const expiresAt = new Date(Date.now() + config.qrExpiresMin * 60000).toISOString();
      const qr = await provider.createQr({
        orderId: id, amount: config.priceBob, expiresAt,
        description: `Invitacion cine ${order.recipient_name}`,
      });
      db.prepare(`INSERT INTO orders (id, slug, amount_bob, provider, qr_id, qr_image, qr_expires_at,
        character_id, audience, sender_name, recipient_name, recipient_phonetic, movie, show_at, cinema, seats, message, email, whatsapp)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id, slug, config.priceBob, provider.name, qr.qrId, qr.qrImage, qr.expiresAt,
        order.character_id, order.audience, order.sender_name, order.recipient_name, order.recipient_phonetic,
        order.movie, order.show_at, order.cinema, order.seats, order.message, order.email, order.whatsapp);
      res.status(201).json({ orderId: id, amountBob: config.priceBob, qrImage: qr.qrImage, expiresAt: qr.expiresAt });
    } catch (e) { next(e); }
  });

  app.get('/api/orders/:id/status', async (req, res, next) => {
    try {
      let order = getOrder.get(req.params.id);
      if (!order) return res.status(404).json({ error: 'Pedido no encontrado' });
      order = await refreshStatus(order);
      res.json({ status: order.status, link: order.status === 'ready' ? linkFor(order) : null });
    } catch (e) { next(e); }
  });

  // Aviso (callback) del banco cuando se paga un QR. Registrar esta URL en el banco:
  //   {PUBLIC_BASE_URL}/api/webhooks/bancoeconomico
  app.post('/api/webhooks/:provider', async (req, res) => {
    try {
      const { qrId, rejected } = provider.parseWebhook(req.body, req.headers);
      if (rejected) return res.status(401).json({ ok: false });
      const order = qrId && getByQr.get(qrId);
      if (order && order.status === 'pending') {
        // Confirmamos con el banco antes de dar por pagado.
        if ((await provider.getStatus(qrId)) === 'paid') await markPaid(order);
      }
      res.json({ ok: true });
    } catch (e) {
      console.error('webhook', e);
      res.status(500).json({ ok: false });
    }
  });

  if (provider.name === 'mock') {
    app.post('/api/dev/simular-pago/:id', async (req, res) => {
      const order = getOrder.get(req.params.id);
      if (!order) return res.status(404).end();
      provider.markPaid(order.qr_id);
      lastCheck.delete(order.id);
      await refreshStatus(order);
      res.json({ ok: true });
    });
  }

  app.get('/api/invitations/:slug', (req, res) => {
    const o = getBySlug.get(req.params.slug);
    if (!o || o.status !== 'ready') return res.status(404).json({ error: 'Invitación no disponible' });
    const character = characters.find((c) => c.id === o.character_id);
    res.json({
      character, audience: o.audience, senderName: o.sender_name, recipientName: o.recipient_name,
      spokenName: o.recipient_phonetic || o.recipient_name, movie: o.movie, showAt: o.show_at,
      cinema: o.cinema, seats: o.seats, message: o.message, whatsapp: o.whatsapp, accepted: !!o.accepted_at,
      background: background(o.character_id) || background('general'),
    });
  });

  app.post('/api/invitations/:slug/accept', async (req, res, next) => {
    try {
      const o = getBySlug.get(req.params.slug);
      if (!o || o.status !== 'ready') return res.status(404).end();
      const r = db.prepare("UPDATE orders SET accepted_at = datetime('now') WHERE id = ? AND accepted_at IS NULL").run(o.id);
      if (r.changes) {
        await sendEmail(o.email, `¡${o.recipient_name} dijo que sí! 🎬`,
          `${o.recipient_name} aceptó tu invitación al cine.`);
      }
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  // El enlace de la invitación usa la misma página; sus archivos se sirven también bajo /i/.
  app.use('/i', express.static(path.join(__dirname, '..', 'public'), { index: false }));
  app.get('/i/:slug', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(502).json({ errors: ['No se pudo procesar el pago en este momento. Intenta de nuevo.'] });
  });

  return app;
}

module.exports = { createApp, validate };
