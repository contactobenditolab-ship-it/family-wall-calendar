// Lector mínimo de iCalendar (.ics) para mostrar eventos externos (FamilyWall).
// Devuelve eventos con el mismo formato que usa la app: event_date, start_time, end_time...

export const DISPLAY_TIME_ZONE = "Europe/Madrid";
export const EXTERNAL_CATEGORY_ID = "familywall";
const MAX_DAYS_SCANNED = 366 * 15;

function pad(value) {
  return String(value).padStart(2, "0");
}

function unfold(text) {
  return String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "");
}

function unescapeText(value) {
  return value.replace(/\\([nN,;\\])/g, (_, character) => (character === "n" || character === "N" ? "\n" : character));
}

function parseLine(line) {
  const colon = line.indexOf(":");
  if (colon < 1) return null;
  const [name, ...rawParams] = line.slice(0, colon).split(";");
  const params = {};
  for (const raw of rawParams) {
    const [key, ...rest] = raw.split("=");
    params[key.toUpperCase()] = rest.join("=").replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

function zoneParts(instant, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(instant);
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

function wallToLocal(parts) {
  return { date: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`, time: `${pad(parts.hour)}:${pad(parts.minute)}` };
}

// Convierte una hora "de pared" en `timeZone` a la zona de visualización.
function convertWallTime(y, mo, d, h, mi, s, timeZone) {
  let instant = Date.UTC(y, mo - 1, d, h, mi, s);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const shown = zoneParts(new Date(instant), timeZone);
    const shownAsUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute, shown.second);
    instant += Date.UTC(y, mo - 1, d, h, mi, s) - shownAsUtc;
  }
  return wallToLocal(zoneParts(new Date(instant), DISPLAY_TIME_ZONE));
}

function validZone(timeZone) {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

// -> { date: "YYYY-MM-DD", time: "HH:MM" | null } o null si no es válido.
export function parseIcsDate(value, params = {}) {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec((value || "").trim());
  if (!match) return null;
  const [, y, mo, d, h, mi, s = "00", utc] = match;
  if (h === undefined || params.VALUE === "DATE") return { date: `${y}-${mo}-${d}`, time: null };
  const zone = utc ? "UTC" : (validZone(params.TZID) ? params.TZID : DISPLAY_TIME_ZONE);
  if (zone === DISPLAY_TIME_ZONE) return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` };
  return convertWallTime(Number(y), Number(mo), Number(d), Number(h), Number(mi), Number(s), zone);
}

function toUtcDay(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtcDay(ms) {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

const DAY_MS = 86400000;
const WEEKDAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function parseRule(value) {
  const rule = {};
  for (const part of value.split(";")) {
    const [key, raw] = part.split("=");
    if (key && raw) rule[key.toUpperCase()] = raw;
  }
  return rule;
}

function occurrenceDates(startDate, rule, exdates, from, to) {
  if (!rule) return startDate >= from && startDate <= to && !exdates.has(startDate) ? [startDate] : [];
  const freq = rule.FREQ;
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) {
    return startDate >= from && startDate <= to && !exdates.has(startDate) ? [startDate] : [];
  }
  const interval = Math.max(1, Number(rule.INTERVAL) || 1);
  const count = Number(rule.COUNT) || Infinity;
  const until = rule.UNTIL ? parseIcsDate(rule.UNTIL)?.date : null;
  const startMs = toUtcDay(startDate);
  const startDay = new Date(startMs);
  const byDay = rule.BYDAY ? rule.BYDAY.split(",").map((item) => item.replace(/^[+-]?\d+/, "")) : [WEEKDAY_CODES[startDay.getUTCDay()]];
  const lastMs = Math.min(toUtcDay(to), until ? toUtcDay(until) : Infinity);
  const mondayOfStart = startMs - ((startDay.getUTCDay() + 6) % 7) * DAY_MS;
  const result = [];
  let matched = 0;
  for (let ms = startMs, scanned = 0; ms <= lastMs && scanned < MAX_DAYS_SCANNED; ms += DAY_MS, scanned += 1) {
    const day = new Date(ms);
    let hit = false;
    if (freq === "DAILY") hit = Math.round((ms - startMs) / DAY_MS) % interval === 0;
    else if (freq === "WEEKLY") {
      const monday = ms - ((day.getUTCDay() + 6) % 7) * DAY_MS;
      hit = Math.round((monday - mondayOfStart) / (7 * DAY_MS)) % interval === 0 && byDay.includes(WEEKDAY_CODES[day.getUTCDay()]);
    } else if (freq === "MONTHLY") {
      const months = (day.getUTCFullYear() - startDay.getUTCFullYear()) * 12 + day.getUTCMonth() - startDay.getUTCMonth();
      hit = months % interval === 0 && day.getUTCDate() === startDay.getUTCDate();
    } else {
      const years = day.getUTCFullYear() - startDay.getUTCFullYear();
      hit = years % interval === 0 && day.getUTCMonth() === startDay.getUTCMonth() && day.getUTCDate() === startDay.getUTCDate();
    }
    if (!hit) continue;
    matched += 1;
    if (matched > count) break;
    const iso = fromUtcDay(ms);
    if (iso >= from && iso <= to && !exdates.has(iso)) result.push(iso);
  }
  return result;
}

function parseComponents(text) {
  const events = [];
  let current = null;
  for (const line of unfold(text).split("\n")) {
    if (line === "BEGIN:VEVENT") current = [];
    else if (line === "END:VEVENT") {
      if (current) events.push(current);
      current = null;
    } else if (current) {
      const parsed = parseLine(line);
      if (parsed) current.push(parsed);
    }
  }
  return events;
}

// Devuelve los eventos del .ics entre `from` y `to` (ambos "YYYY-MM-DD", inclusive).
export function parseIcsEvents(text, { from, to }) {
  const components = parseComponents(text).map((props) => {
    const first = (name) => props.find((prop) => prop.name === name);
    const all = (name) => props.filter((prop) => prop.name === name);
    return {
      uid: first("UID")?.value || "",
      summary: first("SUMMARY") ? unescapeText(first("SUMMARY").value).trim() : "",
      description: first("DESCRIPTION") ? unescapeText(first("DESCRIPTION").value).trim() : "",
      status: (first("STATUS")?.value || "").toUpperCase(),
      start: first("DTSTART") ? parseIcsDate(first("DTSTART").value, first("DTSTART").params) : null,
      end: first("DTEND") ? parseIcsDate(first("DTEND").value, first("DTEND").params) : null,
      rule: first("RRULE") ? parseRule(first("RRULE").value) : null,
      recurrenceId: first("RECURRENCE-ID") ? parseIcsDate(first("RECURRENCE-ID").value, first("RECURRENCE-ID").params) : null,
      exdates: all("EXDATE").flatMap((prop) => prop.value.split(",").map((value) => parseIcsDate(value, prop.params)?.date)).filter(Boolean),
    };
  }).filter((item) => item.start && item.status !== "CANCELLED");

  const replaced = new Map();
  for (const item of components) {
    if (item.recurrenceId) {
      if (!replaced.has(item.uid)) replaced.set(item.uid, new Set());
      replaced.get(item.uid).add(item.recurrenceId.date);
    }
  }

  const results = [];
  for (const item of components) {
    const exdates = new Set([...item.exdates, ...(replaced.get(item.uid) || [])]);
    const startDate = item.start.date;
    const allDay = item.start.time === null;
    let spanDays = 1;
    let endTime = null;
    if (item.end) {
      if (allDay) spanDays = Math.max(1, Math.round((toUtcDay(item.end.date) - toUtcDay(startDate)) / DAY_MS));
      else if (item.end.date === startDate && item.end.time > item.start.time) endTime = item.end.time;
    }
    const firstDates = item.recurrenceId
      ? (startDate >= from && startDate <= to ? [startDate] : [])
      : occurrenceDates(startDate, item.rule, exdates, fromUtcDay(toUtcDay(from) - (spanDays - 1) * DAY_MS), to);
    for (const date of firstDates) {
      for (let offset = 0; offset < spanDays; offset += 1) {
        const day = fromUtcDay(toUtcDay(date) + offset * DAY_MS);
        if (day < from || day > to) continue;
        results.push({
          id: `fw:${item.uid}:${day}`,
          title: item.summary || "(Sin título)",
          event_date: day,
          category_id: EXTERNAL_CATEGORY_ID,
          is_done: false,
          start_time: allDay ? null : item.start.time,
          end_time: allDay ? null : endTime,
          description: item.description,
          external: true,
        });
      }
    }
  }
  return results.sort((a, b) => a.event_date.localeCompare(b.event_date) || (a.start_time || "").localeCompare(b.start_time || ""));
}
