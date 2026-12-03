-- Fase 1: base del sistema (usuarios, auditoría, configuración, métodos de pago)

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

-- "Hoy" siempre en la zona horaria de Colombia, nunca la fecha del navegador.
create or replace function public.today_bogota()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Bogota')::date;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perfiles y roles
-- ---------------------------------------------------------------------------

create type public.app_role as enum ('owner', 'admin', 'reception', 'trainer');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  role public.app_role not null,
  active boolean not null default true,
  must_change_password boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- Solo puede existir un Dueño.
create unique index profiles_single_owner on public.profiles ((role)) where role = 'owner';

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Rol del usuario actual (null si no tiene perfil o está desactivado).
create or replace function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active;
$$;

create or replace function public.is_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() in ('owner', 'admin'), false);
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_app_role() is not null;
$$;

alter table public.profiles enable row level security;

-- Todo el personal activo ve la lista de usuarios (nombres y roles; no hay datos sensibles).
create policy profiles_select on public.profiles
  for select to authenticated
  using (public.is_staff() or id = auth.uid());

-- No hay políticas de insert/update/delete: los cambios se hacen solo con la
-- Edge Function "admin-users" (llave secreta) o con funciones SQL.

-- El usuario marca que ya cambió su contraseña.
create or replace function public.mark_password_changed()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set must_change_password = false where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id text,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

create index audit_log_table_record on public.audit_log (table_name, record_id);
create index audit_log_changed_at on public.audit_log (changed_at desc);

alter table public.audit_log enable row level security;

create policy audit_log_select on public.audit_log
  for select to authenticated
  using (public.is_manager());

create or replace function public.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_id text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');
  insert into public.audit_log (table_name, record_id, action, old_data, new_data, changed_by)
  values (tg_table_name, v_id, tg_op, v_old, v_new,
          coalesce(auth.uid(), nullif(v_new ->> 'updated_by', '')::uuid));
  return coalesce(new, old);
end;
$$;

create trigger profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------------
-- Configuración del gimnasio (una sola fila)
-- ---------------------------------------------------------------------------

create table public.gym_settings (
  id smallint primary key default 1 check (id = 1),
  name text not null,
  slogan text not null default '',
  address text not null default '',
  phone text not null default '',
  whatsapp text not null default '',
  city text not null default '',
  schedule jsonb not null default '[]'::jsonb,
  reminder_days integer[] not null default '{3,2,0}',
  active_members_goal integer check (active_members_goal is null or active_members_goal >= 0),
  monthly_income_goal numeric(12, 2) check (monthly_income_goal is null or monthly_income_goal >= 0),
  whatsapp_template text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint reminder_days_valid check (
    array_position(reminder_days, null) is null
    and 0 <= all (reminder_days) and 60 >= all (reminder_days)
  ),
  constraint schedule_is_array check (jsonb_typeof(schedule) = 'array')
);

create trigger gym_settings_updated_at
  before update on public.gym_settings
  for each row execute function public.set_updated_at();

create trigger gym_settings_audit
  after insert or update or delete on public.gym_settings
  for each row execute function public.audit_trigger();

alter table public.gym_settings enable row level security;

create policy gym_settings_select on public.gym_settings
  for select to authenticated
  using (public.is_staff());

create policy gym_settings_update on public.gym_settings
  for update to authenticated
  using (public.is_manager())
  with check (public.is_manager());

-- ---------------------------------------------------------------------------
-- Métodos de pago
-- ---------------------------------------------------------------------------

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 2 and 60),
  details text not null default '',
  is_cash boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create trigger payment_methods_updated_at
  before update on public.payment_methods
  for each row execute function public.set_updated_at();

create trigger payment_methods_audit
  after insert or update or delete on public.payment_methods
  for each row execute function public.audit_trigger();

alter table public.payment_methods enable row level security;

create policy payment_methods_select on public.payment_methods
  for select to authenticated
  using (public.is_staff());

create policy payment_methods_insert on public.payment_methods
  for insert to authenticated
  with check (public.is_manager());

create policy payment_methods_update on public.payment_methods
  for update to authenticated
  using (public.is_manager())
  with check (public.is_manager());

-- Sin política de delete: los métodos se desactivan, no se borran.

-- ---------------------------------------------------------------------------
-- Permisos de las funciones
-- ---------------------------------------------------------------------------

revoke execute on function public.audit_trigger() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.current_app_role() from public, anon;
revoke execute on function public.is_manager() from public, anon;
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.mark_password_changed() from public, anon;
revoke execute on function public.today_bogota() from public, anon;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_manager() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.mark_password_changed() to authenticated;
grant execute on function public.today_bogota() to authenticated;

-- anon no necesita nada del esquema público (ni ahora ni en tablas futuras).
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
