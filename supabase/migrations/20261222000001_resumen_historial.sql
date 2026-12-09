-- Resumen del día (Inicio) e Historial. Jefe y administradores ven valores; el resto,
-- solo cantidades (y en el historial solo lo que hicieron ellos).

create or replace function public.day_summary(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_manager boolean := private.is_manager();
  v_items jsonb;
  v_res jsonb;
begin
  if not private.is_staff() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', g.item_type, 'label', g.description, 'qty', g.qty,
      'amount', case when v_manager then g.amount end, 'people', g.people
    ) order by g.item_type, g.qty desc, g.description), '[]'::jsonb)
  into v_items
  from (
    select i.item_type, i.description, sum(i.quantity)::integer as qty, sum(i.line_total) as amount,
      jsonb_agg(jsonb_build_object(
        'name', coalesce(mb.first_names || ' ' || mb.last_names, 'Venta sin usuario'),
        'at', s.created_at, 'sale_id', s.id, 'qty', i.quantity,
        'by', (select p.full_name from public.profiles p where p.id = s.sold_by)
      ) order by s.created_at) as people
    from public.sale_items i
    join public.sales s on s.id = i.sale_id
    left join public.members mb on mb.id = s.member_id
    where s.sale_date = p_date and s.status = 'active'
    group by i.item_type, i.description
  ) g;

  select jsonb_build_object(
    'date', p_date,
    'items', v_items,
    'sales', (select count(*) from public.sales where sale_date = p_date and status = 'active'),
    'people', (select count(distinct member_id) from public.sales where sale_date = p_date and status = 'active' and member_id is not null),
    'voided', (select count(*) from public.sales where status = 'voided' and (voided_at at time zone 'America/Bogota')::date = p_date),
    'entries', (select count(*) from public.attendance where check_date = p_date and status = 'active'),
    'guests', (select count(*) from public.guest_passes where pass_date = p_date and status = 'active'),
    'total', case when v_manager then (select coalesce(sum(total), 0) from public.sales where sale_date = p_date and status = 'active') end,
    'cash', case when v_manager then (select coalesce(sum(amount), 0) from public.payments where paid_date = p_date and status = 'active' and is_cash) end,
    'digital', case when v_manager then (select coalesce(sum(amount), 0) from public.payments where paid_date = p_date and status = 'active' and not is_cash) end
  ) into v_res;
  return v_res;
end
$$;

create or replace function public.activity_history(p_from date, p_to date)
returns table (at timestamptz, kind text, title text, detail text, member text, amount numeric, actor text, ref_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_manager boolean := private.is_manager();
  v_uid uuid := auth.uid();
begin
  if not private.is_staff() then
    raise exception 'No tienes permiso.' using errcode = '42501';
  end if;
  if p_to < p_from then raise exception 'La fecha final es antes de la inicial.'; end if;
  if p_to - p_from > 92 then raise exception 'Escoge un rango de máximo 3 meses.'; end if;

  return query
  with ev as (
    -- Cobros y ventas
    -- Los cobros cargados después con su fecha real salen en esa fecha (a mediodía).
    select case when (s.created_at at time zone 'America/Bogota')::date = s.sale_date then s.created_at
             else (s.sale_date + time '12:00') at time zone 'America/Bogota' end as at,
      case when s.member_id is null then 'producto' else 'cobro' end as kind,
      coalesce((select string_agg(i.description || case when i.quantity > 1 then ' × ' || i.quantity else '' end, ', ' order by i.created_at) from public.sale_items i where i.sale_id = s.id), 'Venta') as title,
      'Comprobante #' || s.receipt_no
        || coalesce(' · ' || (select string_agg(distinct p.method_name, ', ') from public.payments p where p.sale_id = s.id and p.created_at <= s.created_at + interval '2 minutes'), '')
        || case when s.status = 'voided' then ' · ANULADA' else '' end as detail,
      (select mb.first_names || ' ' || mb.last_names from public.members mb where mb.id = s.member_id) as member,
      s.total as amount, s.sold_by as actor_id, s.id as ref_id
    from public.sales s
    union all
    select s.voided_at, 'anulacion', 'Anulación del comprobante #' || s.receipt_no, coalesce(s.void_reason, ''),
      (select mb.first_names || ' ' || mb.last_names from public.members mb where mb.id = s.member_id), s.total, s.voided_by, s.id
    from public.sales s where s.status = 'voided' and s.voided_at is not null
    union all
    select p.created_at, 'abono', 'Abono al comprobante #' || s.receipt_no, p.method_name,
      (select mb.first_names || ' ' || mb.last_names from public.members mb where mb.id = s.member_id), p.amount, p.received_by, s.id
    from public.payments p join public.sales s on s.id = p.sale_id
    where p.status = 'active' and p.created_at > s.created_at + interval '2 minutes'
    union all
    select e.created_at, 'gasto', 'Gasto: ' || e.category, e.description || case when e.status = 'voided' then ' · ANULADO' else '' end,
      null, e.amount, e.created_by, null::uuid
    from public.expenses e
    union all
    select c.opened_at, 'caja', 'Apertura de caja', 'Base', null, c.opening_amount, c.opened_by, null::uuid from public.cash_sessions c
    union all
    select c.closed_at, 'caja', 'Cierre de caja', 'Contado · diferencia ' || coalesce(c.difference::text, '0'), null, c.counted_cash, c.closed_by, null::uuid
    from public.cash_sessions c where c.closed_at is not null
    union all
    select m.created_at, 'caja', case when m.kind = 'in' then 'Entrada de caja' else 'Salida de caja' end,
      m.reason || case when m.status = 'voided' then ' · ANULADA' else '' end, null, m.amount, m.created_by, null::uuid
    from public.cash_movements m
    union all
    select g.created_at, 'amigo', 'Amigo gratis: ' || g.guest_name, case when g.status = 'voided' then 'ANULADO' else coalesce(g.guest_phone, '') end,
      (select mb.first_names || ' ' || mb.last_names from public.members mb where mb.id = g.member_id), null, g.recorded_by, null::uuid
    from public.guest_passes g
    union all
    select t.clock_in, 'turno', 'Entrada de turno', '', null, null, t.trainer_id, null::uuid from public.trainer_shifts t where t.status = 'active'
    union all
    select t.clock_out, 'turno', 'Salida de turno', '', null, null, t.trainer_id, null::uuid from public.trainer_shifts t where t.status = 'active' and t.clock_out is not null
  )
  select ev.at, ev.kind, ev.title, ev.detail, ev.member,
    case when v_manager then ev.amount end,
    (select p.full_name from public.profiles p where p.id = ev.actor_id),
    ev.ref_id
  from ev
  where (ev.at at time zone 'America/Bogota')::date between p_from and p_to
    and (v_manager or ev.actor_id = v_uid)
  order by ev.at desc
  limit 3000;
end
$$;

revoke execute on function public.day_summary(date) from public, anon;
revoke execute on function public.activity_history(date, date) from public, anon;
grant execute on function public.day_summary(date) to authenticated;
grant execute on function public.activity_history(date, date) to authenticated;
