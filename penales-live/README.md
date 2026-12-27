# Penales LIVE

Juego de penales para TikTok LIVE: el chat patea y los regalos dan ventajas.

## Cómo se juega

| El espectador... | Pasa esto |
|---|---|
| escribe `yo` | entra a la fila, gratis |
| escribe `izquierda`, `medio` o `derecha` en su turno | patea |
| manda 1 rosa (1 moneda) | adelanta 1 puesto |
| junta 10 monedas | pasa adelante y elige ídolo (`1` a `4`) |
| junta 100 monedas | además tiene 3 tiros |
| te sigue | aparece un agradecimiento en pantalla |

**Modos:** *un solo equipo*, o *todos*: cada uno escribe su equipo (`river`, `boca`...),
patea con esa camiseta y hay tabla de goles por hinchada. Se cambia desde el panel.

## Usarlo

1. Instalá [Node.js](https://nodejs.org) (versión LTS, 20 o más).
2. En Windows, doble clic en `iniciar.bat`. En Mac o Linux: `npm install` y `npm start`.
3. Panel de control: <http://localhost:3000/panel>. Probá todo con los botones de prueba.
4. En OBS agregá una fuente **Navegador** con `http://localhost:3000`, ancho 1080 y alto 1920.
   En TikTok LIVE Studio, si no acepta esa dirección como enlace, abrila en Chrome y capturá la ventana.
5. Tocá **Borrar tablas**, empezá el live y recién ahí poné tu usuario en el panel y tocá **Conectar**.

En Chrome hay que hacer un clic sobre el juego para que arranque el sonido.

## Cambiar equipos

Están en `equipos.json`: colores, camiseta (`liso`, `franja`, `banda`, `bastones`), arquero, ídolos
(pelo: `corto`, `largo`, `rulos`, `puas`, `vincha`, `pelado`) y las palabras (`alias`) que los eligen.
Para agregar uno copiá un bloque completo, cambiale el nombre y reiniciá. Cada equipo lleva 4 ídolos.

## A tener en cuenta

- El chat se lee con [tiktok-live-connector](https://github.com/zerodytrash/TikTok-Live-Connector), que **no es
  oficial**: TikTok puede cambiar algo y dejarlo sin andar hasta que se actualice (`npm update`).
  Usa el servicio Euler Stream, gratis con límites; si los alcanzás, poné una clave propia en el panel.
- No pide tu contraseña de TikTok.
- `config.json` y `estado.json` (tablas) quedan sólo en tu computadora. Las tablas sobreviven a un reinicio; la fila no.

Tests: `npm test`
