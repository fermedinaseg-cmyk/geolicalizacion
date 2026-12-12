(async function () {
  const $ = (id) => document.getElementById(id);
  const slug = location.pathname.split('/').pop();
  const res = await fetch(`/api/invitations/${encodeURIComponent(slug)}`);
  if (!res.ok) { $('intro').classList.add('hidden'); $('notfound').classList.remove('hidden'); return; }
  const inv = await res.json();

  document.documentElement.style.setProperty('--c', inv.character.color);
  $('hello').textContent = `${inv.recipientName}, ${inv.character.name} tiene un mensaje para ti`;
  $('from').textContent = `De parte de ${inv.senderName}`;
  $('message').textContent = inv.message;
  if (inv.movie) $('movie').textContent = `🎬 ${inv.movie}`;

  if (inv.background) {
    document.body.classList.add('has-bg');
    document.body.style.backgroundImage = `linear-gradient(rgba(0,0,0,.55), rgba(0,0,0,.8)), url("${inv.background}")`;
  }
  const script = buildSpeech({ to: inv.recipientName, spoken: inv.spokenName, sender: inv.senderName, message: inv.message });
  const speak = () => speakAs(inv.character, script);

  $('open').addEventListener('click', () => {
    $('portal').classList.add('open');
    setTimeout(() => {
      $('intro').classList.add('hidden');
      $('content').classList.remove('hidden');
    }, 1200);
    speak();
  });
  $('replay').addEventListener('click', speak);

  // Cuenta regresiva
  if (inv.showAt) {
    const t = Date.parse(inv.showAt);
    $('when').textContent = new Date(t).toLocaleString('es-BO', { dateStyle: 'full', timeStyle: 'short' });
    const render = () => {
      let s = Math.max(0, Math.floor((t - Date.now()) / 1000));
      const parts = [['días', 86400], ['horas', 3600], ['min', 60], ['seg', 1]].map(([l, d]) => {
        const v = Math.floor(s / d); s -= v * d; return [l, v];
      });
      $('countdown').replaceChildren(...parts.map(([l, v]) => {
        const d = document.createElement('div'); const b = document.createElement('b');
        b.textContent = v; d.append(b, l); return d;
      }));
    };
    render(); setInterval(render, 1000);
  } else {
    $('when').textContent = 'Fecha: ¡pronto!';
  }
  $('where').textContent = [inv.cinema || 'Cine por confirmar', inv.seats && `Butacas: ${inv.seats}`].filter(Boolean).join(' · ');

  const markAccepted = () => { $('yes').classList.add('hidden'); $('accepted').classList.remove('hidden'); };
  if (inv.accepted) markAccepted();
  $('yes').addEventListener('click', async () => {
    await fetch(`/api/invitations/${encodeURIComponent(slug)}/accept`, { method: 'POST' });
    markAccepted();
  });

  if (inv.whatsapp) {
    $('reply').classList.remove('hidden');
    $('reply').href = `https://wa.me/${inv.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent('¡Sí! Acepto la invitación al cine 🎬')}`;
  }
})();
