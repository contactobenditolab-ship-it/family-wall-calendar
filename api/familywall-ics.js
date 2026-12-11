// Descarga el enlace iCal de FamilyWall (guardado solo en el entorno de Vercel)
// y lo devuelve como texto para que la app lo muestre en modo solo lectura.
const MAX_BYTES = 5 * 1024 * 1024;

export default async function familyWallIcs(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Método no permitido" });
  }

  const configured = process.env.FAMILYWALL_ICS_URL;
  if (!configured) {
    return res.status(503).json({ error: "Falta FAMILYWALL_ICS_URL en las variables de entorno de Vercel." });
  }

  let target;
  try {
    target = new URL(configured.trim().replace(/^webcal:/i, "https:"));
  } catch {
    return res.status(503).json({ error: "FAMILYWALL_ICS_URL no es una URL válida." });
  }
  if (target.protocol !== "https:") {
    return res.status(503).json({ error: "FAMILYWALL_ICS_URL debe usar https." });
  }

  try {
    const upstream = await fetch(target, {
      headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.1" },
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
    });
    if (!upstream.ok) {
      return res.status(502).json({ error: `FamilyWall respondió con el estado ${upstream.status}.` });
    }
    const body = await upstream.text();
    if (body.length > MAX_BYTES) {
      return res.status(502).json({ error: "El calendario de FamilyWall es demasiado grande." });
    }
    if (!body.includes("BEGIN:VCALENDAR")) {
      return res.status(502).json({ error: "La respuesta de FamilyWall no es un calendario iCal válido." });
    }
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    return res.status(200).send(body);
  } catch {
    return res.status(502).json({ error: "No se pudo conectar con FamilyWall." });
  }
}
