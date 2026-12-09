# Bot de WhatsApp vendedor de infoproductos

Un agente con Claude que atiende por WhatsApp, descubre qué necesita el cliente,
recomienda el ebook correcto, responde objeciones y cierra enviando el link de pago.
Al confirmarse el pago, entrega el PDF automáticamente.

## Flujo
1. Cliente escribe → Claude conversa (usa solo lo que hay en `productos.json`).
2. Cliente quiere comprar → `generar_cobro` crea un **QR del Banco Económico** por el monto exacto
   (con una referencia única) y lo envía como imagen.
3. El bot consulta cada `VERIFICAR_CADA_SEG` segundos la API del banco. Al detectar el pago envía el
   PDF y te avisa (una sola vez, aunque se consulte varias veces). Si el QR vence, avisa al cliente.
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
   gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4
   ```
5. En Meta → WhatsApp → Configuración → Webhook: URL `https://TU-DOMINIO/webhook`,
   token = `WHATSAPP_VERIFY_TOKEN`, suscríbete al campo **messages**.
6. Pagos con QR del banco: completa las variables `BANCO_*` del `.env` y **ajusta `banco_qr.py`**
   (rutas, autenticación y nombres de campos) a la documentación de tu API. Es el único archivo
   que conoce al banco. Sin `BANCO_API_URL` el bot usa el `link_pago` fijo de cada producto.
   - Usa **un solo worker** (`gunicorn app:app --workers 1 --threads 4`) porque el verificador corre en un hilo.
   - Si el banco puede avisar por callback: `POST /webhook/banco` con cabecera
     `X-Secret: <PAYMENT_WEBHOOK_SECRET>` y `{"referencia": "..."}` (el bot re-consulta al banco, no confía en el cuerpo).
   - Respaldo manual: `POST /webhook/pago` con `{"telefono": "...", "producto_id": "..."}` entrega el ebook.

## Importante
- WhatsApp solo permite responder libremente dentro de **24 h** desde el último mensaje del cliente;
  fuera de esa ventana necesitas plantillas aprobadas (no incluidas aquí).
- Usa la API oficial de Meta (no bots no oficiales) para no arriesgar el bloqueo del número.
- Los datos de conversación se guardan en SQLite (`DB_PATH`); en hosting efímero usa un volumen.
