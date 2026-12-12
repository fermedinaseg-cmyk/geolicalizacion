const test = require('node:test');
const assert = require('node:assert');
const { buildSpeech } = require('../public/speech');

test('no repite el nombre si el mensaje ya lo dice', () => {
  const s = buildSpeech({ to: 'Luis', sender: 'Ana', message: 'Luis, prepárate: el sábado vamos al cine.' });
  assert.equal(s, 'Luis, prepárate: el sábado vamos al cine. Con cariño, Ana.');
});

test('agrega el nombre si el mensaje no lo menciona', () => {
  assert.equal(buildSpeech({ to: 'Luis', sender: 'Ana', message: '¿Vamos al cine?' }), 'Luis. ¿Vamos al cine? Con cariño, Ana.');
});

test('no repite la firma si el mensaje ya la trae', () => {
  const s = buildSpeech({ to: 'Luis', sender: 'Ana', message: 'Luis, te espero en el cine. Te quiere, Ana' });
  assert.equal(s.match(/Ana/g).length, 1);
});

test('usa la pronunciación en lugar del nombre escrito, sin duplicar', () => {
  const s = buildSpeech({ to: 'Jessica', spoken: 'Yésica', sender: 'Ana', message: 'Jessica, ¿cine el viernes?' });
  assert.equal(s, 'Yésica, ¿cine el viernes? Con cariño, Ana.');
});

test('no confunde nombres dentro de otras palabras ni acentos', () => {
  assert.match(buildSpeech({ to: 'Ana', sender: 'Leo', message: 'Mañana vamos al cine' }), /^Ana\. /);
  assert.doesNotMatch(buildSpeech({ to: 'Sofía', sender: 'Leo', message: 'Sofia, ¡al cine!' }), /^Sofía\. /);
});
