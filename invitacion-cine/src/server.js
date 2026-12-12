const config = require('./config');
const { openDb } = require('./db');
const { getProvider } = require('./payments');
const { createApp } = require('./app');

const app = createApp({ db: openDb(config.dbPath), provider: getProvider(config.paymentProvider), config });
app.listen(config.port, () => {
  console.log(`Invitación al cine en ${config.publicBaseUrl} (pago: ${config.paymentProvider})`);
});
