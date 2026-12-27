import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Juego } from './juego.js';
import { LiveTikTok, crearConexion } from './tiktok.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const enDir = f => path.join(DIR, f);
const DATOS = process.env.PENALES_DATOS || DIR; // dónde se guardan config.json y estado.json
const leer = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const guardar = (f, d) => {
  const destino = path.join(DATOS, f);
  fs.writeFileSync(destino + '.tmp', JSON.stringify(d, null, 2));
  fs.renameSync(destino + '.tmp', destino);
};
const leerSiHay = f => {
  const p = path.join(DATOS, f);
  if (!fs.existsSync(p)) return {};
  try { return leer(p); } catch (e) {
    console.error(`\n${f} tiene un error de formato: ${e.message}\nCorregilo (o borralo para empezar de cero) y volvé a abrir.\n`);
    process.exit(1);
  }
};

const equipos = leer(enDir('equipos.json'));
const config = { ...leer(enDir('config.ejemplo.json')), ...leerSiHay('config.json') };
if (!equipos[config.equipo]) config.equipo = Object.keys(equipos)[0];
const PUERTO = Number(process.env.PORT) || config.puerto;

const juego = new Juego({ equipos, config, previo: leerSiHay('estado.json') });
const live = new LiveTikTok(crearConexion);
live.on('comentario', (u, t) => juego.comentario(u, t));
live.on('regalo', (u, r) => juego.regalo(u, r));
live.on('seguidor', u => juego.seguidor(u));

// ---------- web ----------
const ARCHIVOS = {
  '/': ['public/juego.html', 'text/html; charset=utf-8'],
  '/juego.js': ['public/juego.js', 'text/javascript; charset=utf-8'],
  '/panel': ['public/panel.html', 'text/html; charset=utf-8'],
  '/fuente.woff2': ['node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2', 'font/woff2'],
};
const web = http.createServer((req, res) => {
  const a = ARCHIVOS[req.url.split('?')[0]];
  if (!a) return res.writeHead(404).end('No existe');
  fs.readFile(enDir(a[0]), (e, datos) => {
    if (e) return res.writeHead(500).end('Falta un archivo. ¿Corriste npm install?');
    res.writeHead(200, { 'content-type': a[1], 'cache-control': 'no-store' }).end(datos);
  });
});

// Sólo páginas de este mismo servidor pueden manejar el juego.
const permitidos = [`http://localhost:${PUERTO}`, `http://127.0.0.1:${PUERTO}`];
const wss = new WebSocketServer({ server: web, verifyClient: ({ origin }) => permitidos.includes(origin) });
wss.on('error', () => {}); // lo informa web.on('error')
const enviar = m => {
  const s = JSON.stringify(m);
  for (const c of wss.clients) if (c.readyState === 1) c.send(s);
};
const ajustes = () => {
  const { eulerApiKey, ...resto } = config; // la clave no sale del servidor
  return { tipo: 'ajustes', config: resto, tieneClave: Boolean(eulerApiKey), live: live.estado };
};

let pendiente = false;
juego.on('cambio', () => {
  if (pendiente) return;
  pendiente = true;
  setImmediate(() => { pendiente = false; enviar({ tipo: 'foto', foto: juego.foto() }); });
});
juego.on('evento', e => enviar({ tipo: 'evento', evento: e }));
live.on('estado', e => { console.log(e.texto); enviar(ajustes()); });

const NUMEROS = { segundosParaPatear: [5, 60], segundosParaElegirIdolo: [5, 60], probabilidadAtajada: [0, 1], monedasIdolo: [1, 100000], monedasTripleTiro: [1, 100000] };
const falso = n => ({ id: `prueba-${n}`, nombre: `Prueba ${n}` });
const alAzar = l => l[Math.floor(Math.random() * l.length)];

