// Pantalla del juego (1080x1920). Sólo dibuja: las reglas están en el servidor.
const cv = document.getElementById('c'), g = cv.getContext('2d');
const W = 1080, H = 1920;
const FUENTE = 'Lilita, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const ARCO = { x: 160, y: 590, w: 760, h: 320 };
const PELOTA = { x: 540, y: 1440 };
const PIE = { x: 390, y: 1490 }; // pies del pateador
const DESTINO = { izquierda: { x: 265, y: 720 }, medio: { x: 540, y: 690 }, derecha: { x: 815, y: 720 } };

let equipos = null, foto = null, recibida = 0, faseDesde = 0;
let tarjeta = null, gracias = null, confeti = [], golMostrado = false;
const tarjetas = [];

const limitar = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const suave = t => 1 - (1 - limitar(t)) ** 3;
const mezcla = (a, b, t) => a + (b - a) * t;

// ---------- servidor ----------
function conectar() {
  const ws = new WebSocket(`ws://${location.host}`);
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data), t = performance.now();
    if (m.tipo === 'equipos') { equipos = m.equipos; fondos.clear(); }
    if (m.tipo === 'foto') {
      const antes = foto;
      foto = m.foto;
      recibida = t;
      faseDesde = t - (foto.total - foto.resta);
      if (antes && antes.fase !== foto.fase) sonar(foto.fase === 'apuntando' ? 'silbato' : foto.fase === 'tiro' ? 'patada' : null);
    }
    if (m.tipo === 'evento') {
      if (m.evento.tipo === 'regalo') { tarjetas.push(m.evento); if (tarjetas.length > 8) tarjetas.shift(); }
      if (m.evento.tipo === 'gracias') gracias = { ...m.evento, desde: t };
    }
  };
  ws.onclose = () => setTimeout(conectar, 1000);
}

// ---------- sonido (sintetizado, sin archivos) ----------
let audio = null, ruido = null;
function iniciarAudio() {
  try {
    audio ??= new AudioContext();
    audio.resume();
    if (ruido) return;
    ruido = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const d = ruido.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    publico(0.018, 0, true);
  } catch { /* sin audio se juega igual */ }
}
function publico(volumen, dura, fijo) {
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), v = audio.createGain();
  s.buffer = ruido; s.loop = true;
  f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.6;
  s.connect(f).connect(v).connect(audio.destination);
  const t = audio.currentTime;
  if (fijo) v.gain.value = volumen;
  else {
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(volumen, t + 0.15);
    v.gain.exponentialRampToValueAtTime(0.0001, t + dura);
  }
  s.start();
  if (!fijo) s.stop(t + dura);
}
function tono(hz, dura, tipo, vol, cuando = 0, hasta = hz) {
  const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + cuando;
  o.type = tipo;
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(hasta, t + dura);
  v.gain.setValueAtTime(vol, t);
  v.gain.exponentialRampToValueAtTime(0.0001, t + dura);
  o.connect(v).connect(audio.destination);
  o.start(t); o.stop(t + dura);
}
function sonar(que) {
  if (!audio || audio.state !== 'running' || !ruido) return;
  if (que === 'silbato') { tono(2300, 0.12, 'square', 0.03); tono(2300, 0.28, 'square', 0.03, 0.16); }
  if (que === 'patada') tono(170, 0.18, 'sine', 0.5, 0.6, 45);
  if (que === 'gol') { publico(0.4, 2.6); [523, 659, 784, 1047].forEach((f, i) => tono(f, 0.3, 'triangle', 0.12, i * 0.11)); }
  if (que === 'atajo') { publico(0.12, 1.2); tono(300, 0.5, 'sawtooth', 0.05, 0, 120); }
  if (que === 'regalo') [880, 1175, 1568].forEach((f, i) => tono(f, 0.22, 'triangle', 0.12, i * 0.08));
}
addEventListener('pointerdown', iniciarAudio);
iniciarAudio();

