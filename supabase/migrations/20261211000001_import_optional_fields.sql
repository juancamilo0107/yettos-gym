-- Importación del Excel: documento, nacimiento y celular pasan a ser opcionales (Recepción los completa después),
-- y las membresías pueden venir "importadas del Excel" sin venta (no inflan ingresos ni caja).

alter table public.members
  alter column doc_type drop not null,
  alter column doc_number drop not null,
  alter column birth_date drop not null,
  alter column phone drop not null,
  add constraint members_doc_pair check ((doc_type is null) = (doc_number is null));

alter table public.members drop constraint if exists members_last_names_check;
alter table public.members add constraint members_last_names_check check (length(trim(last_names)) <= 80);

-- La búsqueda no debe quedar vacía cuando falta el documento.
alter table public.members drop column search_text cascade;
alter table public.members add column search_text text generated always as (
  private.normalize_text(first_names || ' ' || last_names || ' ' || coalesce(doc_number, '') || ' ' || coalesce(phone, ''))
) stored;
create index if not exists members_search_trgm on public.members using gin (search_text extensions.gin_trgm_ops);

alter table public.memberships
  alter column sale_id drop not null,
  alter column sale_item_id drop not null,
  add column source text not null default 'sale' check (source in ('sale', 'import')),
  add constraint memberships_sale_or_import check (source = 'import' or (sale_id is not null and sale_item_id is not null));

create view public.member_summary with (security_invoker = true) as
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
    and x.start_date <= public.today_bogota() and public.today_bogota() < x.due_date
  order by x.start_date desc limit 1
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

revoke all on public.member_summary from anon, authenticated;
grant select on public.member_summary to authenticated;
