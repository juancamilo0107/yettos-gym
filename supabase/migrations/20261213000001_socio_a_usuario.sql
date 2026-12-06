-- El gimnasio llama "usuarios" a quienes pagan mensualidad. Se ajustan los mensajes y
-- encabezados de las funciones (solo texto en español; no cambia ninguna tabla).
do $$
declare
  r record;
  def text;
  nuevo text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prokind = 'f'
      and p.prosrc ~ '\m[Ss]ocios?\M'
  loop
    def := pg_get_functiondef(r.oid);
    nuevo := regexp_replace(def, '\mSocio(s?)\M', 'Usuario\1', 'g');
    nuevo := regexp_replace(nuevo, '\msocio(s?)\M', 'usuario\1', 'g');
    execute nuevo;
  end loop;
end
$$;
