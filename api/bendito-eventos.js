// Muestra en solo lectura dos cosas de Bendito Lab:
//  - Producción: inicio de producción y fecha límite de entrega (bendito-os, función calendario_produccion)
//  - Citas: calendario de Google "Citas · Bendito Lab" (dirección secreta iCal)
// Cada parte es opcional: si falta su configuración, simplemente no aparece.
const ZONA = "Europe/Madrid";

export function normalizarProduccion(fila) {
  return {
    id: `bp:${fila.id}:${fila.tipo}`,
    title: String(fila.titulo || "").replace(/\s+/g, " ").trim(),
    event_date: fila.fecha,
    category_id: "bendito-produccion",
    is_done: Boolean(fila.hecho),
    start_time: null,
    end_time: null,
    description: fila.tipo === "entrega" ? "Entrega" : "Inicio de producción",
    external: true,
    dot_only: true,
  };
}

function desplegar(texto) {
  // Las líneas largas de un .ics continúan en la siguiente línea con un espacio al principio.
  return texto.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
}

function destapar(valor) {
  return valor.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
}

function enMadrid(fechaUtc) {
  const partes = new Intl.DateTimeFormat("sv-SE", {
    timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(fechaUtc);
  const [fecha, hora] = partes.split(" ");
  return { fecha, hora };
}

function leerFecha(propiedad, valor) {
  if (/VALUE=DATE(?!-)/.test(propiedad) || /^\d{8}$/.test(valor)) {
    return { fecha: `${valor.slice(0, 4)}-${valor.slice(4, 6)}-${valor.slice(6, 8)}`, hora: null };
  }
  const m = valor.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  if (m[7] === "Z") return enMadrid(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])));
  // Hora local flotante o con TZID: se toma tal cual (el calendario está en Europe/Madrid).
  return { fecha: `${m[1]}-${m[2]}-${m[3]}`, hora: `${m[4]}:${m[5]}` };
}

export function parsearCitas(ics) {
  const eventos = [];
  let actual = null;
  for (const linea of desplegar(ics)) {
    if (linea === "BEGIN:VEVENT") { actual = {}; continue; }
    if (linea === "END:VEVENT") {
      if (actual?.inicio && actual.estado !== "CANCELLED" && !actual.repite) {
        eventos.push({
          id: `bc:${actual.uid || actual.inicio.fecha + actual.titulo}`,
          title: actual.titulo || "Cita",
          event_date: actual.inicio.fecha,
          category_id: "bendito-citas",
          is_done: false,
          start_time: actual.inicio.hora,
          end_time: actual.fin?.hora && actual.fin.fecha === actual.inicio.fecha ? actual.fin.hora : null,
          description: actual.lugar || "",
          external: true,
        });
      }
      actual = null;
      continue;
    }
    if (!actual) continue;
    const corte = linea.indexOf(":");
    if (corte < 0) continue;
    const propiedad = linea.slice(0, corte);
    const valor = linea.slice(corte + 1);
    const nombre = propiedad.split(";")[0];
    if (nombre === "SUMMARY") actual.titulo = destapar(valor);
    else if (nombre === "UID") actual.uid = valor.trim();
    else if (nombre === "LOCATION") actual.lugar = destapar(valor);
    else if (nombre === "STATUS") actual.estado = valor.trim();
    else if (nombre === "RRULE") actual.repite = true;
    else if (nombre === "DTSTART") actual.inicio = leerFecha(propiedad, valor.trim());
    else if (nombre === "DTEND") actual.fin = leerFecha(propiedad, valor.trim());
  }
  return eventos;
}

async function cargarProduccion() {
  const url = process.env.BENDITO_SUPABASE_URL;
  const anonKey = process.env.BENDITO_SUPABASE_ANON_KEY;
  const token = process.env.BENDITO_PRODUCCION_TOKEN;
  if (!url || !anonKey || !token) return null;
  const upstream = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/calendario_produccion`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ p_token: token }),
    signal: AbortSignal.timeout(8000),
  });
  if (!upstream.ok) throw new Error(`Producción respondió con el estado ${upstream.status}`);
  const filas = await upstream.json();
  return filas.map(normalizarProduccion);
}

async function cargarCitas() {
  const url = process.env.BENDITO_CITAS_ICAL_URL;
  if (!url) return null;
  const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!upstream.ok) throw new Error(`Citas respondió con el estado ${upstream.status}`);
  return parsearCitas(await upstream.text());
}

export default async function benditoEventos(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });

  const resultados = await Promise.allSettled([cargarProduccion(), cargarCitas()]);
  const configurados = resultados.filter((r) => r.status === "fulfilled" && r.value !== null);
  const fallos = resultados.filter((r) => r.status === "rejected");
  if (!configurados.length && !fallos.length) {
    return res.status(503).json({ error: "Bendito Lab no está configurado en las variables de entorno." });
  }
  if (!configurados.length) {
    return res.status(502).json({ error: fallos.map((f) => f.reason?.message).filter(Boolean).join(" · ") || "No se pudo conectar con Bendito Lab." });
  }
  return res.status(200).json({
    events: configurados.flatMap((r) => r.value),
    avisos: fallos.map((f) => f.reason?.message).filter(Boolean),
  });
}
