# Bot de WhatsApp vendedor de infoproductos

Un agente con Claude que atiende por WhatsApp, descubre qué necesita el cliente,
recomienda el ebook correcto, responde objeciones y cierra enviando el link de pago.
Al confirmarse el pago, entrega el PDF automáticamente.

## Flujo
1. Cliente escribe → Claude conversa (usa solo lo que hay en `productos.json`).
2. Cliente quiere comprar → herramienta `enviar_link_de_pago` manda el link.
3. Tu pasarela (o tú) llama a `POST /webhook/pago` → el bot envía el PDF y te avisa.
4. Si piden humano/reembolso → `pasar_a_humano`: el bot se pausa en ese chat y te avisa.
   Para reactivarlo, escríbele al bot desde tu número: `/reanudar 57300xxxxxxx`.

## Cambiar de ebook
Edita **`productos.json`**: nombre, precio, para quién es, contenido, beneficios,
respuestas a objeciones, `link_pago` y `archivo_url` (PDF en enlace público/firmado).
No hay que tocar código.

## Puesta en marcha
1. En <https://developers.facebook.com> crea una app **Business** → agrega **WhatsApp** → copia
   `Phone number ID`, genera un token permanente (usuario del sistema) y el **App Secret**.
2. `cp .env.example .env` y completa los valores.
3. Instala y prueba:
   ```bash
   pip install -r requirements.txt
   python -m pytest -q
   ```
4. Despliega (Render, Railway, Fly, VPS…) con HTTPS:
   ```bash
   gunicorn app:app --bind 0.0.0.0:$PORT
   ```
5. En Meta → WhatsApp → Configuración → Webhook: URL `https://TU-DOMINIO/webhook`,
   token = `WHATSAPP_VERIFY_TOKEN`, suscríbete al campo **messages**.
6. Pagos: crea un link de pago por producto (Stripe, Mercado Pago, PayPal, Hotmart…) y pégalo
   en `link_pago`. Configura el webhook de la pasarela (o un pequeño puente) para que haga
   `POST /webhook/pago` con cabecera `X-Secret: <PAYMENT_WEBHOOK_SECRET>` y JSON
   `{"telefono": "57300...", "producto_id": "ebook-finanzas"}`.

## Importante
- WhatsApp solo permite responder libremente dentro de **24 h** desde el último mensaje del cliente;
  fuera de esa ventana necesitas plantillas aprobadas (no incluidas aquí).
- Usa la API oficial de Meta (no bots no oficiales) para no arriesgar el bloqueo del número.
- Los datos de conversación se guardan en SQLite (`DB_PATH`); en hosting efímero usa un volumen.
