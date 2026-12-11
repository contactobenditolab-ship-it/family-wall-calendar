import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, escapeHtml, eventDates, fromISO, INITIAL_DATE, isoDate, layoutTimedEvents, monthGrid, selectedEventDates, startOfWeek, validColor, weekNumber,
} from "./calendar.js";
import calendarConfig from "./api/calendar-config.js";
import familyWallIcs from "./api/familywall-ics.js";
import { parseIcsDate, parseIcsEvents } from "./ics.js";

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

const SAMPLE_ICS = [
  "BEGIN:VCALENDAR", "VERSION:2.0",
  "BEGIN:VEVENT", "UID:a1", "DTSTART:20270310T090000Z", "DTEND:20270310T100000Z", "SUMMARY:Dentista\\, Ana", "DESCRIPTION:Llevar\\nradiografías", "END:VEVENT",
  "BEGIN:VEVENT", "UID:a2", "DTSTART;VALUE=DATE:20270801", "DTEND;VALUE=DATE:20270804", "SUMMARY:Vacaciones", "END:VEVENT",
  "BEGIN:VEVENT", "UID:a3", "DTSTART;TZID=Europe/Madrid:20270301T170000", "DTEND;TZID=Europe/Madrid:20270301T180000", "SUMMARY:Natación",
  " ", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4", "EXDATE;TZID=Europe/Madrid:20270303T170000", "END:VEVENT",
  "BEGIN:VEVENT", "UID:a4", "DTSTART:20270315T080000Z", "SUMMARY:Cancelado", "STATUS:CANCELLED", "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

test("lee eventos iCal, convierte UTC a hora de Madrid y desescapa texto", () => {
  const [event] = parseIcsEvents(SAMPLE_ICS, { from: "2027-03-10", to: "2027-03-10" });
  assert.equal(event.title, "Dentista, Ana");
  assert.equal(event.event_date, "2027-03-10");
  assert.equal(event.start_time, "10:00"); // 09:00Z = 10:00 en Madrid (invierno)
  assert.equal(event.end_time, "11:00");
  assert.equal(event.description, "Llevar\nradiografías");
  assert.equal(event.external, true);
});

test("el horario de verano de Madrid se aplica a las horas en UTC", () => {
  const [event] = parseIcsEvents(SAMPLE_ICS.replace("20270310T090000Z", "20270710T090000Z").replace("20270310T100000Z", "20270710T100000Z"), { from: "2027-07-10", to: "2027-07-10" });
  assert.equal(event.start_time, "11:00");
});

test("expande eventos de varios días sin hora (fin exclusivo)", () => {
  const events = parseIcsEvents(SAMPLE_ICS, { from: "2027-08-01", to: "2027-08-31" });
  assert.deepEqual(events.map((item) => item.event_date), ["2027-08-01", "2027-08-02", "2027-08-03"]);
  assert.ok(events.every((item) => item.start_time === null));
});

test("expande repeticiones semanales con COUNT y EXDATE, e ignora cancelados", () => {
  const events = parseIcsEvents(SAMPLE_ICS, { from: "2027-03-01", to: "2027-03-31" });
  assert.deepEqual(events.filter((item) => item.title === "Natación").map((item) => item.event_date), [
    "2027-03-01", "2027-03-08", "2027-03-10",
  ]);
  assert.equal(events.some((item) => item.title === "Cancelado"), false);
});

test("convierte zonas horarias distintas a la de Madrid", () => {
  assert.deepEqual(parseIcsDate("20270110T090000", { TZID: "America/New_York" }), { date: "2027-01-10", time: "15:00" });
  assert.equal(parseIcsDate("no-es-fecha"), null);
});

test("la función de FamilyWall exige configuración, https y solo GET", async () => {
  const saved = process.env.FAMILYWALL_ICS_URL;
  try {
    delete process.env.FAMILYWALL_ICS_URL;
    let res = response();
    await familyWallIcs({ method: "GET" }, res);
    assert.equal(res.code, 503);
    process.env.FAMILYWALL_ICS_URL = "http://inseguro.example/cal.ics";
    res = response();
    await familyWallIcs({ method: "GET" }, res);
    assert.equal(res.code, 503);
    assert.match(res.body.error, /https/);
    res = response();
    await familyWallIcs({ method: "POST" }, res);
    assert.equal(res.code, 405);
  } finally {
    if (saved === undefined) delete process.env.FAMILYWALL_ICS_URL;
    else process.env.FAMILYWALL_ICS_URL = saved;
  }
});
