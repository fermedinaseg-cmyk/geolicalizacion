const env = process.env;

module.exports = {
  port: Number(env.PORT || 3000),
  publicBaseUrl: (env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  priceBob: Number(env.PRICE_BOB || 12).toFixed(2),
  qrExpiresMin: Number(env.QR_EXPIRES_MIN || 30),
  paymentProvider: env.PAYMENT_PROVIDER || 'mock',
  supportWhatsapp: env.SUPPORT_WHATSAPP || '',
  // Estreno destacado en la cuenta regresiva de arriba (opcional). Sin él, cuenta hasta el próximo jueves.
  premiere: env.PREMIERE_AT ? { title: env.PREMIERE_TITLE || 'El gran estreno llega en', at: env.PREMIERE_AT } : null,
  dbPath: env.DB_PATH || 'data/app.db',
  bancoEconomico: {
    baseUrl: (env.BE_BASE_URL || '').replace(/\/$/, ''),
    username: env.BE_USERNAME || '',
    password: env.BE_PASSWORD || '',
    accountNumber: env.BE_ACCOUNT_NUMBER || '',
    authPath: env.BE_AUTH_PATH || '/api/authentication/authenticate',
    generateQrPath: env.BE_GENERATE_QR_PATH || '/api/qrsimple/generateQR',
    statusQrPath: env.BE_STATUS_QR_PATH || '/api/qrsimple/statusQR/{qrId}',
    webhookSecret: env.BE_WEBHOOK_SECRET || '',
  },
};
