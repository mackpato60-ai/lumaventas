# Luma Essence: tienda + bot de Telegram en Netlify

El sitio (carpeta `public/`) y el bot (carpeta `netlify/`) viven en el mismo proyecto de Netlify.
El bot ya no usa Python ni necesita PC encendida: Telegram avisa a una **Netlify Function** (webhook)
cada vez que un cliente escribe. Carritos y pausas se guardan en **Netlify Blobs**, así que
**no se pierden al reiniciar**.

## 1. Sube el proyecto
Necesitas que Netlify instale `@netlify/blobs`, así que **no uses arrastrar-y-soltar**. Elige una:

**A) Con Git (recomendado):** sube esta carpeta a un repo de GitHub → en Netlify: *Add new site → Import from Git*.
No pongas comando de build. Publish directory: `public`. Functions: `netlify/functions` (ya está en `netlify.toml`).

**B) Con la CLI** (desde esta carpeta):
```
npm install
npx netlify login
npx netlify link          # elige tu sitio lumaessence
npx netlify deploy --prod
```

## 2. Variables de entorno
Netlify → Site configuration → Environment variables:

| Variable | Valor |
|---|---|
| `BOT_TOKEN` | el token de @BotFather |
| `OWNER_ID` | tu ID numérico (escríbele a @userinfobot); aquí te llegan los pedidos |
| `WEBHOOK_SECRET` | una clave inventada por ti, solo letras, números, `_` o `-` (ej. `luma_2026_clave_larga`) |
| `PAUSA_HORAS` | opcional, por defecto 8 |
| `SITE_URL` | opcional, por defecto la URL del propio sitio |

Después de guardarlas, **vuelve a desplegar** (Deploys → Trigger deploy).

## 3. Activa el webhook (una sola vez)
Abre en el navegador (con tu dominio y tu `WEBHOOK_SECRET`):
```
https://lumaessence.netlify.app/.netlify/functions/setup?key=TU_WEBHOOK_SECRET
```
Debe responder `"ok": true` con el nombre de tu bot. Para ver el estado: añade `&info=1`.
Luego abre tu bot en Telegram y toca **/start** (así puede enviarte los pedidos).

## 4. Conéctalo a tu cuenta (Telegram Premium)
@BotFather → tu bot → Bot Settings → Business Mode (Secretary Mode) activado.
En Telegram: Ajustes → Telegram Business → Chatbots → `@tu_bot` y elige los chats.

## Cómo funciona
Igual que antes: ayuda con precios, deja elegir uno o varios perfumes, pide Nombre/DNI/Teléfono/Departamento/Agencia SHALOM,
valida DNI (8) y teléfono (9), y con "confirmo" te manda el pedido y se pausa en ese chat.
Si TÚ escribes en un chat, o piden asesor, el bot se calla `PAUSA_HORAS` horas ahí.
El catálogo se relee de `productos.js` (y de `/api/catalogo` si existe) cada ~15 minutos.

## Notas
- **Panel /admin:** `admin.html` llama a `/api/login`, `/api/producto`, `/api/imagen`, `/api/catalogo`. Esas funciones
  no venían en tu zip; si ya existen en tu sitio actual de Netlify, cópialas a `netlify/functions/` antes de desplegar,
  o este deploy las reemplazará. El bot funciona igual sin ellas (usa los precios de `productos.js`).
- Si cambias precios en `public/productos.js`, vuelve a desplegar; `netlify/lib/respaldo.mjs` es solo una copia por si la web no responde.
- Netlify Functions gratis: 125 000 llamadas/mes; sobra para un bot de ventas.
- Para ver errores: Netlify → Logs → Functions → `telegram`.
