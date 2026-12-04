-- Fase 5: caja por turnos, autorizaciones del Dueño (PIN o remota), promociones y congelamientos.

-- ---------------------------------------------------------------------------
-- Configuración nueva
-- ---------------------------------------------------------------------------

alter table public.gym_settings
  add column owner_whatsapp text not null default '' check (owner_whatsapp = '' or owner_whatsapp ~ '^[0-9]{10}$'),
  add column freeze_max_days_year integer not null default 30 check (freeze_max_days_year between 0 and 365);

-- Formato de dinero colombiano para los textos que arma el servidor ($60.000).
create or replace function private.fmt_money(p numeric)
returns text language sql immutable set search_path = ''
as $$ select '$' || replace(to_char(round(coalesce(p, 0)), 'FM999,999,999,990'), ',', '.') $$;

-- ---------------------------------------------------------------------------
-- Caja por turnos
-- ---------------------------------------------------------------------------

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  business_date date not null,
  opened_by uuid not null references public.profiles (id),
  opened_at timestamptz not null default now(),
  opening_amount numeric(12, 2) not null check (opening_amount >= 0),
  notes text not null default '',
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_by uuid references public.profiles (id),
  closed_at timestamptz,
  expected_cash numeric(12, 2),
  counted_cash numeric(12, 2) check (counted_cash >= 0),
  difference numeric(12, 2),
  close_notes text not null default '',
  constraint cash_sessions_close_consistent check ((status = 'closed') = (closed_at is not null))
);

-- Una sola caja abierta a la vez (es una sola caja física).
create unique index cash_sessions_one_open on public.cash_sessions ((true)) where status = 'open';
create index cash_sessions_date on public.cash_sessions (business_date);

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.cash_sessions (id),
  kind text not null check (kind in ('in', 'out')),
  amount numeric(12, 2) not null check (amount > 0),
  reason text not null check (length(trim(reason)) >= 3),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text,
  voided_by uuid references public.profiles (id),
  voided_at timestamptz,
  idempotency_key uuid not null unique
);

create index cash_movements_session on public.cash_movements (session_id);

alter table public.payments add column cash_session_id uuid references public.cash_sessions (id);
create index payments_session on public.payments (cash_session_id);

create trigger cash_sessions_audit after insert or update or delete on public.cash_sessions
  for each row execute function public.audit_trigger();
create trigger cash_movements_audit after insert or update or delete on public.cash_movements
  for each row execute function public.audit_trigger();

alter table public.cash_sessions enable row level security;
alter table public.cash_movements enable row level security;
create policy cash_sessions_select on public.cash_sessions for select to authenticated using (private.is_front_desk());
create policy cash_movements_select on public.cash_movements for select to authenticated using (private.is_front_desk());
revoke insert, update, delete, truncate on public.cash_sessions, public.cash_movements from anon, authenticated;
grant select on public.cash_sessions, public.cash_movements to authenticated;

-- Caja abierta o error: sin caja abierta no se cobra.
create or replace function private.open_session_id()
returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare v_id uuid;
begin
  select id into v_id from public.cash_sessions where status = 'open';
  if v_id is null then
    raise exception 'No hay caja abierta. Abre la caja antes de cobrar.';
  end if;
  return v_id;
end;
$$;

-- Totales de un turno. El efectivo esperado = base + cobros en efectivo + entradas − salidas.
create or replace function private.session_totals(p_session_id uuid)
returns table (cash_sales numeric, digital_sales numeric, cash_in numeric, cash_out numeric, expected numeric)
language sql stable security definer set search_path = ''
as $$
  select
    coalesce((select sum(p.amount) from public.payments p join public.sales s on s.id = p.sale_id
              where p.cash_session_id = cs.id and p.status = 'active' and s.status = 'active' and p.is_cash), 0),
    coalesce((select sum(p.amount) from public.payments p join public.sales s on s.id = p.sale_id
              where p.cash_session_id = cs.id and p.status = 'active' and s.status = 'active' and not p.is_cash), 0),
    coalesce((select sum(amount) from public.cash_movements where session_id = cs.id and status = 'active' and kind = 'in'), 0),
    coalesce((select sum(amount) from public.cash_movements where session_id = cs.id and status = 'active' and kind = 'out'), 0),
    0::numeric
  from public.cash_sessions cs where cs.id = p_session_id;
