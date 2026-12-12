(async function () {
  const $ = (id) => document.getElementById(id);
  const cfg = await (await fetch('/api/config')).json();
  let characterId = null;
  let audience = null;

  $('price').textContent = cfg.priceBob;
  if (cfg.testMode) $('testBanner').classList.remove('hidden');
  if (cfg.background) {
    document.body.style.background = `linear-gradient(rgba(11,11,18,.6), rgba(11,11,18,.92)), url("${cfg.background}") center / cover fixed`;
  }

  // Personajes
  for (const c of cfg.characters) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'char'; b.setAttribute('aria-pressed', 'false');
    const title = document.createElement('strong');
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = c.color;
    title.append(dot, c.name);
    const tag = document.createElement('small'); tag.textContent = c.tagline;
    const listen = document.createElement('span'); listen.className = 'btn secondary small'; listen.textContent = '▶ Escuchar';
    listen.addEventListener('click', (e) => { e.stopPropagation(); speakAs(c, `Hola. Soy ${c.name}, y tengo una invitación especial para ti.`); });
    b.append(title, tag, listen);
    b.addEventListener('click', () => {
      characterId = c.id;
      document.querySelectorAll('.char').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
    $('characters').append(b);
  }

  // Destinatario
  for (const [key, label] of Object.entries(cfg.audiences)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = label; b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      audience = key;
      document.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
    $('audiences').append(b);
  }

  $('message').addEventListener('input', () => { $('count').textContent = $('message').value.length; });

  $('preview').addEventListener('click', () => {
    const c = cfg.characters.find((x) => x.id === characterId);
    if (!c) return alert('Primero elige una voz');
    speakAs(c, buildSpeech({ to: $('recipientName').value, spoken: $('recipientPhonetic').value,
      sender: $('senderName').value, message: $('message').value || 'Escribe tu mensaje para escucharlo.' }));
  });

  const AI_LABELS = ['Tierno', 'Divertido', 'Épico', 'Misterioso', 'Corto', 'Con reto', 'Emotivo'];
  $('aiBtn').addEventListener('click', async () => {
    $('aiList').replaceChildren();
    $('aiStatus').textContent = 'El personaje está escribiendo…';
    $('aiBtn').disabled = true;
    try {
      const showAt = $('showAt').value ? new Date($('showAt').value).toISOString() : '';
      const res = await fetch('/api/messages/suggest', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ characterId, audience, showAt, senderName: $('senderName').value,
          recipientName: $('recipientName').value, movie: $('movie').value, cinema: $('cinema').value }),
      });
      const data = await res.json();
      if (!res.ok) { $('aiStatus').textContent = (data.errors || ['Error']).join(' · '); return; }
      $('aiStatus').textContent = 'Toca uno para usarlo. Luego puedes editarlo.';
      data.messages.forEach((m, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'ai-opt';
        const tag = document.createElement('small'); tag.textContent = AI_LABELS[i] || `Opción ${i + 1}`;
        b.append(tag, m);
        b.addEventListener('click', () => {
          $('message').value = m.slice(0, 400);
          $('message').dispatchEvent(new Event('input'));
          $('message').focus();
        });
        $('aiList').append(b);
      });
    } catch { $('aiStatus').textContent = 'Sin conexión. Intenta de nuevo.'; }
    finally { $('aiBtn').disabled = false; }
  });

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('errors').textContent = '';
    $('pay').disabled = true;
    const showAt = $('showAt').value ? new Date($('showAt').value).toISOString() : '';
    const body = {
      characterId, audience, showAt,
      senderName: $('senderName').value, recipientName: $('recipientName').value,
      recipientPhonetic: $('recipientPhonetic').value, movie: $('movie').value,
      cinema: $('cinema').value, seats: $('seats').value, message: $('message').value,
      email: $('email').value, whatsapp: $('whatsapp').value,
    };
    try {
      const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { $('errors').textContent = (data.errors || ['Error']).join(' · '); return; }
      showPayment(data);
    } catch { $('errors').textContent = 'Sin conexión. Intenta de nuevo.'; }
    finally { $('pay').disabled = false; }
  });

  function showPayment(order) {
    $('form').classList.add('hidden');
    $('payment').classList.remove('hidden');
    $('payAmount').textContent = order.amountBob;
    $('qr').src = order.qrImage;
    $('downloadQr').href = order.qrImage;
    window.scrollTo(0, 0);

    const expires = Date.parse(order.expiresAt);
    const tick = () => {
      const s = Math.max(0, Math.floor((expires - Date.now()) / 1000));
      $('expires').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };
    tick();
    const timer = setInterval(tick, 1000);

    if (cfg.testMode) {
      $('simulate').classList.remove('hidden');
      $('simulate').onclick = () => fetch(`/api/dev/simular-pago/${order.orderId}`, { method: 'POST' });
    }

    const poll = setInterval(async () => {
      try {
        const st = await (await fetch(`/api/orders/${order.orderId}/status`)).json();
        if (st.status === 'ready') {
          clearInterval(poll); clearInterval(timer);
          showDone(st.link);
        } else if (st.status === 'expired') {
          clearInterval(poll); clearInterval(timer);
          $('payStatus').textContent = 'El QR venció. Recarga la página para generar uno nuevo.';
        }
      } catch { /* reintenta en el siguiente ciclo */ }
    }, 3000);
  }

  function showDone(link) {
    $('payment').classList.add('hidden');
    $('done').classList.remove('hidden');
    $('link').href = link; $('link').textContent = link;
    $('share').href = `https://wa.me/?text=${encodeURIComponent('Tengo algo para ti 🎬 ' + link)}`;
    $('copy').onclick = async () => { await navigator.clipboard.writeText(link); $('copy').textContent = '¡Copiado!'; };
  }
})();
