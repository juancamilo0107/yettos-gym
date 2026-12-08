-- La fecha de inicio se puede escoger libremente al cobrar. Si el usuario está vencido,
-- por defecto arranca el día en que se venció (no hoy). Límites: no antes de lo que ya
-- tiene pagado, no más de 60 días atrás y no más de 60 días adelante.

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
  where m.member_id = p_member_id and m.status = 'active' and not m.is_day_pass;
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

revoke execute on function private.pick_start(uuid, date, date) from public, anon;
grant execute on function private.pick_start(uuid, date, date) to authenticated;