$$;

create or replace function public.open_cash_session(p_opening numeric, p_notes text default '')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso para manejar la caja.' using errcode = '42501';
  end if;
  if p_opening is null or p_opening < 0 then
    raise exception 'La base no puede ser negativa.';
  end if;
  if exists (select 1 from public.cash_sessions where status = 'open') then
    raise exception 'Ya hay una caja abierta. Ciérrala antes de abrir otra.';
  end if;
  insert into public.cash_sessions (business_date, opened_by, opening_amount, notes)
  values (public.today_bogota(), auth.uid(), round(p_opening, 2), coalesce(trim(p_notes), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.add_cash_movement(p_kind text, p_amount numeric, p_reason text, p_idempotency_key uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_session uuid;
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso para manejar la caja.' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Falta la clave del movimiento. Recarga la página e intenta de nuevo.';
  end if;
  select id into v_id from public.cash_movements where idempotency_key = p_idempotency_key;
  if found then
    return v_id;
  end if;
  if p_kind not in ('in', 'out') then
    raise exception 'Tipo de movimiento no válido.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'El valor debe ser mayor que cero.';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Escribe el motivo del movimiento.';
  end if;
  select id into v_session from public.cash_sessions where status = 'open' for update;
  if v_session is null then
    raise exception 'No hay caja abierta.';
  end if;
  insert into public.cash_movements (session_id, kind, amount, reason, created_by, idempotency_key)
  values (v_session, p_kind, round(p_amount, 2), trim(p_reason), auth.uid(), p_idempotency_key)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.void_cash_movement(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_mov public.cash_movements;
begin
  if not private.is_manager() then
    raise exception 'Solo el Dueño o un Administrador anulan movimientos de caja.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Escribe el motivo de la anulación.';
  end if;
  select * into v_mov from public.cash_movements where id = p_id for update;
  if not found then
    raise exception 'Movimiento no encontrado.';
  end if;
  if v_mov.status <> 'active' then
    raise exception 'El movimiento ya está anulado.';
  end if;
  if (select status from public.cash_sessions where id = v_mov.session_id) <> 'open' then
    raise exception 'Ese turno ya se cerró.';
  end if;
  update public.cash_movements
    set status = 'voided', void_reason = trim(p_reason), voided_by = auth.uid(), voided_at = now()
    where id = p_id;
end;
$$;

create or replace function public.close_cash_session(p_session_id uuid, p_counted numeric, p_notes text default '')
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.cash_sessions;
  t record;
  v_expected numeric(12, 2);
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso para manejar la caja.' using errcode = '42501';
  end if;
  if p_counted is null or p_counted < 0 then
    raise exception 'Escribe el efectivo contado.';
  end if;
  select * into v_s from public.cash_sessions where id = p_session_id for update;
  if not found then
    raise exception 'Turno no encontrado.';
  end if;
  if v_s.status <> 'open' then
    raise exception 'Ese turno ya está cerrado.';
  end if;
  select * into t from private.session_totals(p_session_id);
  v_expected := v_s.opening_amount + t.cash_sales + t.cash_in - t.cash_out;
  update public.cash_sessions
    set status = 'closed', closed_by = auth.uid(), closed_at = now(),
        expected_cash = v_expected, counted_cash = round(p_counted, 2),
        difference = round(p_counted, 2) - v_expected, close_notes = coalesce(trim(p_notes), '')
    where id = p_session_id;
end;
$$;

-- Reporte de uno o varios turnos (un turno, o todos los de un día para el cierre del día).
create or replace function public.cash_report(p_session_id uuid default null, p_date date default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_result jsonb;
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso para ver la caja.' using errcode = '42501';
  end if;
  if p_session_id is not null then
    v_ids := array[p_session_id];
  else
    select coalesce(array_agg(id), '{}') into v_ids from public.cash_sessions where business_date = coalesce(p_date, public.today_bogota());
  end if;

  select jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', cs.id, 'business_date', cs.business_date, 'status', cs.status,
        'opened_by', op.full_name, 'opened_at', cs.opened_at, 'opening_amount', cs.opening_amount, 'notes', cs.notes,
        'closed_by', cl.full_name, 'closed_at', cs.closed_at,
        'cash_sales', t.cash_sales, 'digital_sales', t.digital_sales, 'cash_in', t.cash_in, 'cash_out', t.cash_out,
        'expected_cash', coalesce(cs.expected_cash, cs.opening_amount + t.cash_sales + t.cash_in - t.cash_out),
        'counted_cash', cs.counted_cash, 'difference', cs.difference, 'close_notes', cs.close_notes
      ) order by cs.opened_at)
      from public.cash_sessions cs
      join public.profiles op on op.id = cs.opened_by
      left join public.profiles cl on cl.id = cs.closed_by
      cross join lateral private.session_totals(cs.id) t
      where cs.id = any (v_ids)
    ), '[]'::jsonb),
    'by_method', coalesce((
      select jsonb_agg(jsonb_build_object('method', method_name, 'is_cash', is_cash, 'total', total, 'count', n) order by is_cash desc, method_name)
      from (
        select p.method_name, p.is_cash, sum(p.amount) as total, count(*) as n
        from public.payments p join public.sales s on s.id = p.sale_id
        where p.cash_session_id = any (v_ids) and p.status = 'active' and s.status = 'active'
        group by p.method_name, p.is_cash
      ) x
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Promociones
-- ---------------------------------------------------------------------------

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 3),
  kind text not null check (kind in ('percent', 'fixed', 'plan_price')),
  value numeric(12, 2) not null check (value > 0),
  plan_id uuid references public.plans (id),
  start_date date not null,
  end_date date not null,
  active boolean not null default true,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  constraint promotions_dates check (end_date >= start_date),
  constraint promotions_percent check (kind <> 'percent' or value <= 100),
  constraint promotions_plan_price check (kind <> 'plan_price' or plan_id is not null)
);

create trigger promotions_updated before update on public.promotions
  for each row execute function public.set_updated_at();
create trigger promotions_audit after insert or update or delete on public.promotions
  for each row execute function public.audit_trigger();

alter table public.promotions enable row level security;
create policy promotions_select on public.promotions for select to authenticated using (private.is_front_desk());
create policy promotions_insert on public.promotions for insert to authenticated with check (private.is_manager());
create policy promotions_update on public.promotions for update to authenticated using (private.is_manager()) with check (private.is_manager());
revoke delete, truncate on public.promotions from anon, authenticated;
grant select, insert, update on public.promotions to authenticated;

alter table public.sales
  add column promotion_id uuid references public.promotions (id),
  add column promotion_name text,
  add column promotion_discount numeric(12, 2) not null default 0 check (promotion_discount >= 0),
  add column authorization_id uuid,
  add constraint sales_promo_le_discount check (promotion_discount <= discount);

-- ---------------------------------------------------------------------------
-- Autorizaciones del Dueño
-- ---------------------------------------------------------------------------

-- PIN del Dueño con hash; nadie lo puede leer desde el navegador (esquema privado).
create table private.owner_pin (
  id integer primary key default 1 check (id = 1),
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table private.owner_pin enable row level security;
revoke all on private.owner_pin from public, anon, authenticated;

create table public.authorization_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('discount', 'void_sale', 'void_payment', 'freeze')),
  payload jsonb not null,
  summary text not null,
  reason text not null,
  method text not null check (method in ('pin', 'remote')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'used', 'cancelled')),
  requested_by uuid not null references public.profiles (id),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_note text not null default '',
  used_at timestamptz
);

