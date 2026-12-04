-- Fase 6: productos, inventario y entrenamientos personalizados (servicio sin inventario).

-- ---------------------------------------------------------------------------
-- Productos y servicios
-- ---------------------------------------------------------------------------

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 2),
  is_service boolean not null default false,
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  sale_price numeric(12, 2) not null default 0 check (sale_price >= 0),
  stock integer not null default 0,
  min_stock integer not null default 0 check (min_stock >= 0),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

create unique index products_name_unique on public.products (lower(trim(name)));

create trigger products_updated before update on public.products
  for each row execute function public.set_updated_at();
create trigger products_audit after insert or update or delete on public.products
  for each row execute function public.audit_trigger();

alter table public.products enable row level security;
create policy products_select on public.products for select to authenticated using (private.is_front_desk());
create policy products_insert on public.products for insert to authenticated with check (private.is_manager());
create policy products_update on public.products for update to authenticated using (private.is_manager()) with check (private.is_manager());

-- El stock solo cambia con movimientos de inventario (funciones SQL), nunca editándolo a mano.
revoke insert, update, delete, truncate on public.products from anon, authenticated;
grant select on public.products to authenticated;
grant insert (name, is_service, cost_price, sale_price, min_stock, active, sort_order) on public.products to authenticated;
grant update (name, cost_price, sale_price, min_stock, active, sort_order) on public.products to authenticated;

insert into public.products (name, is_service, sort_order) values
  ('Agua', false, 1),
  ('Speed Max', false, 2),
  ('Proteína', false, 3),
  ('Entrenamiento personalizado', true, 10);

-- ---------------------------------------------------------------------------
-- Movimientos de inventario
-- ---------------------------------------------------------------------------

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  kind text not null check (kind in ('purchase', 'sale', 'waste', 'adjustment', 'sale_void')),
  quantity integer not null check (quantity <> 0),
  stock_after integer not null,
  unit_cost numeric(12, 2),
  reason text not null default '',
  sale_id uuid references public.sales (id),
  authorization_id uuid references public.authorization_requests (id),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  idempotency_key uuid unique
);

create index inventory_movements_product on public.inventory_movements (product_id, created_at desc);
create index inventory_movements_date on public.inventory_movements (created_at);

create trigger inventory_movements_audit after insert or update or delete on public.inventory_movements
  for each row execute function public.audit_trigger();

alter table public.inventory_movements enable row level security;
create policy inventory_movements_select on public.inventory_movements for select to authenticated using (private.is_front_desk());
revoke insert, update, delete, truncate on public.inventory_movements from anon, authenticated;
grant select on public.inventory_movements to authenticated;

-- ---------------------------------------------------------------------------
-- Ventas con productos y servicios
-- ---------------------------------------------------------------------------

alter table public.sale_items drop constraint sale_items_item_type_check;
alter table public.sale_items add constraint sale_items_item_type_check check (item_type in ('plan', 'product', 'service'));
alter table public.sale_items drop constraint sale_items_quantity_check;
alter table public.sale_items add constraint sale_items_quantity_check check (quantity between 1 and 999);
alter table public.sale_items
  add column product_id uuid references public.products (id),
  add column unit_cost numeric(12, 2) not null default 0;

-- Autorización para vender sin stock.
alter table public.authorization_requests drop constraint authorization_requests_kind_check;
alter table public.authorization_requests add constraint authorization_requests_kind_check
  check (kind in ('discount', 'void_sale', 'void_payment', 'freeze', 'negative_stock'));

-- Mueve el stock de un producto y deja el movimiento. Bloquea la fila para que dos ventas no se crucen.
create or replace function private.move_stock(
  p_product_id uuid, p_kind text, p_qty integer, p_reason text, p_sale_id uuid, p_actor uuid,
  p_unit_cost numeric, p_auth uuid, p_key uuid
)
returns integer language plpgsql security definer set search_path = ''
as $$
declare v_stock integer;
begin
  update public.products set stock = stock + p_qty where id = p_product_id returning stock into v_stock;
  insert into public.inventory_movements (product_id, kind, quantity, stock_after, unit_cost, reason, sale_id, authorization_id, created_by, idempotency_key)
  values (p_product_id, p_kind, p_qty, v_stock, p_unit_cost, coalesce(p_reason, ''), p_sale_id, p_auth, p_actor, p_key);
  return v_stock;
