// Lógica del juego. No sabe nada de TikTok ni de la pantalla:
// recibe comentarios/regalos/follows y expone una "foto" del estado.
import { EventEmitter } from 'node:events';

const MS = { entrada: 1500, tiro: 3600, salida: 2000, gracias: 4000 };

export function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function leerDireccion(texto) {
  const t = normalizar(texto);
  const halladas = new Set();
  if (/\b(izq|izquierd[ao]|iz)\b/.test(t)) halladas.add('izquierda');
  if (/\b(med|medio|centro|al medio)\b/.test(t)) halladas.add('medio');
  if (/\b(der|derech[ao])\b/.test(t)) halladas.add('derecha');
  return halladas.size === 1 ? [...halladas][0] : null; // "izquierda o derecha" no cuenta
}

const quiereJugar = t => /^(y+o+|u+o+)(\s|$)/.test(t); // yo, yooo, yo quiero...

export class Juego extends EventEmitter {
  constructor({ equipos, config, ahora = Date.now, azar = Math.random, previo = {} }) {
    super();
    Object.assign(this, { equipos, config, ahora, azar });
    this.cola = [];
    this.pateador = null;
    this.fase = 'esperando';
    this.fin = 0;
    this.total = 0;
    this.pausado = false;
    this.tiro = null;
    this.nuevosSeguidores = [];
    this.donadores = new Map(previo.donadores ?? []);
    this.goleadores = new Map(previo.goleadores ?? []);
    this.golesEquipo = new Map(previo.golesEquipo ?? []);
  }

  // ---------- entradas ----------
  comentario(usuario, texto) {
    const u = this.#limpiar(usuario);
    if (!u) return;
    const t = normalizar(texto);
    const p = this.pateador;

    if (p?.id === u.id) {
      if (this.fase === 'eligiendo') return void this.#elegirIdolo(p, t);
      if (this.fase === 'apuntando') {
        const direccion = leerDireccion(texto);
        if (direccion) return this.#patear(direccion);
      }
    }
    const enCola = this.cola.find(x => x.id === u.id);
    if (enCola) {
      const equipo = this.#equipoDicho(t);
      if (equipo && equipo !== enCola.equipo) {
        enCola.equipo = equipo;
        enCola.idolo = null; // los ídolos son de cada equipo
        this.#abrirEleccion();
        this.#cambio();
      }
      if (enCola.finIdolo) this.#elegirIdolo(enCola, t);
      return;
    }
    const equipo = this.#equipoDicho(t);
    if (quiereJugar(t) || equipo) this.#sumar(u, equipo);
  }

  // `monedas` es el total de este envío (valor del regalo x cantidad).
  regalo(usuario, { nombre = 'Regalo', cantidad = 1, monedas = 1 } = {}) {
    const u = this.#limpiar(usuario, true);
    if (!u || !(monedas > 0)) return;
    const d = this.donadores.get(u.id) ?? { nombre: u.nombre, puntos: 0 };
    d.nombre = u.nombre;
    d.puntos += monedas;
    this.donadores.set(u.id, d);

    // El que está pateando también puede donar: queda anotado para el próximo.
    const j = this.cola.find(x => x.id === u.id) ?? this.#sumar(u, null);
    j.monedas += monedas;
    const { monedasIdolo, monedasTripleTiro } = this.config;
    let premio;
    if (j.monedas >= monedasIdolo) {
      if (!j.vip) {
        this.#mover(j, this.cola.filter(x => x.vip).length);
        j.vip = true;
      }
      premio = '¡elige ídolo!';
      if (j.monedas >= monedasTripleTiro) {
        j.tiros = 3;
        premio = '¡ídolo y 3 tiros!';
      }
      this.#abrirEleccion();
    } else {
      const antes = this.cola.indexOf(j);
      const destino = Math.max(this.cola.filter(x => x.vip).length, antes - monedas);
      this.#mover(j, destino);
      const n = antes - destino;
      premio = n > 0 ? `¡adelanta ${n} ${n === 1 ? 'puesto' : 'puestos'}!` : '¡gracias!';
    }
    this.emit('evento', { tipo: 'regalo', usuario: u, regalo: nombre, cantidad, monedas, premio, vip: j.vip });
    this.#cambio();
  }

  seguidor(usuario) {
    const u = this.#limpiar(usuario);
    if (u && !this.nuevosSeguidores.includes(u.nombre)) this.nuevosSeguidores.push(u.nombre);
  }

