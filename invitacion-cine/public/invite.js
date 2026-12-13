// La invitación que ve quien abre el enlace, en escenas como historias:
// portada -> mensaje con voz (palabra por palabra) -> frase -> pregunta Sí/No
// -> entrada con talón para cortar -> final con cuenta regresiva y acciones.
(function () {
  const $ = (id) => document.getElementById(id);
  const SCENES = ['splash', 'msg', 'tag', 'ask', 'ticket', 'final'];
  const SEG = { msg: 0, tag: 1, ask: 2, ticket: 3 };
  const NO_TEXTS = ['No', '¿Seguro?', 'Piénsalo bien…', '¿De verdad?'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let inv = null; let opts = {}; let timers = []; let muted = false; let fxStop = null;
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const every = (fn, ms) => { const t = setInterval(fn, ms); timers.push(t); return t; };
  const clearTimers = () => { timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); timers = []; };
  const stopVoice = () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); };
  const fmtShort = (d) => new Date(d).toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtLong = (d) => new Date(d).toLocaleString('es-BO', { dateStyle: 'full', timeStyle: 'short' });

  // ---------- partículas doradas ----------
  function startFx() {
    if (reduced) return () => {};
    const cv = $('fx'); const ctx = cv.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    size(); addEventListener('resize', size);
    const color = getComputedStyle($('inv')).getPropertyValue('--c').trim() || '#ffe27a';
    const make = (y) => ({ x: Math.random() * cv.width, y: y ?? cv.height + Math.random() * cv.height * 0.3,
      vy: -(0.3 + Math.random() * 1.1) * dpr, vx: (Math.random() - 0.5) * 0.3 * dpr, r: (0.8 + Math.random() * 2.2) * dpr,
      a: Math.random(), gold: Math.random() < 0.7 });
    const ps = Array.from({ length: 70 }, () => make(Math.random() * cv.height));
    let raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      for (const p of ps) {
        p.x += p.vx; p.y += p.vy; p.a += 0.03;
        if (p.y < -10) Object.assign(p, make());
        ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(p.a));
        ctx.fillStyle = p.gold ? '#ffd24a' : color;
        ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8 * dpr;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); ctx.clearRect(0, 0, cv.width, cv.height); };
  }

  // ---------- navegación entre escenas ----------
  function setSegs(name) {
    const idx = name === 'final' ? 4 : (SEG[name] ?? -1);
    [...$('segs').children].forEach((s, i) => s.style.setProperty('--p', i < idx ? 1 : i === idx ? 0.5 : 0));
    $('segs').style.visibility = name === 'splash' ? 'hidden' : 'visible';
  }
  function go(name) {
    clearTimers();
    document.querySelectorAll('#inv .scene').forEach((s) => s.classList.toggle('on', s.dataset.s === name));
    setSegs(name);
    $('inv').scrollTop = 0;
    enter[name]();
  }

  // ---------- código de barras a partir del contenido ----------
  function hash(str) { let h = 2166136261; for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function barcode(seed) {
    let x = seed || 1;
    const rnd = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
    const bars = [];
    for (let i = 0; i < 46; i++) {
      const b = document.createElement('i');
      b.style.width = `${1 + Math.floor(rnd() * 3)}px`;
      b.style.marginRight = `${1 + Math.floor(rnd() * 3)}px`;
      bars.push(b);
    }
    $('bars').replaceChildren(...bars);
  }

  function countdown(el, when) {
    const t = when ? new Date(when).getTime() : 0;
    const draw = () => {
      if (!t) { el.replaceChildren(); return; }
      let s = Math.max(0, Math.floor((t - Date.now()) / 1000));
      el.replaceChildren(...[['días', 86400], ['horas', 3600], ['min', 60], ['seg', 1]].map(([l, d]) => {
        const v = Math.floor(s / d); s -= v * d;
        const box = document.createElement('div'); const b = document.createElement('b');
        b.textContent = String(v).padStart(2, '0'); box.append(b, l); return box;
      }));
    };
    draw(); every(draw, 1000);
  }

  // ---------- escenas ----------
  const enter = {
    splash() {
      $('sFrom').textContent = inv.sender;
      const start = () => go('msg');
      $('sGo').onclick = (e) => { e.stopPropagation(); start(); };
      document.querySelector('[data-s=splash] .frame').onclick = start;
    },

    msg() {
      $('mFrom').textContent = inv.sender;
      $('mSign').textContent = `— ${inv.sender}`;
      $('mSign').classList.remove('on');
      // Palabras del mensaje tal como lo escribió quien envía.
      const parts = inv.msg.split(/(\s+)/);
      const spans = [];
      $('kara').replaceChildren(...parts.map((p) => {
        if (/^\s+$/.test(p) || !p) return document.createTextNode(p);
        const s = document.createElement('span'); s.textContent = p; spans.push(s); return s;
      }));
      let shown = 0; let done = false;
      const reveal = (frac) => {
        const n = Math.min(spans.length, Math.max(shown, Math.ceil(frac * spans.length)));
        if (n === shown && frac < 1) return;
        shown = n;
        spans.forEach((s, i) => { s.classList.toggle('on', i < n); s.classList.toggle('now', i >= n - 3 && i < n && n < spans.length); });
      };
      const finish = () => {
        if (done) return; done = true;
        reveal(1); spans.forEach((s) => s.classList.remove('now'));
        $('mSign').classList.add('on');
      };
      // Lo que dice la voz (sin repetir nombres) y su avance.
      const text = buildSpeech({ to: inv.to, spoken: inv.spoken, sender: inv.sender, message: inv.msg });
      const rate = (inv.ch.tts && inv.ch.tts.rate) || 1;
      const est = (text.length / (13.5 * rate)) * 1000;
      const t0 = Date.now(); let bound = false; let spoke = false;
      if (!muted && 'speechSynthesis' in window) {
        stopVoice();
        const u = new SpeechSynthesisUtterance(text);
        u.voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('es')) || null;
        u.lang = 'es-BO'; u.pitch = inv.ch.tts.pitch; u.rate = rate;
        u.onboundary = (e) => { if (e.name === 'word' || e.charIndex) { bound = true; reveal(e.charIndex / text.length); } };
        u.onend = finish;
        speechSynthesis.speak(u); spoke = true;
      }
      // Si el navegador no avisa el avance de la voz (o está en silencio), se estima.
      every(() => {
        const el = Date.now() - t0;
        if (!bound || muted) reveal(el / est);
        if ((!spoke || muted) && el >= est) finish();
        if (el > est * 1.8 + 3000) finish();
      }, 120);
      const next = () => (done ? (stopVoice(), go('tag')) : finish());
      $('mNext').onclick = (e) => { e.stopPropagation(); next(); };
      document.querySelector('[data-s=msg] .frame').onclick = next;
    },

    tag() {
      const lines = ['Luces apagadas.', 'Pipocas listas.', 'Solo faltas tú.'];
      $('tagline').replaceChildren(...lines.map((l) => { const s = document.createElement('span'); s.textContent = l; return s; }));
      later(() => go('ask'), reduced ? 2500 : 3800);
    },

    ask() {
      $('aMovie').textContent = inv.movie || 'una película';
      if (inv.when) {
        const days = Math.max(0, Math.ceil((new Date(inv.when) - Date.now()) / 86400000));
        $('aWhen').textContent = `Función: ${fmtShort(inv.when)} · ${days === 0 ? '¡es hoy!' : `faltan ${days} día${days === 1 ? '' : 's'}`}`;
      } else $('aWhen').textContent = 'Fecha: muy pronto';
      let step = 0;
      const no = $('no'); const yes = $('yes');
      no.textContent = NO_TEXTS[0]; no.classList.toggle('hidden', !!inv.accepted);
      no.style.setProperty('--n', 1); yes.style.setProperty('--g', 1);
      no.onclick = () => {
        step += 1;
        if (step >= NO_TEXTS.length) { no.classList.add('hidden'); yes.style.setProperty('--g', 1.25); return; }
        no.textContent = NO_TEXTS[step];
        no.style.setProperty('--n', 1 - step * 0.16);
        yes.style.setProperty('--g', 1 + step * 0.1);
      };
      yes.onclick = async () => {
        yes.disabled = true;
        const first = !inv.accepted; inv.accepted = true;
        if (!reduced) { const f = document.createElement('div'); f.className = 'flash'; document.body.append(f); setTimeout(() => f.remove(), 1100); }
        later(() => { yes.disabled = false; go('ticket'); }, reduced ? 0 : 650);
        if (first && opts.onAccept) { try { await opts.onAccept(); } catch { /* reintento no crítico */ } }
      };
    },

    ticket() {
      const t = $('ticket'); $('tkHolder').append(t);
      $('tMovie').textContent = inv.movie || 'Una película sorpresa';
      $('tTo').textContent = inv.to; $('tFrom').textContent = inv.sender;
      $('tWhen').textContent = inv.when ? fmtShort(inv.when) + ' · ' + new Date(inv.when).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }) : 'Por confirmar';
      $('tCine').textContent = inv.cinema || 'Por confirmar';
      $('tSeats').textContent = inv.seats || 'Por confirmar';
      const art = $('tArt');
      art.classList.toggle('img', !!inv.background);
      if (inv.background) art.style.setProperty('--art', `url("${inv.background}")`);
      const seed = hash(`${inv.to}|${inv.sender}|${inv.when}|${inv.msg}`);
      barcode(seed);
      $('tCode').textContent = `N° ${String(seed % 100000000).padStart(8, '0')}`;
      const stub = $('stub'); const stamp = $('stamp');
      stub.classList.remove('torn', 'drag'); stub.style.transform = ''; stamp.classList.remove('on');
      $('cutHint').classList.remove('hidden'); $('tear').classList.remove('hidden');
      let y0 = null; let dy = 0; let torn = false;
      const tear = () => {
        if (torn) return; torn = true;
        stub.classList.remove('drag'); stub.style.transform = '';
        stub.classList.add('torn'); stamp.classList.add('on');
        $('cutHint').classList.add('hidden'); $('tear').classList.add('hidden');
        later(() => go('final'), 1500);
      };
      stub.onpointerdown = (e) => { if (torn) return; y0 = e.clientY; dy = 0; stub.classList.add('drag'); stub.setPointerCapture(e.pointerId); };
      stub.onpointermove = (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); stub.style.transform = `translateY(${dy}px) rotate(${Math.min(dy / 12, 8)}deg)`; };
      stub.onpointerup = stub.onpointercancel = () => {
        if (y0 === null) return; y0 = null;
        if (dy > 60) tear(); else { stub.classList.remove('drag'); stub.style.transform = ''; }
      };
      $('tear').onclick = tear;
    },

    final() {
      // La entrada completa, sellada, arriba de todo.
      const t = $('ticket'); $('tkSlot').append(t);
      $('stub').classList.remove('torn', 'drag'); $('stub').style.transform = ''; $('stamp').classList.add('on');
      $('fFrom').textContent = inv.sender;
      $('fText').textContent = 'ya sabe que dijiste que sí. ¡Prepárate para la función!';
      countdown($('cd'), inv.when);
      $('fWhen').textContent = inv.when ? `Función: ${fmtLong(inv.when)}` : 'La fecha te la confirma pronto.';
      $('print').classList.toggle('hidden', !opts.canPrint);
      $('print').onclick = () => window.print();
      const reply = $('reply');
      reply.classList.toggle('hidden', !inv.wa);
      reply.textContent = `Responderle a ${inv.sender}`;
      if (inv.wa) reply.href = `https://wa.me/${inv.wa.replace(/\D/g, '')}?text=${encodeURIComponent('¡Sí! Acepto la invitación al cine')}`;
      const cal = $('cal');
      cal.classList.toggle('hidden', !inv.when);
      if (inv.when) {
        const s = new Date(inv.when); const e = new Date(s.getTime() + 3 * 3600000);
        const f = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
        cal.href = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
          + `&text=${encodeURIComponent(`Cine con ${inv.sender}${inv.movie ? `: ${inv.movie}` : ''}`)}`
          + `&dates=${f(s)}/${f(e)}`
          + `&details=${encodeURIComponent(`Invitación de ${inv.sender}`)}`
          + (inv.cinema ? `&location=${encodeURIComponent(inv.cinema)}` : '');
      }
      $('again').onclick = () => go('splash');
      $('fine').textContent = `Invitación de regalo hecha por ${inv.sender}. No es una entrada oficial: las entradas se compran en el cine.`;
    },
  };

  // ---------- API ----------
  function show(data, options = {}) {
    inv = { ...data }; opts = options;
    $('notfound').classList.add('hidden');
    $('shop') && $('shop').classList.add('hidden');
    const root = $('inv');
    root.classList.remove('hidden');
    root.style.setProperty('--c', inv.ch.color);
    root.classList.toggle('bgimg', !!inv.background);
    root.style.backgroundImage = inv.background
      ? `linear-gradient(rgba(8,1,3,.6),rgba(8,1,3,.9)), url("${inv.background}")` : '';
    $('exit').classList.toggle('hidden', !opts.onExit);
    $('exit').onclick = close;
    $('mute').onclick = () => {
      muted = !muted; $('mute').setAttribute('aria-pressed', String(muted));
      $('mute').setAttribute('aria-label', muted ? 'Activar la voz' : 'Silenciar la voz');
      if (muted) stopVoice();
    };
    if (fxStop) fxStop();
    fxStop = startFx();
    window.scrollTo(0, 0);
    go('splash');
  }
  function close() {
    clearTimers(); stopVoice();
    if (fxStop) { fxStop(); fxStop = null; }
    $('inv').classList.add('hidden');
    if ($('shop')) $('shop').classList.remove('hidden');
    if (opts.onExit) opts.onExit();
  }
  function notFound() {
    $('shop') && $('shop').classList.add('hidden');
    $('inv').classList.remove('hidden');
    document.querySelectorAll('#inv .scene').forEach((s) => s.classList.remove('on'));
    $('segs').style.visibility = 'hidden'; $('mute').classList.add('hidden');
    $('notfound').classList.remove('hidden');
  }

  window.Invite = { show, close, notFound };
})();