end;
$$;

-- Entradas por compra, mermas y ajustes. El stock no baja de cero sin autorización (Dueño o Administrador).
create or replace function public.inventory_move(
  p_product_id uuid, p_kind text, p_qty integer, p_reason text, p_unit_cost numeric, p_idempotency_key uuid
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_p public.products;
  v_id uuid;
  v_delta integer;
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso para mover inventario.' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Falta la clave del movimiento. Recarga la página e intenta de nuevo.';
  end if;
  select id into v_id from public.inventory_movements where idempotency_key = p_idempotency_key;
  if found then
    return v_id;
  end if;
  select * into v_p from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Producto no encontrado.';
  end if;
  if v_p.is_service then
    raise exception 'Los servicios no llevan inventario.';
  end if;
  if p_qty is null or p_qty = 0 then
    raise exception 'Escribe la cantidad.';
  end if;

  if p_kind = 'purchase' then
    if p_qty < 0 then raise exception 'La cantidad de la compra debe ser positiva.'; end if;
    if p_unit_cost is not null and p_unit_cost < 0 then raise exception 'El costo no puede ser negativo.'; end if;
    v_delta := p_qty;
  elsif p_kind = 'waste' then
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Escribe el motivo de la merma.'; end if;
    v_delta := -abs(p_qty);
  elsif p_kind = 'adjustment' then
    if not private.is_manager() then
      raise exception 'Solo el Dueño o un Administrador hacen ajustes de inventario.' using errcode = '42501';
    end if;
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Escribe el motivo del ajuste.'; end if;
    v_delta := p_qty;
  else
    raise exception 'Tipo de movimiento no válido.';
  end if;

  if v_p.stock + v_delta < 0 and not private.is_manager() then
    raise exception 'No hay suficiente stock de % (quedan %). Necesita autorización del Dueño.', v_p.name, v_p.stock;
  end if;

  perform private.move_stock(p_product_id, p_kind, v_delta, trim(coalesce(p_reason, '')), null, auth.uid(),
    case when p_kind = 'purchase' then coalesce(p_unit_cost, v_p.cost_price) end, null, p_idempotency_key);

  -- Una compra con costo actualiza el precio de compra del producto.
  if p_kind = 'purchase' and p_unit_cost is not null and p_unit_cost > 0 then
    update public.products set cost_price = round(p_unit_cost, 2) where id = p_product_id;
  end if;

  select id into v_id from public.inventory_movements where idempotency_key = p_idempotency_key;
  return v_id;
end;
$$;

-- Texto de la autorización para vender sin stock.
create or replace function private.auth_summary(p_kind text, p_payload jsonb)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  v text;
  v_sale record;
  v_pay record;
  v_member record;
  v_prod record;
  v_name text;
begin
  case p_kind
    when 'discount' then
      select first_names || ' ' || last_names into v_name from public.members where id = (p_payload ->> 'member_id')::uuid;
      if coalesce((p_payload ->> 'amount')::numeric, 0) <= 0 then raise exception 'Escribe el valor del descuento.'; end if;
      v := 'Descuento de ' || private.fmt_money((p_payload ->> 'amount')::numeric) || ' a ' || coalesce(v_name, 'venta sin socio')
        || coalesce(' (' || nullif(p_payload ->> 'detail', '') || ')', '');
    when 'void_sale' then
      select s.receipt_no, s.total, s.status, coalesce(m.first_names || ' ' || m.last_names, 'sin socio') as name into v_sale
        from public.sales s left join public.members m on m.id = s.member_id where s.id = (p_payload ->> 'sale_id')::uuid;
      if not found then raise exception 'Venta no encontrada.'; end if;
      if v_sale.status <> 'active' then raise exception 'La venta ya está anulada.'; end if;
      v := 'Anular el cobro #' || v_sale.receipt_no || ' de ' || v_sale.name || ' por ' || private.fmt_money(v_sale.total);
    when 'void_payment' then
      select p.amount, p.method_name, p.status, s.receipt_no into v_pay
        from public.payments p join public.sales s on s.id = p.sale_id where p.id = (p_payload ->> 'payment_id')::uuid;
      if not found then raise exception 'Pago no encontrado.'; end if;
      if v_pay.status <> 'active' then raise exception 'El pago ya está anulado.'; end if;
      v := 'Anular el pago de ' || private.fmt_money(v_pay.amount) || ' (' || v_pay.method_name || ') del cobro #' || v_pay.receipt_no;
    when 'freeze' then
      select first_names || ' ' || last_names as name into v_member from public.members where id = (p_payload ->> 'member_id')::uuid;
      if not found then raise exception 'Socio no encontrado.'; end if;
      if coalesce((p_payload ->> 'days')::integer, 0) < 1 then raise exception 'Escribe cuántos días se congela.'; end if;
      v := 'Congelar a ' || v_member.name || ' ' || (p_payload ->> 'days') || ' días desde el '
        || to_char((p_payload ->> 'start_date')::date, 'DD/MM/YYYY') || ' por ' || (p_payload ->> 'reason_type');
    when 'negative_stock' then
      select name, stock into v_prod from public.products where id = (p_payload ->> 'product_id')::uuid and not is_service;
      if not found then raise exception 'Producto no encontrado.'; end if;
      if coalesce((p_payload ->> 'quantity')::integer, 0) < 1 then raise exception 'Escribe la cantidad.'; end if;
      v := 'Vender ' || (p_payload ->> 'quantity') || ' de ' || v_prod.name || ' sin stock suficiente (quedan ' || v_prod.stock || ')';
    else
      raise exception 'Tipo de autorización no válido.';
  end case;
  return v;
end;
$$;

-- Al anular una venta, los productos vuelven al inventario.
create or replace function private.do_void_sale(p_sale_id uuid, p_reason text, p_actor uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_sale public.sales;
  v_reason text := trim(coalesce(p_reason, ''));
  it record;
begin
  if length(v_reason) < 5 then
    raise exception 'Escribe el motivo de la anulación.';
  end if;
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Venta no encontrada.';
  end if;
  if v_sale.status <> 'active' then
    raise exception 'La venta ya está anulada.';
  end if;
  update public.sales
    set status = 'voided', void_reason = v_reason, voided_by = p_actor, voided_at = now()
    where id = p_sale_id;
  update public.payments
    set status = 'voided', void_reason = 'Venta anulada: ' || v_reason, voided_by = p_actor, voided_at = now()
    where sale_id = p_sale_id and status = 'active';
  update public.memberships set status = 'voided' where sale_id = p_sale_id and status = 'active';
  for it in select product_id, quantity, unit_cost from public.sale_items where sale_id = p_sale_id and item_type = 'product' loop
    perform 1 from public.products where id = it.product_id for update;
    perform private.move_stock(it.product_id, 'sale_void', it.quantity, 'Venta anulada: ' || v_reason, p_sale_id, p_actor, it.unit_cost, null, null);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cobrar: planes, productos y servicios en la misma venta. El socio es opcional si no hay planes.
-- p_items: [{"plan_id": "..", "quantity": 1}] o [{"product_id": "..", "quantity": 2}]
-- ---------------------------------------------------------------------------

drop function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text, uuid, uuid);

create function public.create_sale(
  p_member_id uuid,
  p_items jsonb,
  p_discount numeric,
  p_payments jsonb,
  p_idempotency_key uuid,
  p_notes text default '',
  p_promotion_id uuid default null,
  p_auth_request_id uuid default null,
  p_stock_auth_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
      raise exception 'Socio no encontrado.';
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
        raise exception 'Para cobrar un plan escoge el socio.';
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
        v_anchor := private.next_start(p_member_id, v_today);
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
  -- Sin socio no queda a quién cobrarle el saldo: la venta suelta se paga completa.
  if p_member_id is null and v_paid < v_total then
    raise exception 'Una venta sin socio se paga completa.';
  end if;

  return v_sale_id;
end;
$$;

revoke execute on function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text, uuid, uuid, uuid) from public, anon;
grant execute on function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text, uuid, uuid, uuid) to authenticated;
revoke execute on function public.inventory_move(uuid, text, integer, text, numeric, uuid) from public, anon;
grant execute on function public.inventory_move(uuid, text, integer, text, numeric, uuid) to authenticated;
