import {
  DAYS, INITIAL_DATE, MONTHS, addDays, dateLabel, escapeHtml, eventDates, fromISO, isoDate, layoutTimedEvents, monthGrid, selectedEventDates, startOfWeek, validColor, weekNumber,
} from "./calendar.js";

const TABLES = {
  events: "fw_calendar_events",
  categories: "fw_calendar_categories",
  notes: "fw_calendar_day_notes",
};
const DEFAULT_CATEGORIES = [
  { name: "Festivo", color: "#e0352b" },
  { name: "Importante", color: "#d94aa3" },
  { name: "Celebración", color: "#f26a1f" },
  { name: "Evento", color: "#7a58d6" },
  { name: "Cita", color: "#3f66d6" },
  { name: "Recado o entrega", color: "#8cbf2c" },
  { name: "Tarea", color: "#e5bf12" },
  { name: "Personal", color: "#b894ea" },
  { name: "Nota", color: "#7a84b3" },
];
const state = {
  date: fromISO(INITIAL_DATE),
  view: "year",
  events: [],
  categories: [],
  notes: [],
  hiddenCategories: new Set(),
  config: null,
  activeDate: null,
  saving: false,
  externalEvents: null,
  externalRequested: false,
  benditoEvents: null,
  benditoRequested: false,
};
const EXTERNAL_CATEGORY_ID = "familywall";
const EXTERNAL_CATEGORY = { id: EXTERNAL_CATEGORY_ID, name: "Family Wall", color: "#0f9d9a" };
const BENDITO_CATEGORIES = [
  { id: "bendito-produccion", name: "Bendito · Producción", color: "#8b1a1a" },
  { id: "bendito-citas", name: "Bendito · Citas", color: "#0d1b3e" },
];
const $ = (selector) => document.querySelector(selector);
const calendarEl = $("#calendar");
const statusEl = $("#status");
const toastEl = $("#toast");
const dialogs = ["event-dialog", "category-dialog"];
let toastTimer;

function showStatus(message, isError = false, retry = false) {
  statusEl.className = isError ? "error" : "";
  statusEl.innerHTML = `${escapeHtml(message)}${retry ? ' <button class="btn" id="retry">Reintentar</button>' : ""}`;
  $("#retry")?.addEventListener("click", loadData);
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
}

async function refreshAfterMutation() {
  const refreshed = await loadData();
  if (!refreshed) showToast("Los cambios se guardaron, pero no se pudo actualizar la vista.");
  return refreshed;
}

async function getConfig() {
  const response = await fetch("/api/calendar-config");
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "No se pudo cargar la configuración de Supabase.");
  if (!data.url || !data.anonKey) throw new Error("La función de configuración no devolvió los datos de conexión de Supabase.");
  state.config = data;
}