  // ---------- control del streamer ----------
  pausar(si) {
    if (si === this.pausado) return;
    const t = this.ahora();
    if (si) this.pausaDesde = t;
    else {
      // Corre los relojes lo que duró la pausa.
      const d = t - this.pausaDesde;
      this.fin += d;
      for (const j of this.cola) if (j.finIdolo) j.finIdolo += d;
    }
    this.pausado = si;
    this.#cambio();
  }

  saltar() {
    if (this.pateador && this.fase !== 'tiro') this.#fase('salida', MS.salida);
  }

  quitar(id) {
    this.cola = this.cola.filter(x => x.id !== id);
    this.#abrirEleccion();
    this.#cambio();
  }

  configurar(cambios) {
    const antes = `${this.config.equipo}/${this.config.modo}`;
    Object.assign(this.config, cambios);
    if (antes !== `${this.config.equipo}/${this.config.modo}` && this.config.modo === 'unico') {
      for (const j of this.cola) {
        if (j.equipo === this.config.equipo) continue;
        j.equipo = this.config.equipo;
        j.idolo = null;
      }
      this.#abrirEleccion();
    }
    this.#cambio();
  }

  reiniciarTablas() {
    this.donadores.clear();
    this.goleadores.clear();
    this.golesEquipo.clear();
    this.#cambio();
  }

  // ---------- reloj: llamar varias veces por segundo ----------
  tick() {
    if (this.pausado) return;
    const t = this.ahora();

    if (this.nuevosSeguidores.length && t >= (this.proximoGracias ?? 0)) {
      const [a, b, ...mas] = this.nuevosSeguidores.splice(0).map(n => '@' + n);
      const texto = !b ? a : !mas.length ? `${a} y ${b}` : `${a}, ${b} y ${mas.length} más`;
      this.proximoGracias = t + MS.gracias + 1000;
      this.emit('evento', { tipo: 'gracias', texto: `¡Gracias, ${texto}!`, ms: MS.gracias });
    }
    const elige = this.cola.find(x => x.finIdolo);
    if (elige && t >= elige.finIdolo) this.#asignarIdolo(elige, this.#alAzar(this.equipos[elige.equipo].idolos));

    if (this.fase === 'esperando') {
      if (this.cola.length) this.#siguiente();
      return;
    }
    if (t < this.fin) return;
    const p = this.pateador;
    switch (this.fase) {
      case 'entrada':
        if (p.vip && !p.idolo) return this.#fase('eligiendo', this.config.segundosParaElegirIdolo * 1000);
        return this.#apuntar();
      case 'eligiendo':
        return this.#asignarIdolo(p, this.#alAzar(this.equipos[p.equipo].idolos));
      case 'apuntando':
        return this.#fase('salida', MS.salida);
      case 'tiro':
        if (p.tiros > 1) { p.tiros--; return this.#apuntar(); }
        return this.#siguiente();
      case 'salida':
        return this.#siguiente();
    }
  }

  // ---------- salida ----------
  foto() {
    const t = this.pausado ? this.pausaDesde : this.ahora();
    const elige = this.cola.find(x => x.finIdolo);
    const top = (mapa, n) => [...mapa.values()].sort((a, b) => b.puntos - a.puntos).slice(0, n);
    const ver = j => j && { id: j.id, nombre: j.nombre, avatar: j.avatar, equipo: j.equipo, vip: j.vip, idolo: j.idolo, tiros: j.tiros, look: j.look };
    return {
      fase: this.fase, resta: Math.max(0, this.fin - t), total: this.total, pausado: this.pausado,
      pateador: ver(this.pateador), tiro: this.tiro,
      eligiendo: elige ? { ...ver(elige), resta: Math.max(0, elige.finIdolo - t), total: this.config.segundosParaElegirIdolo * 1000 } : null,
      proximos: this.cola.slice(0, 5).map(ver), enCola: this.cola.length,
      donadores: top(this.donadores, 3), goleadores: top(this.goleadores, 5),
      hinchadas: [...this.golesEquipo].map(([equipo, goles]) => ({ equipo, goles })).sort((a, b) => b.goles - a.goles).slice(0, 3),
      modo: this.config.modo,
      equipo: this.config.modo === 'todos' && this.pateador ? this.pateador.equipo : this.config.equipo,
      frases: this.config.modo === 'todos' ? this.config.frases.map(f => f.replace(/ESCRIBÍ YO/i, 'ESCRIBÍ TU EQUIPO')) : this.config.frases,
    };
  }

  guardable() {
    return { donadores: [...this.donadores], goleadores: [...this.goleadores], golesEquipo: [...this.golesEquipo] };
  }

  // ---------- interno ----------
  #cambio() { this.emit('cambio'); }

  #fase(fase, ms) {
    this.fase = fase;
    this.total = ms;
    this.fin = this.ahora() + ms;
    this.#cambio();
  }

