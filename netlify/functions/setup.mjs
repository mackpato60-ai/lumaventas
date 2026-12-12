// Registra el webhook en Telegram (se abre una sola vez en el navegador).
//   https://TU-SITIO.netlify.app/.netlify/functions/setup?key=TU_WEBHOOK_SECRET
//   (agrega &info=1 para ver el estado del webhook)
async function tg(token, method, params = {}) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return r.json();
}

const json = (o, status = 200) =>
  new Response(JSON.stringify(o, null, 2), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export default async (req) => {
  const url = new URL(req.url);
  const token = process.env.BOT_TOKEN;
  const secreto = process.env.WEBHOOK_SECRET;
  if (!token || !secreto) {
    return json({ ok: false, error: "Faltan las variables BOT_TOKEN y WEBHOOK_SECRET en Netlify." }, 500);
  }
  if (url.searchParams.get("key") !== secreto) return json({ ok: false, error: "Clave incorrecta." }, 401);

  if (url.searchParams.get("info")) {
    return json({ me: (await tg(token, "getMe")).result, webhook: (await tg(token, "getWebhookInfo")).result });
  }

  const hook = `${url.origin}/.netlify/functions/telegram`;
  const set = await tg(token, "setWebhook", {
    url: hook,
    secret_token: secreto,
    allowed_updates: ["message", "business_connection", "business_message"],
    max_connections: 1,
  });
  const me = await tg(token, "getMe");
  return json({ ok: set.ok, webhook: hook, bot: me.result?.username ? "@" + me.result.username : null, telegram: set.description });
};
