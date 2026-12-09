-- Tiquetera: plan por número de entradas (ej.: 15 entradas para usar en 45 días).
-- Amigo gratis: cada usuario activo puede traer un amigo gratis una vez al mes.

alter table public.plans add column entries integer check (entries between 1 and 100);
alter table public.memberships add column entries integer check (entries between 1 and 100);

-- Entradas usadas (asistencias registradas) dentro del periodo de una membresía.
create or replace function private.entries_used(p_member_id uuid, p_start date, p_due date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.attendance a
  where a.member_id = p_member_id and a.status = 'active' and a.check_date >= p_start and a.check_date < p_due
$$;
revoke execute on function private.entries_used(uuid, date, date) from public, anon;
grant execute on function private.entries_used(uuid, date, date) to authenticated;

-- Una tiquetera sin entradas ya no cuenta como plan vigente.
create or replace function private.next_start(p_member_id uuid, p_today date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(p_today, coalesce(max(m.due_date), p_today))
  from public.memberships m
  where m.member_id = p_member_id
    and m.status = 'active'
    and not m.is_day_pass
    and m.due_date > p_today
    and (m.entries is null or private.entries_used(m.member_id, m.start_date, m.due_date) < m.entries);
$$;

create or replace function private.pick_start(p_member_id uuid, p_today date, p_start date)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_default date := private.next_start(p_member_id, p_today);
  v_last_due date;
begin
  select max(m.due_date) into v_last_due
  from public.memberships m
  where m.member_id = p_member_id and m.status = 'active' and not m.is_day_pass
    and (m.entries is null or private.entries_used(m.member_id, m.start_date, m.due_date) < m.entries);
  if v_last_due is not null and v_last_due < p_today and v_last_due >= p_today - 60 then
    v_default := v_last_due;
  end if;
  if p_start is null or p_start = v_default then
    return v_default;
  end if;
  if p_start < p_today - 60 then
    raise exception 'La fecha de inicio no puede ser de hace más de 60 días.';
  end if;
  if p_start > greatest(v_default, p_today) + 60 then
    raise exception 'La fecha de inicio no puede ser de más de 60 días adelante.';
  end if;
  if v_last_due is not null and p_start < v_last_due then
    raise exception 'Ya tiene pagado hasta el %. La fecha de inicio debe ser desde ese día.', to_char(v_last_due, 'DD/MM/YYYY');
  end if;
  return p_start;
end
$$;

-- La venta copia el número de entradas del plan a la membresía.
do $$
declare def text;
begin
  select pg_get_functiondef('public.create_sale(uuid,jsonb,numeric,jsonb,uuid,text,uuid,uuid,uuid,date)'::regprocedure) into def;
  if position('insert into public.memberships (member_id, sale_id, sale_item_id, plan_name, is_day_pass, includes_coaching, start_date, due_date)
          values (
            p_member_id, v_sale_id, v_item_id, v_plan.name, false, v_plan.includes_coaching,' in def) = 0 then
    raise exception 'create_sale: no se encontró el insert de membresías';
  end if;
  def := replace(def,
    'insert into public.memberships (member_id, sale_id, sale_item_id, plan_name, is_day_pass, includes_coaching, start_date, due_date)
          values (
            p_member_id, v_sale_id, v_item_id, v_plan.name, false, v_plan.includes_coaching,',
    'insert into public.memberships (member_id, sale_id, sale_item_id, plan_name, is_day_pass, includes_coaching, entries, start_date, due_date)
          values (
            p_member_id, v_sale_id, v_item_id, v_plan.name, false, v_plan.includes_coaching, v_plan.entries,');
  execute def;
end
$$;

create or replace view public.member_summary with (security_invoker = true) as
select
  m.id, m.first_names, m.last_names, m.doc_type, m.doc_number, m.phone, m.birth_date, m.guardian_name, m.search_text,
  cur.plan_name as current_plan,
  last.due_date as due_date,
  last.plan_name as last_plan,
  (dp.id is not null) as day_pass_today,
  case
    when cur.id is not null then 'active'
    when last.id is not null then 'expired'
    when dp.id is not null then 'day_pass'
    else 'none'
  end as status,
  fz.end_date as frozen_until,
  tk.entries as entries_total,
  tk.used as entries_used
from public.members m
left join lateral (
  select x.id, x.plan_name from public.memberships x
  where x.member_id = m.id and x.status = 'active' and not x.is_day_pass
    and public.today_bogota() < x.due_date
    and (x.entries is null or private.entries_used(x.member_id, x.start_date, x.due_date) < x.entries)
  order by x.start_date asc limit 1
) cur on true
left join lateral (
  select x.id, x.plan_name, x.due_date from public.memberships x
  where x.member_id = m.id and x.status = 'active' and not x.is_day_pass
  order by x.due_date desc limit 1
) last on true
left join lateral (
  select x.id from public.memberships x
  where x.member_id = m.id and x.status = 'active' and x.is_day_pass and x.start_date = public.today_bogota()
  limit 1
) dp on true
left join lateral (
  select f.end_date from public.membership_freezes f
  where f.member_id = m.id and f.start_date <= public.today_bogota() and public.today_bogota() < f.end_date
  limit 1
) fz on true
left join lateral (
  select x.entries, private.entries_used(x.member_id, x.start_date, x.due_date) as used from public.memberships x
  where x.member_id = m.id and x.status = 'active' and not x.is_day_pass and x.entries is not null
    and x.start_date <= public.today_bogota() and public.today_bogota() < x.due_date
  order by x.start_date asc limit 1
) tk on true;

-- La asistencia avisa cuántas entradas le quedan a quien tiene tiquetera.
do $$
declare def text;
begin
  select pg_get_functiondef('public.check_in(uuid)'::regprocedure) into def;
  def := replace(def, 'select status, due_date, frozen_until, first_names || '' '' || last_names as name into v_sum',
                      'select status, due_date, frozen_until, entries_total, entries_used, first_names || '' '' || last_names as name into v_sum');
  def := replace(def, '''frozen_until'', v_sum.frozen_until, ''balance'', v_balance, ''checked_in_at'', v_existing.checked_in_at);
  end if;',
    '''frozen_until'', v_sum.frozen_until, ''balance'', v_balance, ''checked_in_at'', v_existing.checked_in_at,
      ''entries_total'', v_sum.entries_total, ''entries_left'', case when v_sum.entries_total is null then null else greatest(v_sum.entries_total - v_sum.entries_used - 1, 0) end);
  end if;');
  def := replace(def, '''frozen_until'', v_sum.frozen_until, ''balance'', v_balance, ''checked_in_at'', v_existing.checked_in_at);
end;',
    '''frozen_until'', v_sum.frozen_until, ''balance'', v_balance, ''checked_in_at'', v_existing.checked_in_at,
    ''entries_total'', v_sum.entries_total, ''entries_left'', case when v_sum.entries_total is null then null else greatest(v_sum.entries_total - v_sum.entries_used, 0) end);
end;');
  if position('entries_left' in def) = 0 then raise exception 'check_in: no se pudo agregar las entradas'; end if;
  execute def;
end
$$;

-- Amigo gratis
create table public.guest_passes (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  guest_name text not null check (length(trim(guest_name)) between 2 and 120),
  guest_phone text check (guest_phone is null or guest_phone ~ '^[0-9]{7,15}$'),
  pass_date date not null default public.today_bogota(),
  month date not null,
  recorded_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text,
  voided_by uuid references public.profiles (id),
  voided_at timestamptz
);
create unique index guest_passes_one_per_month on public.guest_passes (member_id, month) where status = 'active';
create index guest_passes_date on public.guest_passes (pass_date);
alter table public.guest_passes enable row level security;
create policy guest_passes_select on public.guest_passes for select to authenticated using (private.is_staff());
revoke insert, update, delete on public.guest_passes from anon, authenticated;
create trigger guest_passes_audit after insert or update or delete on public.guest_passes
  for each row execute function public.audit_trigger();

create or replace function public.give_guest_pass(p_member_id uuid, p_guest_name text, p_guest_phone text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_bogota();
  v_month date := date_trunc('month', public.today_bogota())::date;
  v_status text;
  v_phone text := nullif(regexp_replace(coalesce(p_guest_phone, ''), '\D', '', 'g'), '');
  v_prev public.guest_passes;
  v_id uuid;
begin
  if not private.is_staff() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_guest_name, ''))) < 2 then
    raise exception 'Escribe el nombre del amigo.';
  end if;
  select status into v_status from public.member_summary where id = p_member_id;
  if not found then raise exception 'Usuario no encontrado.'; end if;
  if v_status <> 'active' then
    raise exception 'Solo los usuarios con el plan al día pueden traer un amigo gratis.';
  end if;
  perform 1 from public.members where id = p_member_id for update;
  select * into v_prev from public.guest_passes where member_id = p_member_id and month = v_month and status = 'active';
  if found then
    raise exception 'Ya usó el amigo gratis de este mes (trajo a % el %).', v_prev.guest_name, to_char(v_prev.pass_date, 'DD/MM/YYYY');
  end if;
  insert into public.guest_passes (member_id, guest_name, guest_phone, pass_date, month)
  values (p_member_id, trim(p_guest_name), v_phone, v_today, v_month)
  returning id into v_id;
  return v_id;
end
$$;

create or replace function public.void_guest_pass(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Escribe el motivo.';
  end if;
  update public.guest_passes set status = 'voided', void_reason = trim(p_reason), voided_by = auth.uid(), voided_at = now()
  where id = p_id and status = 'active';
  if not found then raise exception 'No se encontró el registro.'; end if;
end
$$;

revoke execute on function public.give_guest_pass(uuid, text, text) from public, anon;
revoke execute on function public.void_guest_pass(uuid, text) from public, anon;
grant execute on function public.give_guest_pass(uuid, text, text) to authenticated;
grant execute on function public.void_guest_pass(uuid, text) to authenticated;
