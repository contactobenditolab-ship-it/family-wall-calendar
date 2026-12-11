-- Calendario independiente servido desde /calendario/.
-- Ejecutar una vez en el SQL Editor del proyecto Supabase de la familia.

create table if not exists public.fw_calendar_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 40),
  color text not null default '#7a58d6' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.fw_calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 160),
  event_date date not null,
  category_id uuid references public.fw_calendar_categories(id) on delete set null,
  is_done boolean not null default false,
  start_time time,
  end_time time,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_time is null or end_time is null or end_time >= start_time)
);

create table if not exists public.fw_calendar_day_notes (
  event_date date primary key,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists fw_calendar_events_date_idx
  on public.fw_calendar_events (event_date, start_time);

create or replace function public.fw_calendar_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists fw_calendar_events_updated_at on public.fw_calendar_events;
create trigger fw_calendar_events_updated_at
  before update on public.fw_calendar_events
  for each row execute function public.fw_calendar_set_updated_at();

drop trigger if exists fw_calendar_day_notes_updated_at on public.fw_calendar_day_notes;
create trigger fw_calendar_day_notes_updated_at
  before update on public.fw_calendar_day_notes
  for each row execute function public.fw_calendar_set_updated_at();

alter table public.fw_calendar_categories enable row level security;
alter table public.fw_calendar_events enable row level security;
alter table public.fw_calendar_day_notes enable row level security;

drop policy if exists "fw_calendar_categories_all" on public.fw_calendar_categories;
create policy "fw_calendar_categories_all" on public.fw_calendar_categories
  for all using (true) with check (true);

drop policy if exists "fw_calendar_events_all" on public.fw_calendar_events;
create policy "fw_calendar_events_all" on public.fw_calendar_events
  for all using (true) with check (true);

drop policy if exists "fw_calendar_day_notes_all" on public.fw_calendar_day_notes;
create policy "fw_calendar_day_notes_all" on public.fw_calendar_day_notes
  for all using (true) with check (true);

grant select, insert, update, delete on public.fw_calendar_categories to anon, authenticated;
grant select, insert, update, delete on public.fw_calendar_events to anon, authenticated;
grant select, insert, update, delete on public.fw_calendar_day_notes to anon, authenticated;

insert into public.fw_calendar_categories (name, color, sort_order)
values
  ('Festivo', '#e0352b', 0),
  ('Importante', '#d94aa3', 1),
  ('Celebración', '#f26a1f', 2),
  ('Evento', '#7a58d6', 3),
  ('Cita', '#3f66d6', 4),
  ('Recado o entrega', '#8cbf2c', 5),
  ('Tarea', '#e5bf12', 6),
  ('Personal', '#b894ea', 7),
  ('Nota', '#7a84b3', 8)
on conflict (name) do nothing;
