-- Al renovar se puede escoger la fecha de inicio: por ejemplo, desde el día en que se
-- venció, para quien siguió viniendo sin pagar. Solo se puede mover hacia atrás (máximo
-- 60 días) y nunca antes de que termine el último plan vigente, para no cobrar días dobles.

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
  if p_start is null or p_start = v_default then
    return v_default;
  end if;
  if p_start > v_default then
    raise exception 'La fecha de inicio no puede ser después del %.', to_char(v_default, 'DD/MM/YYYY');
  end if;
  if p_start < p_today - 60 then
    raise exception 'La fecha de inicio no puede ser de hace más de 60 días.';
  end if;
  select max(m.due_date) into v_last_due
  from public.memberships m
  where m.member_id = p_member_id and m.status = 'active' and not m.is_day_pass;
  if v_last_due is not null and p_start < v_last_due then
    raise exception 'Ya tiene pagado hasta el %. La fecha de inicio debe ser desde ese día.', to_char(v_last_due, 'DD/MM/YYYY');
  end if;
  return p_start;
end
$$;

revoke execute on function private.pick_start(uuid, date, date) from public, anon;
grant execute on function private.pick_start(uuid, date, date) to authenticated;

drop function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text, uuid, uuid, uuid);
drop function public.preview_membership(uuid, uuid, integer);