create index authorization_requests_status on public.authorization_requests (status, requested_at desc);
create index authorization_requests_requester on public.authorization_requests (requested_by, requested_at desc);

create trigger authorization_requests_audit after insert or update or delete on public.authorization_requests
  for each row execute function public.audit_trigger();

alter table public.authorization_requests enable row level security;
-- Quien pide ve sus solicitudes; el Dueño y los Administradores las ven todas.
create policy authorization_requests_select on public.authorization_requests for select to authenticated
  using (requested_by = (select auth.uid()) or private.is_manager());
revoke insert, update, delete, truncate on public.authorization_requests from anon, authenticated;
grant select on public.authorization_requests to authenticated;

-- El Dueño recibe las solicitudes al instante en su celular.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.authorization_requests;
  end if;
end;
$$;

alter table public.sales add constraint sales_authorization_fk foreign key (authorization_id) references public.authorization_requests (id);

-- ---------------------------------------------------------------------------
-- Congelamientos
-- ---------------------------------------------------------------------------

create table public.membership_freezes (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  start_date date not null,
  days integer not null check (days between 1 and 365),
  end_date date not null,
  reason_type text not null check (reason_type in ('viaje', 'incapacidad')),
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  authorization_id uuid references public.authorization_requests (id),
  created_at timestamptz not null default now(),
  constraint membership_freezes_end check (end_date = start_date + days)
);

