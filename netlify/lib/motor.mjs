// Motor de respuestas y ventas de Luma Essence (port de motor.py; no depende de Telegram).

export const SITE_DEFAULT = "https://lumaessence.netlify.app";
export const cfg = { SITE: SITE_DEFAULT };
export const AGENCIAS = "https://agencias.shalom.pe/agencias";
export const TIPOS = { M: "Varón", F: "Mujer", U: "Unisex", S: "Set de regalo" };

// ---------------------------------------------------------------- utilidades
export function norm(s) {
  s = String(s).toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
  s = s.replace(/[’'`´]/g, "");
  return s.replace(/[^a-z0-9]+/g, " ").trim();
}

export function sol(x) {
  return `S/ ${Number(Number(x).toPrecision(6))}`; // igual que {x:g} de Python
}

export function escape(s) {
  return String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}

const words = (s) => s.split(/\s+/).filter(Boolean);
const setOf = (s) => new Set(words(s));
const union = (...sets) => new Set(sets.flatMap((s) => [...s]));
const inter = (a, b) => [...a].some((x) => b.has(x));
const subset = (a, b) => [...a].every((x) => b.has(x));
const isDigits = (w) => /^\d+$/.test(w);

// ---------------------------------------------------------------- catálogo
export class Producto {
  constructor({ id, n, b, t, p = 0, o = 0, img = "" }) {
    Object.assign(this, { id, n, b, t, p, o, img });
    this.hay = norm(`${n} ${b}`);
  }
  get precio() {
    if (!this.p) return "consultar precio";
    const txt = sol(this.p);
    return this.o > this.p ? `${txt} (antes ${sol(this.o)})` : txt;
  }
  get link() { return `${cfg.SITE}/#p${this.id}`; }
  get foto() {
    if (!this.img) return "";
    try { return new URL(this.img, cfg.SITE + "/").href; } catch { return ""; }
  }
}

export class Catalogo {
  constructor(items = []) {
    this.items = items;
    this.ajustes = {};
  }

  /** Lee productos.js, el mismo archivo que usa tu web. */
  static desdeJs(js) {
    const m = /var D=\("([\s\S]*?)"\)\.split/.exec(js);
    if (!m) throw new Error("No encontré la lista de productos en productos.js");
    const mi = /var IMGS=(\{[\s\S]*?\});/.exec(js);
    const imgs = mi ? JSON.parse(mi[1]) : {};
    const items = m[1].split(";").map((fila, i) => {
      const a = fila.split("|").concat(["", "", "", "", "", ""]);
      return new Producto({
        id: i, n: a[0], b: a[1], t: a[2],
        p: a[3] ? parseFloat(a[3]) : 0,
        o: a[4] ? parseFloat(a[4]) : 0,
        img: imgs[String(i)] || "",
      });
    });
    return new Catalogo(items);
  }

  /** Precios y fotos cambiados desde tu panel /admin (api/catalogo). */
  aplicarAjustes(ajustes) {
    this.ajustes = ajustes || {};
    for (const [k, v] of Object.entries(this.ajustes)) {
      if (!/^\d+$/.test(String(k)) || Number(k) >= this.items.length || !v || typeof v !== "object") continue;
      const d = this.items[Number(k)];
      if ("p" in v) d.p = parseFloat(v.p || 0);
      if ("o" in v) d.o = parseFloat(v.o || 0);
      if (v.img) d.img = v.img;
    }
  }
}

// ---------------------------------------------------------------- sesión
export class Respuesta {
  constructor(texto, { foto = "", asesor = false, pedido = "" } = {}) {
    Object.assign(this, { texto, foto, asesor, pedido });
  }
}

export class Sesion {
  constructor() { this.reset(); }
  reset() {
    this.carrito = new Map(); // id de producto -> cantidad
    this.ultimos = [];        // ids de la última lista mostrada (para "quiero el 2")
    this.estado = "";         // "", "datos", "confirmar"
    this.datos = {};
  }
  toJSON() {
    return { carrito: [...this.carrito.entries()], ultimos: this.ultimos, estado: this.estado, datos: this.datos };
  }
  static desde(o) {
    const s = new Sesion();
    if (o) {
      s.carrito = new Map((o.carrito || []).map(([i, q]) => [Number(i), Number(q)]));
      s.ultimos = o.ultimos || [];
      s.estado = o.estado || "";
      s.datos = o.datos || {};
    }
    return s;
  }
}

const CAMPOS = [["nombre", "Nombre"], ["dni", "DNI"], ["telefono", "Teléfono"],
  ["departamento", "Departamento"], ["agencia", "Agencia SHALOM"]];

// ---------------------------------------------------------------- vocabulario
const STOP = setOf(`hola holi buenas buenos dias tardes noches tienen tiene tienes hay el la los las un
una unos unas de del para por que cual cuales cuanto cuesta cuestan precio precios vale valen costo costos me mi mis
y o en a con es son perfume perfumes fragancia fragancias info informacion ver mostrar muestrame muestra favor
porfavor porfa gracias si no lo al se te necesito busco buscando sobre disponible disponibles stock catalogo
unidad unidades algun alguno alguna ese esa este esta ahi quiere les le ustedes tu tus su sus como donde cuando
puedo puede pueden podria podrian saber dime pasame mandame enviame algo mas oye hey ok okay`);

const VARON = setOf("varon varones hombre hombres caballero caballeros masculino masculinos chico chicos");
const MUJER = setOf("mujer mujeres dama damas femenino femeninos chica chicas ella");
const UNISEX = setOf("unisex");
const SETS = setOf("sets regalo regalos estuche pack");
const OFERTA = setOf("oferta ofertas descuento descuentos promo promocion promociones rebaja rebajas");
const ENVIO = setOf("envio envios shalom delivery agencia agencias demora llega llegan provincia provincias despacho");
const PAGO = setOf("pago pagos pagar yape plin transferencia deposito tarjeta efectivo");
const PEDIDO = setOf("pedir pedido pedidos pido comprar compra compro compras ordenar ordeno reservar reservo");
const BUY = setOf(`quiero quisiera llevo llevar llevarme dame pido agrega agregar agregame anade
anadir ponme separame reservame comprar compro necesito`);
const CONTACTO = setOf("contacto ubicacion direccion tienda lima numero celular");
const MARCAS = setOf("marca marcas");
const ASESOR = setOf("asesor asesora humano persona agente vendedor vendedora encargado dueno");
const TEMAS_ASESOR = setOf(`original originales garantia devolucion devoluciones reclamo falsificado
autentico autenticos mayor mayorista mayoristas cambio cambios duracion dura`);
const GRACIAS = setOf("gracias grac listo perfecto excelente genial");
const SALUDO = setOf("hola holi buenas buenos dias tardes noches hey menu ayuda opciones inicio start hello buen");
const CANCELAR = setOf("cancelar cancela anular anula reiniciar");
const FIN_W = setOf("listo continuar continuamos finalizar cerrar seguir");
const FIN_FRASES = ["eso es todo", "es todo", "nada mas", "seria todo", "eso nomas", "ya esta", "solo eso", "solo ese", "ya no"];
const SI = setOf("si sii claro dale va vamos obvio");
const SI_CONF = setOf("confirmo confirmado confirmar si sii correcto ok okay dale listo perfecto conforme bien");
const NO_CONF = setOf("no corregir cambiar cambio modificar editar error mal incorrecto");
const PREGUNTA = setOf("cuanto cuanta cuando como donde porque demora costo precio");
const ORD = { primero: 1, primera: 1, segundo: 2, segunda: 2, tercero: 3, tercera: 3, cuarto: 4, cuarta: 4, quinto: 5, quinta: 5 };
const SEL_OK = setOf(`quiero quisiera llevo llevar me el la los las dame pido y e del de numero num n opcion tambien ese esa lo si dale claro
por favor porfa agrega agregame anade ponme ponlo uno una un x`);

const INTENCION = union(VARON, MUJER, UNISEX, OFERTA, ENVIO, PAGO, PEDIDO, BUY, CONTACTO, MARCAS, ASESOR, TEMAS_ASESOR,
  SETS, CANCELAR, setOf("disenador disenadores soles sol carrito quitar quita elimina borra"));

const BUDGET_RE = new RegExp(
  "(?:menos de|menor a|menor de|hasta|maximo|max|bajo|presupuesto(?: de| es)?|tengo|con)\\s*(?:s\\s*)?(\\d{2,4})" +
  "|(\\d{2,4})\\s*(?:soles|sol)\\b");

const ETQ = "(?:nombres?(?: completo)?|dni|tel[eé]fono|celular|cel|departamento|agencia(?: shalom)?)";

// ---------------------------------------------------------------- textos
export function menu() {
  return (
    "¡Hola! 👋 Bienvenido a <b>Luma Essence</b>: perfumes árabes y de diseñador con " +
    "<b>envío gratis a todo el Perú por Shalom</b>.\n\n" +
    "¿Qué te gustaría ver? Escribe el número o el nombre de un perfume:\n" +
    "1️⃣ Perfumes para varón\n2️⃣ Perfumes para mujer\n3️⃣ Unisex y sets de regalo\n" +
    "4️⃣ Ofertas\n5️⃣ Cómo pedir y envíos\n6️⃣ Hablar con un asesor\n\n" +
    "También puedes escribirme un perfume o marca (ej. <i>Hawas</i>, <i>Yara</i>, <i>Club de Nuit</i>) " +
    "o tu presupuesto (ej. <i>hasta 120</i>). Cuando elijas, yo te tomo el pedido aquí mismo 🛒\n" +
    `📸 Fotos y catálogo: ${cfg.SITE}`
  );
}

const TXT_PEDIDO =
  "🛒 <b>Pedir es fácil y se hace aquí mismo:</b>\n" +
  "1. Dime qué perfumes te gustan (o pídeme ideas por presupuesto).\n" +
  "2. Elige cuál(es) te llevas: uno o varios.\n" +
  "3. Te pido tus datos: nombre, DNI, teléfono, departamento y agencia Shalom.\n" +
  "4. Un asesor te confirma el stock y coordina el pago contigo.\n" +
  "🚚 Envío gratis por Shalom · llega de 2 a 3 días.";
const TXT_ENVIO =
  "🚚 Los envíos se realizan por <b>Shalom</b> y son <b>GRATIS</b> a todo el Perú.\n" +
  "Los pedidos llegan de <b>2 a 3 días</b> a la agencia Shalom que elijas.\n" +
  `Agencias disponibles: ${AGENCIAS}`;
const TXT_PAGO = "💳 Cuando cierres tu pedido, un asesor te escribe por este mismo chat para confirmar el stock " +
  "y coordinar el pago contigo. ¿Ya elegiste tu perfume?";
const txtContacto = () => `📍 Luma Essence, Lima, Perú. Atendemos y tomamos tu pedido aquí mismo, por Telegram 😊\n📸 Catálogo: ${cfg.SITE}`;
const TXT_ASESOR = "Claro 🙌 Te estamos contactando con un asesor: te responderá por este mismo chat en unos minutos.";
const TXT_TEMA_ASESOR = "Esa consulta te la responde mejor un asesor 🙌 Ya le avisé y te escribirá por este mismo chat.";
export const TXT_SIN_TEXTO = "Recibí tu mensaje 🙌 Por aquí te ayudo mejor con texto: escribe el perfume o marca que buscas, " +
  "<b>menu</b> para ver opciones o <b>asesor</b> para hablar con una persona.";
const TXT_FORMATO =
  "✨<b>Importante Rellenar Todo</b>✨\n" +
  "Nombre:\nDNI:\nTelefono:\nDepartamento\nAgencia SHALOM:\n\n" +
  "Los envios se realizan mediante <b>SHALOM</b>.\n" +
  "<b>LOS PEDIDOS LLEGAN DE 2 A 3 DIAS.</b>\n" +
  "<b>EL ENVÍO ES GRATIS</b>\n\n" +
  `Agencias disponibles\n${AGENCIAS}`;

// ---------------------------------------------------------------- búsqueda y listas
export function buscar(cat, tokens) {
  const unido = tokens.join("");
  const res = [];
  for (const d of cat.items) {
    const palabras = words(d.hay);
    const comp = d.hay.replace(/ /g, "");
    if (unido.length >= 3 && comp.includes(unido)) {
      res.push([tokens.length, d]);
      continue;
    }
    const sc = tokens.filter((tk) => palabras.some((w) => w.startsWith(tk)) || (tk.length >= 4 && comp.includes(tk))).length;
    if (sc) res.push([sc, d]);
  }
  if (!res.length) return [];
  const mejor = Math.max(...res.map(([s]) => s));
  if (mejor < Math.floor((tokens.length + 1) / 2)) return [];
  return res.filter(([s]) => s === mejor).map(([, d]) => d);
}

function distancia(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** Corrige errores de tipeo ("hayas" -> "hawas") usando las palabras del catálogo. */
export function corregir(cat, tokens) {
  if (!cat._vocab) {
    cat._vocab = new Set(cat.items.flatMap((d) => words(d.hay)).filter((w) => w.length >= 3));
  }
  return tokens.map((tk) => {
    if (tk.length < 5 || isDigits(tk) || cat._vocab.has(tk)) return tk;
    const max = 1; // solo un error de tipeo: así no inventa palabras
    let mejor = tk, md = Infinity;
    for (const w of cat._vocab) {
      if (Math.abs(w.length - tk.length) > max) continue;
      const d = distancia(tk, w);
      if (d < md) { md = d; mejor = w; }
    }
    return md <= max ? mejor : tk;
  });
}

function mostrar(ses, items, titulo, maximo = 10, ancla = "") {
  const vistos = items.slice(0, maximo);
  ses.ultimos = vistos.map((d) => d.id);
  const filas = vistos.map((d, i) => `${i + 1}. <b>${escape(d.n)}</b> (${escape(d.b)}) — ${d.precio}`);
  let txt = `${titulo}\n\n` + filas.join("\n");
  if (items.length > maximo) txt += `\n… y ${items.length - maximo} más (escríbeme el nombre si buscas otro).`;
  txt += `\n\n📸 Fotos: ${cfg.SITE}/${ancla}\n` +
    "¿Cuál te animas a llevar? Dime el número o el nombre; puedes elegir uno o varios 🙌";
  return new Respuesta(txt);
}

function ficha(ses, d) {
  ses.ultimos = [d.id];
  const txt = `✨ <b>${escape(d.n)}</b>\nMarca: ${escape(d.b)} · ${TIPOS[d.t] || ""}\n` +
    `Precio: <b>${d.precio}</b> · envío gratis por Shalom\n\n` +
    `📸 Ver en la web: ${d.link}\n\n` +
    "¿Te animas a llevarlo? Respóndeme <b>sí</b> y lo agrego a tu pedido.";
  return new Respuesta(txt, { foto: d.foto });
}

// ---------------------------------------------------------------- carrito
function resumen(cat, ses) {
  const filas = [];
  let total = 0, cotizar = false;
  for (const [i, q] of ses.carrito) {
    const d = cat.items[i];
    const sub = d.p * q;
    total += sub;
    cotizar = cotizar || !d.p;
    filas.push(`• ${q} x <b>${escape(d.n)}</b> — ${d.p ? sol(sub) : "consultar precio"}`);
  }
  const pie = `<b>Total: ${sol(total)}</b>` + (cotizar ? " + por cotizar" : "") + " · envío gratis por Shalom";
  return filas.join("\n") + "\n" + pie;
}

function agregar(cat, ses, sel) {
  for (const [i, q] of sel) ses.carrito.set(i, (ses.carrito.get(i) || 0) + q);
  if (ses.ultimos.length <= 1) ses.ultimos = [];
  const nombres = [...sel].map(([i, q]) => `${q} x <b>${escape(cat.items[i].n)}</b>`).join(", ");
  return new Respuesta(`✅ Agregué ${nombres} a tu pedido.\n\n🛒 <b>Tu pedido</b>\n${resumen(cat, ses)}\n\n` +
    "¿Quieres agregar otro perfume? Escríbeme el nombre. " +
    "Si ya está todo, responde <b>listo</b> y te pido los datos de envío.");
}

const sumar = (m, k, v) => m.set(k, (m.get(k) || 0) + v);

/** 'quiero el 2 y el 4', '2 del 1', 'todos', 'sí' (si se mostró un solo perfume). */
function seleccion(t, ses) {
  const n = ses.ultimos.length;
  if (!n) return null;
  const ws = setOf(t);
  const todos = new Set(["todos", "todo"]);
  if (inter(ws, todos) && subset(ws, union(SEL_OK, todos))) {
    return new Map(ses.ultimos.map((i) => [i, 1]));
  }
  const sel = new Map();
  const patron = /(\d{1,2})\s*(?:del|de la|de el|x)\s*(?:numero |n |opcion )?(\d{1,2})/g;
  for (const m of t.matchAll(patron)) {
    const q = parseInt(m[1], 10), i = parseInt(m[2], 10);
    if (i >= 1 && i <= n && q >= 1 && q <= 20) sumar(sel, ses.ultimos[i - 1], q);
  }
  const resto = words(t.replace(patron, " "));
  const nums = [];
  for (const w of resto) {
    if (isDigits(w)) nums.push(parseInt(w, 10));
    else if (Object.hasOwn(ORD, w)) nums.push(ORD[w]);
    else if (!SEL_OK.has(w)) return null;
  }
  for (const k of nums) {
    if (!(k >= 1 && k <= n)) return null;
    sumar(sel, ses.ultimos[k - 1], 1);
  }
  const extra = union(SI, setOf("quiero llevo lo ese esa quisiera"));
  if (!sel.size && n === 1 && inter(new Set(resto), extra)) sel.set(ses.ultimos[0], 1);
  return sel.size ? sel : null;
}

/** 'quiero hawas for him y yara pink', 'quiero 2 hawas for him'. */
function agregarPorNombre(cat, t, ses) {
  const vetados = union(STOP, BUY, INTENCION, SALUDO);
  const sel = new Map();
  for (const parte of t.split(/\s+(?:y|e)\s+/)) {
    const toks = words(parte).filter((w) => !vetados.has(w));
    let res = toks.length ? buscar(cat, toks) : [];
    let qty = 1;
    if (toks.length && isDigits(toks[0]) && toks.length > 1) {
      const conCantidad = buscar(cat, toks.slice(1));
      if (conCantidad.length === 1) { res = conCantidad; qty = parseInt(toks[0], 10); }
    }
    if (res.length !== 1 || !(qty >= 1 && qty <= 20)) return null;
    sumar(sel, res[0].id, qty);
  }
  return sel.size ? agregar(cat, ses, sel) : null;
}

// ---------------------------------------------------------------- datos de envío
export function parseEtiquetas(texto) {
  const clave = (e) => {
    e = e.toLowerCase();
    return e.startsWith("nombre") ? "nombre" : e === "dni" ? "dni" :
      ["tel", "cel"].includes(e.slice(0, 3)) ? "telefono" : e.startsWith("dep") ? "departamento" : "agencia";
  };
  const out = {};
  for (const linea of texto.split(/\r\n|\r|\n/)) {
    let hallados = [...linea.matchAll(new RegExp(`(${ETQ})\\s*:\\s*(.*?)(?=\\s*\\b${ETQ}\\s*:|$)`, "gi"))];
    if (!hallados.length) {
      const m = new RegExp(`^\\s*(${ETQ})\\s+(\\S.*)$`, "i").exec(linea);
      hallados = m ? [m] : [];
    }
    for (const m of hallados) {
      if (m[2].trim()) out[clave(m[1])] = m[2].trim();
    }
  }
  return out;
}

const faltan = (ses) => CAMPOS.filter(([k]) => !(k in ses.datos)).map(([k]) => k);
const etiqueta = (k) => CAMPOS.find(([c]) => c === k)[1];
const datosTxt = (ses) => CAMPOS.map(([k, e]) => `${e}: ${escape(ses.datos[k] || "")}`).join("\n");

function pedirDatos(cat, ses) {
  ses.estado = "datos";
  ses.ultimos = [];
  return [
    new Respuesta(`🛒 <b>Tu pedido</b>\n${resumen(cat, ses)}\n\n¡Perfecto! 🙌 Copia el siguiente formato, ` +
      "rellénalo y envíamelo en un solo mensaje (o mándame los datos uno por uno). " +
      "Escribe <b>cancelar</b> si quieres empezar de nuevo."),
    new Respuesta(TXT_FORMATO),
  ];
}

function confirmacion(cat, ses) {
  ses.estado = "confirmar";
  return new Respuesta(`📋 <b>Confirma tu pedido</b>\n${resumen(cat, ses)}\n\n${datosTxt(ses)}\n\n` +
    "🚚 Envío gratis por Shalom · llega de 2 a 3 días.\n" +
    "Si todo está bien, responde <b>confirmo</b>. Si algo está mal, envíame el dato corregido " +
    "(ej. <i>Telefono: 987654321</i>).");
}

function recibirDatos(cat, texto, ses) {
  const t = norm(texto);
  let parsed = parseEtiquetas(texto);
  if (!Object.keys(parsed).length) {
    if (ses.estado === "confirmar") return null;
    if (texto.includes("?") || inter(setOf(t), union(PAGO, ASESOR, TEMAS_ASESOR, MARCAS, OFERTA, PREGUNTA))) {
      return null; // es una pregunta, no un dato
    }
    const pend0 = faltan(ses);
    if (!pend0.length) return null;
    parsed = { [pend0[0]]: texto.trim() }; // dato suelto: va al primer campo pendiente
  }
  const malos = [];
  for (const [k, v] of Object.entries(parsed)) {
    let val = v.trim();
    let ok;
    if (k === "dni" || k === "telefono") {
      val = v.replace(/\D/g, "");
      if (k === "telefono" && val.length === 11 && val.startsWith("51")) val = val.slice(2);
      ok = val.length === (k === "dni" ? 8 : 9);
    } else {
      ok = val.length >= 2;
    }
    if (ok) ses.datos[k] = val; else malos.push(k);
  }
  const avisos = [];
  if (malos.includes("dni")) avisos.push("El DNI debe tener 8 números.");
  if (malos.includes("telefono")) avisos.push("El teléfono debe tener 9 números.");
  if (["nombre", "departamento", "agencia"].some((k) => malos.includes(k))) {
    avisos.push("Revisa " + malos.filter((k) => ["nombre", "departamento", "agencia"].includes(k)).map(etiqueta).join(", ") + ".");
  }
  const pend = faltan(ses);
  if (!pend.length) {
    const r = confirmacion(cat, ses);
    if (avisos.length) r.texto = avisos.join(" ") + "\n\n" + r.texto;
    return r;
  }
  ses.estado = "datos";
  let txt = (malos.length < Object.keys(parsed).length ? "Anotado ✅ " : "") + avisos.join(" ");
  txt += `\nMe falta: <b>${pend.map(etiqueta).join(", ")}</b>.`;
  if (pend.includes("agencia")) txt += `\nElige tu agencia aquí: ${AGENCIAS}`;
  return new Respuesta(txt.trim());
}

function finalizar(cat, ses) {
  const cuerpo = resumen(cat, ses), datos = datosTxt(ses);
  const primero = ses.datos.nombre.trim().split(/\s+/)[0];
  const nombre = escape(primero.charAt(0).toUpperCase() + primero.slice(1).toLowerCase());
  const agencia = escape(ses.datos.agencia), depto = escape(ses.datos.departamento);
  ses.reset();
  return new Respuesta(
    `🎉 <b>¡Pedido registrado, ${nombre}!</b>\n\n${cuerpo}\n\n` +
    `🚚 Envío gratis por Shalom a la agencia: ${agencia} (${depto}). Tu pedido llega de 2 a 3 días.\n\n` +
    "Un asesor te escribirá por este mismo chat en unos minutos para confirmar el stock y coordinar el pago. " +
    "¡Gracias por elegir Luma Essence! ✨",
    { pedido: `🛒 <b>NUEVO PEDIDO</b>\n${cuerpo}\n\n${datos}` });
}

// ---------------------------------------------------------------- cerebro
export function responder(cat, texto, ses = null) {
  ses = ses || new Sesion();
  const t = norm(texto);
  const ws = setOf(t);

  if ((inter(ws, CANCELAR) || t.includes("empezar de nuevo")) && (ses.carrito.size || ses.estado)) {
    ses.reset();
    return [new Respuesta("Listo, cancelé tu pedido. Cuando quieras empezamos de nuevo 😊")];
  }

  if ((ses.estado === "datos" || ses.estado === "confirmar") && ses.carrito.size) {
    if (ses.estado === "confirmar") {
      if (Object.keys(parseEtiquetas(texto)).length) return [recibirDatos(cat, texto, ses)];
      if (inter(ws, NO_CONF) && !ws.has("confirmo")) {
        return [new Respuesta("Sin problema 🙌 Envíame el dato que quieres corregir, por ejemplo " +
          "<i>Telefono: 987654321</i>, o escribe <b>cancelar</b> para empezar de nuevo.")];
      }
      if (inter(ws, SI_CONF)) return [finalizar(cat, ses)];
    } else {
      if (ws.size && subset(ws, union(SI_CONF, NO_CONF, new Set(["gracias"])))) {
        return [new Respuesta("Aún me falta: <b>" + faltan(ses).map(etiqueta).join(", ") + "</b> 🙌")];
      }
      const r = recibirDatos(cat, texto, ses);
      if (r) return [r];
    }
    const rs = general(cat, t, texto, ws, ses); // pregunta en medio del pedido: se responde y se recuerda
    rs[rs.length - 1].texto += "\n\n✍️ Cuando quieras sigo con tu pedido: " +
      (ses.estado === "confirmar" ? "responde <b>confirmo</b> para cerrarlo."
        : "me falta " + faltan(ses).map(etiqueta).join(", ") + ".");
    return rs;
  }
  return general(cat, t, texto, ws, ses);
}

function general(cat, t, texto, ws, ses) {
  if (!t) return [new Respuesta(menu())];

  // "quiero el 2 y el 4", "sí" después de ver un perfume
  const sel = seleccion(t, ses);
  if (sel) return [agregar(cat, ses, sel)];

  const atajos = { 1: "varon", 2: "mujer", 3: "unisex y sets", 4: "ofertas", 5: "como pedir envio", 6: "asesor" };
  if (/^[1-6]$/.test(t)) {
    t = atajos[t];
    ws = setOf(t);
  }

  if (inter(ws, ASESOR)) return [new Respuesta(TXT_ASESOR, { asesor: true })];
  if (inter(ws, TEMAS_ASESOR)) return [new Respuesta(TXT_TEMA_ASESOR, { asesor: true })];

  // carrito: ver, quitar, continuar
  if (ses.carrito.size) {
    if (ws.has("carrito") || ["mi pedido", "ver pedido", "ver mi pedido", "pedido"].includes(t)) {
      return [new Respuesta(`🛒 <b>Tu pedido</b>\n${resumen(cat, ses)}\n\n` +
        "Si ya está todo, responde <b>listo</b>. Para quitar algo, escribe <i>quitar</i> y el nombre.")];
    }
    if (inter(ws, setOf("quitar quita elimina borra"))) {
      const fuera = setOf("quitar quita elimina borra el la de mi pedido");
      const toks = words(t).filter((w) => !fuera.has(w));
      const hit = toks.length ? buscar(cat, toks).filter((d) => ses.carrito.has(d.id)) : [];
      if (hit.length === 1) {
        ses.carrito.delete(hit[0].id);
        if (!ses.carrito.size) return [new Respuesta("Listo, quité ese perfume y tu pedido quedó vacío. ¿Qué te gustaría llevar?")];
        return [new Respuesta(`Listo, quité <b>${escape(hit[0].n)}</b>.\n\n🛒 <b>Tu pedido</b>\n${resumen(cat, ses)}`)];
      }
    }
    if (inter(ws, FIN_W) || ["ya", "no", "no gracias", "nop"].includes(t) || FIN_FRASES.some((f) => t.includes(f))) {
      return pedirDatos(cat, ses);
    }
    if (SI.has(t) && !ses.ultimos.length) {
      return [new Respuesta("¡Claro! Escríbeme el nombre o la marca del otro perfume 😊")];
    }
  }

  // presupuesto
  let presupuesto = null;
  const m = BUDGET_RE.exec(t);
  if (m) {
    presupuesto = parseFloat(m[1] || m[2]);
    t = (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length)).trim();
    ws = setOf(t);
  }

  const tipo = inter(ws, VARON) ? "M" : inter(ws, MUJER) ? "F" : inter(ws, UNISEX) ? "U" : inter(ws, SETS) ? "S" : "";
  const sobrantes = words(t).filter((w) => !STOP.has(w) && !INTENCION.has(w) && !SALUDO.has(w) && !GRACIAS.has(w));

  // búsqueda por nombre o marca
  if (sobrantes.length) {
    if (inter(ws, BUY)) {
      const r = agregarPorNombre(cat, t, ses);
      if (r) return [r];
    }
    const filtrar = (lista) => {
      let r = lista;
      if (tipo === "M" || tipo === "F") {
        const f = r.filter((d) => d.t === tipo);
        r = f.length ? f : r;
      }
      if (presupuesto) {
        const f = r.filter((d) => d.p && d.p <= presupuesto);
        r = f.length ? f : r;
      }
      return r;
    };
    let res = filtrar(buscar(cat, sobrantes));
    let nota = "";
    if (!res.length) { // quizá es un error de tipeo
      const corr = corregir(cat, sobrantes);
      if (corr.some((w, i) => w !== sobrantes[i])) {
        res = filtrar(buscar(cat, corr));
        if (res.length) nota = `No encontré «${sobrantes.join(" ")}», creo que buscas «${corr.join(" ")}» 😊\n\n`;
      }
    }
    if (res.length === 1) {
      const r = ficha(ses, res[0]);
      r.texto = nota + r.texto;
      return [r];
    }
    if (res.length) {
      const marcas = new Set(res.map((d) => d.b));
      const tit = marcas.size !== 1 ? `Encontré ${res.length} opciones:` : `Tengo ${res.length} de ${escape(res[0].b)}:`;
      const r = mostrar(ses, res, tit);
      r.texto = nota + r.texto;
      return [r];
    }
  }

  if (presupuesto) {
    let pool = cat.items.filter((d) => d.p && d.p <= presupuesto);
    if (tipo === "M" || tipo === "F") pool = pool.filter((d) => d.t === tipo || d.t === "U");
    else if (tipo === "U") pool = pool.filter((d) => d.t === "U");
    pool.sort((a, b) => b.p - a.p);
    if (pool.length) return [mostrar(ses, pool, `Con hasta ${sol(presupuesto)} te recomiendo:`, 8)];
    const precios = cat.items.filter((d) => d.p).map((d) => d.p);
    const minimo = precios.length ? Math.min(...precios) : 0;
    return [new Respuesta(`Con ese presupuesto no tengo opciones. Nuestros precios empiezan desde ${sol(minimo)} 😊`)];
  }

  if (inter(ws, OFERTA)) {
    const of = cat.items.filter((d) => d.o > d.p && d.p > 0).sort((a, b) => (a.p - a.o) - (b.p - b.o));
    if (of.length) return [mostrar(ses, of, "🔥 Ofertas (precio anterior tachado en la web):")];
    return [new Respuesta(`Ahora mismo no veo ofertas marcadas. Mira todo el catálogo: ${cfg.SITE}`)];
  }

  if ((inter(ws, BUY) || inter(ws, PEDIDO)) && !tipo) {
    if (ws.has("como")) return [new Respuesta(TXT_PEDIDO)];
    if (ses.carrito.size) return pedirDatos(cat, ses);
    return [new Respuesta("¡Perfecto! 🙌 ¿Qué perfume te gustaría llevar? Escríbeme el nombre, la marca " +
      "o tu presupuesto (ej. <i>hasta 120</i>) y te muestro opciones.")];
  }
  if (inter(ws, ENVIO)) return [new Respuesta(TXT_ENVIO)];
  if (inter(ws, PAGO)) return [new Respuesta(TXT_PAGO)];
  if (inter(ws, CONTACTO)) return [new Respuesta(txtContacto())];
  if (inter(ws, MARCAS)) {
    const cuenta = new Map();
    for (const d of cat.items) cuenta.set(d.b, (cuenta.get(d.b) || 0) + 1);
    const orden = [...cuenta].sort((a, b) => b[1] - a[1]);
    return [new Respuesta("Trabajamos estas marcas:\n" + orden.map(([b, n]) => `• ${escape(b)} (${n})`).join("\n") +
      "\n\nEscríbeme la marca o el perfume que te interesa.")];
  }
  if (tipo) {
    let items = cat.items.filter((d) => d.t === tipo);
    if (tipo === "U") items = cat.items.filter((d) => d.t === "U" || d.t === "S");
    const nombre = { M: "Perfumes para varón", F: "Perfumes para mujer", U: "Perfumes unisex y sets", S: "Sets de regalo" }[tipo];
    items.sort((a, b) => (a.p === 0) - (b.p === 0) || a.p - b.p);
    return [mostrar(ses, items, `${nombre} (de menor a mayor precio):`, 8,
      { M: "#varon", F: "#mujer" }[tipo] || "#unisex")];
  }
  if (inter(ws, GRACIAS) && !sobrantes.length) return [new Respuesta("¡A ti! 😊 Cualquier cosa me escribes.")];
  if (inter(ws, SALUDO) || !sobrantes.length) {
    ses.ultimos = [];
    return [new Respuesta(menu())];
  }
  return [new Respuesta("No encontré ese perfume en el catálogo 🤔 Prueba con el nombre o la marca " +
    "(ej. <i>Hawas</i>, <i>Khamrah</i>), escribe <b>menu</b> o <b>asesor</b> para hablar con una persona.")];
}
