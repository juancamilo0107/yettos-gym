-- Permisos explícitos para usuarios con sesión iniciada (las políticas RLS deciden qué filas ven).
-- No dependen de la opción "Grant API access to new tables automatically" del panel.
grant usage on schema public to authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
-- Nadie borra filas desde la API: todo se anula o se desactiva.
revoke delete, truncate on all tables in schema public from anon, authenticated;
