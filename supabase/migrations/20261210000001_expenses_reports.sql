-- Fase 8: gastos, contabilidad, reportes e históricos. Solo Dueño y Administrador.

-- ---------------------------------------------------------------------------
-- Gastos
-- ---------------------------------------------------------------------------

create or replace function public.add_expense(p_date date, p_category text, p_description text, p_amount numeric, p_idempotency_key uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.is_manager() then
    raise exception 'Solo el Dueño o un Administrador registran gastos.' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Falta la clave. Recarga la página e intenta de nuevo.';
  end if;
  select id into v_id from public.expenses where idempotency_key = p_idempotency_key;
  if found then return v_id; end if;
  if p_category not in ('arriendo', 'servicios', 'entrenadores', 'inventario', 'otros') then
    raise exception 'Categoría no válida.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'El valor debe ser mayor que cero.';
  end if;
  if length(trim(coalesce(p_description, ''))) < 3 then
    raise exception 'Escribe la descripción del gasto.';
  end if;
  if p_date is null or p_date > public.today_bogota() then
    raise exception 'La fecha del gasto no puede ser futura.';
  end if;
  insert into public.expenses (expense_date, category, description, amount, created_by, idempotency_key)
  values (p_date, p_category, trim(p_description), round(p_amount, 2), auth.uid(), p_idempotency_key)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.void_expense(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v public.expenses;
begin
  if not private.is_manager() then
    raise exception 'Solo el Dueño o un Administrador anulan gastos.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Escribe el motivo de la anulación.';
  end if;
  select * into v from public.expenses where id = p_id for update;
  if not found then raise exception 'Gasto no encontrado.'; end if;
  if v.status <> 'active' then raise exception 'El gasto ya está anulado.'; end if;
  if exists (select 1 from public.trainer_payrolls where expense_id = p_id) then
    raise exception 'Este gasto es una liquidación de entrenador: no se anula desde aquí.';
  end if;
  update public.expenses set status = 'voided', void_reason = trim(p_reason), voided_by = auth.uid(), voided_at = now()
    where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Contabilidad de un rango: ingresos − costo de lo vendido − gastos
-- Ingresos = pagos recibidos (no anulados) de ventas no anuladas, por fecha de pago.
-- Costo de lo vendido = costo copiado en cada producto vendido (ventas no anuladas), por fecha de venta.
-- ---------------------------------------------------------------------------

create or replace function private.accounting(p_start date, p_end date)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with income as (
    select coalesce(sum(p.amount), 0) as v from public.payments p join public.sales s on s.id = p.sale_id
    where p.status = 'active' and s.status = 'active' and p.paid_date between p_start and p_end
  ), cogs as (
    select coalesce(sum(i.unit_cost * i.quantity), 0) as v from public.sale_items i join public.sales s on s.id = i.sale_id
    where s.status = 'active' and i.item_type = 'product' and s.sale_date between p_start and p_end
  ), exp as (
    select coalesce(sum(amount), 0) as v from public.expenses where status = 'active' and expense_date between p_start and p_end
  )
  select jsonb_build_object(
    'start', p_start, 'end', p_end,
    'income', (select v from income),
    'cogs', (select v from cogs),
    'expenses', (select v from exp),
    'net', (select v from income) - (select v from cogs) - (select v from exp),
    'income_by_method', coalesce((
      select jsonb_agg(jsonb_build_object('name', method_name, 'total', t) order by t desc)
      from (select p.method_name, sum(p.amount) t from public.payments p join public.sales s on s.id = p.sale_id
            where p.status = 'active' and s.status = 'active' and p.paid_date between p_start and p_end group by p.method_name) x
    ), '[]'::jsonb),
    'income_by_type', coalesce((
      -- Reparte cada pago entre los ítems de su venta en proporción al valor de cada ítem.
      select jsonb_agg(jsonb_build_object('type', item_type, 'total', round(t)) order by t desc)
      from (
        select i.item_type, sum(p.amount * i.line_total / nullif(s.subtotal, 0)) t
        from public.payments p join public.sales s on s.id = p.sale_id join public.sale_items i on i.sale_id = s.id
        where p.status = 'active' and s.status = 'active' and p.paid_date between p_start and p_end
        group by i.item_type
      ) x
    ), '[]'::jsonb),
    'expenses_by_category', coalesce((
      select jsonb_agg(jsonb_build_object('category', category, 'total', t) order by t desc)
      from (select category, sum(amount) t from public.expenses where status = 'active' and expense_date between p_start and p_end group by category) x
    ), '[]'::jsonb)
  );
$$;

create or replace function public.accounting_summary(p_start date, p_end date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_manager() then
    raise exception 'No tienes permiso para ver la contabilidad.' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start then
    raise exception 'El rango de fechas no es válido.';
  end if;
  return private.accounting(p_start, p_end);
end;
$$;

-- Históricos por mes: dinero, socios activos al cierre de cada mes, nuevos socios y asistencia.
create or replace function public.monthly_history(p_months integer default 12)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := public.today_bogota();
  v_rows jsonb := '[]'::jsonb;
  v_start date;
  v_end date;
  v_ref date;
  v_acc jsonb;
  i integer;
begin
  if not private.is_manager() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  for i in reverse least(greatest(coalesce(p_months, 12), 1), 36) - 1 .. 0 loop
    v_start := (date_trunc('month', v_today) - make_interval(months => i))::date;
    v_end := (v_start + interval '1 month' - interval '1 day')::date;
    v_ref := least(v_end, v_today);
    v_acc := private.accounting(v_start, v_end);
    v_rows := v_rows || jsonb_build_object(
      'month', to_char(v_start, 'YYYY-MM'),
      'income', v_acc -> 'income', 'cogs', v_acc -> 'cogs', 'expenses', v_acc -> 'expenses', 'net', v_acc -> 'net',
      'active_members', (select count(distinct member_id) from public.memberships
                         where status = 'active' and not is_day_pass and start_date <= v_ref and v_ref < due_date),
      'new_members', (select count(*) from public.members where (created_at at time zone 'America/Bogota')::date between v_start and v_end),
      'attendance', (select count(*) from public.attendance where status = 'active' and check_date between v_start and v_end),
      'sales', (select count(*) from public.sales where status = 'active' and sale_date between v_start and v_end)
    );
  end loop;
  return jsonb_build_object(
    'months', v_rows,
    'goals', (select jsonb_build_object('active_members', active_members_goal, 'monthly_income', monthly_income_goal) from public.gym_settings where id = 1)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Datos de los reportes por rango (para exportar a Excel)
-- ---------------------------------------------------------------------------

create or replace function public.report_data(p_start date, p_end date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_manager() then
    raise exception 'No tienes permiso para ver los reportes.' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start then
    raise exception 'El rango de fechas no es válido.';
  end if;
  if p_end - p_start > 400 then
    raise exception 'El rango máximo es de 400 días.';
  end if;
  return jsonb_build_object(
    'accounting', private.accounting(p_start, p_end),

    'members', coalesce((select jsonb_agg(x order by x.registrado) from (
      select m.first_names as nombres, m.last_names as apellidos, m.doc_type || ' ' || m.doc_number as documento, m.phone as telefono,
             m.birth_date as nacimiento, (m.created_at at time zone 'America/Bogota')::date as registrado,
             ms.current_plan as plan_actual, ms.due_date as vence,
             case ms.status when 'active' then 'Activo' when 'expired' then 'Vencido' when 'day_pass' then 'Rutina del día' else 'Sin membresía' end as estado
      from public.members m join public.member_summary ms on ms.id = m.id
    ) x), '[]'::jsonb),

    'sales', coalesce((select jsonb_agg(x order by x.comprobante) from (
      select s.receipt_no as comprobante, s.sale_date as fecha,
             coalesce(m.first_names || ' ' || m.last_names, 'Venta sin socio') as socio,
             (select string_agg(i.description || case when i.quantity > 1 then ' x' || i.quantity else '' end, ', ') from public.sale_items i where i.sale_id = s.id) as detalle,
             s.subtotal, s.discount as descuento, coalesce(s.promotion_name, '') as promocion, s.total,
             coalesce((select sum(p.amount) from public.payments p where p.sale_id = s.id and p.status = 'active'), 0) as pagado,
             case when s.status = 'active' then s.total - coalesce((select sum(p.amount) from public.payments p where p.sale_id = s.id and p.status = 'active'), 0) else 0 end as saldo,
             pr.full_name as atendio,
             case when s.status = 'voided' then 'Anulada: ' || s.void_reason else 'Activa' end as estado
      from public.sales s left join public.members m on m.id = s.member_id join public.profiles pr on pr.id = s.sold_by
      where s.sale_date between p_start and p_end
    ) x), '[]'::jsonb),

    'payments', coalesce((select jsonb_agg(x order by x.fecha, x.comprobante) from (
      select p.paid_date as fecha, s.receipt_no as comprobante, coalesce(m.first_names || ' ' || m.last_names, 'Venta sin socio') as socio,
             p.method_name as metodo, p.amount as valor, pr.full_name as recibio,
             case when p.status = 'voided' or s.status = 'voided' then 'Anulado' else 'Activo' end as estado
      from public.payments p join public.sales s on s.id = p.sale_id left join public.members m on m.id = s.member_id
      join public.profiles pr on pr.id = p.received_by
      where p.paid_date between p_start and p_end
    ) x), '[]'::jsonb),

    'cash', coalesce((select jsonb_agg(x order by x.apertura) from (
      select cs.business_date as fecha, op.full_name as abrio, cs.opened_at as apertura, cs.opening_amount as base,
             t.cash_sales as efectivo, t.digital_sales as digital, t.cash_in as entradas, t.cash_out as salidas,
             coalesce(cs.expected_cash, cs.opening_amount + t.cash_sales + t.cash_in - t.cash_out) as esperado,
             cs.counted_cash as contado, cs.difference as diferencia, cl.full_name as cerro, cs.closed_at as cierre,
             case cs.status when 'open' then 'Abierta' else 'Cerrada' end as estado, cs.close_notes as notas
      from public.cash_sessions cs join public.profiles op on op.id = cs.opened_by left join public.profiles cl on cl.id = cs.closed_by
      cross join lateral private.session_totals(cs.id) t
      where cs.business_date between p_start and p_end
    ) x), '[]'::jsonb),

    'inventory', coalesce((select jsonb_agg(x order by x.fecha) from (
      select im.created_at as fecha, pd.name as producto,
             case im.kind when 'purchase' then 'Compra' when 'sale' then 'Venta' when 'waste' then 'Merma'
                          when 'adjustment' then 'Ajuste' else 'Venta anulada' end as tipo,
             im.quantity as cantidad, im.stock_after as stock, im.unit_cost as costo_unitario, im.reason as motivo, pr.full_name as usuario
      from public.inventory_movements im join public.products pd on pd.id = im.product_id join public.profiles pr on pr.id = im.created_by
      where (im.created_at at time zone 'America/Bogota')::date between p_start and p_end
    ) x), '[]'::jsonb),

    'stock', coalesce((select jsonb_agg(x order by x.producto) from (
      select name as producto, stock, cost_price as precio_compra, sale_price as precio_venta, stock * cost_price as valor_inventario,
             case when active then 'Activo' else 'Inactivo' end as estado
      from public.products where not is_service
    ) x), '[]'::jsonb),

    'shifts', coalesce((select jsonb_agg(x order by x.entrada) from (
      select pr.full_name as entrenador, o.shift_date as fecha, o.clock_in as entrada, o.clock_out as salida, o.hours as horas,
             private.rate_on(o.trainer_id, o.shift_date) as tarifa,
             round(o.hours * private.rate_on(o.trainer_id, o.shift_date)) as valor,
             case when o.status = 'voided' then 'Anulado' when o.payroll_id is not null then 'Liquidado'
                  when o.needs_review then 'Por revisar' when o.clock_out is null then 'Abierto' else 'Pendiente' end as estado,
             coalesce(o.void_reason, o.correction_reason, '') as nota
      from public.shift_overview o join public.profiles pr on pr.id = o.trainer_id
      where o.shift_date between p_start and p_end
    ) x), '[]'::jsonb),

    'attendance', coalesce((select jsonb_agg(x order by x.hora) from (
      select a.check_date as fecha, a.checked_in_at as hora, m.first_names || ' ' || m.last_names as socio,
             m.doc_type || ' ' || m.doc_number as documento,
             case a.member_status when 'active' then 'Al día' when 'expired' then 'Vencida' when 'day_pass' then 'Rutina del día' else 'Sin membresía' end as estado
      from public.attendance a join public.members m on m.id = a.member_id
      where a.status = 'active' and a.check_date between p_start and p_end
    ) x), '[]'::jsonb),

    'expenses', coalesce((select jsonb_agg(x order by x.fecha) from (
      select e.expense_date as fecha, e.category as categoria, e.description as descripcion, e.amount as valor,
             pr.full_name as registro, case when e.status = 'voided' then 'Anulado: ' || e.void_reason else 'Activo' end as estado
      from public.expenses e join public.profiles pr on pr.id = e.created_by
      where e.expense_date between p_start and p_end
    ) x), '[]'::jsonb)
  );
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.add_expense(date, text, text, numeric, uuid)',
    'public.void_expense(uuid, text)',
    'public.accounting_summary(date, date)',
    'public.monthly_history(integer)',
    'public.report_data(date, date)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
