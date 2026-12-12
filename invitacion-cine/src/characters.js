// Personajes ORIGINALES. No imitan a actores reales ni usan personajes de terceros.
// `tts` son parámetros para la voz de prueba del navegador; en producción cada
// personaje se asocia a una voz con licencia comercial (campo `voiceId`).
module.exports = [
  { id: 'tirano',   name: 'El Tirano de Hierro', tagline: 'Voz grave e imponente, de villano final', color: '#2e7d32', tts: { pitch: 0.4, rate: 0.85 }, voiceId: null },
  { id: 'genio',    name: 'El Genio Millonario', tagline: 'Sarcástico, rápido y seguro de sí mismo', color: '#c62828', tts: { pitch: 1.0, rate: 1.1 },  voiceId: null },
  { id: 'bocon',    name: 'El Antihéroe Bocón',  tagline: 'Rompe la cuarta pared y no se calla',     color: '#212121', tts: { pitch: 1.2, rate: 1.2 },  voiceId: null },
  { id: 'aracnido', name: 'El Chico Arácnido',   tagline: 'Joven, nervioso y entusiasta',            color: '#1565c0', tts: { pitch: 1.5, rate: 1.15 }, voiceId: null },
  { id: 'trueno',   name: 'El Dios del Trueno',  tagline: 'Épico, solemne y un poco dramático',      color: '#f9a825', tts: { pitch: 0.7, rate: 0.9 },  voiceId: null },
  { id: 'soldado',  name: 'El Soldado de Honor', tagline: 'Noble, firme, líder nato',                color: '#283593', tts: { pitch: 0.8, rate: 0.95 }, voiceId: null },
  { id: 'espia',    name: 'La Espía Letal',      tagline: 'Elegante, misteriosa y directa',          color: '#6a1b9a', tts: { pitch: 1.1, rate: 0.95 }, voiceId: null },
  { id: 'gigante',  name: 'El Gigante Furioso',  tagline: 'Habla poco… pero fuerte',                 color: '#558b2f', tts: { pitch: 0.2, rate: 0.75 }, voiceId: null },
];
