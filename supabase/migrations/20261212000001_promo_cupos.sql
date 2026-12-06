-- Cupos en promociones y membresías importadas que cuentan como uso de una promoción.

alter table public.promotions
  add column max_uses integer check (max_uses is null or max_uses > 0);

comment on column public.promotions.max_uses is 'Cupos totales. Vacío = sin límite.';

alter table public.memberships
  add column promotion_id uuid references public.promotions (id);

alter table public.memberships
  add constraint memberships_promo_import check (promotion_id is null or source = 'import');

create index memberships_promotion_idx on public.memberships (promotion_id) where promotion_id is not null;
create index sales_promotion_idx on public.sales (promotion_id) where promotion_id is not null;

-- Usos: ventas activas con la promoción + membresías importadas (anteriores al sistema).
create or replace function private.promotion_used(p_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
    (select count(*) from public.sales s where s.promotion_id = p_id and s.status = 'active')
    + (select count(*) from public.memberships m where m.promotion_id = p_id and m.status = 'active')
  )::integer
$$;

create view public.promotion_usage
with (security_invoker = true) as
select p.id, p.max_uses, private.promotion_used(p.id) as used
from public.promotions p;

grant select on public.promotion_usage to authenticated;

-- Al registrar una venta con promoción, se revisa que queden cupos.
create or replace function private.check_promo_cupos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max integer;
begin
  if new.promotion_id is null then
    return new;
  end if;
  -- Bloquea la promoción para que dos ventas simultáneas no tomen el último cupo.
  select max_uses into v_max from public.promotions where id = new.promotion_id for update;
  if v_max is not null and private.promotion_used(new.promotion_id) >= v_max then
    raise exception 'La promoción ya no tiene cupos (% de %).', v_max, v_max;
  end if;
  return new;
end
$$;

create trigger sales_promo_cupos before insert on public.sales
  for each row execute function private.check_promo_cupos();
