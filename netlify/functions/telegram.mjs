// Webhook del bot de Telegram. Telegram llama aquí cada vez que un cliente escribe.
import { getStore } from "@netlify/blobs";
import { crearBot } from "../lib/bot.mjs";

let bot; // se reutiliza mientras la función está "caliente" (mantiene el catálogo en memoria)

function iniciar(req) {
  if (bot) return bot;
  const blobs = getStore({ name: "luma-bot", consistency: "strong" });
  bot = crearBot({
    token: process.env.BOT_TOKEN,
    ownerId: Number(process.env.OWNER_ID || 0),
    pausaHoras: Number(process.env.PAUSA_HORAS || 8),
    sesionMin: Number(process.env.SESION_MINUTOS || 30),
    pausaTrasPedido: process.env.PAUSA_TRAS_PEDIDO === "1",
    site: process.env.SITE_URL || process.env.URL || new URL(req.url).origin,
    store: {
      get: (k) => blobs.get(k, { type: "json" }),
      set: (k, v) => blobs.setJSON(k, v),
    },
  });
  return bot;
}

export default async (req) => {
  if (req.method !== "POST") return new Response("Luma Essence bot: activo ✅", { status: 200 });

  if (!process.env.BOT_TOKEN) {
    console.error("Falta la variable BOT_TOKEN en Netlify");
    return new Response("Falta BOT_TOKEN", { status: 500 });
  }
  const secreto = process.env.WEBHOOK_SECRET;
  if (secreto && req.headers.get("x-telegram-bot-api-secret-token") !== secreto) {
    return new Response("No autorizado", { status: 401 });
  }

  try {
    const update = await req.json();
    await iniciar(req).handle(update);
  } catch (e) {
    console.error("Error procesando el update:", e);
  }
  return new Response("ok", { status: 200 }); // siempre 200: así Telegram no reintenta en bucle
};
