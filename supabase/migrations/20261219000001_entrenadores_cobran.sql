-- Los entrenadores también pueden renovar y cobrar membresías (y ver el comprobante).

do $$
declare
  f text;
  def text;
begin
  foreach f in array array[
    'public.preview_membership(uuid,uuid,integer,date)',
    'public.add_payment',
    'public.request_authorization',
    'public.authorize_with_pin',
    'public.owner_pin_status'
  ] loop
    for def in
      select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (case when f like '%(%' then p.oid = f::regprocedure else n.nspname || '.' || p.proname = f end)
    loop
      execute replace(def, 'private.is_front_desk()', 'private.can_handle_cash()');
    end loop;
  end loop;

  select pg_get_functiondef('public.create_sale(uuid,jsonb,numeric,jsonb,uuid,text,uuid,uuid,uuid,date)'::regprocedure) into def;
  if position('v_role not in (''owner'', ''admin'', ''reception'')' in def) = 0 then
    raise exception 'create_sale: no se encontró la validación de rol';
  end if;
  execute replace(def, 'v_role not in (''owner'', ''admin'', ''reception'')', 'v_role not in (''owner'', ''admin'', ''reception'', ''trainer'')');
end
$$;

alter policy plans_select on public.plans using (private.can_handle_cash());
alter policy products_select on public.products using (private.can_handle_cash());
alter policy promotions_select on public.promotions using (private.can_handle_cash());
alter policy sales_select on public.sales using (private.can_handle_cash());
alter policy sale_items_select on public.sale_items using (private.can_handle_cash());
alter policy payments_select on public.payments using (private.can_handle_cash());
