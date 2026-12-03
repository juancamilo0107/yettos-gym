-- Fase 2: planes y socios

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Dueño, Administrador o Recepción (todo el personal que no es Entrenador).
create or replace function private.is_front_desk()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() in ('owner', 'admin', 'reception'), false);
$$;

revoke execute on function private.is_front_desk() from public, anon;
grant execute on function private.is_front_desk() to authenticated;

-- unaccent como función inmutable, para poder usarla en columnas generadas e índices.
create or replace function private.normalize_text(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')));
$$;

grant execute on function private.normalize_text(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Planes
-- ---------------------------------------------------------------------------

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 2 and 80),
  duration_unit text not null check (duration_unit in ('months', 'days')),
  duration_qty integer not null check (duration_qty between 1 and 366),
  price numeric(12, 2) not null check (price >= 0),
  includes_coaching boolean not null default false,
  -- Un pase de un día no genera recordatorios ni cuenta como socio activo.
  is_day_pass boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint day_pass_is_one_day check (not is_day_pass or (duration_unit = 'days' and duration_qty = 1))
);

create trigger plans_updated_at
  before update on public.plans
  for each row execute function public.set_updated_at();

create trigger plans_audit
  after insert or update or delete on public.plans
  for each row execute function public.audit_trigger();

alter table public.plans enable row level security;

-- El Entrenador no ve precios.
create policy plans_select on public.plans
  for select to authenticated
  using (private.is_front_desk());

create policy plans_insert on public.plans
  for insert to authenticated
  with check (private.is_manager());

create policy plans_update on public.plans
  for update to authenticated
  using (private.is_manager())
  with check (private.is_manager());

insert into public.plans (name, duration_unit, duration_qty, price, includes_coaching, is_day_pass, sort_order) values
  ('Mensualidad sin asesoría', 'months', 1, 60000, false, false, 1),
  ('Mensualidad con asesoría', 'months', 1, 90000, true, false, 2),
  ('Quincena sin asesoría', 'days', 15, 45000, false, false, 3),
  ('Quincena con asesoría', 'days', 15, 60000, true, false, 4),
  ('Rutina del día sin asesoría', 'days', 1, 8000, false, true, 5),
  ('Rutina del día con asesoría', 'days', 1, 10000, true, true, 6);

-- ---------------------------------------------------------------------------
-- Campos extra de los socios (los define el dueño)
-- ---------------------------------------------------------------------------

create table public.member_custom_fields (
  id uuid primary key default gen_random_uuid(),
  label text not null unique check (length(trim(label)) between 2 and 60),
  field_type text not null check (field_type in ('text', 'number', 'date', 'boolean')),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create trigger member_custom_fields_updated_at
  before update on public.member_custom_fields
  for each row execute function public.set_updated_at();

create trigger member_custom_fields_audit
  after insert or update or delete on public.member_custom_fields
  for each row execute function public.audit_trigger();

alter table public.member_custom_fields enable row level security;

create policy member_custom_fields_select on public.member_custom_fields
  for select to authenticated
  using (private.is_staff());

create policy member_custom_fields_insert on public.member_custom_fields
  for insert to authenticated
  with check (private.is_manager());

create policy member_custom_fields_update on public.member_custom_fields
  for update to authenticated
  using (private.is_manager())
  with check (private.is_manager());

-- ---------------------------------------------------------------------------
-- Socios
-- ---------------------------------------------------------------------------

create table public.members (
  id uuid primary key default gen_random_uuid(),
  first_names text not null check (length(trim(first_names)) between 1 and 80),
  last_names text not null check (length(trim(last_names)) between 1 and 80),
  doc_type text not null check (doc_type in ('CC', 'TI', 'RC', 'CE', 'PA', 'PPT')),
  doc_number text not null check (doc_number ~ '^[A-Za-z0-9]{3,20}$'),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  birth_date date not null check (birth_date between date '1900-01-01' and date '2100-01-01'),
  notes text not null default '',
  guardian_name text not null default '',
  guardian_doc text not null default '',
  guardian_phone text not null default '' check (guardian_phone = '' or guardian_phone ~ '^[0-9]{10}$'),
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  search_text text generated always as (
    private.normalize_text(first_names || ' ' || last_names || ' ' || doc_number)
  ) stored,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint members_doc_unique unique (doc_type, doc_number)
);

create index members_search_trgm on public.members using gin (search_text extensions.gin_trgm_ops);
create index members_last_names on public.members (last_names, first_names);

create trigger members_updated_at
  before update on public.members
  for each row execute function public.set_updated_at();

create trigger members_audit
  after insert or update or delete on public.members
  for each row execute function public.audit_trigger();

alter table public.members enable row level security;

-- Todo el personal ve los socios (el Entrenador, solo lectura).
create policy members_select on public.members
  for select to authenticated
  using (private.is_staff());

create policy members_insert on public.members
  for insert to authenticated
  with check (private.is_front_desk());

create policy members_update on public.members
  for update to authenticated
  using (private.is_front_desk())
  with check (private.is_front_desk());

-- Sin delete: los socios no se borran.

-- Quién creó el socio lo pone la base de datos, no el navegador.
create or replace function public.set_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  new.created_at := now();
  return new;
end;
$$;

revoke execute on function public.set_created_by() from public, anon, authenticated;

create trigger members_created_by
  before insert on public.members
  for each row execute function public.set_created_by();
