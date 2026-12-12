// Conector para la API de QR del Banco Económico (Bolivia).
//
// IMPORTANTE: las rutas y los nombres de campos de abajo son una ESTRUCTURA BASE,
// no la especificación oficial del banco. Ajusta las funciones marcadas con
// "AJUSTAR" según la documentación que te entregó el banco al aprobar tu API.
// El resto de la app no cambia: solo depende de createQr / getStatus / parseWebhook.

const config = require('../config').bancoEconomico;

let cachedToken = null;
let tokenExpiresAt = 0;

function url(path, params = {}) {
  let p = path;
  for (const [k, v] of Object.entries(params)) p = p.replace(`{${k}}`, encodeURIComponent(v));
  return config.baseUrl + p;
}

async function call(method, path, { body, params, auth = true } = {}) {
  if (!config.baseUrl) throw new Error('Falta BE_BASE_URL en la configuración');
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (auth) headers.Authorization = `Bearer ${await getToken()}`;
  const res = await fetch(url(path, params), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) {
    if (res.status === 401) cachedToken = null;
    throw new Error(`Banco Económico ${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return data;
}

// AJUSTAR: autenticación (cuerpo y campo del token en la respuesta).
async function getToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;
  const data = await call('POST', config.authPath, {
    auth: false,
    body: { userName: config.username, password: config.password },
  });
  const token = data.token || data.accessToken || data.access_token || (data.data && data.data.token);
  if (!token) throw new Error('El banco no devolvió un token reconocible: ' + JSON.stringify(data).slice(0, 200));
  cachedToken = token;
  const ttlSec = Number(data.expiresIn || data.expires_in || 1800);
  tokenExpiresAt = Date.now() + (ttlSec - 60) * 1000;
  return token;
}

function toImageDataUrl(img) {
  if (!img) return null;
  return img.startsWith('data:') ? img : `data:image/png;base64,${img}`;
}

module.exports = {
  name: 'bancoeconomico',

  // AJUSTAR: cuerpo de la solicitud y campos de la respuesta al generar el QR.
  async createQr({ orderId, amount, description, expiresAt }) {
    const data = await call('POST', config.generateQrPath, {
      body: {
        currency: 'BOB',
        amount: Number(amount),
        gloss: description.slice(0, 60),
        singleUse: true,
        expirationDate: expiresAt.slice(0, 10),
        additionalData: orderId,
        destinationAccountId: config.accountNumber,
      },
    });
    const d = data.data || data;
    const qrId = d.qrId || d.id || d.idQr;
    const qrImage = toImageDataUrl(d.qrImage || d.qr || d.image);
    if (!qrId || !qrImage) throw new Error('Respuesta de QR no reconocida: ' + JSON.stringify(data).slice(0, 300));
    return { qrId: String(qrId), qrImage, expiresAt };
  },

  // AJUSTAR: consulta de estado y valores que significan "pagado" / "vencido".
  async getStatus(qrId) {
    const data = await call('GET', config.statusQrPath, { params: { qrId } });
    const d = data.data || data;
    const s = String(d.statusQrCode ?? d.status ?? d.estado ?? '').toUpperCase();
    if (['1', 'PAID', 'PAGADO', 'USED', 'USADO', 'COMPLETED'].includes(s)) return 'paid';
    if (['9', 'EXPIRED', 'VENCIDO', 'CANCELED', 'ANULADO'].includes(s)) return 'expired';
    return 'pending';
  },

  // AJUSTAR: de dónde sale el id del QR en el aviso (callback) que envía el banco.
  // Nunca confiamos solo en el aviso: el servidor vuelve a consultar getStatus().
  parseWebhook(body, headers = {}) {
    if (config.webhookSecret && headers['x-webhook-secret'] !== config.webhookSecret) {
      return { qrId: null, rejected: true };
    }
    const qrId = body && (body.qrId || body.QRId || body.idQr || body.id);
    return { qrId: qrId ? String(qrId) : null };
  },
};
