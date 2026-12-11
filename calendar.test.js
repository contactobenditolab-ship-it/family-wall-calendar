import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, escapeHtml, fromISO, INITIAL_DATE, isoDate, layoutTimedEvents, monthGrid, startOfWeek, validColor, weekNumber,
} from "./calendar.js";
import calendarConfig from "./api/calendar-config.js";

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
