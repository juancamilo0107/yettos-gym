-- Amigo gratis solo para quien tiene un plan mensual vigente (mensualidad o varios meses).
-- No aplica a quincena, tiquetera ni rutina del día.

create or replace function private.has_monthly_plan(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships x
    where x.member_id = p_member_id and x.status = 'active' and not x.is_day_pass and x.entries is null
      and x.start_date <= public.today_bogota() and public.today_bogota() < x.due_date
      and x.due_date - x.start_date >= 28
  )
$$;
revoke execute on function private.has_monthly_plan(uuid) from public, anon;
grant execute on function private.has_monthly_plan(uuid) to authenticated;

do $$
declare def text;
begin
  select pg_get_functiondef('public.give_guest_pass(uuid,text,text)'::regprocedure) into def;
  def := replace(def,
    'if v_status <> ''active'' then
    raise exception ''Solo los usuarios con el plan al día pueden traer un amigo gratis.'';
  end if;',
    'if v_status <> ''active'' or not private.has_monthly_plan(p_member_id) then
    raise exception ''El amigo gratis es solo para usuarios con plan mensual al día.'';
  end if;');
  if position('has_monthly_plan' in def) = 0 then raise exception 'give_guest_pass: no se pudo cambiar'; end if;
  execute def;
end
$$;
