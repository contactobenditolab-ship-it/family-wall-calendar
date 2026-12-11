export const DAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
export const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
export const INITIAL_DATE = "2027-01-01";
export const MAX_EVENT_INSTANCES = 366;

export function isoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function fromISO(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(date, amount) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + amount);
  return result;
}

export function startOfWeek(date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const mondayOffset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - mondayOffset);
  return result;
}

export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const start = addDays(first, -mondayOffset);
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

export function weekNumber(date) {
  const thursday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  thursday.setDate(thursday.getDate() + 3 - ((thursday.getDay() + 6) % 7));
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  firstThursday.setDate(firstThursday.getDate() + 3 - ((firstThursday.getDay() + 6) % 7));
  return 1 + Math.round((thursday - firstThursday) / 604800000);
}

export function dateLabel(date, options = { day: "numeric", month: "long", year: "numeric" }) {
  return new Intl.DateTimeFormat("es-ES", options).format(date);
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

export function validColor(value) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#7a58d6";
}

function timeInMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(value || "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function layoutTimedEvents(events) {
  const timed = events.map((event) => {
    const startMinutes = timeInMinutes(event.start_time);
    if (startMinutes === null) return null;
    const endMinutes = timeInMinutes(event.end_time);
    const durationMinutes = endMinutes !== null && endMinutes > startMinutes
      ? endMinutes - startMinutes
      : Math.min(60, 1440 - startMinutes);
    return { event, startMinutes, durationMinutes, endMinutes: startMinutes + durationMinutes };
  }).filter(Boolean).sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);

  const laidOut = [];
  for (let index = 0; index < timed.length;) {
    let endOfCluster = timed[index].endMinutes;
    let clusterEnd = index + 1;
    while (clusterEnd < timed.length && timed[clusterEnd].startMinutes < endOfCluster) {
      endOfCluster = Math.max(endOfCluster, timed[clusterEnd].endMinutes);
      clusterEnd += 1;
    }

    const lanes = [];
    const cluster = [];
    for (const item of timed.slice(index, clusterEnd)) {
      let lane = lanes.findIndex((laneEnd) => laneEnd <= item.startMinutes);
      if (lane === -1) lane = lanes.length;
      lanes[lane] = item.endMinutes;
      cluster.push({ ...item, lane });
    }
    laidOut.push(...cluster.map((item) => ({ ...item, laneCount: lanes.length })));
    index = clusterEnd;
  }
  return laidOut.map((item) => ({
    event: item.event,
    startMinutes: item.startMinutes,
    durationMinutes: item.durationMinutes,
    lane: item.lane,
    laneCount: item.laneCount,
  }));
}

function isISODate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || "") && isoDate(fromISO(value)) === value;
}

export function eventDates(startDate, endDate, frequency, weekdays = []) {
  if (!["none", "daily", "weekly", "monthly"].includes(frequency)) {
    throw new Error("La frecuencia de repetición no es válida.");
  }
  if (!isISODate(startDate)) throw new Error("La fecha de inicio no es válida.");
  if (frequency === "none") return [startDate];
  if (!isISODate(endDate) || endDate < startDate) {
    throw new Error("Indica una fecha final válida igual o posterior al inicio.");
  }
  const selectedWeekdays = new Set(weekdays);
  if (frequency === "weekly" && selectedWeekdays.size === 0) {
    throw new Error("Selecciona al menos un día para la repetición semanal.");
  }

  const start = fromISO(startDate);
  const end = fromISO(endDate);
  const monthDay = start.getDate();
  const dates = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    const lastDayOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    const matches = frequency === "daily"
      || (frequency === "weekly" && selectedWeekdays.has(date.getDay()))
      || (frequency === "monthly" && date.getDate() === Math.min(monthDay, lastDayOfMonth));
    if (matches) {
      dates.push(isoDate(date));
      if (dates.length > MAX_EVENT_INSTANCES) {
        throw new Error(`Puedes crear como máximo ${MAX_EVENT_INSTANCES} eventos a la vez.`);
      }
    }
  }
  return dates;
}

export function selectedEventDates(values) {
  if (values.length === 0 || values.some((value) => !value)) {
    throw new Error("Añade una fecha concreta para cada evento.");
  }
  const dates = [...new Set(values)];
  if (dates.some((value) => !isISODate(value))) {
    throw new Error("Una de las fechas seleccionadas no es válida.");
  }
  if (dates.length > MAX_EVENT_INSTANCES) {
    throw new Error(`Puedes crear como máximo ${MAX_EVENT_INSTANCES} eventos a la vez.`);
  }
  return dates.sort();
}
