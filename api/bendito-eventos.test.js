import test from "node:test";
import assert from "node:assert/strict";
import { normalizarProduccion, parsearCitas } from "./bendito-eventos.js";

test("producción sale como punto, sin hora, y marca la entrega hecha", () => {
  const e = normalizarProduccion({ id: "x1", fecha: "2027-01-15", tipo: "entrega", titulo: "Entrega · OP-12  Acme", hecho: true });
  assert.equal(e.category_id, "bendito-produccion");
  assert.equal(e.start_time, null);
  assert.equal(e.dot_only, true);
  assert.equal(e.is_done, true);
  assert.equal(e.title, "Entrega · OP-12 Acme");
});

test("citas: hora UTC pasa a hora de Madrid y se ignoran canceladas y repetidas", () => {
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT", "UID:a1", "SUMMARY:Cita colegio", "DTSTART:20270112T093000Z", "DTEND:20270112T100000Z", "END:VEVENT",
    "BEGIN:VEVENT", "UID:a2", "SUMMARY:Cancelada", "STATUS:CANCELLED", "DTSTART:20270113T093000Z", "END:VEVENT",
    "BEGIN:VEVENT", "UID:a3", "SUMMARY:Semanal", "RRULE:FREQ=WEEKLY", "DTSTART:20270114T093000Z", "END:VEVENT",
    "BEGIN:VEVENT", "UID:a4", "SUMMARY:Todo el día", "DTSTART;VALUE=DATE:20270120", "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const eventos = parsearCitas(ics);
  assert.equal(eventos.length, 2);
  assert.equal(eventos[0].start_time, "10:30");
  assert.equal(eventos[0].end_time, "11:00");
  assert.equal(eventos[1].event_date, "2027-01-20");
  assert.equal(eventos[1].start_time, null);
});
