-- Fase 3: cobros, abonos, membresías y anulaciones.
-- Las tablas de dinero solo se escriben con las funciones de este archivo (security definer):
-- el navegador no puede insertar ni modificar filas directamente.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  receipt_no bigint generated always as identity unique,
  member_id uuid references public.members (id),
  sold_by uuid not null references public.profiles (id),
  sale_date date not null,
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  total numeric(12, 2) not null check (total >= 0),
  notes text not null default '',
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text,
  voided_by uuid references public.profiles (id),
  voided_at timestamptz,
  idempotency_key uuid not null unique,
  created_at timestamptz not null default now(),
  constraint sales_total_math check (total = subtotal - discount),
  constraint sales_void_consistent check ((status = 'voided') = (voided_at is not null))
);

create index sales_member on public.sales (member_id);
create index sales_date on public.sales (sale_date);

-- Copia fija de lo vendido: cambiar el catálogo nunca altera ventas pasadas.
create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id),
  item_type text not null check (item_type in ('plan')),
  plan_id uuid references public.plans (id),
  description text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity between 1 and 12),
  line_total numeric(12, 2) not null,
  duration_unit text check (duration_unit in ('months', 'days')),
  duration_qty integer,
  is_day_pass boolean not null default false,
  includes_coaching boolean not null default false,
  created_at timestamptz not null default now(),
  constraint sale_items_line_math check (line_total = unit_price * quantity)
);

create index sale_items_sale on public.sale_items (sale_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id),
  payment_method_id uuid not null references public.payment_methods (id),
  method_name text not null,
  is_cash boolean not null,
  amount numeric(12, 2) not null check (amount > 0),
  paid_at timestamptz not null default now(),
  paid_date date not null,
  received_by uuid not null references public.profiles (id),
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text,
  voided_by uuid references public.profiles (id),
  voided_at timestamptz,
  idempotency_key uuid unique,
  created_at timestamptz not null default now(),
  constraint payments_void_consistent check ((status = 'voided') = (voided_at is not null))
);

create index payments_sale on public.payments (sale_id);
create index payments_date on public.payments (paid_date);

-- due_date es el día en que el socio debe volver a pagar: vigente si start_date <= hoy < due_date.
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  sale_id uuid not null references public.sales (id),
  sale_item_id uuid not null references public.sale_items (id),
  plan_name text not null,
  is_day_pass boolean not null,
  includes_coaching boolean not null,
  start_date date not null,
  due_date date not null,
  status text not null default 'active' check (status in ('active', 'voided')),
  created_at timestamptz not null default now(),
  constraint memberships_dates check (due_date > start_date)
);

create index memberships_member on public.memberships (member_id, due_date);
create index memberships_due on public.memberships (due_date) where status = 'active' and not is_day_pass;

create trigger sales_audit after insert or update or delete on public.sales
  for each row execute function public.audit_trigger();
create trigger sale_items_audit after insert or update or delete on public.sale_items
  for each row execute function public.audit_trigger();
create trigger payments_audit after insert or update or delete on public.payments
  for each row execute function public.audit_trigger();
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------------
-- Seguridad: lectura por rol, sin escritura directa
-- ---------------------------------------------------------------------------

alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.payments enable row level security;
alter table public.memberships enable row level security;

-- El Entrenador no ve nada de dinero.
create policy sales_select on public.sales for select to authenticated using (private.is_front_desk());
create policy sale_items_select on public.sale_items for select to authenticated using (private.is_front_desk());
create policy payments_select on public.payments for select to authenticated using (private.is_front_desk());
-- Las fechas de las membresías sí las ve todo el personal (vencimientos).
create policy memberships_select on public.memberships for select to authenticated using (private.is_staff());

revoke insert, update, delete, truncate on public.sales, public.sale_items, public.payments, public.memberships from anon, authenticated;
grant select on public.sales, public.sale_items, public.payments, public.memberships to authenticated;

-- ---------------------------------------------------------------------------
-- Cálculo de fechas
-- ---------------------------------------------------------------------------

