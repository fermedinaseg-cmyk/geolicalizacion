// Banco simulado para desarrollo: genera un QR real (con un texto de prueba)
// y permite marcarlo como pagado desde /api/dev/simular-pago/:qrId.
const crypto = require('node:crypto');
const QRCode = require('qrcode');

const paid = new Set();

module.exports = {
  name: 'mock',
  async createQr({ orderId, amount, expiresAt }) {
    const qrId = 'MOCK-' + crypto.randomBytes(6).toString('hex');
    const qrImage = await QRCode.toDataURL(`PAGO-PRUEBA|${qrId}|${orderId}|BOB ${amount}`, { width: 320, margin: 1 });
    return { qrId, qrImage, expiresAt };
  },
  async getStatus(qrId) {
    return paid.has(qrId) ? 'paid' : 'pending';
  },
  parseWebhook(body) {
    return { qrId: body && body.qrId };
  },
  // solo para pruebas
  markPaid(qrId) { paid.add(qrId); },
};
