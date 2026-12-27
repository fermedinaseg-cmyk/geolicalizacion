import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { Juego, leerDireccion } from '../juego.js';
import { Combos, LiveTikTok } from '../tiktok.js';

const leer = f => JSON.parse(fs.readFileSync(new URL('../' + f, import.meta.url)));
const u = n => ({ id: 'id' + n, nombre: 'user' + n });
function crear(cambios = {}, azar = () => 0.9) {
  let t = 1000;
  const j = new Juego({ equipos: leer('equipos.json'), config: { ...leer('config.ejemplo.json'), ...cambios }, ahora: () => t, azar });
  const pasar = ms => { for (let i = 0; i < ms; i += 100) { t += 100; j.tick(); } };
  return { j, pasar, ids: () => j.cola.map(x => x.id) };
}

test('entiende las direcciones', () => {
  for (const [t, d] of [['Izquierda', 'izquierda'], ['MEDIO!!', 'medio'], ['a la derecha', 'derecha'], ['izq', 'izquierda'], ['izquierda o derecha', null], ['yo', null]]) assert.equal(leerDireccion(t), d, t);
});

test('se anota con yo, una sola vez, y patea hasta el gol', () => {
  const { j, pasar } = crear();
  j.comentario(u(1), 'Yoooo'); j.comentario(u(1), 'yo'); j.comentario(u(2), 'hola'); j.comentario(u(3), 'yo quiero');
  assert.equal(j.cola.length, 2);
  pasar(1700);
  assert.equal(j.fase, 'apuntando');
  j.comentario(u(3), 'izquierda');
  assert.equal(j.fase, 'apuntando', 'otro no puede patear por él');
  j.comentario(u(1), 'izquierda');
  assert.equal(j.tiro.gol, true);
  assert.notEqual(j.tiro.arquero, 'izquierda');
  assert.equal(j.foto().goleadores[0].puntos, 1);
  pasar(3700);
  assert.equal(j.pateador.id, 'id3');
});

test('si ataja, el arquero va a la pelota y no suma gol', () => {
  const { j, pasar } = crear({}, () => 0.1);
  j.comentario(u(1), 'yo'); pasar(1700); j.comentario(u(1), 'medio');
  assert.deepEqual([j.tiro.gol, j.tiro.arquero], [false, 'medio']);
  assert.equal(j.goleadores.size, 0);
});

test('si no contesta pasa el siguiente', () => {
  const { j, pasar } = crear();
  j.comentario(u(1), 'yo'); j.comentario(u(2), 'yo');
  pasar(1700 + 12000 + 2000);
  assert.equal(j.pateador.id, 'id2');
});

test('las rosas adelantan y con 10 acumuladas elige ídolo', () => {
  const { j, ids } = crear();
  for (let i = 1; i <= 8; i++) j.comentario(u(i), 'yo');
  j.regalo(u(8), { cantidad: 5, monedas: 5 });
  assert.equal(ids().indexOf('id8'), 2);
  j.regalo(u(8), { cantidad: 5, monedas: 5 });
  assert.equal(ids()[0], 'id8');
  j.regalo(u(7), { monedas: 10 });
  assert.deepEqual(ids().slice(0, 2), ['id8', 'id7'], 'VIP por orden de llegada');
  j.regalo(u(6), { monedas: 9 });
  assert.equal(ids()[2], 'id6', 'no pasa a los VIP');
  j.comentario(u(8), '3');
  assert.equal(j.cola[0].idolo.nombre, 'El Matador');
  assert.equal(j.foto().eligiendo.id, 'id7', 'ahora elige el segundo VIP');
  assert.equal(j.foto().donadores[0].puntos, 10);
});

test('sin elegir ídolo a tiempo se asigna uno y puede patear', () => {
  const { j, pasar } = crear();
  j.regalo(u(1), { monedas: 10 });
  pasar(1700);
  assert.equal(j.fase, 'eligiendo');
  pasar(15100);
  assert.equal(j.fase, 'apuntando');
  assert.ok(j.pateador.idolo);
});

