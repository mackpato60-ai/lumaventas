// Capa de Telegram del bot de Luma Essence para Netlify Functions (webhook, sin servidor encendido).
// Todo el estado (carritos, pausas, ids enviados) vive en un "store" persistente (Netlify Blobs).
import * as M from "./motor.mjs";
import respaldo from "./respaldo.mjs";

const REFRESCO_MS = 15 * 60 * 1000; // cada cuánto relee tu web (precios y productos)
const MAX_ENVIADOS = 100;

export function crearBot({
  token,
  ownerId = 0,
  pausaHoras = 8,
  sesionMin = 30,        // minutos sin escribir tras los cuales el bot olvida el carrito
  pausaTrasPedido = false, // true = el bot se calla al cerrarse un pedido
  site = M.SITE_DEFAULT,
  store,
  fetchFn = fetch,
  ahora = () => Date.now(),
  log = console,
}) {
  site = String(site).replace(/\/+$/, "");
  M.cfg.SITE = site;

  // ------------------------------------------------------------ Telegram API
  async function tg(method, params) {
    const r = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(`${method}: ${j.description || r.status}`);
    return j.result;
  }

  // ------------------------------------------------------------ catálogo (se relee cada 15 min)
  let cat = null;
  let catAt = 0;

  async function catalogo() {
    if (cat && ahora() - catAt < REFRESCO_MS) return cat;
    try {
      const r = await fetchFn(`${site}/productos.js`, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const nuevo = M.Catalogo.desdeJs(await r.text());
      let ajustes = cat?.ajustes || {};
      try {
        const a = await fetchFn(`${site}/api/catalogo`, {
          headers: { "Cache-Control": "no-cache" },
          signal: AbortSignal.timeout(4000),
        });
        if (a.ok) ajustes = await a.json();
      } catch (e) {
        log.warn("Sin ajustes del admin, uso los últimos conocidos:", e.message);
      }
      nuevo.aplicarAjustes(ajustes);
      cat = nuevo;
      log.info(`Catálogo actualizado: ${cat.items.length} productos`);
    } catch (e) {
      log.warn("No pude actualizar el catálogo:", e.message);
      if (!cat) {
        cat = M.Catalogo.desdeJs(respaldo); // respaldo incluido en el deploy
        log.warn("Uso el catálogo de respaldo");
      }
    }
    catAt = ahora(); // si falló, reintenta en 15 min (o antes si es el respaldo)
    return cat;
  }

  // ------------------------------------------------------------ estado persistente
  const claveChat = (bc, chat) => `chat2/${bc}/${chat}`;
  const owners = new Map(); // business_connection_id -> id del dueño

  async function duenoDe(bc) {
    if (owners.has(bc)) return owners.get(bc);
    let o = await store.get(`owner/${bc}`);
    if (!o) {
      const c = await tg("getBusinessConnection", { business_connection_id: bc });
      o = { id: c.user.id };
      await store.set(`owner/${bc}`, o);
    }
    owners.set(bc, o.id);
    return o.id;
  }

  // ------------------------------------------------------------ envío
  async function avisarDueno(owner, m, titulo, cuerpo = "") {
    const destino = ownerId || owner;
    if (!destino) {
      log.warn("Pon OWNER_ID en las variables de Netlify para recibir pedidos y avisos");
      return;
    }
    const u = m.from;
    const nombre = u ? [u.first_name, u.last_name].filter(Boolean).join(" ") : "";
    const quien = u ? `<a href="tg://user?id=${u.id}">${M.escape(nombre || "Cliente")}</a>` : "Cliente";
    const user = u?.username ? ` (@${M.escape(u.username)})` : "";
    const detalle = cuerpo || `Mensaje: ${M.escape((m.text || m.caption || "[sin texto]").slice(0, 300))}`;
    try {
      await tg("sendMessage", {
        chat_id: destino,
        text: `🔔 <b>${titulo}</b>\nCliente: ${quien}${user}\n\n${detalle}`,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      });
    } catch (e) {
      log.warn("No pude avisar al dueño (¿le diste /start al bot?):", e.message); // el dueño debe iniciar el bot
    }
  }

  async function responderA(m, r) {
    const base = { chat_id: m.chat.id, parse_mode: "HTML" };
    if (m.business_connection_id) base.business_connection_id = m.business_connection_id;
    if (r.foto) {
      try {
        return await tg("sendPhoto", { ...base, photo: r.foto, caption: r.texto });
      } catch (e) {
        log.warn("Falló la foto, mando solo texto:", e.message);
      }
    }
    return tg("sendMessage", { ...base, text: r.texto, link_preview_options: { is_disabled: true } });
  }

  // ------------------------------------------------------------ atender a un cliente
  async function contestar(m, state, owner = 0) {
    const catalogoActual = await catalogo();
    if (state.ultimo && ahora() - state.ultimo > sesionMin * 60 * 1000) state.ses = null; // conversación nueva
    state.ultimo = ahora();
    const ses = M.Sesion.desde(state.ses);
    const texto = m.text || m.caption;
    const respuestas = texto
      ? M.responder(catalogoActual, texto, ses)
      : [new M.Respuesta(M.TXT_SIN_TEXTO)];
    state.sent = state.sent || [];

    try {
      for (const r of respuestas) {
        let sent = null;
        try {
          sent = await responderA(m, r);
        } catch (e) {
          log.error("No pude responder al cliente:", e.message);
        }
        if (sent && m.business_connection_id) state.sent.push(sent.message_id);

        if (r.pedido) await avisarDueno(owner, m, "NUEVO PEDIDO por Telegram", r.pedido);
        else if (r.asesor) await avisarDueno(owner, m, "Un cliente pide atención");
        if ((r.asesor || (r.pedido && pausaTrasPedido)) && m.business_connection_id) {
          state.pausaHasta = ahora() + pausaHoras * 3600 * 1000;
        }
      }
    } finally {
      state.ses = ses.toJSON();
      state.sent = state.sent.slice(-MAX_ENVIADOS);
    }
  }

  // ------------------------------------------------------------ entrada de updates
  async function handle(update) {
    // Telegram Business: se conectó/desconectó tu cuenta
    if (update.business_connection) {
      const c = update.business_connection;
      if (c.is_enabled) {
        owners.set(c.id, c.user.id);
        await store.set(`owner/${c.id}`, { id: c.user.id });
        log.info(`Bot conectado a la cuenta de ${c.user.first_name}`);
      }
      return;
    }

    const bm = update.business_message;
    if (bm) {
      const bc = bm.business_connection_id;
      const owner = await duenoDe(bc);
      const clave = claveChat(bc, bm.chat.id);
      const state = (await store.get(clave)) || {};
      if (update.update_id <= (state.uid || 0)) return; // reintento de Telegram: ya procesado

      if (bm.from && bm.from.id === owner) {
        if ((bm.text || "").trim().toLowerCase() === "/bot") {
          // el dueño escribió /bot en un chat: el bot vuelve a atender y olvida lo anterior
          state.pausaHasta = 0;
          state.ses = null;
          state.uid = update.update_id;
          await store.set(clave, state);
          tg("deleteBusinessMessages", { business_connection_id: bc, message_ids: [bm.message_id] }).catch(() => {});
          log.info(`Bot reactivado en el chat ${bm.chat.id}`);
          return;
        }
        // escribiste TÚ desde tu Telegram (los mensajes que manda el propio bot también llegan aquí)
        if (!(state.sent || []).includes(bm.message_id)) {
          state.pausaHasta = ahora() + pausaHoras * 3600 * 1000;
          state.uid = update.update_id;
          await store.set(clave, state);
          log.info(`Respondiste tú en el chat ${bm.chat.id}: bot en pausa ${pausaHoras} h`);
        }
        return;
      }
      if (bm.from?.is_bot) return;
      if ((state.pausaHasta || 0) > ahora()) return;

      state.uid = update.update_id;
      try {
        await contestar(bm, state, owner);
      } finally {
        await store.set(clave, state);
      }
      return;
    }

    // chat directo con el bot
    const m = update.message;
    if (m && m.chat.type === "private") {
      const clave = claveChat("dm", m.chat.id);
      const state = (await store.get(clave)) || {};
      if (update.update_id <= (state.uid || 0)) return;
      state.uid = update.update_id;
      try {
        await contestar(m, state);
      } finally {
        await store.set(clave, state);
      }
    }
  }

  return { handle, tg, catalogo };
}
