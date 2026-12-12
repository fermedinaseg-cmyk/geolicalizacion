// Arma el texto que dirá la voz, sin repetir nombres:
// - el nombre de quien recibe va al inicio solo si el mensaje no lo menciona;
// - la firma "Con cariño, ..." va al final solo si el mensaje no la incluye;
// - si hay pronunciación, se usa en lugar del nombre escrito.
(function (root) {
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const has = (text, name) => !!name && new RegExp(`(^|[^\\p{L}])${esc(norm(name))}($|[^\\p{L}])`, 'u').test(norm(text));

  function buildSpeech({ to, spoken, sender, message }) {
    to = String(to || '').trim();
    spoken = String(spoken || '').trim() || to;
    sender = String(sender || '').trim();
    let msg = String(message || '').trim().replace(/[.\s]+$/, '');
    if (to && spoken !== to) {
      msg = msg.replace(new RegExp(`(^|[^\\p{L}])${esc(to)}(?=$|[^\\p{L}])`, 'giu'), `$1${spoken}`);
    }
    const parts = [];
    if (spoken && !has(msg, spoken) && !has(msg, to)) parts.push(spoken);
    if (msg) parts.push(msg);
    if (sender && !has(msg, sender)) parts.push(`Con cariño, ${sender}`);
    const end = (p) => (/[.!?…]$/.test(p) ? p : p + '.');
    return parts.map(end).join(' ');
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { buildSpeech };
  else root.buildSpeech = buildSpeech;
})(this);
