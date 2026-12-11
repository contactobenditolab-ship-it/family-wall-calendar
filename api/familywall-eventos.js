// Lee los eventos de la app Family Wall (tabla fw_eventos en su Supabase) y los
// devuelve con el formato del calendario, para mostrarlos en modo solo lectura.
const MIEMBROS = { silvia: "Silvia", sergio: "Sergio", abel: "Abel", todos: "Todos" };

export function normalizarEvento(fila) {
  const miembro = MIEMBROS[fila.miembro] || "";
  const notas = (fila.notas || "").trim();
  return {
    id: `fw:${fila.id}`,
    title: `${fila.importante ? "⭐ " : ""}${fila.titulo}`,
    event_date: fila.fecha,
    category_id: "familywall",
    is_done: false,
    start_time: fila.hora ? String(fila.hora).slice(0, 5) : null,
    end_time: null,
    description: [miembro, notas].filter(Boolean).join(" · "),
    external: true,
  };
}

export default async function familyWallEventos(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Método no permitido" });
  }

  const url = process.env.FAMILYWALL_SUPABASE_URL;
  const anonKey = process.env.FAMILYWALL_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return res.status(503).json({
      error: "Faltan FAMILYWALL_SUPABASE_URL y FAMILYWALL_SUPABASE_ANON_KEY en las variables de entorno de Vercel.",
    });
  }

  try {
    const upstream = await fetch(
      `${url.replace(/\/$/, "")}/rest/v1/fw_eventos?select=id,titulo,fecha,hora,notas,miembro,importante&order=fecha.asc,hora.asc.nullsfirst&limit=5000`,
      {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!upstream.ok) {
      return res.status(502).json({ error: `Family Wall respondió con el estado ${upstream.status}.` });
    }
    const filas = await upstream.json();
    return res.status(200).json({ events: filas.map(normalizarEvento) });
  } catch {
    return res.status(502).json({ error: "No se pudo conectar con Family Wall." });
  }
}
