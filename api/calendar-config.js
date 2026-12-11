export default async function calendarConfig(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Método no permitido" });
  }

  const url = process.env.CALENDARIO_SUPABASE_URL;
  const anonKey = process.env.CALENDARIO_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return res.status(503).json({
      error: "Faltan CALENDARIO_SUPABASE_URL y CALENDARIO_SUPABASE_ANON_KEY en las variables de entorno de Vercel.",
    });
  }

  return res.status(200).json({ url, anonKey });
};