const acciones = {
  conectar({ usuario, clave }) {
    const u = String(usuario ?? '').trim().replace(/^https?:\/\/(www\.)?tiktok\.com\//, '').replace(/^@/, '').split(/[/?]/)[0];
    if (!/^[\w.]{2,30}$/.test(u)) return;
    config.usuario = u;
    if (clave) config.eulerApiKey = String(clave).trim();
    guardar('config.json', config);
    live.conectar(u, config.eulerApiKey);
  },
  desconectar() { live.desconectar(); },
  ajustar({ cambios = {} }) {
    const ok = {};
    if (equipos[cambios.equipo]) ok.equipo = cambios.equipo;
    if (['unico', 'todos'].includes(cambios.modo)) ok.modo = cambios.modo;
    for (const [k, [min, max]] of Object.entries(NUMEROS)) {
      const n = Number(cambios[k]);
      if (cambios[k] !== undefined && cambios[k] !== '' && Number.isFinite(n)) ok[k] = Math.min(max, Math.max(min, n));
    }
    for (const k of ['frases', 'palabrasBloqueadas']) {
      if (Array.isArray(cambios[k])) ok[k] = cambios[k].map(x => String(x).trim()).filter(Boolean).slice(0, 100);
    }
    juego.configurar(ok);
    guardar('config.json', config);
    enviar(ajustes());
  },
  pausar({ si }) { juego.pausar(Boolean(si)); },
  saltar() { juego.saltar(); },
  quitar({ id }) { juego.quitar(id); },
  reiniciar() { juego.reiniciarTablas(); },
  // Pruebas sin estar en vivo
  prueba({ que }) {
    const u = falso(1 + Math.floor(Math.random() * 40));
    if (que === 'yo') juego.comentario(u, config.modo === 'todos' ? equipos[alAzar(Object.keys(equipos))].alias[0] : 'yo');
    if (que === 'rosa') juego.regalo(u, { nombre: 'Rosa', cantidad: 5, monedas: 5 });
    if (que === 'idolo') juego.regalo(u, { nombre: 'Rosa', cantidad: config.monedasIdolo, monedas: config.monedasIdolo });
    if (que === 'triple') juego.regalo(u, { nombre: 'Confeti', cantidad: 1, monedas: config.monedasTripleTiro });
    if (que === 'seguidor') juego.seguidor(u);
    if (['izquierda', 'medio', 'derecha'].includes(que) && juego.pateador) juego.comentario(juego.pateador, que);
    if (/^[1-4]$/.test(que)) {
      const j = juego.fase === 'eligiendo' ? juego.pateador : juego.cola.find(x => x.finIdolo);
      if (j) juego.comentario(j, que);
    }
  },
};

wss.on('connection', ws => {
  ws.on('error', () => {});
  ws.send(JSON.stringify({ tipo: 'equipos', equipos }));
  ws.send(JSON.stringify(ajustes()));
  ws.send(JSON.stringify({ tipo: 'foto', foto: juego.foto() }));
  ws.on('message', datos => {
    try {
      const m = JSON.parse(datos);
      if (Object.hasOwn(acciones, m.accion)) acciones[m.accion](m);
    } catch (e) { console.error('Orden inválida del panel:', e.message); }
  });
});

setInterval(() => juego.tick(), 100);
let ultimo = JSON.stringify(juego.guardable());
const respaldar = () => {
  const s = JSON.stringify(juego.guardable());
  if (s === ultimo) return;
  try { guardar('estado.json', juego.guardable()); ultimo = s; } catch (e) { console.error('No pude guardar las tablas:', e.message); }
};
setInterval(respaldar, 5000);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { respaldar(); process.exit(0); });

web.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `El puerto ${PUERTO} está ocupado. ¿Ya lo tenés abierto?` : e);
  process.exit(1);
});
web.listen(PUERTO, '127.0.0.1', () => {
  console.log(`\nPENALES LIVE\n  Juego (para OBS / LIVE Studio): http://localhost:${PUERTO}\n  Panel de control:               http://localhost:${PUERTO}/panel\n`);
  if (config.usuario) live.conectar(config.usuario, config.eulerApiKey);
});