CREATE OR REPLACE FUNCTION public.create_sale(p_member_id uuid, p_items jsonb, p_discount numeric, p_payments jsonb, p_idempotency_key uuid, p_notes text DEFAULT ''::text, p_promotion_id uuid DEFAULT NULL::uuid, p_auth_request_id uuid DEFAULT NULL::uuid, p_stock_auth_id uuid DEFAULT NULL::uuid, p_start_date date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role := private.current_app_role();
  v_manager boolean := v_role in ('owner', 'admin');
  v_today date := public.today_bogota();
  v_existing uuid;
  v_session uuid;
  v_sale_id uuid;
  v_item jsonb;
  v_pay jsonb;
  v_plan public.plans;
  v_prod public.products;
  v_method public.payment_methods;
  v_promo public.promotions;
  v_auth public.authorization_requests;
  v_stock_auth public.authorization_requests;
  v_stock_auth_used boolean := false;
  v_qty integer;
  v_item_id uuid;
  v_anchor date;
  v_amount numeric(12, 2);
  v_line numeric(12, 2);
  v_subtotal numeric(12, 2) := 0;
  v_plan_subtotal numeric(12, 2) := 0;
  v_promo_discount numeric(12, 2) := 0;
  v_discount numeric(12, 2) := round(coalesce(p_discount, 0), 2);
  v_total numeric(12, 2);
  v_paid numeric(12, 2) := 0;
  v_has_plan boolean := false;
  k integer;
begin
  if v_role is null or v_role not in ('owner', 'admin', 'reception') then
    raise exception 'No tienes permiso para cobrar.' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Falta la clave del cobro. Recarga la página e intenta de nuevo.';
  end if;

  if p_member_id is not null then
    perform 1 from public.members where id = p_member_id for update;
    if not found then
      raise exception 'Usuario no encontrado.';
    end if;
  end if;

  select id into v_existing from public.sales where idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  v_session := private.open_session_id();

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agrega al menos un plan o un producto.';
  end if;
  if v_discount < 0 then
    raise exception 'El descuento no puede ser negativo.';
  end if;

  if p_promotion_id is not null then
    select * into v_promo from public.promotions
      where id = p_promotion_id and active and v_today between start_date and end_date;
    if not found then
      raise exception 'La promoción no existe o no está vigente hoy.';
    end if;
  end if;

  -- Validar y calcular
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 1);
    if v_item ? 'plan_id' then
      select * into v_plan from public.plans where id = (v_item ->> 'plan_id')::uuid and active;
      if not found then
        raise exception 'Uno de los planes no existe o está inactivo.';
      end if;
      if p_member_id is null then
        raise exception 'Para cobrar un plan escoge el usuario.';
      end if;
      if v_qty < 1 or v_qty > 12 then
        raise exception 'La cantidad de periodos debe estar entre 1 y 12.';
      end if;
      if v_plan.is_day_pass and v_qty <> 1 then
        raise exception 'La rutina del día se cobra de a una.';
      end if;
      v_has_plan := true;
      v_line := v_plan.price * v_qty;
      v_subtotal := v_subtotal + v_line;
      v_plan_subtotal := v_plan_subtotal + v_line;
      if v_promo.id is not null and (v_promo.plan_id is null or v_promo.plan_id = v_plan.id) then
        v_promo_discount := v_promo_discount + case v_promo.kind
          when 'percent' then round(v_line * v_promo.value / 100)
          when 'plan_price' then greatest(v_line - v_promo.value * v_qty, 0)
          else 0 end;
      end if;
    elsif v_item ? 'product_id' then
      select * into v_prod from public.products where id = (v_item ->> 'product_id')::uuid and active;
      if not found then
        raise exception 'Uno de los productos no existe o está inactivo.';
      end if;
      if v_qty < 1 or v_qty > 999 then
        raise exception 'Cantidad no válida para %.', v_prod.name;
      end if;
      if v_prod.sale_price <= 0 then
        raise exception '% todavía no tiene precio de venta.', v_prod.name;
      end if;
      v_subtotal := v_subtotal + v_prod.sale_price * v_qty;
    else
      raise exception 'Ítem no válido.';
    end if;
  end loop;

  if v_promo.id is not null then
    if not v_has_plan then
      raise exception 'Las promociones aplican solo a planes.';
    end if;
    if v_promo.kind = 'fixed' then
      if v_promo.plan_id is not null and not exists (
        select 1 from jsonb_array_elements(p_items) e where (e ->> 'plan_id')::uuid = v_promo.plan_id
      ) then
        raise exception 'La promoción no aplica a este plan.';
      end if;
      v_promo_discount := v_promo.value;
    elsif v_promo_discount = 0 then
      raise exception 'La promoción no aplica a este plan.';
    end if;
    v_promo_discount := least(v_promo_discount, v_plan_subtotal);
  end if;

  if v_discount > 0 and not v_manager then
    if p_auth_request_id is null then
      raise exception 'Los descuentos necesitan autorización del Dueño.' using errcode = '42501';
    end if;
    select * into v_auth from public.authorization_requests where id = p_auth_request_id for update;
    if not found or v_auth.kind <> 'discount' or v_auth.requested_by <> v_uid
       or (v_auth.payload ->> 'member_id')::uuid is distinct from p_member_id then
      raise exception 'La autorización del descuento no corresponde a este cobro.';
    end if;
    if v_auth.status <> 'approved' then
      raise exception 'La autorización del descuento no está aprobada o ya se usó.';
    end if;
    if v_auth.decided_at < now() - interval '12 hours' then
      raise exception 'La autorización del descuento venció. Pide una nueva.';
    end if;
    if v_discount > (v_auth.payload ->> 'amount')::numeric then
      raise exception 'El descuento supera el valor autorizado (%).', private.fmt_money((v_auth.payload ->> 'amount')::numeric);
    end if;
    update public.authorization_requests set status = 'used', used_at = now() where id = p_auth_request_id;
  end if;

  if v_promo_discount + v_discount > v_subtotal then
    raise exception 'El descuento no puede ser mayor que el valor de la venta.';
  end if;
  v_total := v_subtotal - v_promo_discount - v_discount;

  insert into public.sales (
    member_id, sold_by, sale_date, subtotal, discount, total, notes, idempotency_key,
    promotion_id, promotion_name, promotion_discount, authorization_id
  )
  values (
    p_member_id, v_uid, v_today, v_subtotal, v_promo_discount + v_discount, v_total, coalesce(trim(p_notes), ''), p_idempotency_key,
    v_promo.id, v_promo.name, v_promo_discount, v_auth.id
  )
  returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 1);
    if v_item ? 'plan_id' then
      select * into v_plan from public.plans where id = (v_item ->> 'plan_id')::uuid;
      insert into public.sale_items (
        sale_id, item_type, plan_id, description, unit_price, quantity, line_total,
        duration_unit, duration_qty, is_day_pass, includes_coaching
      ) values (
        v_sale_id, 'plan', v_plan.id, v_plan.name, v_plan.price, v_qty, v_plan.price * v_qty,
        v_plan.duration_unit, v_plan.duration_qty, v_plan.is_day_pass, v_plan.includes_coaching
      ) returning id into v_item_id;

      if v_plan.is_day_pass then
        insert into public.memberships (member_id, sale_id, sale_item_id, plan_name, is_day_pass, includes_coaching, start_date, due_date)
        values (p_member_id, v_sale_id, v_item_id, v_plan.name, true, v_plan.includes_coaching, v_today, v_today + 1);
      else
        v_anchor := private.pick_start(p_member_id, v_today, p_start_date);
        for k in 0 .. v_qty - 1 loop
          insert into public.memberships (member_id, sale_id, sale_item_id, plan_name, is_day_pass, includes_coaching, start_date, due_date)
          values (
            p_member_id, v_sale_id, v_item_id, v_plan.name, false, v_plan.includes_coaching,
            private.add_period(v_anchor, v_plan.duration_unit, v_plan.duration_qty, k),
            private.add_period(v_anchor, v_plan.duration_unit, v_plan.duration_qty, k + 1)
          );
        end loop;
      end if;
    else
      -- Bloquea el producto: dos ventas a la vez no dejan el stock mal.
      select * into v_prod from public.products where id = (v_item ->> 'product_id')::uuid for update;
      insert into public.sale_items (sale_id, item_type, product_id, description, unit_price, quantity, line_total, unit_cost)
      values (v_sale_id, case when v_prod.is_service then 'service' else 'product' end, v_prod.id, v_prod.name,
              v_prod.sale_price, v_qty, v_prod.sale_price * v_qty, v_prod.cost_price);
      if not v_prod.is_service then
        if v_prod.stock - v_qty < 0 and not v_manager then
          if p_stock_auth_id is not null and not v_stock_auth_used then
            select * into v_stock_auth from public.authorization_requests where id = p_stock_auth_id for update;
          end if;
          if v_stock_auth.id is null or v_stock_auth_used or v_stock_auth.kind <> 'negative_stock'
             or v_stock_auth.status <> 'approved' or v_stock_auth.requested_by <> v_uid
             or (v_stock_auth.payload ->> 'product_id')::uuid <> v_prod.id
             or (v_stock_auth.payload ->> 'quantity')::integer < v_qty
             or v_stock_auth.decided_at < now() - interval '12 hours' then
            raise exception 'No hay suficiente stock de % (quedan %). Necesita autorización del Dueño.', v_prod.name, v_prod.stock
              using hint = 'stock:' || v_prod.id || ':' || v_qty;
          end if;
          update public.authorization_requests set status = 'used', used_at = now() where id = v_stock_auth.id;
          v_stock_auth_used := true;
        end if;
        perform private.move_stock(v_prod.id, 'sale', -v_qty, '', v_sale_id, v_uid, v_prod.cost_price,
          case when v_stock_auth_used and (v_stock_auth.payload ->> 'product_id')::uuid = v_prod.id then v_stock_auth.id end, null);
      end if;
    end if;
  end loop;

  if p_payments is not null and jsonb_typeof(p_payments) = 'array' then
    for v_pay in select value from jsonb_array_elements(p_payments) loop
      v_amount := round((v_pay ->> 'amount')::numeric, 2);
      if v_amount is null or v_amount <= 0 then
        raise exception 'Cada pago debe tener un valor mayor que cero.';
      end if;
      select * into v_method from public.payment_methods where id = (v_pay ->> 'payment_method_id')::uuid and active;
      if not found then
        raise exception 'Uno de los métodos de pago no existe o está inactivo.';
      end if;
      insert into public.payments (sale_id, payment_method_id, method_name, is_cash, amount, paid_date, received_by, cash_session_id)
      values (v_sale_id, v_method.id, v_method.name, v_method.is_cash, v_amount, v_today, v_uid, v_session);
      v_paid := v_paid + v_amount;
    end loop;
  end if;

  if v_paid > v_total then
    raise exception 'Los pagos (%) superan el total de la venta (%).', private.fmt_money(v_paid), private.fmt_money(v_total);
  end if;
  -- Sin usuario no queda a quién cobrarle el saldo: la venta suelta se paga completa.
  if p_member_id is null and v_paid < v_total then
    raise exception 'Una venta sin usuario se paga completa.';
  end if;

  return v_sale_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.preview_membership(p_member_id uuid, p_plan_id uuid, p_quantity integer DEFAULT 1, p_start_date date DEFAULT NULL::date)
 RETURNS TABLE(start_date date, due_date date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := public.today_bogota();
  v_plan public.plans;
  v_anchor date;
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso para cobrar.' using errcode = '42501';
  end if;
  select * into v_plan from public.plans where id = p_plan_id;
  if not found then
    raise exception 'Plan no encontrado.';
  end if;
  if v_plan.is_day_pass then
    return query select v_today, v_today + 1;
    return;
  end if;
  v_anchor := private.pick_start(p_member_id, v_today, p_start_date);
  return query
    select private.add_period(v_anchor, v_plan.duration_unit, v_plan.duration_qty, 0),
           private.add_period(v_anchor, v_plan.duration_unit, v_plan.duration_qty, greatest(p_quantity, 1));
end;
$function$;

revoke execute on function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text, uuid, uuid, uuid, date) from public, anon;
grant execute on function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text, uuid, uuid, uuid, date) to authenticated;
revoke execute on function public.preview_membership(uuid, uuid, integer, date) from public, anon;
grant execute on function public.preview_membership(uuid, uuid, integer, date) to authenticated;