-- Fin del periodo k contado desde un ancla. Meses por calendario: 31 de enero + 1 mes = último día de febrero.
-- Se cuenta siempre desde el ancla para que varios meses seguidos no se corran (31 ene → 28 feb → 31 mar).
create or replace function private.add_period(p_anchor date, p_unit text, p_qty integer, p_k integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select case p_unit
    when 'months' then (p_anchor + make_interval(months => p_qty * p_k))::date
    else p_anchor + p_qty * p_k
  end;
$$;

-- Día en que arranca la siguiente membresía (no pase del día) de un socio:
-- si tiene una vigente o futura, el último due_date; si no, hoy (no se cobran los días sin venir).
create or replace function private.next_start(p_member_id uuid, p_today date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(p_today, coalesce(max(m.due_date), p_today))
  from public.memberships m
  where m.member_id = p_member_id
    and m.status = 'active'
    and not m.is_day_pass
    and m.due_date > p_today;
$$;

revoke execute on function private.add_period(date, text, integer, integer) from public, anon;
revoke execute on function private.next_start(uuid, date) from public, anon;
grant execute on function private.add_period(date, text, integer, integer) to authenticated;

-- Vista previa de las fechas antes de cobrar.
create or replace function public.preview_membership(p_member_id uuid, p_plan_id uuid, p_quantity integer default 1)
returns table (start_date date, due_date date)
language plpgsql
stable
security definer
set search_path = ''
as $$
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
  v_anchor := private.next_start(p_member_id, v_today);
  return query
    select private.add_period(v_anchor, v_plan.duration_unit, v_plan.duration_qty, 0),
           private.add_period(v_anchor, v_plan.duration_unit, v_plan.duration_qty, greatest(p_quantity, 1));
end;
$$;

-- ---------------------------------------------------------------------------
-- Cobrar
-- ---------------------------------------------------------------------------

-- p_items:    [{"plan_id": "...", "quantity": 1}]
-- p_payments: [{"payment_method_id": "...", "amount": 60000}]   (puede ir vacío: queda todo como saldo)
create or replace function public.create_sale(
  p_member_id uuid,
  p_items jsonb,
  p_discount numeric,
  p_payments jsonb,
  p_idempotency_key uuid,
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role := private.current_app_role();
  v_today date := public.today_bogota();
  v_existing uuid;
  v_sale_id uuid;
  v_item jsonb;
  v_pay jsonb;
  v_plan public.plans;
  v_method public.payment_methods;
  v_qty integer;
  v_item_id uuid;
  v_anchor date;
  v_amount numeric(12, 2);
  v_subtotal numeric(12, 2) := 0;
  v_discount numeric(12, 2) := round(coalesce(p_discount, 0), 2);
  v_total numeric(12, 2);
  v_paid numeric(12, 2) := 0;
  k integer;
begin
  if v_role is null or v_role not in ('owner', 'admin', 'reception') then
    raise exception 'No tienes permiso para cobrar.' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Falta la clave del cobro. Recarga la página e intenta de nuevo.';
  end if;

  -- Bloquea al socio: dos cobros a la vez para el mismo socio se hacen en fila.
  perform 1 from public.members where id = p_member_id for update;
  if not found then
    raise exception 'Socio no encontrado.';
  end if;

  -- Sin cobros dobles: si este formulario ya se cobró, devuelve la misma venta.
  select id into v_existing from public.sales where idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Escoge al menos un plan.';
  end if;
  if v_discount < 0 then
    raise exception 'El descuento no puede ser negativo.';
  end if;
  if v_discount > 0 and v_role not in ('owner', 'admin') then
    raise exception 'Los descuentos necesitan autorización del Dueño.' using errcode = '42501';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_plan from public.plans where id = (v_item ->> 'plan_id')::uuid and active;
    if not found then
      raise exception 'Uno de los planes no existe o está inactivo.';
    end if;
    v_qty := coalesce((v_item ->> 'quantity')::integer, 1);
    if v_qty < 1 or v_qty > 12 then
      raise exception 'La cantidad de periodos debe estar entre 1 y 12.';
    end if;
    if v_plan.is_day_pass and v_qty <> 1 then
      raise exception 'La rutina del día se cobra de a una.';
    end if;
    v_subtotal := v_subtotal + v_plan.price * v_qty;
  end loop;

  if v_discount > v_subtotal then
    raise exception 'El descuento no puede ser mayor que el valor de la venta.';
  end if;
  v_total := v_subtotal - v_discount;

  insert into public.sales (member_id, sold_by, sale_date, subtotal, discount, total, notes, idempotency_key)
  values (p_member_id, v_uid, v_today, v_subtotal, v_discount, v_total, coalesce(trim(p_notes), ''), p_idempotency_key)
  returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_plan from public.plans where id = (v_item ->> 'plan_id')::uuid;
    v_qty := coalesce((v_item ->> 'quantity')::integer, 1);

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
      -- Renovación anticipada: arranca en el vencimiento actual. Tardía: arranca hoy.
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
      insert into public.payments (sale_id, payment_method_id, method_name, is_cash, amount, paid_date, received_by)
      values (v_sale_id, v_method.id, v_method.name, v_method.is_cash, v_amount, v_today, v_uid);
      v_paid := v_paid + v_amount;
    end loop;
  end if;

  if v_paid > v_total then
    raise exception 'Los pagos (%) superan el total de la venta (%).', v_paid, v_total;
  end if;

  return v_sale_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Abonar a una venta con saldo
-- ---------------------------------------------------------------------------

create or replace function public.add_payment(
  p_sale_id uuid,
  p_payment_method_id uuid,
  p_amount numeric,
  p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := public.today_bogota();
  v_sale public.sales;
  v_method public.payment_methods;
  v_amount numeric(12, 2) := round(p_amount, 2);
  v_paid numeric(12, 2);
  v_id uuid;
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso para recibir pagos.' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Falta la clave del pago. Recarga la página e intenta de nuevo.';
  end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Venta no encontrada.';
  end if;

  select id into v_id from public.payments where idempotency_key = p_idempotency_key;
  if found then
    return v_id;
  end if;

  if v_sale.status <> 'active' then
    raise exception 'La venta está anulada.';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'El valor del abono debe ser mayor que cero.';
  end if;
  select * into v_method from public.payment_methods where id = p_payment_method_id and active;
  if not found then
    raise exception 'El método de pago no existe o está inactivo.';
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.payments where sale_id = p_sale_id and status = 'active';
  if v_paid + v_amount > v_sale.total then
    raise exception 'El abono supera el saldo pendiente (%).', v_sale.total - v_paid;
  end if;

  insert into public.payments (sale_id, payment_method_id, method_name, is_cash, amount, paid_date, received_by, idempotency_key)
  values (p_sale_id, v_method.id, v_method.name, v_method.is_cash, v_amount, v_today, v_uid, p_idempotency_key)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Anulaciones (por ahora solo Dueño y Administrador; Recepción, con autorización en la Fase 5)
-- ---------------------------------------------------------------------------

create or replace function public.void_sale(p_sale_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sale public.sales;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if not private.is_manager() then
    raise exception 'Anular un cobro necesita autorización del Dueño.' using errcode = '42501';
  end if;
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
    set status = 'voided', void_reason = v_reason, voided_by = v_uid, voided_at = now()
    where id = p_sale_id;
  update public.payments
    set status = 'voided', void_reason = 'Venta anulada: ' || v_reason, voided_by = v_uid, voided_at = now()
    where sale_id = p_sale_id and status = 'active';
  update public.memberships set status = 'voided' where sale_id = p_sale_id and status = 'active';
end;
$$;

create or replace function public.void_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_pay public.payments;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if not private.is_manager() then
    raise exception 'Anular un pago necesita autorización del Dueño.' using errcode = '42501';
  end if;
  if length(v_reason) < 5 then
    raise exception 'Escribe el motivo de la anulación.';
  end if;
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'Pago no encontrado.';
  end if;
  if v_pay.status <> 'active' then
    raise exception 'El pago ya está anulado.';
  end if;
  update public.payments
    set status = 'voided', void_reason = v_reason, voided_by = v_uid, voided_at = now()
    where id = p_payment_id;
end;
$$;

revoke execute on function public.preview_membership(uuid, uuid, integer) from public, anon;
revoke execute on function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text) from public, anon;
revoke execute on function public.add_payment(uuid, uuid, numeric, uuid) from public, anon;
revoke execute on function public.void_sale(uuid, text) from public, anon;
revoke execute on function public.void_payment(uuid, text) from public, anon;
grant execute on function public.preview_membership(uuid, uuid, integer) to authenticated;
grant execute on function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text) to authenticated;
grant execute on function public.add_payment(uuid, uuid, numeric, uuid) to authenticated;
grant execute on function public.void_sale(uuid, text) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Vistas de lectura (respetan las políticas de quien consulta)
-- ---------------------------------------------------------------------------

-- Estado del socio, sin dinero: la ve todo el personal.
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
  end as status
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
) dp on true;

-- Venta con lo pagado y el saldo. Solo Dueño, Administrador y Recepción (por las políticas de sales).
create view public.sale_overview with (security_invoker = true) as
select
  s.id, s.receipt_no, s.member_id, s.sold_by, s.sale_date, s.created_at, s.subtotal, s.discount, s.total,
  s.notes, s.status, s.void_reason, s.voided_by, s.voided_at,
  coalesce(p.paid, 0)::numeric(12, 2) as paid,
  case when s.status = 'active' then (s.total - coalesce(p.paid, 0)) else 0 end::numeric(12, 2) as balance
from public.sales s
left join lateral (
  select sum(x.amount) as paid from public.payments x where x.sale_id = s.id and x.status = 'active'
) p on true;

-- Saldo pendiente por socio.
create view public.member_balances with (security_invoker = true) as
select member_id, sum(balance)::numeric(12, 2) as balance
from public.sale_overview
where status = 'active' and member_id is not null and balance > 0
group by member_id;

revoke all on public.member_summary, public.sale_overview, public.member_balances from anon, authenticated;
grant select on public.member_summary, public.sale_overview, public.member_balances to authenticated;