// ---------- ayudas de dibujo ----------
function caja(x, y, w, h, r, relleno, borde, grosor = 6) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
  g.fillStyle = relleno; g.fill();
  if (borde) { g.lineWidth = grosor; g.strokeStyle = borde; g.stroke(); }
}
// Achica la letra hasta `min` y si no alcanza corta con puntos suspensivos.
function texto(s, x, y, tam, color, { max = 1e9, al = 'center', borde, min = tam * 0.6 } = {}) {
  g.textAlign = al; g.textBaseline = 'middle';
  s = String(s);
  g.font = `${tam}px ${FUENTE}`;
  let w = g.measureText(s).width;
  if (w > max) {
    tam = Math.max(min, tam * max / w);
    g.font = `${tam}px ${FUENTE}`;
    if (g.measureText(s).width > max) {
      let letras = [...new Intl.Segmenter('es').segment(s)].map(p => p.segment);
      while (letras.length > 1 && g.measureText(letras.join('') + '…').width > max) letras.pop();
      s = letras.join('') + '…';
    }
  }
  if (borde) { g.lineJoin = 'round'; g.lineWidth = tam * 0.24; g.strokeStyle = borde; g.strokeText(s, x, y); }
  g.fillStyle = color; g.fillText(s, x, y);
}
const fotos = new Map();
function avatar(u, x, y, r, borde = '#fff') {
  let img = null;
  if (u.avatar) {
    img = fotos.get(u.avatar);
    if (!img) {
      img = new Image(); img.referrerPolicy = 'no-referrer'; img.src = u.avatar;
      fotos.set(u.avatar, img);
      if (fotos.size > 200) fotos.delete(fotos.keys().next().value);
    }
  }
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#5b6b86'; g.fill(); g.clip();
  if (img?.complete && img.naturalWidth) g.drawImage(img, x - r, y - r, r * 2, r * 2);
  else texto([...u.nombre][0]?.toUpperCase() ?? '?', x, y + r * 0.06, r * 1.15, '#fff');
  g.restore();
  g.beginPath(); g.arc(x, y, r, 0, 7); g.lineWidth = Math.max(2, r * 0.12); g.strokeStyle = borde; g.stroke();
}
function reloj(y, resta, total) {
  const p = limitar(resta / total);
  caja(36, y, W - 72, 14, 7, '#10131f');
  if (p > 0.01) caja(36, y, (W - 72) * p, 14, 7, p < 0.3 ? '#e8364f' : '#ffc72e');
}
const oscuro = 'rgba(13,17,40,.94)';

// ---------- estadio (se dibuja una vez por equipo) ----------
const fondos = new Map();
function fondo(clave) {
  if (fondos.has(clave)) return fondos.get(clave);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const f = c.getContext('2d'), { principal, secundario } = equipos[clave].colores;
  let semilla = 7; const az = () => (semilla = semilla * 16807 % 2147483647) / 2147483647;
  f.fillStyle = '#141a33'; f.fillRect(0, 0, W, 660);
  const pieles = ['#e8b88f', '#c98d5f', '#8a5a38', '#d9a06f'], pelos = ['#1d1410', '#3a2417', '#15100e', '#6b4025'];
  for (let y = 40; y < 670; y += 34) {
    for (let x = -10; x < W + 20; x += 34) {
      const px = x + az() * 10 + (y / 34 % 2) * 16, py = y + az() * 8;
      f.fillStyle = az() < 0.6 ? principal : secundario;
      f.beginPath(); f.roundRect(px - 14, py + 8, 28, 30, 8); f.fill();
      f.fillStyle = pieles[az() * 4 | 0]; f.beginPath(); f.arc(px, py, 10, 0, 7); f.fill();
      f.fillStyle = pelos[az() * 4 | 0]; f.beginPath(); f.arc(px, py - 2, 10, Math.PI, 0); f.fill();
    }
  }
  const sombra = f.createLinearGradient(0, 0, 0, 660);
  sombra.addColorStop(0, 'rgba(8,10,25,.6)'); sombra.addColorStop(1, 'rgba(8,10,25,.15)');
  f.fillStyle = sombra; f.fillRect(0, 0, W, 660);
  // carteles y césped
  f.fillStyle = '#10142c'; f.fillRect(0, 600, W, 70);
  for (let x = 0; x < W; x += 80) { f.fillStyle = x / 80 % 2 ? principal : secundario; f.fillRect(x, 662, 80, 9); }
  const cesped = f.createLinearGradient(0, 670, 0, H);
  cesped.addColorStop(0, '#2b7d3f'); cesped.addColorStop(.5, '#46a653'); cesped.addColorStop(1, '#2f8743');
  f.fillStyle = cesped; f.fillRect(0, 671, W, H);
  for (let i = 0; i < 7; i++) { f.fillStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.035)'; f.fillRect(0, 671 + i * 180, W, 180); }
  f.strokeStyle = '#e4f7e6'; f.lineWidth = 9;
  f.beginPath(); f.moveTo(0, 910); f.lineTo(W, 910); f.moveTo(78, 910); f.lineTo(0, 1060); f.moveTo(W - 78, 910); f.lineTo(W, 1060);
  f.moveTo(0, 1690); f.lineTo(W, 1690); f.stroke();
  fondos.set(clave, c);
  return c;
}
function banderas(t, { principal, secundario }) {
  for (const [i, x] of [-60, 300, 700].entries()) {
    g.beginPath(); g.moveTo(x, 40);
    for (let k = 0; k <= 20; k++) g.lineTo(x + k * 21, 40 + Math.sin(t / 400 + k / 3 + i) * 13);
    for (let k = 20; k >= 0; k--) g.lineTo(x + k * 21, 92 + Math.sin(t / 400 + k / 3 + i) * 13);
    g.fillStyle = i % 2 ? secundario : principal; g.fill();
    g.beginPath();
    for (let k = 0; k <= 20; k++) g.lineTo(x + k * 21, 66 + Math.sin(t / 400 + k / 3 + i) * 13);
    g.lineWidth = 16; g.strokeStyle = i % 2 ? principal : secundario; g.stroke();
  }
}
function arco(nombre, golpe) {
  const { x, y, w, h } = ARCO;
  g.fillStyle = 'rgba(10,20,30,.25)'; g.fillRect(x, y, w, h);
  g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2; g.beginPath();
  const onda = (px, py) => {
    if (!golpe) return [px, py];
    const d = Math.hypot(px - golpe.x, py - golpe.y), a = Math.max(0, 1 - d / 150) * golpe.fuerza * 22;
    return [px, py - a];
  };
  for (let i = 0; i <= 26; i++) for (let k = 0; k <= 12; k++) g[k ? 'lineTo' : 'moveTo'](...onda(x + w * i / 26, y + h * k / 12));
  for (let k = 0; k <= 11; k++) for (let i = 0; i <= 26; i++) g[i ? 'lineTo' : 'moveTo'](...onda(x + w * i / 26, y + h * k / 11));
  g.stroke();
  g.strokeStyle = '#c6cedd'; g.lineWidth = 24; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h); g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 16; g.stroke();
  texto(`ATAJA ${nombre.toUpperCase()}`, W / 2, y + 42, 38, '#ffd21f', { borde: '#10142c', max: 600 });
}

