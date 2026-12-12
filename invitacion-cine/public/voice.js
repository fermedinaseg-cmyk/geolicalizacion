// Voz de prueba con el sintetizador del navegador.
// En producción se reemplaza por el audio generado con la voz con licencia del personaje.
window.speakAs = function (character, text, onEnd) {
  if (!('speechSynthesis' in window)) { alert('Tu navegador no puede reproducir la voz de prueba.'); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  u.voice = voices.find((v) => v.lang.startsWith('es')) || null;
  u.lang = 'es-BO';
  u.pitch = character.tts.pitch;
  u.rate = character.tts.rate;
  if (onEnd) u.onend = onEnd;
  speechSynthesis.speak(u);
};
