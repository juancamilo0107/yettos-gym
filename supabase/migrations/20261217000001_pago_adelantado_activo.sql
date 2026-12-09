-- Quien ya pagó pero su plan arranca en unos días (fecha de inicio escogida a mano)
-- aparece Activo, no Vencido.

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
  fz.end_date as frozen_until
from public.members m
left join lateral (
  select x.id, x.plan_name from public.memberships x
  where x.member_id = m.id and x.status = 'active' and not x.is_day_pass
    and public.today_bogota() < x.due_date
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
) fz on true;
