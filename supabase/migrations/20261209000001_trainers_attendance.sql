-- Fase 7: entrenadores (PIN, turnos, tarifas, liquidación) y asistencia de socios.

-- ---------------------------------------------------------------------------
-- PIN de cada persona para marcar turno en el dispositivo del gimnasio
-- ---------------------------------------------------------------------------

create table private.staff_pins (
  profile_id uuid primary key references public.profiles (id),
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table private.staff_pins enable row level security;
revoke all on private.staff_pins from public, anon, authenticated;

create or replace function public.set_staff_pin(p_profile_id uuid, p_pin text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_profile_id is distinct from auth.uid() and not private.is_manager() then
    raise exception 'Solo puedes cambiar tu propio PIN.' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'El PIN debe tener de 4 a 6 números.';
  end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    raise exception 'Usuario no encontrado.';
  end if;
  insert into private.staff_pins (profile_id, pin_hash) values (p_profile_id, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (profile_id) do update set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();
end;
$$;

create or replace function public.staff_pin_status()
returns table (profile_id uuid, configured boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, exists (select 1 from private.staff_pins s where s.profile_id = p.id)
  from public.profiles p
  where private.is_manager() or p.id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Turnos
-- ---------------------------------------------------------------------------

create table public.trainer_shifts (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles (id),
  clock_in timestamptz not null,
  clock_out timestamptz,
  status text not null default 'active' check (status in ('active', 'voided')),
  reviewed boolean not null default false,
  source text not null default 'pin' check (source in ('pin', 'manual')),
  correction_reason text,
  corrected_by uuid references public.profiles (id),
  corrected_at timestamptz,
  void_reason text,
  payroll_id uuid,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint trainer_shifts_order check (clock_out is null or clock_out > clock_in)
);

-- Un solo turno abierto por persona.
create unique index trainer_shifts_one_open on public.trainer_shifts (trainer_id) where clock_out is null and status = 'active';
create index trainer_shifts_trainer on public.trainer_shifts (trainer_id, clock_in desc);

create trigger trainer_shifts_audit after insert or update or delete on public.trainer_shifts
  for each row execute function public.audit_trigger();

alter table public.trainer_shifts enable row level security;
-- Cada entrenador ve sus turnos; Recepción ve quién está en turno; Dueño y Administrador, todo.
create policy trainer_shifts_select on public.trainer_shifts for select to authenticated
  using (trainer_id = (select auth.uid()) or private.is_front_desk());
revoke insert, update, delete, truncate on public.trainer_shifts from anon, authenticated;
grant select on public.trainer_shifts to authenticated;

-- Horas y marca de revisión (turno abierto o de más de 12 horas sin revisar).
create view public.shift_overview with (security_invoker = true) as
select
  s.*,
  (s.clock_in at time zone 'America/Bogota')::date as shift_date,
  round(extract(epoch from (coalesce(s.clock_out, now()) - s.clock_in)) / 3600.0, 2) as hours,
  (s.status = 'active' and not s.reviewed and coalesce(s.clock_out, now()) - s.clock_in > interval '12 hours') as needs_review
from public.trainer_shifts s;
revoke all on public.shift_overview from anon, authenticated;
grant select on public.shift_overview to authenticated;

-- Marcar en el dispositivo del gimnasio: escoge su nombre y escribe su PIN. Si no tiene turno abierto, entra; si lo tiene, sale.
-- No lanza error con PIN equivocado para que el contador de intentos se guarde.
create or replace function public.clock_shift(p_profile_id uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_pin private.staff_pins;
  v_name text;
  v_open public.trainer_shifts;
  v_hours numeric;
begin
  if not private.is_staff() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  select full_name into v_name from public.profiles where id = p_profile_id and active and role = 'trainer';
  if v_name is null then
    return jsonb_build_object('ok', false, 'error', 'Entrenador no encontrado o inactivo.');
  end if;
  select * into v_pin from private.staff_pins where profile_id = p_profile_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', v_name || ' todavía no tiene PIN. Pídele al Dueño o a un Administrador que se lo asigne.');
  end if;
  if v_pin.locked_until is not null and v_pin.locked_until > now() then
    return jsonb_build_object('ok', false, 'error',
      'PIN bloqueado por intentos fallidos hasta las ' || to_char(v_pin.locked_until at time zone 'America/Bogota', 'HH12:MI am') || '.');
  end if;
  if p_pin is null or extensions.crypt(p_pin, v_pin.pin_hash) <> v_pin.pin_hash then
    if v_pin.failed_attempts + 1 >= 5 then
      update private.staff_pins set failed_attempts = 0, locked_until = now() + interval '15 minutes' where profile_id = p_profile_id;
      return jsonb_build_object('ok', false, 'error', 'PIN incorrecto. Se bloqueó por 15 minutos.');
    end if;
    update private.staff_pins set failed_attempts = failed_attempts + 1 where profile_id = p_profile_id;
    return jsonb_build_object('ok', false, 'error', 'PIN incorrecto. Quedan ' || (4 - v_pin.failed_attempts) || ' intentos.');
  end if;
  update private.staff_pins set failed_attempts = 0, locked_until = null where profile_id = p_profile_id;

  select * into v_open from public.trainer_shifts
    where trainer_id = p_profile_id and clock_out is null and status = 'active' for update;
  if found then
    update public.trainer_shifts set clock_out = now() where id = v_open.id;
    v_hours := round(extract(epoch from (now() - v_open.clock_in)) / 3600.0, 2);
    return jsonb_build_object('ok', true, 'action', 'out', 'name', v_name, 'hours', v_hours,
      'needs_review', v_hours > 12);
  end if;
  insert into public.trainer_shifts (trainer_id, clock_in, created_by) values (p_profile_id, now(), auth.uid());
  return jsonb_build_object('ok', true, 'action', 'in', 'name', v_name);
end;
$$;

-- Corrección por Dueño o Administrador, con motivo. Deja el turno revisado.
create or replace function public.correct_shift(p_id uuid, p_clock_in timestamptz, p_clock_out timestamptz, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v public.trainer_shifts;
begin
  if not private.is_manager() then
    raise exception 'Solo el Dueño o un Administrador corrigen turnos.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Escribe el motivo de la corrección.';
  end if;
  select * into v from public.trainer_shifts where id = p_id for update;
  if not found then raise exception 'Turno no encontrado.'; end if;
  if v.status <> 'active' then raise exception 'El turno está anulado.'; end if;
  if v.payroll_id is not null then raise exception 'Ese turno ya se liquidó.'; end if;
  if p_clock_in is null or (p_clock_out is not null and p_clock_out <= p_clock_in) then
    raise exception 'La salida debe ser después de la entrada.';
  end if;
  if p_clock_out is not null and p_clock_out > now() then
    raise exception 'La salida no puede quedar en el futuro.';
  end if;
  update public.trainer_shifts
    set clock_in = p_clock_in, clock_out = p_clock_out, reviewed = true,
        correction_reason = trim(p_reason), corrected_by = auth.uid(), corrected_at = now()
    where id = p_id;
end;
$$;

create or replace function public.add_shift(p_trainer_id uuid, p_clock_in timestamptz, p_clock_out timestamptz, p_reason text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.is_manager() then
    raise exception 'Solo el Dueño o un Administrador agregan turnos.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Escribe el motivo (ej.: olvidó marcar).';
  end if;
  if not exists (select 1 from public.profiles where id = p_trainer_id and role = 'trainer') then
    raise exception 'Entrenador no encontrado.';
  end if;
  if p_clock_in is null or p_clock_out is null or p_clock_out <= p_clock_in then
    raise exception 'La salida debe ser después de la entrada.';
  end if;
  if p_clock_out > now() then
    raise exception 'La salida no puede quedar en el futuro.';
  end if;
  insert into public.trainer_shifts (trainer_id, clock_in, clock_out, source, reviewed, correction_reason, corrected_by, corrected_at, created_by)
  values (p_trainer_id, p_clock_in, p_clock_out, 'manual', true, trim(p_reason), auth.uid(), now(), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.void_shift(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v public.trainer_shifts;
begin
  if not private.is_manager() then
    raise exception 'Solo el Dueño o un Administrador anulan turnos.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Escribe el motivo de la anulación.';
  end if;
  select * into v from public.trainer_shifts where id = p_id for update;
  if not found then raise exception 'Turno no encontrado.'; end if;
  if v.status <> 'active' then raise exception 'El turno ya está anulado.'; end if;
  if v.payroll_id is not null then raise exception 'Ese turno ya se liquidó.'; end if;
  update public.trainer_shifts
    set status = 'voided', void_reason = trim(p_reason), corrected_by = auth.uid(), corrected_at = now(),
        clock_out = coalesce(clock_out, greatest(now(), clock_in + interval '1 second'))
    where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tarifas por hora con historial
-- ---------------------------------------------------------------------------

create table public.trainer_rates (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles (id),
  hourly_rate numeric(12, 2) not null check (hourly_rate > 0),
  valid_from date not null,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (trainer_id, valid_from)
);

create trigger trainer_rates_audit after insert or update or delete on public.trainer_rates
  for each row execute function public.audit_trigger();

alter table public.trainer_rates enable row level security;
create policy trainer_rates_select on public.trainer_rates for select to authenticated using (private.is_manager());
create policy trainer_rates_insert on public.trainer_rates for insert to authenticated with check (private.is_manager());
revoke update, delete, truncate on public.trainer_rates from anon, authenticated;
grant select, insert on public.trainer_rates to authenticated;

create or replace function private.rate_on(p_trainer_id uuid, p_date date)
returns numeric language sql stable security definer set search_path = ''
as $$
  select hourly_rate from public.trainer_rates
  where trainer_id = p_trainer_id and valid_from <= p_date
  order by valid_from desc limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Gastos (la Fase 8 agrega su pantalla). La liquidación genera el gasto.
-- ---------------------------------------------------------------------------

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  category text not null check (category in ('arriendo', 'servicios', 'entrenadores', 'inventario', 'otros')),
  description text not null check (length(trim(description)) >= 3),
  amount numeric(12, 2) not null check (amount > 0),
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text,
  voided_by uuid references public.profiles (id),
  voided_at timestamptz,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  idempotency_key uuid unique
);

create index expenses_date on public.expenses (expense_date);

create trigger expenses_audit after insert or update or delete on public.expenses
  for each row execute function public.audit_trigger();

alter table public.expenses enable row level security;
create policy expenses_select on public.expenses for select to authenticated using (private.is_manager());
revoke insert, update, delete, truncate on public.expenses from anon, authenticated;
grant select on public.expenses to authenticated;

-- ---------------------------------------------------------------------------
-- Liquidación quincenal o mensual: horas × tarifa vigente en la fecha de cada turno
-- ---------------------------------------------------------------------------

create table public.trainer_payrolls (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles (id),
  period_start date not null,
  period_end date not null,
  hours numeric(8, 2) not null,
  amount numeric(12, 2) not null,
  shifts_count integer not null,
  expense_id uuid references public.expenses (id),
  confirmed_by uuid not null references public.profiles (id),
  confirmed_at timestamptz not null default now(),
  idempotency_key uuid not null unique,
  constraint trainer_payrolls_period check (period_end >= period_start)
);

alter table public.trainer_shifts add constraint trainer_shifts_payroll_fk foreign key (payroll_id) references public.trainer_payrolls (id);

create trigger trainer_payrolls_audit after insert or update or delete on public.trainer_payrolls
  for each row execute function public.audit_trigger();

alter table public.trainer_payrolls enable row level security;
create policy trainer_payrolls_select on public.trainer_payrolls for select to authenticated using (private.is_manager());
revoke insert, update, delete, truncate on public.trainer_payrolls from anon, authenticated;
grant select on public.trainer_payrolls to authenticated;

create or replace function public.preview_payroll(p_trainer_id uuid, p_start date, p_end date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_manager() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'shifts', coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'clock_in', x.clock_in, 'clock_out', x.clock_out, 'shift_date', x.shift_date,
        'hours', x.hours, 'rate', x.rate, 'amount', x.amount, 'needs_review', x.needs_review,
        'open', x.clock_out is null, 'paid', x.payroll_id is not null
      ) order by x.clock_in), '[]'::jsonb),
      'hours', coalesce(sum(x.hours) filter (where x.payroll_id is null and x.clock_out is not null), 0),
      'amount', coalesce(sum(x.amount) filter (where x.payroll_id is null and x.clock_out is not null), 0),
      'missing_rate', coalesce(bool_or(x.rate is null and x.payroll_id is null), false),
      'blocked', coalesce(bool_or((x.needs_review or x.clock_out is null) and x.payroll_id is null), false)
    )
    from (
      select o.*, private.rate_on(o.trainer_id, o.shift_date) as rate,
             round(o.hours * private.rate_on(o.trainer_id, o.shift_date)) as amount
      from public.shift_overview o
      where o.trainer_id = p_trainer_id and o.status = 'active' and o.shift_date between p_start and p_end
    ) x
  );
end;
$$;

create or replace function public.confirm_payroll(p_trainer_id uuid, p_start date, p_end date, p_idempotency_key uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_name text;
  v_hours numeric(8, 2);
  v_amount numeric(12, 2);
  v_count integer;
  v_expense uuid;
begin
  if not private.is_manager() then
    raise exception 'Solo el Dueño o un Administrador liquidan.' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Falta la clave. Recarga la página e intenta de nuevo.';
  end if;
  select id into v_id from public.trainer_payrolls where idempotency_key = p_idempotency_key;
  if found then return v_id; end if;
  if p_end < p_start then raise exception 'El periodo no es válido.'; end if;
  if p_end >= public.today_bogota() then raise exception 'Solo se liquidan periodos que ya terminaron (hasta ayer).'; end if;

  select full_name into v_name from public.profiles where id = p_trainer_id and role = 'trainer';
  if v_name is null then raise exception 'Entrenador no encontrado.'; end if;

  -- Bloquea los turnos del periodo para que nadie los cambie mientras se liquida.
  perform 1 from public.trainer_shifts
    where trainer_id = p_trainer_id and status = 'active'
      and (clock_in at time zone 'America/Bogota')::date between p_start and p_end
    for update;

  if exists (
    select 1 from public.shift_overview
    where trainer_id = p_trainer_id and status = 'active' and payroll_id is null
      and shift_date between p_start and p_end and (needs_review or clock_out is null)
  ) then
    raise exception 'Hay turnos abiertos o de más de 12 horas sin revisar en ese periodo. Corrígelos primero.';
  end if;
  if exists (
    select 1 from public.shift_overview
    where trainer_id = p_trainer_id and status = 'active' and payroll_id is null
      and shift_date between p_start and p_end and private.rate_on(trainer_id, shift_date) is null
  ) then
    raise exception 'Falta la tarifa por hora de % para alguna fecha del periodo.', v_name;
  end if;

  select coalesce(sum(hours), 0), coalesce(sum(round(hours * private.rate_on(trainer_id, shift_date))), 0), count(*)
    into v_hours, v_amount, v_count
  from public.shift_overview
  where trainer_id = p_trainer_id and status = 'active' and payroll_id is null and shift_date between p_start and p_end;

  if v_count = 0 then raise exception 'No hay turnos por liquidar en ese periodo.'; end if;

  insert into public.expenses (expense_date, category, description, amount, created_by)
  values (public.today_bogota(), 'entrenadores',
          'Liquidación de ' || v_name || ' del ' || to_char(p_start, 'DD/MM/YYYY') || ' al ' || to_char(p_end, 'DD/MM/YYYY')
            || ' (' || v_hours || ' horas)',
          v_amount, auth.uid())
  returning id into v_expense;

  insert into public.trainer_payrolls (trainer_id, period_start, period_end, hours, amount, shifts_count, expense_id, confirmed_by, idempotency_key)
  values (p_trainer_id, p_start, p_end, v_hours, v_amount, v_count, v_expense, auth.uid(), p_idempotency_key)
  returning id into v_id;

  update public.trainer_shifts set payroll_id = v_id
    where trainer_id = p_trainer_id and status = 'active' and payroll_id is null
      and (clock_in at time zone 'America/Bogota')::date between p_start and p_end;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Asistencia de socios
-- ---------------------------------------------------------------------------

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  check_date date not null,
  checked_in_at timestamptz not null default now(),
  member_status text not null,
  due_date date,
  recorded_by uuid not null references public.profiles (id),
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text,
  voided_by uuid references public.profiles (id)
);

create unique index attendance_once_a_day on public.attendance (member_id, check_date) where status = 'active';
create index attendance_date on public.attendance (check_date);

create trigger attendance_audit after insert or update or delete on public.attendance
  for each row execute function public.audit_trigger();

alter table public.attendance enable row level security;
create policy attendance_select on public.attendance for select to authenticated using (private.is_staff());
revoke insert, update, delete, truncate on public.attendance from anon, authenticated;
grant select on public.attendance to authenticated;

-- Registra la entrada y devuelve las alertas. El saldo solo se informa a quien maneja dinero.
create or replace function public.check_in(p_member_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := public.today_bogota();
  v_sum record;
  v_existing public.attendance;
  v_balance numeric := null;
begin
  if not private.is_staff() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  select status, due_date, frozen_until, first_names || ' ' || last_names as name into v_sum
    from public.member_summary where id = p_member_id;
  if not found then raise exception 'Socio no encontrado.'; end if;

  if private.is_front_desk() then
    select coalesce(sum(s.total - coalesce((select sum(p.amount) from public.payments p where p.sale_id = s.id and p.status = 'active'), 0)), 0)
      into v_balance from public.sales s where s.member_id = p_member_id and s.status = 'active';
  end if;

  perform 1 from public.members where id = p_member_id for update;
  select * into v_existing from public.attendance where member_id = p_member_id and check_date = v_today and status = 'active';
  if not found then
    insert into public.attendance (member_id, check_date, member_status, due_date, recorded_by)
    values (p_member_id, v_today, v_sum.status, v_sum.due_date, auth.uid())
    returning * into v_existing;
    return jsonb_build_object('already', false, 'name', v_sum.name, 'status', v_sum.status, 'due_date', v_sum.due_date,
      'frozen_until', v_sum.frozen_until, 'balance', v_balance, 'checked_in_at', v_existing.checked_in_at);
  end if;
  return jsonb_build_object('already', true, 'name', v_sum.name, 'status', v_sum.status, 'due_date', v_sum.due_date,
    'frozen_until', v_sum.frozen_until, 'balance', v_balance, 'checked_in_at', v_existing.checked_in_at);
end;
$$;

create or replace function public.void_attendance(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Escribe el motivo.';
  end if;
  update public.attendance set status = 'voided', void_reason = trim(p_reason), voided_by = auth.uid()
    where id = p_id and status = 'active';
  if not found then raise exception 'Registro no encontrado o ya anulado.'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------------

do $$
declare f text;
begin
  foreach f in array array[
    'public.set_staff_pin(uuid, text)',
    'public.staff_pin_status()',
    'public.clock_shift(uuid, text)',
    'public.correct_shift(uuid, timestamptz, timestamptz, text)',
    'public.add_shift(uuid, timestamptz, timestamptz, text)',
    'public.void_shift(uuid, text)',
    'public.preview_payroll(uuid, date, date)',
    'public.confirm_payroll(uuid, date, date, uuid)',
    'public.check_in(uuid)',
    'public.void_attendance(uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