create index membership_freezes_member on public.membership_freezes (member_id, start_date);

create trigger membership_freezes_audit after insert or update or delete on public.membership_freezes
  for each row execute function public.audit_trigger();

alter table public.membership_freezes enable row level security;
create policy membership_freezes_select on public.membership_freezes for select to authenticated using (private.is_staff());
revoke insert, update, delete, truncate on public.membership_freezes from anon, authenticated;
grant select on public.membership_freezes to authenticated;

alter table public.memberships add column frozen_days integer not null default 0;

-- ---------------------------------------------------------------------------
-- Operaciones que piden autorización (lógica común)
-- ---------------------------------------------------------------------------

create or replace function private.do_void_sale(p_sale_id uuid, p_reason text, p_actor uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_sale public.sales;
  v_reason text := trim(coalesce(p_reason, ''));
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
end;
$$;

create or replace function private.do_void_payment(p_payment_id uuid, p_reason text, p_actor uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_pay public.payments;
  v_reason text := trim(coalesce(p_reason, ''));
begin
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
    set status = 'voided', void_reason = v_reason, voided_by = p_actor, voided_at = now()
    where id = p_payment_id;
end;
$$;

-- Congela: corre el vencimiento (y las membresías ya pagadas por adelantado) los días congelados.
create or replace function private.do_freeze(
  p_member_id uuid, p_start date, p_days integer, p_reason_type text, p_notes text, p_actor uuid, p_auth uuid
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := public.today_bogota();
  v_max integer;
  v_used integer;
  v_id uuid;
begin
  if p_reason_type not in ('viaje', 'incapacidad') then
    raise exception 'El motivo debe ser viaje o incapacidad.';
  end if;
  if p_days is null or p_days < 1 then
    raise exception 'Escribe cuántos días se congela.';
  end if;
  if p_start is null or p_start < v_today then
    raise exception 'El congelamiento no puede empezar en una fecha pasada.';
  end if;
  if p_start > v_today + 60 then
    raise exception 'El congelamiento debe empezar en los próximos 60 días.';
  end if;

  perform 1 from public.members where id = p_member_id for update;
  if not found then
    raise exception 'Socio no encontrado.';
  end if;

  if not exists (
    select 1 from public.memberships
    where member_id = p_member_id and status = 'active' and not is_day_pass
      and start_date <= p_start and p_start < due_date
  ) then
    raise exception 'El socio no tiene una membresía vigente en esa fecha.';
  end if;

  if exists (
    select 1 from public.membership_freezes
    where member_id = p_member_id and start_date < p_start + p_days and p_start < end_date
  ) then
    raise exception 'Ya tiene un congelamiento en esas fechas.';
  end if;

  select freeze_max_days_year into v_max from public.gym_settings where id = 1;
  select coalesce(sum(days), 0) into v_used from public.membership_freezes
    where member_id = p_member_id and extract(year from start_date) = extract(year from p_start);
  if v_used + p_days > v_max then
    raise exception 'Supera el máximo de % días congelados por año (ya lleva %).', v_max, v_used;
  end if;

  -- La membresía en curso conserva su inicio; las siguientes se corren completas.
  update public.memberships
    set start_date = case when start_date > p_start then start_date + p_days else start_date end,
        due_date = due_date + p_days,
        frozen_days = frozen_days + p_days
    where member_id = p_member_id and status = 'active' and not is_day_pass and due_date > p_start;

  insert into public.membership_freezes (member_id, start_date, days, end_date, reason_type, notes, created_by, authorization_id)
  values (p_member_id, p_start, p_days, p_start + p_days, p_reason_type, coalesce(trim(p_notes), ''), p_actor, p_auth)
  returning id into v_id;
  return v_id;
end;
$$;

-- Valida lo que se pide y arma el texto que ve el Dueño (lo arma el servidor, no el navegador).
create or replace function private.auth_summary(p_kind text, p_payload jsonb)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  v text;
  v_sale record;
  v_pay record;
  v_member record;
begin
  case p_kind
    when 'discount' then
      select first_names || ' ' || last_names as name into v_member from public.members where id = (p_payload ->> 'member_id')::uuid;
      if not found then raise exception 'Socio no encontrado.'; end if;
      if coalesce((p_payload ->> 'amount')::numeric, 0) <= 0 then raise exception 'Escribe el valor del descuento.'; end if;
      v := 'Descuento de ' || private.fmt_money((p_payload ->> 'amount')::numeric) || ' a ' || v_member.name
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
    else
      raise exception 'Tipo de autorización no válido.';
  end case;
  return v;
end;
$$;

-- Ejecuta una anulación o un congelamiento ya aprobado y lo marca como usado.
create or replace function private.execute_authorization(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare r public.authorization_requests;
begin
  select * into r from public.authorization_requests where id = p_id for update;
  if r.kind = 'void_sale' then
    perform private.do_void_sale((r.payload ->> 'sale_id')::uuid, r.reason, r.requested_by);
  elsif r.kind = 'void_payment' then
    perform private.do_void_payment((r.payload ->> 'payment_id')::uuid, r.reason, r.requested_by);
  elsif r.kind = 'freeze' then
    perform private.do_freeze((r.payload ->> 'member_id')::uuid, (r.payload ->> 'start_date')::date,
      (r.payload ->> 'days')::integer, r.payload ->> 'reason_type', r.reason, r.requested_by, r.id);
  else
    return; -- el descuento se usa al cobrar
  end if;
  update public.authorization_requests set status = 'used', used_at = now() where id = p_id;
end;
$$;

-- El Dueño configura su PIN (4 a 6 dígitos).
create or replace function public.set_owner_pin(p_pin text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if private.current_app_role() is distinct from 'owner' then
    raise exception 'Solo el Dueño configura el PIN.' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'El PIN debe tener de 4 a 6 números.';
  end if;
  insert into private.owner_pin (id, pin_hash) values (1, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (id) do update set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();
end;
$$;

create or replace function public.owner_pin_status()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'configured', exists (select 1 from private.owner_pin),
    'locked_until', (select locked_until from private.owner_pin where locked_until > now())
  ) where private.is_front_desk();
$$;

-- Solicitud remota: queda pendiente hasta que el Dueño la apruebe o la rechace.
create or replace function public.request_authorization(p_kind text, p_payload jsonb, p_reason text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Escribe el motivo de la solicitud.';
  end if;
  insert into public.authorization_requests (kind, payload, summary, reason, method, requested_by)
  values (p_kind, p_payload, private.auth_summary(p_kind, p_payload), trim(p_reason), 'remote', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- PIN en el mostrador. No lanza error con PIN equivocado para que el contador de intentos se guarde.
create or replace function public.authorize_with_pin(p_kind text, p_payload jsonb, p_reason text, p_pin text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_pin private.owner_pin;
  v_owner uuid;
  v_id uuid;
  v_left integer;
begin
  if not private.is_front_desk() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Escribe el motivo de la solicitud.';
  end if;
  select * into v_pin from private.owner_pin where id = 1 for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'El Dueño todavía no ha configurado su PIN. Usa la solicitud remota.');
  end if;
  if v_pin.locked_until is not null and v_pin.locked_until > now() then
    return jsonb_build_object('ok', false, 'error',
      'PIN bloqueado por intentos fallidos hasta las ' || to_char(v_pin.locked_until at time zone 'America/Bogota', 'HH12:MI am') || '.');
  end if;
  if p_pin is null or extensions.crypt(p_pin, v_pin.pin_hash) <> v_pin.pin_hash then
    if v_pin.failed_attempts + 1 >= 5 then
      update private.owner_pin set failed_attempts = 0, locked_until = now() + interval '15 minutes' where id = 1;
      return jsonb_build_object('ok', false, 'error', 'PIN incorrecto. Se bloqueó por 15 minutos.');
    end if;
    update private.owner_pin set failed_attempts = failed_attempts + 1, locked_until = null where id = 1;
    v_left := 5 - (v_pin.failed_attempts + 1);
    return jsonb_build_object('ok', false, 'error', 'PIN incorrecto. Quedan ' || v_left || ' intentos.');
  end if;

  update private.owner_pin set failed_attempts = 0, locked_until = null where id = 1;
  select id into v_owner from public.profiles where role = 'owner';
  insert into public.authorization_requests (kind, payload, summary, reason, method, status, requested_by, decided_by, decided_at)
  values (p_kind, p_payload, private.auth_summary(p_kind, p_payload), trim(p_reason), 'pin', 'approved', auth.uid(), v_owner, now())
  returning id into v_id;
  perform private.execute_authorization(v_id);
  return jsonb_build_object('ok', true, 'request_id', v_id,
    'status', (select status from public.authorization_requests where id = v_id));
end;
$$;

-- El Dueño (o un Administrador) aprueba o rechaza. Si aprueba una anulación o un congelamiento, se ejecuta ya.
create or replace function public.decide_authorization(p_id uuid, p_approve boolean, p_note text default '')
returns void language plpgsql security definer set search_path = ''
as $$
declare r public.authorization_requests;
begin
  if not private.is_manager() then
    raise exception 'Solo el Dueño o un Administrador autorizan.' using errcode = '42501';
  end if;
  select * into r from public.authorization_requests where id = p_id for update;
  if not found then
    raise exception 'Solicitud no encontrada.';
  end if;
  if r.status <> 'pending' then
    raise exception 'Esta solicitud ya fue atendida.';
  end if;
  update public.authorization_requests
    set status = case when p_approve then 'approved' else 'rejected' end,
        decided_by = auth.uid(), decided_at = now(), decision_note = coalesce(trim(p_note), '')
    where id = p_id;
  if p_approve then
    perform private.execute_authorization(p_id);
  end if;
end;
$$;

create or replace function public.cancel_authorization(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.authorization_requests set status = 'cancelled'
    where id = p_id and requested_by = auth.uid() and status = 'pending';
  if not found then
    raise exception 'No se puede cancelar esta solicitud.';
  end if;
end;
$$;

-- Anulaciones y congelamientos directos (Dueño y Administrador). Recepción usa las solicitudes.
drop function public.void_sale(uuid, text);
drop function public.void_payment(uuid, text);

create function public.void_sale(p_sale_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_manager() then
    raise exception 'Anular un cobro necesita autorización del Dueño.' using errcode = '42501';
  end if;
  perform private.do_void_sale(p_sale_id, p_reason, auth.uid());
end;
$$;

create function public.void_payment(p_payment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_manager() then
    raise exception 'Anular un pago necesita autorización del Dueño.' using errcode = '42501';
  end if;
  perform private.do_void_payment(p_payment_id, p_reason, auth.uid());
end;
$$;

create or replace function public.freeze_membership(p_member_id uuid, p_start date, p_days integer, p_reason_type text, p_notes text)
returns uuid language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_manager() then
    raise exception 'Congelar necesita autorización del Dueño.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_notes, ''))) < 5 then
    raise exception 'Escribe el motivo del congelamiento.';
  end if;
  return private.do_freeze(p_member_id, p_start, p_days, p_reason_type, p_notes, auth.uid(), null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Cobrar y abonar: ahora con caja abierta, promoción y descuento autorizado
-- ---------------------------------------------------------------------------

drop function public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text);

-- p_discount es el descuento manual (aparte de la promoción).
create function public.create_sale(
  p_member_id uuid,
  p_items jsonb,
  p_discount numeric,
  p_payments jsonb,
  p_idempotency_key uuid,
  p_notes text default '',
  p_promotion_id uuid default null,
  p_auth_request_id uuid default null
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
  v_session uuid;
  v_sale_id uuid;
  v_item jsonb;
  v_pay jsonb;
  v_plan public.plans;
  v_method public.payment_methods;
  v_promo public.promotions;
  v_auth public.authorization_requests;
  v_qty integer;
  v_item_id uuid;
  v_anchor date;
  v_amount numeric(12, 2);
  v_line numeric(12, 2);
  v_subtotal numeric(12, 2) := 0;
  v_promo_discount numeric(12, 2) := 0;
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

  perform 1 from public.members where id = p_member_id for update;
  if not found then
    raise exception 'Socio no encontrado.';
  end if;

  select id into v_existing from public.sales where idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  v_session := private.open_session_id();

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Escoge al menos un plan.';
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
    v_line := v_plan.price * v_qty;
    v_subtotal := v_subtotal + v_line;
    if v_promo.id is not null and (v_promo.plan_id is null or v_promo.plan_id = v_plan.id) then
      v_promo_discount := v_promo_discount + case v_promo.kind
        when 'percent' then round(v_line * v_promo.value / 100)
        when 'plan_price' then greatest(v_line - v_promo.value * v_qty, 0)
        else 0 end;
    end if;
  end loop;

  if v_promo.id is not null then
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
    v_promo_discount := least(v_promo_discount, v_subtotal);
  end if;

  -- Descuento manual: Dueño y Administrador directo; Recepción con una autorización aprobada.
  if v_discount > 0 and v_role not in ('owner', 'admin') then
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
    v_promo.id, v_promo.name, v_promo_discount, case when v_auth.id is not null then v_auth.id end
  )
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
      insert into public.payments (sale_id, payment_method_id, method_name, is_cash, amount, paid_date, received_by, cash_session_id)
      values (v_sale_id, v_method.id, v_method.name, v_method.is_cash, v_amount, v_today, v_uid, v_session);
      v_paid := v_paid + v_amount;
    end loop;
  end if;

  if v_paid > v_total then
    raise exception 'Los pagos (%) superan el total de la venta (%).', private.fmt_money(v_paid), private.fmt_money(v_total);
  end if;

  return v_sale_id;
end;
$$;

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
  v_session uuid;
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

  v_session := private.open_session_id();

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
    raise exception 'El abono supera el saldo pendiente (%).', private.fmt_money(v_sale.total - v_paid);
  end if;

  insert into public.payments (sale_id, payment_method_id, method_name, is_cash, amount, paid_date, received_by, idempotency_key, cash_session_id)
  values (p_sale_id, v_method.id, v_method.name, v_method.is_cash, v_amount, v_today, v_uid, p_idempotency_key, v_session)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Vistas
-- ---------------------------------------------------------------------------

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

create or replace view public.sale_overview with (security_invoker = true) as
select
  s.id, s.receipt_no, s.member_id, s.sold_by, s.sale_date, s.created_at, s.subtotal, s.discount, s.total,
  s.notes, s.status, s.void_reason, s.voided_by, s.voided_at,
  coalesce(p.paid, 0)::numeric(12, 2) as paid,
  case when s.status = 'active' then (s.total - coalesce(p.paid, 0)) else 0 end::numeric(12, 2) as balance,
  s.promotion_name, s.promotion_discount
from public.sales s
left join lateral (
  select sum(x.amount) as paid from public.payments x where x.sale_id = s.id and x.status = 'active'
) p on true;

-- ---------------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------------

-- Las funciones de private no están expuestas por la API; anon no tiene uso del esquema.

do $$
declare f text;
begin
  foreach f in array array[
    'public.open_cash_session(numeric, text)',
    'public.add_cash_movement(text, numeric, text, uuid)',
    'public.void_cash_movement(uuid, text)',
    'public.close_cash_session(uuid, numeric, text)',
    'public.cash_report(uuid, date)',
    'public.set_owner_pin(text)',
    'public.owner_pin_status()',
    'public.request_authorization(text, jsonb, text)',
    'public.authorize_with_pin(text, jsonb, text, text)',
    'public.decide_authorization(uuid, boolean, text)',
    'public.cancel_authorization(uuid)',
    'public.void_sale(uuid, text)',
    'public.void_payment(uuid, text)',
    'public.freeze_membership(uuid, date, integer, text, text)',
    'public.create_sale(uuid, jsonb, numeric, jsonb, uuid, text, uuid, uuid)',
    'public.add_payment(uuid, uuid, numeric, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
