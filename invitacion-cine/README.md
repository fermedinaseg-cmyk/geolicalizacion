# Invitación al cine con voz de personaje

Una app web para crear una invitación al cine personalizada. Un personaje lee el mensaje en voz alta, la invitación se envía por WhatsApp y se paga con **QR en bolivianos** (Banco Económico).

## Cómo funciona

1. Quien compra elige la voz (personajes **originales**), para quién es, los nombres (con su pronunciación), la función y el mensaje (hasta 400 caracteres).
2. Toca **Pagar con QR**. El servidor pide al banco un QR de un solo uso por el monto fijado y lo muestra con su tiempo de vencimiento.
3. El pago se confirma de dos maneras, y en ambos casos el servidor vuelve a consultar al banco antes de dar el pedido por pagado:
   - **Aviso (callback) del banco** a `POST /api/webhooks/bancoeconomico`.
   - **Consulta periódica** mientras la página de pago está abierta (`GET /api/orders/:id/status`, como máximo una consulta al banco cada 4 s por pedido).
4. Con el pago confirmado, se envía al correo el enlace `/i/<código>`. Esa invitación tiene animación, voz, cuenta regresiva, botón **Sí, quiero** (avisa por correo a quien la envió) y botón para responder por WhatsApp.

## Una sola página

`public/index.html` + `public/app.js` es toda la tienda: portada con cuenta regresiva, ejemplos, voces, cómo funciona, formulario paso a paso, revisión, pago con QR, preguntas frecuentes y botón fijo para celular. La misma página muestra la invitación en `/i/<código>` (`public/invite.js`), en escenas como historias:

1. Portada: "Tienes un mensaje de …" (el toque inicia el audio).
2. Transmisión entrante: el mensaje aparece palabra por palabra mientras la voz lo lee, y termina con la firma.
3. Frase de ambiente con partículas.
4. "¿Quieres ir a ver … conmigo?": el botón No cambia de texto, se achica y desaparece; el Sí crece.
5. Entrada de cine con talón: se corta deslizándolo hacia abajo y aparece el sello "¡Confirmado!".
6. Final: cuenta regresiva, imprimir entrada, responder por WhatsApp, agendar en Google Calendar y ver otra vez.

- Con el servidor (`npm start`) usa la API: pagos reales, IA y enlaces.
- Sin servidor (por ejemplo publicada como demostración) funciona sola, con pago simulado.

## Uso local

```bash
npm install
cp .env.example .env     # PAYMENT_PROVIDER=mock para probar sin banco
npm start                # http://localhost:3000
npm test
```

En modo `mock` aparece el botón **Simular pago (prueba)**.

## Conectar el Banco Económico

1. En `.env` pon `PAYMENT_PROVIDER=bancoeconomico` y completa `BE_BASE_URL`, `BE_USERNAME`, `BE_PASSWORD` y `BE_ACCOUNT_NUMBER`.
2. Abre `src/payments/bancoEconomico.js` y ajusta las 4 partes marcadas **AJUSTAR** según la documentación del banco:
   - autenticación (cuerpo y nombre del campo del token),
   - generación del QR (cuerpo y campos `qrId` / imagen),
   - consulta de estado (qué valor significa pagado o vencido),
   - lectura del aviso (callback).
3. Registra en el banco la URL del aviso: `https://TU-DOMINIO/api/webhooks/bancoeconomico`. Si el banco permite una cabecera secreta, configúrala en `BE_WEBHOOK_SECRET` (se recibe como `X-Webhook-Secret`).
4. Haz primero un pago real de prueba con un monto bajo (`PRICE_BOB=0.10`).

## Pendiente para producción

- **Voces:** hoy la voz es la del navegador (con distinto tono y velocidad por personaje). Falta conectar un servicio de voz con **licencia comercial** (por ejemplo ElevenLabs), generar el MP3 al confirmar el pago (en `markPaid`) y guardarlo. No uses voces clonadas de actores ni personajes con derechos de autor.
- **Correo:** `src/notify.js` solo escribe en la consola; falta conectar SMTP, Resend u otro servicio.
- Facturación (SIN), PDF/QR imprimible, foto en la invitación, recordatorio con voz, mensajes generados con IA.
- Desplegar con HTTPS (Railway, Render, VPS) y respaldos de `data/app.db`.
