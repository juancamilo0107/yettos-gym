-- Los entrenadores también pueden abrir y cerrar la caja (y registrar entradas o salidas).
create or replace function private.can_handle_cash()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() in ('owner', 'admin', 'reception', 'trainer'), false);
$$;

revoke execute on function private.can_handle_cash() from public, anon;
grant execute on function private.can_handle_cash() to authenticated;

do $$
declare
  f text;
  def text;
begin
  foreach f in array array['open_cash_session', 'close_cash_session', 'add_cash_movement', 'cash_report'] loop
    select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = f;
    if def is null then
      raise exception 'No existe la función %', f;
    end if;
    execute replace(def, 'private.is_front_desk()', 'private.can_handle_cash()');
  end loop;
end
$$;

drop policy cash_sessions_select on public.cash_sessions;
create policy cash_sessions_select on public.cash_sessions for select to authenticated using (private.can_handle_cash());
drop policy cash_movements_select on public.cash_movements;
create policy cash_movements_select on public.cash_movements for select to authenticated using (private.can_handle_cash());
