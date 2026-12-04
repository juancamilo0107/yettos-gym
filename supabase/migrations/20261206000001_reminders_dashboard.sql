-- Fase 4: recordatorios de WhatsApp (solo "preparado", nunca "enviado") y cifras del tablero.

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  due_date date not null,
  days_before integer not null,
  message text not null,
  status text not null default 'prepared' check (status = 'prepared'),
  prepared_by uuid references public.profiles (id),
  prepared_at timestamptz not null default now()
);

create index reminders_member_due on public.reminders (member_id, due_date);

-- Quién y cuándo lo pone la base de datos.
create or replace function public.set_prepared_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.prepared_by := auth.uid();
  new.prepared_at := now();
  new.status := 'prepared';
  return new;
end;
$$;

revoke execute on function public.set_prepared_by() from public, anon, authenticated;

create trigger reminders_prepared_by
  before insert on public.reminders
  for each row execute function public.set_prepared_by();

alter table public.reminders enable row level security;

create policy reminders_select on public.reminders
  for select to authenticated using (private.is_front_desk());

create policy reminders_insert on public.reminders
  for insert to authenticated with check (private.is_front_desk());

revoke update, delete, truncate on public.reminders from anon, authenticated;
grant select, insert on public.reminders to authenticated;

-- Cifras del tablero. Las de dinero solo para Dueño, Administrador y Recepción.
create or replace function public.dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := private.current_app_role();
  v_today date := public.today_bogota();
  v_first date := date_trunc('month', v_today)::date;
  v_settings public.gym_settings;
  v_max integer;
  v_result jsonb;
begin
  if v_role is null then
    raise exception 'No autorizado.' using errcode = '42501';
  end if;
  select * into v_settings from public.gym_settings where id = 1;
  select coalesce(max(d), 0) into v_max from unnest(v_settings.reminder_days) d;

  select jsonb_build_object(
    'today', v_today,
    'active_members', count(*) filter (where status = 'active'),
    'due_today', count(*) filter (where due_date = v_today),
    'due_soon', count(*) filter (where due_date > v_today and due_date <= v_today + v_max),
    'due_soon_days', v_max,
    'expired', count(*) filter (where status = 'expired'),
    'active_goal', v_settings.active_members_goal
  ) into v_result
  from public.member_summary;

  if v_role in ('owner', 'admin', 'reception') then
    v_result := v_result || jsonb_build_object(
      -- Ingresos del mes: pagos recibidos este mes de ventas no anuladas.
      'income_month', (
        select coalesce(sum(p.amount), 0)
        from public.payments p
        join public.sales s on s.id = p.sale_id
        where p.status = 'active' and s.status = 'active'
          and p.paid_date between v_first and v_today
      ),
      'sales_month', (
        select coalesce(sum(s.total), 0) from public.sales s
        where s.status = 'active' and s.sale_date between v_first and v_today
      ),
      'pending_balance', (select coalesce(sum(balance), 0) from public.member_balances),
      'members_with_balance', (select count(*) from public.member_balances),
      'income_goal', v_settings.monthly_income_goal
    );
  end if;
  return v_result;
end;
$$;

revoke execute on function public.dashboard_stats() from public, anon;
grant execute on function public.dashboard_stats() to authenticated;
