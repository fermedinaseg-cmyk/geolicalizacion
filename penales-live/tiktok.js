// Conexión al live. Traduce los mensajes de TikTok a comentario/regalo/seguidor.
import { EventEmitter } from 'node:events';

const url = img => (img?.urlList ?? img?.mUrls ?? img?.url ?? img?.urls ?? [])[0] ?? null;

export function leerUsuario(u) {
  if (!u) return null;
  const id = u.id || u.userId || u.displayId || u.uniqueId;
  return id ? { id: String(id), nombre: u.nickname || u.displayId || u.uniqueId, avatar: url(u.avatarThumb ?? u.profilePicture) } : null;
}

// Los combos ("Rosa x5") llegan como varios mensajes con el total acumulado.
// Se cobra una vez al terminar; si el cierre se pierde, se cobra a los `espera` ms.
export class Combos {
  constructor(alCobrar, espera = 8000) {
    this.alCobrar = alCobrar;
    this.espera = espera;
    this.abiertos = new Map();
  }

  recibir(m) {
    const usuario = leerUsuario(m.user);
    if (!usuario) return;
    const g = m.gift ?? m.giftDetails ?? {};
    const nombre = g.name || g.giftName || 'Regalo';
    const valor = Number(g.diamondCount) || 1;
    const cantidad = Math.max(1, Number(m.repeatCount) || 1);
    const esCombo = Number(g.type ?? g.giftType) === 1;
    const cobrar = n => this.alCobrar(usuario, { nombre, cantidad: n, monedas: n * valor });
    if (!esCombo) return cobrar(cantidad);

    const clave = `${usuario.id}/${m.giftId}/${m.groupId}`;
    const c = this.abiertos.get(clave) ?? { visto: 0, cobrado: 0 };
    this.abiertos.set(clave, c);
    c.visto = Math.max(c.visto, cantidad);
    clearTimeout(c.reloj);
    const cerrar = () => {
      const n = c.visto - c.cobrado;
      c.cobrado = c.visto;
      if (n > 0) cobrar(n);
      // Se recuerda un rato por si llega repetido.
      c.reloj = setTimeout(() => this.abiertos.delete(clave), 120000);
      c.reloj.unref?.();
    };
    if (m.repeatEnd) cerrar();
    else c.reloj = setTimeout(cerrar, this.espera);
  }
}

export class LiveTikTok extends EventEmitter {
  constructor(crear) {
    super();
    this.crear = crear; // inyectable para los tests
    this.estado = { conectado: false, texto: 'Sin conectar' };
    this.combos = new Combos((u, r) => this.emit('regalo', u, r));
    this.turno = 0;
    this.vistos = new Set();
  }

  #estado(conectado, texto) {
    this.estado = { conectado, texto };
    this.emit('estado', this.estado);
  }

  #repetido(m) {
    const id = m.common?.msgId;
    if (!id || id === '0') return false;
    if (this.vistos.has(id)) return true;
    this.vistos.add(id);
    if (this.vistos.size > 5000) this.vistos.delete(this.vistos.values().next().value);
    return false;
  }

  desconectar() {
    this.turno++;
    clearTimeout(this.reintento);
    const c = this.conexion;
    this.conexion = null;
    Promise.resolve(c?.disconnect?.()).catch(() => {});
    this.#estado(false, 'Desconectado');
  }

  async conectar(usuario, apiKey, intento = 0) {
    this.desconectar();
    const turno = this.turno;
    const vigente = () => turno === this.turno;
    const reintentar = motivo => {
      if (!vigente()) return;
      const s = Math.min(120, 15 * 2 ** intento);
      this.#estado(false, `${motivo}. Reintento en ${s} s`);
      clearTimeout(this.reintento);
      this.reintento = setTimeout(() => this.conectar(usuario, apiKey, intento + 1), s * 1000);
    };
    this.#estado(false, `Conectando con @${usuario}...`);
    try {
      const c = await this.crear(usuario, apiKey);
      if (!vigente()) return;
      this.conexion = c;
      const oir = (evento, fn) => c.on(evento, m => {
        if (!vigente() || this.#repetido(m)) return;
        try { fn(m); } catch (e) { console.error(`Error procesando ${evento}:`, e); }
      });
      oir('chat', m => this.emit('comentario', leerUsuario(m.user), m.content ?? m.comment ?? ''));
      oir('gift', m => this.combos.recibir(m));
      oir('follow', m => this.emit('seguidor', leerUsuario(m.user)));
      c.on('error', e => console.error('TikTok:', e?.info ?? e?.message ?? e));
      c.on('disconnected', () => reintentar('Se cortó la conexión'));
      c.on('streamEnd', () => reintentar('El live terminó'));
      await c.connect();
      if (!vigente()) return void Promise.resolve(c.disconnect()).catch(() => {});
      intento = 0;
      this.#estado(true, `Conectado al live de @${usuario}`);
    } catch (e) {
      const offline = /online|offline|not live/i.test(`${e?.name} ${e?.message}`);
      reintentar(offline ? `@${usuario} no está en vivo todavía` : `No se pudo conectar (${String(e?.message ?? e).slice(0, 140)})`);
    }
  }
}

export async function crearConexion(usuario, apiKey) {
  const { TikTokLiveConnection } = await import('tiktok-live-connector');
  // processInitialData: false evita volver a contar regalos viejos al reconectar.
  return new TikTokLiveConnection(usuario, { processInitialData: false, ...(apiKey ? { apiKey } : {}) });
}