// ---------- muñecos ----------
const NEGRO = '#17131a';
function trazo(relleno, grosor = 5) { g.fillStyle = relleno; g.fill(); g.lineWidth = grosor; g.strokeStyle = NEGRO; g.stroke(); }
function linea(x1, y1, x2, y2, grosor, color) {
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
  g.lineWidth = grosor + 9; g.strokeStyle = NEGRO; g.stroke();
  g.lineWidth = grosor; g.strokeStyle = color; g.stroke();
}
// Origen = entre los pies. `o`: x, y, escala, giro, espalda, paso, brazos, cara
function muneco(o) {
  const { ropa, piel } = o;
  g.save(); g.translate(o.x, o.y);
  g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(0, 4 + (o.alto ?? 0), 62 * o.escala, 14 * o.escala, 0, 0, 7); g.fill();
  g.scale(o.escala, o.escala); g.rotate(o.giro ?? 0);
  const p = o.paso ?? 0, tiro = o.patada ?? 0;
  // piernas
  for (const l of [-1, 1]) {
    const mov = p * l * 16, px = l * 19 + (l > 0 ? tiro * 34 : 0), py = -8 - Math.max(0, mov) - (l > 0 ? Math.abs(tiro) * 14 : 0);
    linea(l * 16, -62, px, py - 26, 17, piel);
    linea((l * 16 + px) / 2 + l, py - 26, px, py - 4, 18, ropa.medias);
    g.beginPath(); g.ellipse(px + l * 3, py + 1, 17, 10, 0, 0, 7); trazo('#17171c', 3);
  }
  // short
  g.beginPath(); g.roundRect(-36, -92, 72, 36, 9); trazo(ropa.short);
  // brazos
  const b = o.brazos ?? 0.2; // 0 = abajo, 1 = arriba
  for (const l of [-1, 1]) {
    const a = mezcla(1.25, -1.15, b) + (b < .4 ? p * l * .25 : 0), hx = l * 38, hy = -142, mx = hx + l * Math.cos(a) * 46, my = hy + Math.sin(a) * 46;
    linea(hx, hy, mx, my, 15, ropa.mangaLarga ? ropa.base : piel);
    linea(hx, hy, mezcla(hx, mx, .42), mezcla(hy, my, .42), 18, ropa.base);
    g.beginPath(); g.arc(mx, my, ropa.guantes ? 15 : 9, 0, 7); trazo(ropa.guantes ?? piel, 4);
  }
  // camiseta
  g.save(); g.beginPath(); g.roundRect(-40, -160, 80, 78, 15); g.fillStyle = ropa.base; g.fill(); g.clip();
  g.fillStyle = ropa.detalle;
  if (ropa.patron === 'franja') g.fillRect(-40, -134, 80, 27);
  if (ropa.patron === 'bastones') for (const x of [-31, -7, 17]) g.fillRect(x, -160, 14, 80);
  if (ropa.patron === 'banda') { g.beginPath(); const s = o.espalda ? -1 : 1; g.moveTo(-40 * s, -160); g.lineTo(-16 * s, -160); g.lineTo(40 * s, -104); g.lineTo(40 * s, -80); g.closePath(); g.fill(); }
  if (ropa.patron === 'liso') g.fillRect(-40, -160, 80, 7);
  if (ropa.patron === 'v') { g.beginPath(); g.moveTo(-40, -140); g.lineTo(0, -112); g.lineTo(40, -140); g.lineTo(40, -120); g.lineTo(0, -92); g.lineTo(-40, -120); g.fill(); }
  g.restore();
  g.beginPath(); g.roundRect(-40, -160, 80, 78, 15); g.lineWidth = 5; g.strokeStyle = NEGRO; g.stroke();
  if (o.numero && o.espalda) texto(o.numero, 0, -119, 38, ropa.numero, { borde: ropa.numero === '#ffffff' ? NEGRO : '#fff' });
  cabeza(o);
  g.restore();
}
function cabeza({ piel, pelo, colorPelo, espalda, cara }) {
  const cy = -207, r = 50;
  if (pelo === 'rulos') { g.beginPath(); g.arc(0, cy - 8, r + 15, 0, 7); trazo(colorPelo); }
  if (pelo === 'largo' && !espalda) { g.beginPath(); g.roundRect(-r - 7, cy - 34, 2 * r + 14, 92, 26); trazo(colorPelo); }
  for (const l of [-1, 1]) { g.beginPath(); g.arc(l * (r + 1), cy + 6, 11, 0, 7); trazo(piel, 4); }
  g.beginPath(); g.arc(0, cy, r, 0, 7); trazo(piel);
  const casco = (hasta) => { g.save(); g.beginPath(); g.arc(0, cy, r - 1, 0, 7); g.clip(); g.fillStyle = colorPelo; g.fillRect(-r, cy - r, r * 2, hasta); g.restore(); };
  const puas = () => { g.beginPath(); g.moveTo(-r - 3, cy - 4); for (let i = 0; i < 7; i++) { const x = -r + i * r / 3; g.lineTo(x, cy - 66 - (i % 2) * 6 + Math.abs(i - 3) * 9); g.lineTo(x + r / 6, cy - 34); } g.lineTo(r + 3, cy - 4); };
  if (espalda) {
    if (pelo === 'pelado') { casco(0); g.fillStyle = colorPelo; g.save(); g.beginPath(); g.arc(0, cy, r - 1, 0, 7); g.clip(); g.fillRect(-r, cy + 6, r * 2, 22); g.restore(); }
    else if (pelo === 'rulos') { g.beginPath(); g.arc(0, cy - 5, r + 11, 0, 7); g.fillStyle = colorPelo; g.fill(); }
    else if (pelo === 'puas') { puas(); g.arc(0, cy, r, -.1, Math.PI + .1); trazo(colorPelo); }
    else if (pelo === 'largo' || pelo === 'vincha') { g.beginPath(); g.roundRect(-r - 5, cy - r - 5, 2 * r + 10, 122, [55, 55, 24, 24]); trazo(colorPelo); }
    else casco(r * 2 - 22);
  } else {
    if (pelo === 'puas') { puas(); g.closePath(); trazo(colorPelo); }
    else if (pelo !== 'pelado') casco(31);
    g.fillStyle = NEGRO;
    for (const l of [-1, 1]) {
      g.beginPath(); g.ellipse(l * 18, cy + 2, 6, 9, 0, 0, 7); g.fill();
      g.beginPath(); g.moveTo(l * 9, cy - 13 + (cara === 'triste' ? -4 : 0)); g.lineTo(l * 28, cy - 14 + (cara === 'triste' ? 4 : 0)); g.lineWidth = 5; g.strokeStyle = NEGRO; g.stroke();
    }
    g.beginPath(); g.lineWidth = 5;
    if (cara === 'triste') g.arc(0, cy + 33, 12, Math.PI * 1.15, Math.PI * 1.85);
    else if (cara === 'grito') { g.ellipse(0, cy + 25, 13, 14, 0, 0, 7); g.fillStyle = '#7d1522'; g.fill(); }
    else g.arc(0, cy + 13, 15, .25, Math.PI - .25);
    g.stroke();
  }
  if (pelo === 'vincha') { g.beginPath(); g.moveTo(-r + 3, cy - 20); g.quadraticCurveTo(0, cy - 30, r - 3, cy - 20); g.lineWidth = 11; g.strokeStyle = '#fff'; g.stroke(); }
}
const ropaJugador = c => ({ ...c, medias: c.base });
const ROPA_ARQUERO = { patron: 'v', base: '#d3177b', detalle: '#ffd21f', short: '#1a2456', medias: '#ffd21f', guantes: '#ff7a1a', mangaLarga: true };
const PIELES = ['#e8b88f', '#c98d5f', '#8a5a38', '#d9a06f', '#f3cba6'], PELOS = ['#1d1410', '#4a2e1b', '#15100e', '#e3c25a'], CORTES = ['corto', 'largo', 'corto', 'rulos', 'puas', 'pelado'];
function aspecto(p) {
  if (p.idolo) return p.idolo;
  const n = p.look;
  return { piel: PIELES[n % 5], colorPelo: PELOS[(n / 5 | 0) % 4], pelo: CORTES[(n / 20 | 0) % 6] };
}
function pelota(x, y, r, giro) {
  g.save(); g.translate(x, y); g.rotate(giro);
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = '#fff'; g.fill(); g.save(); g.clip();
  g.fillStyle = NEGRO;
  const penta = (cx, cy, s, a) => { g.beginPath(); for (let i = 0; i < 5; i++) g.lineTo(cx + Math.cos(a + i * 1.2566) * s, cy + Math.sin(a + i * 1.2566) * s); g.fill(); };
  penta(0, 0, r * .38, -1.57);
  for (let i = 0; i < 5; i++) { const a = -1.57 + i * 1.2566; penta(Math.cos(a) * r * .95, Math.sin(a) * r * .95, r * .34, a); }
  g.restore(); g.lineWidth = 3; g.strokeStyle = NEGRO; g.stroke(); g.restore();
}

