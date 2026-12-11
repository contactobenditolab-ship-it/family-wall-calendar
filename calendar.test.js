import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, escapeHtml, eventDates, fromISO, INITIAL_DATE, isoDate, layoutTimedEvents, monthGrid, selectedEventDates, startOfWeek, validColor, weekNumber,
} from "./calendar.js";
import calendarConfig from "./api/calendar-config.js";
import familyWallEventos from "./api/familywall-eventos.js";

function response() {
  return {
    code: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("calcula el lunes de una semana y suma días sin desplazar la fecha por zona horaria", () => {
  const date = fromISO("2027-03-10");
  assert.equal(isoDate(startOfWeek(date)), "2027-03-08");
  assert.equal(isoDate(addDays(date, 4)), "2027-03-14");
});

test("genera una cuadrícula mensual completa empezando en lunes", () => {
  const days = monthGrid(2027, 2);
  assert.equal(days.length, 42);
  assert.equal(isoDate(days[0]), "2027-03-01");
  assert.equal(isoDate(days[6]), "2027-03-07");
});

test("usa numeración ISO de semana alrededor del cambio de año", () => {
  assert.equal(weekNumber(fromISO("2027-03-08")), 10);
  assert.equal(weekNumber(fromISO("2021-01-01")), 53);
});

test("inicia en 2027 y conserva la navegación de fechas entre años", () => {
  assert.equal(isoDate(fromISO(INITIAL_DATE)), "2027-01-01");
  assert.equal(isoDate(addDays(fromISO(INITIAL_DATE), 365)), "2028-01-01");
});

test("ubica eventos en el día completo y distribuye los que coinciden", () => {
  const layout = layoutTimedEvents([
    { id: "early", start_time: "00:00", end_time: "01:30" },
    { id: "overlap", start_time: "01:00", end_time: "02:00" },
    { id: "late", start_time: "23:30", end_time: null },
    { id: "untimed", start_time: null, end_time: null },
  ]);
  assert.deepEqual(layout.map(({ event, startMinutes, durationMinutes, lane, laneCount }) => ({
    id: event.id, startMinutes, durationMinutes, lane, laneCount,
  })), [
    { id: "early", startMinutes: 0, durationMinutes: 90, lane: 0, laneCount: 2 },
    { id: "overlap", startMinutes: 60, durationMinutes: 60, lane: 1, laneCount: 2 },
    { id: "late", startMinutes: 1410, durationMinutes: 30, lane: 0, laneCount: 1 },
  ]);
});

test("genera fechas diarias y semanales inclusivas para vacaciones y turnos", () => {
  assert.deepEqual(eventDates("2027-08-01", "2027-08-04", "daily"), [
    "2027-08-01", "2027-08-02", "2027-08-03", "2027-08-04",
  ]);
  assert.deepEqual(eventDates("2027-03-01", "2027-03-14", "weekly", [1, 3, 5]), [
    "2027-03-01", "2027-03-03", "2027-03-05", "2027-03-08", "2027-03-10", "2027-03-12",
  ]);
});

test("repite mensualmente en el último día disponible del mes", () => {
  assert.deepEqual(eventDates("2027-01-31", "2027-04-30", "monthly"), [
    "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30",
  ]);
});

test("ordena y elimina duplicados al crear eventos en fechas concretas", () => {
  assert.deepEqual(selectedEventDates(["2027-09-10", "2027-09-03", "2027-09-10"]), [
    "2027-09-03", "2027-09-10",
  ]);
  assert.throws(() => selectedEventDates([]), /Añade una fecha concreta/);
  assert.throws(() => selectedEventDates(["2027-02-30"]), /no es válida/);
});

test("valida las repeticiones y limita las ocurrencias creadas", () => {
  assert.throws(() => eventDates("2027-05-10", "2027-05-09", "daily"), /posterior al inicio/);
  assert.throws(() => eventDates("2027-05-10", "2027-05-20", "weekly"), /Selecciona al menos un día/);
  assert.throws(() => eventDates("2027-01-01", "2028-01-02", "daily"), /como máximo 366/);
});

test("escapa valores de usuario antes de insertarlos en el HTML", () => {
  assert.equal(escapeHtml(`<script a='b'>&"`), "&lt;script a=&#39;b&#39;&gt;&amp;&quot;");
});

test("solo acepta colores hexadecimales con formato seguro", () => {
  assert.equal(validColor("#a1B2c3"), "#a1B2c3");
  assert.equal(validColor("red; background:url(x)"), "#7a58d6");
});

test("la función de configuración no expone valores sin entorno configurado", async () => {
  const savedUrl = process.env.CALENDARIO_SUPABASE_URL;
  const savedKey = process.env.CALENDARIO_SUPABASE_ANON_KEY;
  delete process.env.CALENDARIO_SUPABASE_URL;
  delete process.env.CALENDARIO_SUPABASE_ANON_KEY;
  try {
    const res = response();
    await calendarConfig({ method: "GET" }, res);
    assert.equal(res.code, 503);
    assert.match(res.body.error, /CALENDARIO_SUPABASE_URL/);
    assert.equal(res.headers["Cache-Control"], "no-store");
  } finally {
    if (savedUrl === undefined) delete process.env.CALENDARIO_SUPABASE_URL;
    else process.env.CALENDARIO_SUPABASE_URL = savedUrl;
    if (savedKey === undefined) delete process.env.CALENDARIO_SUPABASE_ANON_KEY;
    else process.env.CALENDARIO_SUPABASE_ANON_KEY = savedKey;
  }
});

test("la función de configuración solo admite GET", async () => {
  const res = response();
  await calendarConfig({ method: "POST" }, res);
  assert.equal(res.code, 405);
});

test("la función devuelve las variables publicables cuando están configuradas", async () => {
  const savedUrl = process.env.CALENDARIO_SUPABASE_URL;
  const savedKey = process.env.CALENDARIO_SUPABASE_ANON_KEY;
  process.env.CALENDARIO_SUPABASE_URL = "https://calendar-test.supabase.co";
  process.env.CALENDARIO_SUPABASE_ANON_KEY = "test-publishable-key";
  try {
    const res = response();
    await calendarConfig({ method: "GET" }, res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body, {
      url: "https://calendar-test.supabase.co",
      anonKey: "test-publishable-key",
    });
  } finally {
    if (savedUrl === undefined) delete process.env.CALENDARIO_SUPABASE_URL;
    else process.env.CALENDARIO_SUPABASE_URL = savedUrl;
    if (savedKey === undefined) delete process.env.CALENDARIO_SUPABASE_ANON_KEY;
    else process.env.CALENDARIO_SUPABASE_ANON_KEY = savedKey;
  }
});

test("la función de Family Wall exige configuración, solo GET y normaliza los eventos", async () => {
  const saved = { url: process.env.FAMILYWALL_SUPABASE_URL, key: process.env.FAMILYWALL_SUPABASE_ANON_KEY, fetch: globalThis.fetch };
  try {
    delete process.env.FAMILYWALL_SUPABASE_URL;
    delete process.env.FAMILYWALL_SUPABASE_ANON_KEY;
    let res = response();
    await familyWallEventos({ method: "GET" }, res);
    assert.equal(res.code, 503);
    res = response();
    await familyWallEventos({ method: "POST" }, res);
    assert.equal(res.code, 405);

    process.env.FAMILYWALL_SUPABASE_URL = "https://fw.supabase.co/";
    process.env.FAMILYWALL_SUPABASE_ANON_KEY = "anon";
    let requested;
    globalThis.fetch = async (url, options) => {
      requested = { url, headers: options.headers };
      return { ok: true, json: async () => [
        { id: "1", titulo: "Reparto de calendarios", fecha: "2026-12-11", hora: "09:00:00", notas: "", miembro: "abel", importante: false },
        { id: "2", titulo: "NO HAY COLEGIO", fecha: "2026-12-07", hora: null, notas: "Puente", miembro: "todos", importante: true },
      ] };
    };
    res = response();
    await familyWallEventos({ method: "GET" }, res);
    assert.equal(res.code, 200);
    assert.match(requested.url, /^https:\/\/fw\.supabase\.co\/rest\/v1\/fw_eventos\?/);
    assert.equal(requested.headers.apikey, "anon");
    assert.deepEqual(res.body.events.map((e) => [e.id, e.title, e.start_time, e.description, e.external]), [
      ["fw:1", "Reparto de calendarios", "09:00", "Abel", true],
      ["fw:2", "⭐ NO HAY COLEGIO", null, "Todos · Puente", true],
    ]);
  } finally {
    globalThis.fetch = saved.fetch;
    for (const [name, value] of [["FAMILYWALL_SUPABASE_URL", saved.url], ["FAMILYWALL_SUPABASE_ANON_KEY", saved.key]]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