async function request(table, { method = "GET", query = "", body, prefer } = {}) {
  const headers = {
    apikey: state.config.anonKey,
    Authorization: `Bearer ${state.config.anonKey}`,
    Accept: "application/json",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(`${state.config.url}/rest/v1/${table}${query ? `?${query}` : ""}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.message || detail.error_description || `Error de Supabase (${response.status}).`);
  }
  if (response.status === 204) return null;
  return response.json();
}

async function loadData() {
  showStatus("Cargando calendario…");
  try {
    if (!state.config) await getConfig();
    const [events, categories, notes] = await Promise.all([
      request(TABLES.events, { query: "select=*&order=event_date.asc,start_time.asc.nullsfirst,title.asc" }),
      request(TABLES.categories, { query: "select=*&order=sort_order.asc,name.asc" }),
      request(TABLES.notes, { query: "select=*&order=event_date.asc" }),
    ]);
    state.events = events;
    state.categories = categories;
    state.notes = notes;
    statusEl.textContent = "";
    render();
    loadExternal();
    loadBendito();
    return true;
  } catch (error) {
    showStatus(error.message, true, true);
    calendarEl.innerHTML = '<div class="empty">No se pudo cargar el calendario. Revisa la conexión y vuelve a intentarlo.</div>';
    return false;
  }
}

async function loadExternal() {
  if (state.externalRequested) return;
  state.externalRequested = true;
  try {
    const response = await fetch("/api/familywall-eventos");
    if (response.status === 503) return; // Family Wall no configurado: la app funciona igual.
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
    state.externalEvents = Array.isArray(data.events) ? data.events : [];
    render();
  } catch (error) {
    state.externalRequested = false;
    showToast(`No se pudieron cargar los eventos de Family Wall: ${error.message}`);
  }
}

async function loadBendito() {
  if (state.benditoRequested) return;
  state.benditoRequested = true;
  try {
    const response = await fetch("/api/bendito-eventos");
    if (response.status === 503) return; // Bendito Lab no configurado: la app funciona igual.
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
    state.benditoEvents = Array.isArray(data.events) ? data.events : [];
    if (data.avisos?.length) showToast(`Bendito Lab: ${data.avisos[0]}`);
    render();
  } catch (error) {
    state.benditoRequested = false;
    showToast(`No se pudieron cargar los eventos de Bendito Lab: ${error.message}`);
  }
}

function externalEventsOn(key) {
  const todos = [...(state.externalEvents || []), ...(state.benditoEvents || [])];
  return todos.filter((event) => event.event_date === key);
}

function category(id) {
  if (id === EXTERNAL_CATEGORY_ID) return EXTERNAL_CATEGORY;
  const bendito = BENDITO_CATEGORIES.find((item) => item.id === id);
  if (bendito) return bendito;
  return state.categories.find((item) => item.id === id) || {
    name: "Sin categoría",
    color: "#7a84b3",
  };
}

function eventsOn(date) {
  const key = typeof date === "string" ? date : isoDate(date);
  return [...state.events, ...externalEventsOn(key)].filter((event) =>
    event.event_date === key
    && (state.hiddenCategories.size === 0 || !state.hiddenCategories.has(event.category_id))
  ).sort((a, b) => (a.start_time || "").localeCompare(b.start_time || "") || a.title.localeCompare(b.title, "es"));
}

function noteOn(date) {
  const key = typeof date === "string" ? date : isoDate(date);
  return state.notes.find((note) => note.event_date === key)?.notes || "";
}

function chip(event, { compact = false } = {}) {
  const item = category(event.category_id);
  if (compact && event.dot_only) {
    return `<span class="chip dot-only ext${event.is_done ? " done" : ""}" style="--k:${validColor(item.color)}" data-external="${escapeHtml(event.id)}" title="${escapeHtml(event.title)}" aria-label="${escapeHtml(event.title)}"><i class="dot"></i></span>`;
  }
  const title = `${event.start_time ? `${event.start_time.slice(0, 5)} · ` : ""}${event.title}`;
  const id = event.external ? `data-external="${escapeHtml(event.id)}"` : `data-event="${escapeHtml(event.id)}"`;
  return `<span class="chip${event.is_done ? " done" : ""}${event.external ? " ext" : ""}" style="--k:${validColor(item.color)}" ${id} title="${escapeHtml(title)}"><i class="dot"></i><span class="text">${event.start_time ? `<b>${escapeHtml(event.start_time.slice(0, 5))}</b> ` : ""}${escapeHtml(event.title)}</span></span>`;
}

function renderLegend() {
  const legendCategories = [
    ...state.categories,
    ...(state.externalEvents ? [EXTERNAL_CATEGORY] : []),
    ...BENDITO_CATEGORIES.filter((item) => state.benditoEvents?.some((event) => event.category_id === item.id)),
  ];
  const items = legendCategories.map((item) => {
    const pressed = !state.hiddenCategories.has(item.id);
    return `<button type="button" class="lg" style="--k:${validColor(item.color)}" data-category-filter="${escapeHtml(item.id)}" aria-pressed="${pressed}"><i></i>${escapeHtml(item.name)}</button>`;
  });
  $("#legend").innerHTML = `${items.join("")}<button type="button" id="manage-categories" class="legend-manage">Administrar categorías</button>`;
  $("#manage-categories").addEventListener("click", openCategoryDialog);
  $("#legend").querySelectorAll("[data-category-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.categoryFilter;
      if (state.hiddenCategories.has(id)) state.hiddenCategories.delete(id);
      else state.hiddenCategories.add(id);
      render();
    });
  });
}

function monthView() {
  const year = state.date.getFullYear();
  const month = state.date.getMonth();
  const dates = monthGrid(year, month);
  const heading = `${MONTHS[month]} ${year}`;
  const rows = Array.from({ length: 6 }, (_, weekIndex) => {
    const week = dates.slice(weekIndex * 7, weekIndex * 7 + 7);
    const first = week[0];
    const days = week.map((date, dayIndex) => {
      const key = isoDate(date);
      const outside = date.getMonth() !== month;
      const events = eventsOn(key);
      return `<button type="button" class="day${outside ? " out" : ""}${dayIndex > 4 ? " we" : ""}" data-day="${key}" aria-label="${escapeHtml(dateLabel(date))}${events.length ? `, ${events.length} eventos` : ""}">
        <span class="dn${key === isoDate(new Date()) ? " today" : ""}">${date.getDate()}</span>
        <span class="chips">${events.slice(0, 3).map((event) => chip(event, { compact: true })).join("")}${events.length > 3 ? `<span class="more">+${events.length - 3}</span>` : ""}</span>
      </button>`;
    }).join("");
    return `<button type="button" class="wk" data-week="${isoDate(first)}" title="Semana ${weekNumber(first)}">${String(weekNumber(first)).padStart(2, "0")}</button>${days}`;
  }).join("");
  return `<h1 class="vtitle">${escapeHtml(heading)}</h1><div class="mgrid">
    <span class="mh"></span>${DAYS.map((day) => `<div class="mh">${day}</div>`).join("")}${rows}
  </div>${monthAgenda(year, month)}`;
}

function monthAgenda(year, month) {
  const dates = monthGrid(year, month).filter((date) => date.getMonth() === month);
  const rows = dates.map((date) => ({ date, events: eventsOn(date) })).filter((row) => row.events.length);
  if (!rows.length) return `<section class="agenda"><h3>Agenda del mes</h3><div class="empty">No hay eventos en ${escapeHtml(MONTHS[month])}.</div></section>`;
  return `<section class="agenda"><h3>Agenda del mes</h3>${rows.map(({ date, events }) => `<div class="ag"><button type="button" class="agd" data-day="${isoDate(date)}">${dateLabel(date, { weekday: "short", day: "numeric" })}</button><div class="chips">${events.map((event) => chip(event)).join("")}</div></div>`).join("")}</section>`;
}

function weekView() {
  const start = startOfWeek(state.date);
  const end = addDays(start, 6);
  const title = start.getMonth() === end.getMonth()
    ? `${start.getDate()}–${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}`
    : `${start.getDate()} ${MONTHS[start.getMonth()]} – ${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}`;
  const allDays = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  const notesPresent = allDays.filter((date) => noteOn(date));
  return `<h1 class="vtitle">Semana ${weekNumber(start)} · ${escapeHtml(title)}</h1>
    <div class="wgrid">${allDays.map((date) => {
      const key = isoDate(date);
      return `<section class="wcol${date.getDay() === 0 || date.getDay() === 6 ? " we" : ""}">
        <button type="button" class="wh" data-day="${key}"><span>${DAYS[(date.getDay() + 6) % 7]}</span><span class="dn${key === isoDate(new Date()) ? " today" : ""}">${date.getDate()}</span></button>
        <div class="chips">${eventsOn(key).map((event) => chip(event)).join("")}</div>
        ${noteOn(key) ? `<div class="day-note">${escapeHtml(noteOn(key))}</div>` : ""}
        <button type="button" class="add" data-new-event="${key}">＋ Añadir</button>
      </section>`;
    }).join("")}</div>
    ${!state.events.some((event) => allDays.some((date) => event.event_date === isoDate(date) && !state.hiddenCategories.has(event.category_id))) && notesPresent.length === 0
      ? '<div class="empty">Esta semana todavía está libre. Añade un evento con el botón de cualquier día.</div>' : ""}`;
}

function yearView() {
  const year = state.date.getFullYear();
  const months = Array.from({ length: 12 }, (_, month) => {
    const dates = monthGrid(year, month);
    const rows = dates.map((date, index) => {
      if (index % 7 !== 0) return "";
      const week = `<span class="mw">${String(weekNumber(date)).padStart(2, "0")}</span>`;
      const days = dates.slice(index, index + 7).map((day) => {
        const key = isoDate(day);
        const events = eventsOn(key);
        const current = day.getMonth() === month;
        const marked = events[0] ? category(events[0].category_id).color : "";
        return `<button type="button" class="md${!current ? " out" : ""}${key === isoDate(new Date()) ? " today" : ""}${events.length && current ? " has-event" : ""}" ${marked && current ? `style="--k:${validColor(marked)}"` : ""} data-day="${key}" ${!current ? "tabindex=-1" : ""} aria-label="${escapeHtml(dateLabel(day))}${events.length ? `, ${events.length} eventos` : ""}">${day.getDate()}</button>`;
      }).join("");
      return `${week}${days}`;
    }).join("");
    return `<article class="mini"><h3><button type="button" data-month="${month}">${MONTHS[month]}</button></h3><div class="mm"><span class="hd"></span>${DAYS.map((day) => `<span class="hd">${day.slice(0, 1)}</span>`).join("")}${rows}</div></article>`;
  }).join("");
  return `<h1 class="vtitle">${year}</h1><div class="yeargrid">${months}</div>`;
}

function eventActions(event) {
  if (event.external) return '<span class="event-readonly">Solo lectura</span>';
  return `<button type="button" data-done="${escapeHtml(event.id)}" aria-label="${event.is_done ? "Marcar pendiente" : "Marcar hecho"}: ${escapeHtml(event.title)}">${event.is_done ? "☑" : "☐"}</button>
      <button type="button" data-edit-event="${escapeHtml(event.id)}">Editar</button>`;
}

function dayView() {
  const day = state.activeDate || isoDate(state.date);
  const events = eventsOn(day);
  const timedEvents = layoutTimedEvents(events);
  const untimedEvents = events.filter((event) => !event.start_time);
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const time = `${String(hour).padStart(2, "0")}:00`;
    return `<span class="hour-label" style="--position:${hour / 24 * 100}%">${time}</span>`;
  }).join("");
  const slots = Array.from({ length: 24 }, (_, hour) => {
    const time = `${String(hour).padStart(2, "0")}:00`;
    return `<button type="button" class="hour-slot" data-hour-slot="${String(hour).padStart(2, "0")}" style="--position:${hour / 24 * 100}%;--slot-height:${100 / 24}%" aria-label="Añadir evento a las ${time}"></button>`;
  }).join("");
  const blocks = timedEvents.map(({ event, startMinutes, durationMinutes, lane, laneCount }) => {
    const item = category(event.category_id);
    const start = event.start_time.slice(0, 5);
    const end = event.end_time?.slice(0, 5) || "";
    const time = `${start}${end ? `–${end}` : ""}`;
    return `<button type="button" class="daily-event${event.is_done ? " done" : ""}${event.external ? " ext" : ""}" ${event.external ? "data-external" : "data-event"}="${escapeHtml(event.id)}"
      style="--top-position:${startMinutes / 1440 * 100}%;--event-height:${durationMinutes / 1440 * 100}%;--lane-left:${lane / laneCount * 100}%;--lane-width:${100 / laneCount}%;--k:${validColor(item.color)}"
      aria-label="${event.external ? "Ver" : "Editar"} ${escapeHtml(event.title)}, ${escapeHtml(time)}, ${escapeHtml(item.name)}">
      <span class="daily-event-time">${escapeHtml(time)}</span><strong>${escapeHtml(event.title)}</strong><span class="daily-event-category">${escapeHtml(item.name)}</span>
    </button>`;
  }).join("");
  const untimed = untimedEvents.length ? untimedEvents.map((event) => {
    const item = category(event.category_id);
    const meta = [event.end_time ? `Fin ${event.end_time.slice(0, 5)}` : "", item.name, event.description || ""].filter(Boolean).join(" · ");
    return `<article class="untimed-event${event.is_done ? " done" : ""}" style="--k:${validColor(item.color)}">
      <i class="dot" aria-hidden="true"></i><div class="event-row-main"><strong class="event-row-title">${escapeHtml(event.title)}</strong><span class="event-row-meta">${escapeHtml(meta)}</span></div>
      ${eventActions(event)}
    </article>`;
  }).join("") : '<p class="empty">No hay eventos sin hora para este día.</p>';
  const scheduled = timedEvents.length ? timedEvents.map(({ event }) => {
    const item = category(event.category_id);
    const time = `${event.start_time.slice(0, 5)}${event.end_time ? `–${event.end_time.slice(0, 5)}` : ""}`;
    return `<article class="timed-event-row${event.is_done ? " done" : ""}" style="--k:${validColor(item.color)}">
      <span class="timed-event-time">${escapeHtml(time)}</span><i class="dot" aria-hidden="true"></i>
      <div class="event-row-main"><strong class="event-row-title">${escapeHtml(event.title)}</strong><span class="event-row-meta">${escapeHtml([item.name, event.description || ""].filter(Boolean).join(" · "))}</span></div>
      ${eventActions(event)}
    </article>`;
  }).join("") : '<p class="empty">No hay eventos con hora para este día.</p>';

  return `<section class="daily-view">
    <h1 class="vtitle">${escapeHtml(dateLabel(fromISO(day)))}</h1>
    <div class="daily-toolbar"><p>Agenda completa · 00:00–23:00</p><button type="button" class="btn primary" data-new-event="${day}">＋ Evento sin hora</button></div>
    <section class="daily-schedule" aria-label="Agenda horaria de ${escapeHtml(dateLabel(fromISO(day)))}">
      <div class="timeline-hours" aria-hidden="true">${hours}</div>
      <div class="timeline-track" aria-label="24 horas">
        ${slots}${blocks}
      </div>
    </section>
    <section class="timed-events"><h2>Eventos con hora</h2>${scheduled}</section>
    <section class="unscheduled"><h2>Eventos sin hora</h2>${untimed}</section>
    <form id="day-form" class="daily-notes">
      <label class="field-label" for="day-notes">Notas del día</label>
      <textarea id="day-notes" rows="3" placeholder="Recordatorios, ideas o detalles para este día…">${escapeHtml(noteOn(day))}</textarea>
      <button type="submit" class="btn">Guardar notas</button>
    </form>
  </section>`;
}

function render() {
  $("#year-label").textContent = String(state.date.getFullYear());
  $("#date-picker").value = isoDate(state.date);
  document.querySelector(".wrap").classList.toggle("daily-screen", state.view === "day");
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.setAttribute("aria-selected", String(button.dataset.view === state.view));
  });
  renderLegend();
  calendarEl.innerHTML = state.view === "year" ? yearView()
    : state.view === "month" ? monthView()
      : state.view === "day" ? dayView() : weekView();
  calendarEl.querySelectorAll("[data-day]").forEach((button) => button.addEventListener("click", () => openDay(button.dataset.day)));
  calendarEl.querySelectorAll("[data-week]").forEach((button) => button.addEventListener("click", () => {
    state.date = fromISO(button.dataset.week);
    state.view = "week";
    render();
  }));
  calendarEl.querySelectorAll("[data-month]").forEach((button) => button.addEventListener("click", () => {
    state.date = new Date(state.date.getFullYear(), Number(button.dataset.month), 1);
    state.view = "month";
    render();
  }));
  calendarEl.querySelectorAll("[data-new-event]").forEach((button) => button.addEventListener("click", () => openEvent(null, button.dataset.newEvent)));
  calendarEl.querySelectorAll("[data-hour-slot]").forEach((button) => button.addEventListener("click", () => {
    openEvent(null, state.activeDate, `${button.dataset.hourSlot}:00`);
  }));
  calendarEl.querySelectorAll("[data-edit-event]").forEach((button) => button.addEventListener("click", () => openEvent(button.dataset.editEvent)));
  calendarEl.querySelectorAll("[data-done]").forEach((button) => button.addEventListener("click", () => toggleDone(button.dataset.done)));
  calendarEl.querySelectorAll(".daily-event[data-external]").forEach((element) => element.addEventListener("click", () => {
    showToast(/^b[pc]:/.test(element.dataset.external || "") ? "Evento de Bendito Lab: solo lectura. Edítalo en bendito-os o en Google Calendar." : "Evento de Family Wall: solo lectura. Edítalo en Family Wall.");
  }));
  calendarEl.querySelectorAll("[data-event]").forEach((element) => element.addEventListener("click", (event) => {
    event.stopPropagation();
    openEvent(element.dataset.event);
  }));
}

function openDay(day) {
  state.activeDate = day;
  state.date = fromISO(day);
  state.view = "day";
  render();
}

function openEvent(eventId, day = state.activeDate || isoDate(state.date), startTime = "") {
  const event = state.events.find((item) => item.id === eventId);
  $("#event-form").reset();
  $("#event-id").value = event?.id || "";
  $("#event-date").value = event?.event_date || day;
  $("#event-date-label").textContent = dateLabel(fromISO($("#event-date").value));
  $("#event-dialog-title").textContent = event ? "Editar evento" : "Nuevo evento";
  $("#event-title").value = event?.title || "";
  $("#event-category").innerHTML = `<option value="">Sin categoría</option>${state.categories.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("")}`;
  if (event?.category_id) $("#event-category").value = event.category_id;
  $("#event-start").value = event?.start_time?.slice(0, 5) || startTime;
  $("#event-end").value = event?.end_time?.slice(0, 5) || "";
  $("#event-description").value = event?.description || "";
  $("#event-done").checked = event?.is_done || false;
  $("#delete-event").hidden = !event;
  $("#repeat-settings").hidden = Boolean(event);
  $("#event-repeat").disabled = Boolean(event);
  $("#repeat-until").value = "";
  $("#repeat-until").min = $("#event-date").value;
  $("#specific-date-list").innerHTML = "";
  $("#repeat-weekdays").querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.checked = Number(checkbox.value) === fromISO($("#event-date").value).getDay();
  });
  updateRepeatFields();
  $("#event-dialog").showModal();
  $("#event-title").focus();
}

function updateRepeatFields() {
  const frequency = $("#event-repeat").value;
  $("#repeat-options").hidden = frequency === "none";
  $("#repeat-range").hidden = frequency === "none" || frequency === "specific";
  $("#specific-dates").hidden = frequency !== "specific";
  $("#repeat-weekdays").hidden = frequency !== "weekly";
  $("#repeat-until").required = frequency !== "none" && frequency !== "specific";
  if (frequency === "specific" && !$("#specific-date-list").children.length) {
    addSpecificDate($("#event-date").value);
  }
}

function addSpecificDate(value = "") {
  const list = $("#specific-date-list");
  const lastDate = list.querySelector(".specific-date-row:last-child input")?.value;
  let nextDate = value || $("#event-date").value;
  if (!value && lastDate) nextDate = isoDate(addDays(fromISO(lastDate), 1));

  const row = document.createElement("div");
  row.className = "specific-date-row";
  const input = document.createElement("input");
  input.type = "date";
  input.required = true;
  input.value = nextDate;
  input.setAttribute("aria-label", `Fecha concreta ${list.children.length + 1}`);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn";
  remove.dataset.removeSpecificDate = "";
  remove.setAttribute("aria-label", "Quitar esta fecha");
  remove.textContent = "Quitar";
  row.append(input, remove);
  list.append(row);
}

async function saveEvent(event) {
  event.preventDefault();
  if (state.saving) return;
  const eventId = $("#event-id").value;
  const date = $("#event-date").value;
  const start = $("#event-start").value || null;
  const end = $("#event-end").value || null;
  const frequency = eventId ? "none" : $("#event-repeat").value;
  if (start && end && end <= start) {
    showToast("La hora de fin debe ser posterior al inicio.");
    $("#event-end").focus();
    return;
  }
  const payload = {
    title: $("#event-title").value.trim(),
    event_date: date,
    category_id: $("#event-category").value || null,
    start_time: start,
    end_time: end,
    description: $("#event-description").value.trim(),
    is_done: $("#event-done").checked,
  };
  if (!payload.title || !date) return;
  let dates;
  try {
    dates = frequency === "specific"
      ? selectedEventDates(Array.from($("#specific-date-list").querySelectorAll("input[type=date]"), (input) => input.value))
      : eventDates(
        date,
        frequency === "none" ? date : $("#repeat-until").value,
        frequency,
        Array.from($("#repeat-weekdays").querySelectorAll('input:checked'), (checkbox) => Number(checkbox.value)),
      );
  } catch (error) {
    showToast(error.message);
    return;
  }
  state.saving = true;
  try {
    if (eventId) await request(TABLES.events, { method: "PATCH", query: `id=eq.${encodeURIComponent(eventId)}`, body: payload, prefer: "return=representation" });
    else {
      const entries = dates.map((eventDate) => ({ ...payload, event_date: eventDate }));
      await request(TABLES.events, { method: "POST", body: entries, prefer: "return=representation" });
    }
    $("#event-dialog").close();
    state.activeDate = eventId ? date : dates[0];
    state.date = fromISO(state.activeDate);
    state.view = "day";
    const refreshed = await loadData();
    if (!refreshed) {
      showToast("Evento guardado, pero no se pudo actualizar la vista.");
      return;
    }
    showToast(eventId ? "Evento actualizado." : dates.length > 1 ? `Evento creado en ${dates.length} fechas.` : "Evento añadido.");
  } catch (error) {
    showToast(`No se pudo guardar el evento: ${error.message}`);
  } finally {
    state.saving = false;
  }
}

async function deleteEvent() {
  const id = $("#event-id").value;
  if (!id || !window.confirm("¿Eliminar este evento?")) return;
  try {
    await request(TABLES.events, { method: "DELETE", query: `id=eq.${encodeURIComponent(id)}` });
    $("#event-dialog").close();
    if (!await refreshAfterMutation()) return;
    showToast("Evento eliminado.");
  } catch (error) {
    showToast(`No se pudo eliminar: ${error.message}`);
  }
}

async function toggleDone(id) {
  const event = state.events.find((item) => item.id === id);
  if (!event) return;
  try {
    await request(TABLES.events, { method: "PATCH", query: `id=eq.${encodeURIComponent(id)}`, body: { is_done: !event.is_done }, prefer: "return=minimal" });
    if (!await refreshAfterMutation()) return;
  } catch (error) {
    showToast(`No se pudo cambiar el estado: ${error.message}`);
  }
}

async function saveNotes(event) {
  event.preventDefault();
  if (state.saving) return;
  const text = $("#day-notes").value.trim();
  const found = state.notes.find((note) => note.event_date === state.activeDate);
  state.saving = true;
  try {
    if (text) {
      await request(TABLES.notes, {
        method: "POST",
        query: "on_conflict=event_date",
        body: { event_date: state.activeDate, notes: text },
        prefer: "resolution=merge-duplicates,return=representation",
      });
    } else if (found) {
      await request(TABLES.notes, { method: "DELETE", query: `event_date=eq.${encodeURIComponent(state.activeDate)}` });
    }
    if (!await refreshAfterMutation()) return;
    showToast("Notas guardadas.");
  } catch (error) {
    showToast(`No se pudieron guardar las notas: ${error.message}`);
  } finally {
    state.saving = false;
  }
}

function openCategoryDialog() {
  renderCategories();
  $("#category-dialog").showModal();
}

function renderCategories() {
  $("#category-list").innerHTML = state.categories.map((item) => `<div class="category-row" data-category="${escapeHtml(item.id)}">
    <input type="text" maxlength="40" aria-label="Nombre de categoría" value="${escapeHtml(item.name)}">
    <input type="color" aria-label="Color de categoría" value="${validColor(item.color)}">
    <button type="button" class="btn save-category">Guardar</button>
    <button type="button" class="btn danger delete-category">Eliminar</button>
  </div>`).join("");
  $("#category-list").querySelectorAll(".save-category").forEach((button) => button.addEventListener("click", () => saveCategory(button.closest("[data-category]"))));
  $("#category-list").querySelectorAll(".delete-category").forEach((button) => button.addEventListener("click", () => deleteCategory(button.closest("[data-category]"))));
}

async function saveCategory(row) {
  const id = row.dataset.category;
  const name = row.querySelector('input[type="text"]').value.trim();
  const color = row.querySelector('input[type="color"]').value;
  if (!name) {
    showToast("El nombre de la categoría es obligatorio.");
    return;
  }
  try {
    await request(TABLES.categories, { method: "PATCH", query: `id=eq.${encodeURIComponent(id)}`, body: { name, color }, prefer: "return=representation" });
    if (!await refreshAfterMutation()) return;
    renderCategories();
    showToast("Categoría actualizada.");
  } catch (error) {
    showToast(`No se pudo guardar la categoría: ${error.message}`);
  }
}

async function deleteCategory(row) {
  const id = row.dataset.category;
  if (!window.confirm("¿Eliminar esta categoría? Los eventos conservarán su contenido, pero quedarán sin categoría.")) return;
  try {
    await request(TABLES.categories, { method: "DELETE", query: `id=eq.${encodeURIComponent(id)}` });
    state.hiddenCategories.delete(id);
    if (!await refreshAfterMutation()) return;
    renderCategories();
    showToast("Categoría eliminada.");
  } catch (error) {
    showToast(`No se pudo eliminar la categoría: ${error.message}`);
  }
}

async function addCategory(event) {
  event.preventDefault();
  const name = $("#category-name").value.trim();
  if (!name) return;
  try {
    await request(TABLES.categories, {
      method: "POST",
      body: { name, color: validColor($("#category-color").value), sort_order: state.categories.length },
      prefer: "return=representation",
    });
    $("#category-name").value = "";
    if (!await refreshAfterMutation()) return;
    renderCategories();
    showToast("Categoría añadida.");
  } catch (error) {
    showToast(`No se pudo añadir la categoría: ${error.message}`);
  }
}

function shiftDate(amount) {
  if (state.view === "year") state.date = new Date(state.date.getFullYear() + amount, state.date.getMonth(), state.date.getDate());
  else if (state.view === "month") state.date = new Date(state.date.getFullYear(), state.date.getMonth() + amount, state.date.getDate());
  else if (state.view === "day") state.date = addDays(state.date, amount);
  else state.date = addDays(state.date, amount * 7);
  if (state.view === "day") state.activeDate = isoDate(state.date);
  render();
}

function initTheme() {
  const saved = localStorage.getItem("fw-calendar-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = saved || (prefersDark ? "dark" : "light");
  $("#theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("fw-calendar-theme", next);
  });
}

function init() {
  initTheme();
  document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => {
    state.view = button.dataset.view;
    if (state.view === "day") state.activeDate = isoDate(state.date);
    render();
  }));
  $("#previous").addEventListener("click", () => shiftDate(-1));
  $("#next").addEventListener("click", () => shiftDate(1));
  $("#today").addEventListener("click", () => {
    state.date = new Date();
    if (state.view === "day") state.activeDate = isoDate(state.date);
    render();
  });
  $("#date-picker").addEventListener("change", (event) => {
    if (event.target.value) {
      state.date = fromISO(event.target.value);
      if (state.view === "day") state.activeDate = event.target.value;
      render();
    }
  });
  calendarEl.addEventListener("submit", (event) => {
    if (event.target.id === "day-form") saveNotes(event);
  });
  $("#event-form").addEventListener("submit", saveEvent);
  $("#delete-event").addEventListener("click", deleteEvent);
  $("#category-form").addEventListener("submit", addCategory);
  $("#print-calendar").addEventListener("click", () => window.print());
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => $(`#${button.dataset.close}`).close()));
  dialogs.forEach((id) => {
    const dialog = $(`#${id}`);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  });
  $("#event-date").addEventListener("change", (event) => {
    $("#event-date-label").textContent = event.target.value ? dateLabel(fromISO(event.target.value)) : "";
    $("#repeat-until").min = event.target.value;
    if ($("#repeat-until").value && $("#repeat-until").value < event.target.value) $("#repeat-until").value = "";
    if (!$("#event-id").value) {
      const weekday = fromISO(event.target.value).getDay();
      $("#repeat-weekdays").querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
        checkbox.checked = Number(checkbox.value) === weekday;
      });
    }
  });
  $("#event-repeat").addEventListener("change", updateRepeatFields);
  $("#add-specific-date").addEventListener("click", () => addSpecificDate());
  $("#specific-date-list").addEventListener("click", (event) => {
    if (event.target.closest("[data-remove-specific-date]")) {
      event.target.closest(".specific-date-row").remove();
    }
  });
  loadData();
}

init();
