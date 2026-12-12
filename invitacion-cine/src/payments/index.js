const providers = {
  mock: require('./mock'),
  bancoeconomico: require('./bancoEconomico'),
};

function getProvider(name) {
  const p = providers[name];
  if (!p) throw new Error(`Proveedor de pago desconocido: ${name}`);
  return p;
}

module.exports = { getProvider };