// ---------- escena ----------
function escena(t) {
  const d = t - faseDesde, p = foto.pateador, tiro = foto.tiro;
  const contacto = 600, vuelo = 520; // la patada suena con el mismo retraso
  const v = tiro ? limitar((d - contacto) / vuelo) : 0;
  const llego = tiro && v >= 1;
  const despues = llego ? d - contacto - vuelo : 0;
  const equipo = equipos[foto.equipo];

  arco(equipo.arquero, llego && tiro.gol ? { ...DESTINO[tiro.direccion], fuerza: Math.exp(-despues / 260) * Math.cos(despues / 90) } : null);

  // arquero
  const lado = tiro ? { izquierda: -1, medio: 0, derecha: 1 }[tiro.arquero] : 0;
  const s = tiro ? suave((d - contacto + 60) / 480) : 0;
  const caido = tiro ? limitar((d - contacto - 480) / 250) : 0;
  const salto = tiro ? Math.sin(limitar((d - contacto) / 620) * Math.PI) * (lado ? 80 : 45) : 0;
  const atajo = llego && !tiro.gol;
  const alto = salto + (lado ? 62 : 0) * s * (1 - caido * .55);
  muneco({
    x: W / 2 + lado * 118 * s, y: 928 - alto, alto,
    escala: .98, giro: lado * 1.15 * s, piel: '#a86e46', pelo: 'corto', colorPelo: '#15100e', ropa: ROPA_ARQUERO,
    paso: tiro ? 0 : Math.sin(t / 260) * .35, brazos: tiro ? mezcla(.45, .95, s) : .47 + Math.sin(t / 260) * .06,
    cara: llego ? (tiro.gol ? 'triste' : 'feliz') : tiro ? 'grito' : 'feliz',
  });

  // pelota
  if (foto.fase !== 'salida' || !tiro) {
    let x = PELOTA.x, y = PELOTA.y, r = 27, giro = 0;
    if (tiro && v > 0) {
      const b = DESTINO[tiro.direccion], e = 1 - (1 - v) ** 1.6;
      x = mezcla(x, b.x, e); y = mezcla(y, b.y, e) - Math.sin(v * Math.PI) * 60; r = mezcla(27, 19, e); giro = d / 60;
      if (llego && tiro.gol) { const c = limitar(despues / 450); y = mezcla(b.y, 888, c * c); giro = 0; }
      if (atajo) { const c = limitar(despues / 700), l = lado || 1; x = b.x + l * c * -210; y = b.y + 260 * c * c * 1.2 - Math.sin(c * Math.PI) * 80; r = mezcla(19, 25, c); }
    }
    g.fillStyle = 'rgba(0,0,0,.25)';
    if (!tiro || v === 0) { g.beginPath(); g.ellipse(x, y + 25, 26, 8, 0, 0, 7); g.fill(); }
    pelota(x, y, r, giro);
  }

  // pateador
  if (p) {
    let x = PIE.x, y = PIE.y, paso = 0, patada = 0, brazos = .16, espalda = true, cara;
    if (foto.fase === 'entrada') { x = mezcla(-150, PIE.x, limitar(d / 1200)); paso = d < 1200 ? Math.sin(d / 80) : 0; }
    if (foto.fase === 'salida') { x = PIE.x + d / 2000 * 900; paso = Math.sin(d / 80); }
    if (foto.fase === 'tiro') {
      const c = limitar(d / contacto);
      x = mezcla(PIE.x, PELOTA.x - 62, c); y = mezcla(PIE.y, PELOTA.y + 26, c); paso = c < 1 ? Math.sin(d / 60) : 0;
      patada = d > contacto - 120 ? Math.max(0, 1 - Math.abs(d - contacto - 60) / 260) : 0;
      if (llego && despues > 150) {
        espalda = false;
        if (tiro.gol) { y -= Math.abs(Math.sin(despues / 170)) * 55; brazos = 1; cara = 'grito'; } else { cara = 'triste'; brazos = .1; }
      }
    }
    const a = aspecto(p);
    muneco({ x, y, escala: 1.08, ropa: ropaJugador(equipos[p.equipo].camiseta), ...a, espalda, paso, patada, brazos, cara });
    texto('@' + p.nombre, Math.max(x, 190), y - 312, 38, '#fff', { borde: NEGRO, max: 360 });
    if (p.idolo) texto('con ' + p.idolo.nombre, x, y + 40, 32, '#ffd21f', { borde: NEGRO, max: 330 });
  }

  // resultado
  if (!tiro) golMostrado = false;
  if (llego) {
    if (!golMostrado) {
      golMostrado = true; sonar(tiro.gol ? 'gol' : 'atajo');
      if (tiro.gol) for (let i = 0; i < 160; i++) confeti.push({ x: W / 2 + (Math.random() - .5) * 700, y: 640 + Math.random() * 200, vx: (Math.random() - .5) * 900, vy: -Math.random() * 900, r: Math.random() * 7, c: Math.random() < .5 ? equipo.colores.principal : equipo.colores.secundario });
    }
    const z = despues < 250 ? .4 + suave(despues / 250) * .75 : 1.1 + Math.sin(despues / 120) * .04;
    g.save(); g.translate(W / 2, 1010); g.scale(z, z); g.rotate(-.03);
    texto(tiro.gol ? '¡GOOOL!' : '¡ATAJÓ!', 0, 0, 130, tiro.gol ? '#ffd21f' : '#ff5a6e', { borde: NEGRO });
    g.restore();
  }
}
function dibujarConfeti(dt) {
  confeti = confeti.filter(c => c.y < H + 20);
  while (confeti.length < 22) confeti.push({ x: Math.random() * W, y: -Math.random() * 1500, vx: 0, vy: 130, r: 0, c: '#ffd21f' });
  for (const c of confeti) {
    c.vy += (150 - c.vy) * dt * 1.8; c.vx *= 1 - dt * 1.5; c.x += c.vx * dt; c.y += c.vy * dt; c.r += dt * 4;
    g.fillStyle = c.c; g.fillRect(c.x, c.y, 16, 4 + Math.abs(Math.sin(c.r)) * 7);
  }
}

