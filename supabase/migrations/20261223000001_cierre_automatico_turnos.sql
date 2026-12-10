-- Cierre automático de turnos al terminar la franja de atención en que se abrieron.

create extension if not exists pg_cron;

alter table public.gym_settings
  add column shift_hours jsonb not null default '{"weekday":[["04:30","12:00"],["15:00","22:00"]],"saturday":[["08:00","12:00"]],"sunday":[],"holiday":[["16:00","21:00"]]}'::jsonb,
  add column holidays date[] not null default '{2026-01-01,2026-01-12,2026-03-23,2026-04-02,2026-04-03,2026-05-01,2026-05-18,2026-06-08,2026-06-15,2026-06-29,2026-07-20,2026-08-07,2026-08-17,2026-10-12,2026-11-02,2026-11-16,2026-12-08,2026-12-25,2027-01-01,2027-01-11,2027-03-22,2027-03-25,2027-03-26,2027-05-01,2027-05-10,2027-05-31,2027-06-07,2027-07-05,2027-07-20,2027-08-07,2027-08-16,2027-10-18,2027-11-01,2027-11-15,2027-12-08,2027-12-25,2028-01-01,2028-01-10,2028-03-20,2028-04-13,2028-04-14,2028-05-01,2028-05-29,2028-06-19,2028-06-26,2028-07-03,2028-07-20,2028-08-07,2028-08-21,2028-10-16,2028-11-06,2028-11-13,2028-12-08,2028-12-25}';

alter table public.trainer_shifts add column auto_closed boolean not null default false;

-- Hora en que se cierra solo un turno abierto en p_in: fin de la franja en curso o la siguiente del mismo día;
-- si ya no quedan franjas ese día, a medianoche.
create or replace function private.shift_close_at(p_in timestamptz)
returns timestamptz language plpgsql stable security definer set search_path = ''
as $$
declare
  v_local timestamp := p_in at time zone 'America/Bogota';
  v_d date := v_local::date;
  v_t time := v_local::time;
  v_kind text;
  g public.gym_settings;
  b record;
begin
  select * into g from public.gym_settings order by id limit 1;
  v_kind := case
    when v_d = any (coalesce(g.holidays, '{}')) then 'holiday'
    when extract(isodow from v_d) = 7 then 'sunday'
    when extract(isodow from v_d) = 6 then 'saturday'
    else 'weekday' end;
  for b in
    select (e.value ->> 1)::time as closes
    from jsonb_array_elements(coalesce(g.shift_hours -> v_kind, '[]'::jsonb)) e
    order by 1
  loop
    if b.closes > v_t then
      return (v_d + b.closes) at time zone 'America/Bogota';
    end if;
  end loop;
  return (v_d + 1)::timestamp at time zone 'America/Bogota';
end;
$$;
revoke all on function private.shift_close_at(timestamptz) from public, anon, authenticated;

create or replace function private.auto_close_shifts()
returns integer language plpgsql security definer set search_path = ''
as $$
declare v_n integer;
begin
  update public.trainer_shifts s
     set clock_out = private.shift_close_at(s.clock_in), auto_closed = true
   where s.clock_out is null and s.status = 'active'
     and private.shift_close_at(s.clock_in) <= now();
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.auto_close_shifts() from public, anon, authenticated;

select cron.schedule('cerrar-turnos', '*/5 * * * *', 'select private.auto_close_shifts()');

-- La vista incluye la marca de cierre automático.
drop view public.shift_overview;
create view public.shift_overview with (security_invoker = true) as
select
  s.*,
  (s.clock_in at time zone 'America/Bogota')::date as shift_date,
  round(extract(epoch from (coalesce(s.clock_out, now()) - s.clock_in)) / 3600.0, 2) as hours,
  (s.status = 'active' and not s.reviewed and coalesce(s.clock_out, now()) - s.clock_in > interval '12 hours') as needs_review
from public.trainer_shifts s;
revoke all on public.shift_overview from anon, authenticated;
grant select on public.shift_overview to authenticated;

-- Al marcar con PIN: si el turno abierto ya pasó su hora de cierre, se cierra solo y el PIN abre uno nuevo.
create or replace function public.clock_shift(p_profile_id uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_pin private.staff_pins;
  v_name text;
  v_open public.trainer_shifts;
  v_hours numeric;
  v_closed timestamptz;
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
    v_closed := private.shift_close_at(v_open.clock_in);
    if v_closed > now() then
      update public.trainer_shifts set clock_out = now() where id = v_open.id;
      v_hours := round(extract(epoch from (now() - v_open.clock_in)) / 3600.0, 2);
      return jsonb_build_object('ok', true, 'action', 'out', 'name', v_name, 'hours', v_hours,
        'needs_review', v_hours > 12);
    end if;
    update public.trainer_shifts set clock_out = v_closed, auto_closed = true where id = v_open.id;
  else
    select max(clock_out) into v_closed from public.trainer_shifts
      where trainer_id = p_profile_id and status = 'active' and auto_closed and clock_out > now() - interval '3 hours';
  end if;
  insert into public.trainer_shifts (trainer_id, clock_in, created_by) values (p_profile_id, now(), auth.uid());
  return jsonb_build_object('ok', true, 'action', 'in', 'name', v_name,
    'auto_closed_at', v_closed, 'closes_at', private.shift_close_at(now()));
end;
$$;

-- Liquidación: muestra qué turnos se cerraron solos.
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
        'open', x.clock_out is null, 'paid', x.payroll_id is not null,
        'auto_closed', x.auto_closed and not x.reviewed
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

-- Horario público (texto) alineado con el horario oficial.
update public.gym_settings set schedule = jsonb_set(schedule, '{1,hours}', '"8:00 a. m. a 12:00 m."')
 where schedule -> 1 ->> 'days' = 'Sábados';