test('regalo grande da tres tiros', () => {
  const { j, pasar } = crear();
  j.regalo(u(1), { monedas: 100 });
  j.comentario(u(1), '1');
  pasar(1700);
  for (let i = 0; i < 3; i++) { assert.equal(j.fase, 'apuntando'); j.comentario(u(1), 'derecha'); pasar(3700); }
  assert.equal(j.fase, 'esperando');
  assert.equal(j.foto().goleadores[0].puntos, 3);
});

test('modo todos: cada uno con su equipo', () => {
  const { j, pasar } = crear({ modo: 'todos' });
  j.comentario(u(1), 'vamos River!'); j.comentario(u(2), 'real madrid');
  assert.deepEqual(j.cola.map(x => x.equipo), ['river', 'realmadrid']);
  pasar(1700); j.comentario(u(1), 'medio');
  assert.deepEqual(j.foto().hinchadas, [{ equipo: 'river', goles: 1 }]);
  j.configurar({ modo: 'unico', equipo: 'boca' });
  assert.equal(j.cola[0].equipo, 'boca');
});

test('la pausa no consume el tiempo del pateador', () => {
  const { j, pasar } = crear();
  j.comentario(u(1), 'yo'); pasar(1700);
  const antes = j.foto().resta;
  j.pausar(true); pasar(60000);
  assert.equal(j.foto().resta, antes);
  j.pausar(false);
  assert.equal(j.foto().resta, antes);
});

test('nombres bloqueados', () => {
  const { j } = crear({ palabrasBloqueadas: ['feo'] });
  j.comentario({ id: 'x', nombre: 'Muy Féo' }, 'yo');
  assert.equal(j.cola.length, 0);
  j.regalo({ id: 'x', nombre: 'Muy Féo' }, { monedas: 1 });
  assert.equal(j.cola[0].nombre, 'Anónimo');
});

const rosa = (repeatCount, repeatEnd, groupId = '1') => ({ user: { id: '7', nickname: 'Ana' }, giftId: '5655', groupId, repeatCount, repeatEnd, gift: { name: 'Rose', type: 1, diamondCount: 1 } });

test('un combo se cobra una sola vez', () => {
  const c = [];
  const k = new Combos((_, r) => c.push(r.monedas));
  k.recibir(rosa(1, 0)); k.recibir(rosa(4, 0)); k.recibir(rosa(5, 1)); k.recibir(rosa(5, 1));
  assert.deepEqual(c, [5]);
  k.recibir({ ...rosa(1, 0), gift: { name: 'León', type: 2, diamondCount: 29999 } });
  assert.deepEqual(c, [5, 29999]);
});

test('combo sin cierre se cobra igual, y el cierre tardío suma sólo la diferencia', async () => {
  const c = [];
  const k = new Combos((_, r) => c.push(r.monedas), 20);
  k.recibir(rosa(3, 0));
  await new Promise(r => setTimeout(r, 50));
  k.recibir(rosa(5, 1));
  assert.deepEqual(c, [3, 2]);
});

test('traduce los mensajes de TikTok y descarta repetidos', async () => {
  const falso = Object.assign(new EventEmitter(), { connect: async () => {}, disconnect: async () => {} });
  const live = new LiveTikTok(async () => falso);
  const oidos = [];
  live.on('comentario', (x, t) => oidos.push([x, t]));
  await live.conectar('alguien');
  assert.equal(live.estado.conectado, true);
  const m = { common: { msgId: '9' }, content: 'yo', user: { id: '1', nickname: 'Ana', avatarThumb: { urlList: ['https://x/a.webp'] } } };
  falso.emit('chat', m); falso.emit('chat', m);
  assert.deepEqual(oidos, [[{ id: '1', nombre: 'Ana', avatar: 'https://x/a.webp' }, 'yo']]);
  live.desconectar();
});