// ---------- carteles ----------
const clara = hex => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 > 150; };
function filas(lista, x, y, w, alto, conAvatar) {
  lista.forEach((f, i) => {
    const cy = y + i * alto, puesto = conAvatar ? i + 1 : ['🥇', '🥈', '🥉'][i] ?? i + 1;
    texto(puesto, x + 26, cy, 27, '#ffd21f');
    if (conAvatar) avatar(f, x + 62, cy, 17);
    const nx = x + (conAvatar ? 88 : 48), der = f.vip ? '⭐' : f.puntos ?? '';
    if (der !== '') texto(der, x + w - 14, cy, 28, '#ffd21f', { al: 'right' });
    texto(f.nombre, nx, cy, 28, '#fff', { al: 'left', max: w - (nx - x) - (der !== '' ? 30 + String(der).length * 15 : 14), min: 21 });
  });
}
function carteles(t) {
  const eq = equipos[foto.equipo], { principal, secundario } = eq.colores, p = foto.pateador;
  const oro = clara(secundario) ? secundario : '#ffffff';

  caja(-10, 98, W + 20, 58, 12, oro, '#10142c');
  texto(foto.modo === 'todos' ? 'ESCRIBÍ TU EQUIPO Y PATEÁS · ES GRATIS' : 'PATEAN LOS SEGUIDORES · ES GRATIS', W / 2, 128, 42, principal, { max: W - 60 });

  caja(110, 168, 860, 92, 26, principal, oro);
  if (p) {
    avatar(p, 166, 214, 38);
    texto('@' + p.nombre, 560, 198, 40, '#fff', { borde: NEGRO, max: 660 });
    const accion = foto.fase === 'eligiendo' ? 'está eligiendo con quién patea' : p.idolo ? `patea con ${p.idolo.nombre}` : foto.modo === 'todos' ? `patea para ${equipos[p.equipo].nombre}` : 'patea';
    texto(accion + (p.tiros > 1 ? ` · quedan ${p.tiros} tiros` : ''), 560, 238, 30, '#ffd21f', { borde: NEGRO, max: 660 });
  } else texto(foto.modo === 'todos' ? 'Escribí tu equipo para patear' : 'Escribí YO para patear', W / 2, 214, 44, '#fff', { borde: NEGRO });

  // PRÓXIMOS
  caja(8, 274, 350, 290, 22, oscuro, oro, 5);
  texto('PRÓXIMOS', 183, 302, 34, '#ffd21f');
  filas(foto.proximos, 8, 346, 350, 41, true);
  const mas = foto.enCola - foto.proximos.length;
  texto(mas > 0 ? `+${mas} esperando` : foto.enCola ? '' : 'Nadie en la fila', 183, mas > 0 ? 545 : 420, 25, '#ffd21f');

  // TOP DONADORES o tarjeta de regalo
  if (!tarjeta && tarjetas.length) { tarjeta = { ...tarjetas.shift(), desde: t }; sonar('regalo'); }
  if (tarjeta && t - tarjeta.desde > (tarjetas.length > 2 ? 1800 : 3500)) tarjeta = null;
  if (tarjeta) {
    const z = .85 + suave((t - tarjeta.desde) / 220) * .15;
    g.save(); g.translate(540, 419); g.scale(z, z); g.translate(-540, -419);
    caja(368, 274, 344, 290, 24, tarjeta.vip ? '#1f4fd0' : '#b3124f', '#fff');
    avatar(tarjeta.usuario, 540, 336, 44);
    texto(tarjeta.usuario.nombre, 540, 414, 36, '#ffd21f', { borde: NEGRO, max: 310 });
    texto(`mandó ${tarjeta.regalo} x${tarjeta.cantidad}`, 540, 466, 32, '#fff', { borde: NEGRO, max: 310 });
    texto(tarjeta.premio, 540, 518, 34, '#fff', { borde: NEGRO, max: 310 });
    g.restore();
  } else {
    caja(368, 274, 344, 184, 22, oscuro, oro, 5);
    texto('TOP DONADORES', 540, 302, 34, '#ffd21f');
    if (foto.donadores.length) filas(foto.donadores, 368, 346, 344, 42);
    else texto('Mandá una rosa 🌹', 540, 388, 30, '#fff', { max: 300 });
    const turno = Math.floor(t / 4000);
    if (foto.modo === 'todos' && foto.hinchadas.length && turno % 2) {
      caja(368, 468, 344, 96, 12, oscuro, oro, 5);
      texto('GOLES POR HINCHADA', 540, 490, 24, '#ffd21f');
      foto.hinchadas.forEach((h, i) => { const n = foto.hinchadas.length, a = 344 / n; texto(equipos[h.equipo].nombre, 368 + a * (i + .5), 519, 24, '#fff', { max: a - 12, min: 14 }); texto(h.goles, 368 + a * (i + .5), 546, 26, '#ffd21f'); });
    } else if (foto.frases.length) {
      caja(368, 468, 344, 96, 12, oro, '#10142c');
      dosLineas(foto.frases[turno % foto.frases.length], 540, 517, 31, principal, 318);
    }
  }

  // GOLEADORES
  caja(722, 274, 350, 290, 22, oscuro, oro, 5);
  texto('GOLEADORES', 897, 302, 34, '#ffd21f');
  if (foto.goleadores.length) filas(foto.goleadores, 722, 346, 350, 44);
  else texto('Todavía no hay goles', 897, 420, 27, '#fff');

  // preguntas
  const pasado = foto.pausado ? 0 : t - recibida;
  const conf = foto.fase === 'eligiendo' ? { ...p, resta: foto.resta, total: foto.total } : foto.eligiendo;
  const enTiro = foto.fase === 'tiro' && t - faseDesde > 1000;
  if (conf && !enTiro) {
    caja(-10, 938, W + 20, 92, 14, '#1d3fae', '#ffd21f');
    texto(`@${conf.nombre}, elegí tu ídolo:`, W / 2, 963, 34, '#ffd21f', { max: 1000 });
    texto(equipos[conf.equipo].idolos.map((i, n) => `${n + 1} ${i.nombre}`).join('   '), W / 2, 1003, 35, '#fff', { max: 1030 });
    reloj(1034, conf.resta - pasado, conf.total);
  }
  if (foto.fase === 'apuntando') {
    caja(-10, 1056, W + 20, 92, 14, '#fff', '#1b2a6b');
    texto(`@${p.nombre},`, W / 2, 1080, 32, '#1b2a6b', { max: 900 });
    texto('¿IZQUIERDA, MEDIO o DERECHA?', W / 2, 1120, 46, '#c1123f');
    reloj(1152, foto.resta - pasado, foto.total);
  }
  if (foto.fase === 'salida') {
    caja(-10, 1040, W + 20, 100, 14, '#10142c', '#ffd21f');
    texto(`@${p.nombre} no contestó`, W / 2, 1068, 34, '#ffd21f', { max: 1000 });
    texto('¡Pasa el que sigue!', W / 2, 1110, 40, '#fff');
  }
  if (foto.fase === 'esperando') {
    const z = 1 + Math.sin(t / 250) * .03;
    g.save(); g.translate(W / 2, 1160); g.scale(z, z);
    texto(foto.modo === 'todos' ? 'ESCRIBÍ TU EQUIPO' : 'ESCRIBÍ «YO»', 0, 0, 92, '#ffd21f', { borde: NEGRO, max: 980 });
    texto('y pateás el próximo penal', 0, 84, 48, '#fff', { borde: NEGRO });
    g.restore();
  }
  if (gracias && t - gracias.desde < gracias.ms && !conf && !enTiro) {
    caja(60, 938, W - 120, 86, 24, '#1c8c46', '#fff');
    texto(gracias.texto, W / 2, 982, 38, '#fff', { borde: NEGRO, max: W - 170 });
  }
  if (foto.pausado) {
    caja(240, 1180, 600, 110, 30, '#10142c', '#ffd21f');
    texto('YA VOLVEMOS', W / 2, 1237, 60, '#fff');
  }
}
function dosLineas(s, x, y, tam, color, max) {
  g.font = `${tam}px ${FUENTE}`;
  const palabras = s.split(' ');
  if (g.measureText(s).width <= max || palabras.length < 2) return texto(s, x, y, tam, color, { max });
  let corte = 1, mejor = 1e9;
  for (let i = 1; i < palabras.length; i++) {
    const m = Math.max(g.measureText(palabras.slice(0, i).join(' ')).width, g.measureText(palabras.slice(i).join(' ')).width);
    if (m < mejor) { mejor = m; corte = i; }
  }
  texto(palabras.slice(0, corte).join(' '), x, y - tam * .55, tam, color, { max });
  texto(palabras.slice(corte).join(' '), x, y + tam * .55, tam, color, { max });
}

let anterior = 0, congelado = 0;
function cuadro(t) {
  requestAnimationFrame(cuadro);
  const dt = Math.min(.05, (t - anterior) / 1000); anterior = t;
  if (!foto || !equipos) return;
  // En pausa se congela el reloj de la escena.
  if (foto.pausado) { congelado = foto.total - foto.resta; faseDesde = t - congelado; }
  g.drawImage(fondo(foto.equipo), 0, 0);
  banderas(t, equipos[foto.equipo].colores);
  escena(t);
  dibujarConfeti(dt);
  carteles(t);
}
document.fonts.load('40px Lilita').finally(() => { conectar(); requestAnimationFrame(cuadro); });