  #limpiar(u, pagó = false) {
    if (!u?.id) return null;
    let nombre = String(u.nombre || 'Anónimo').replace(/\s+/g, ' ').trim().slice(0, 40);
    const n = normalizar(nombre);
    if ((this.config.palabrasBloqueadas ?? []).some(p => normalizar(p) && n.includes(normalizar(p)))) {
      if (!pagó) return null;
      nombre = 'Anónimo'; // si donó juega igual, pero no se muestra el nombre
    }
    return { id: String(u.id), nombre, avatar: u.avatar || null };
  }

  #equipoDicho(t) {
    if (this.config.modo !== 'todos') return null;
    // El alias más largo gana ("real madrid" antes que "madrid").
    let mejor = null, largo = 0;
    for (const [clave, e] of Object.entries(this.equipos)) {
      for (const a of e.alias) {
        const n = normalizar(a);
        if (n.length > largo && ` ${t} `.includes(` ${n} `)) { mejor = clave; largo = n.length; }
      }
    }
    return mejor;
  }

  #sumar(u, equipo) {
    const claves = Object.keys(this.equipos);
    const j = {
      ...u, vip: false, monedas: 0, tiros: 1, idolo: null, finIdolo: 0,
      equipo: equipo ?? (this.config.modo === 'todos' ? this.#alAzar(claves) : this.config.equipo),
      look: Math.floor(this.azar() * 1000),
    };
    this.cola.push(j);
    this.#cambio();
    return j;
  }

  #mover(j, destino) {
    this.cola.splice(this.cola.indexOf(j), 1);
    this.cola.splice(destino, 0, j);
  }

  #alAzar(lista) { return lista[Math.floor(this.azar() * lista.length)]; }

  // Un solo VIP a la vez ve el cartel de elegir ídolo.
  #abrirEleccion() {
    if (this.cola.some(x => x.finIdolo && !x.idolo)) return;
    const j = this.cola.find(x => x.vip && !x.idolo);
    if (j) j.finIdolo = this.ahora() + this.config.segundosParaElegirIdolo * 1000;
  }

  #elegirIdolo(j, t) {
    const { idolos } = this.equipos[j.equipo];
    const n = t.match(/^(\d)\b/);
    const idolo = n ? idolos[n[1] - 1] : idolos.find(i => {
      const nombre = normalizar(i.nombre);
      return ` ${t} `.includes(` ${nombre.replace(/^(el|la|don) /, '')} `);
    });
    if (idolo) this.#asignarIdolo(j, idolo);
  }

  #asignarIdolo(j, idolo) {
    j.idolo = idolo;
    j.finIdolo = 0;
    this.#abrirEleccion();
    if (j === this.pateador && this.fase === 'eligiendo') return this.#apuntar();
    this.#cambio();
  }

  #siguiente() {
    this.tiro = null;
    this.pateador = this.cola.shift() ?? null;
    if (!this.pateador) return this.#fase('esperando', 0);
    this.pateador.finIdolo = 0;
    this.#abrirEleccion();
    this.#fase('entrada', MS.entrada);
  }

  #apuntar() {
    this.tiro = null;
    this.#fase('apuntando', this.config.segundosParaPatear * 1000);
  }

  #patear(direccion) {
    const p = this.pateador;
    const gol = this.azar() >= this.config.probabilidadAtajada;
    const otras = ['izquierda', 'medio', 'derecha'].filter(d => d !== direccion);
    this.tiro = { direccion, gol, arquero: gol ? this.#alAzar(otras) : direccion };
    if (gol) {
      const g = this.goleadores.get(p.id) ?? { nombre: p.nombre, puntos: 0 };
      g.puntos++;
      this.goleadores.set(p.id, g);
      this.golesEquipo.set(p.equipo, (this.golesEquipo.get(p.equipo) ?? 0) + 1);
    }
    this.#fase('tiro', MS.tiro);
  }
}
