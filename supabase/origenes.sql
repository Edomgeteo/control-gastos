-- Páginas web que pueden usar la API de datos. Se ejecuta en Supabase > SQL Editor, después de esquema.sql.
-- Funciona con o sin limites.sql, en cualquier orden.
--
-- Supabase responde a cualquier origen y eso no se cambia desde aquí; lo que se hace es rechazar
-- la petición antes de tocar los datos. No cubre el inicio de sesión, que no pasa por esta API.
--
-- AGREGAR un origen (protocolo, dominio y puerto, sin barra final ni carpeta):
--   insert into private.origenes values ('https://mi-dominio.com');
-- DESACTIVAR (sin ningún origen en la lista, se aceptan todos):
--   delete from private.origenes;

begin;
create schema if not exists private;

create table if not exists private.origenes (
  origen text primary key check (origen ~ '^https?://[a-z0-9.-]+(:[0-9]+)?$')
);
insert into private.origenes values
  ('https://edomgeteo.github.io'), -- página publicada
  ('http://localhost:3000'),       -- node server.js en el laptop
  ('http://127.0.0.1:3000')
on conflict do nothing;
alter table private.origenes enable row level security;
revoke all on private.origenes from public, anon, authenticated;

-- Se ejecuta antes de cada petición a la API de datos.
create or replace function private.comprobar_origen()
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  pagina text := nullif(current_setting('request.headers', true), '')::json->>'origin';
begin
  -- Los navegadores siempre envían el origen al llamar a otro dominio. Si falta, no es una página
  -- web: la sesión y las políticas RLS siguen decidiendo.
  if pagina is not null and exists (select from private.origenes)
    and not exists (select from private.origenes where origen = lower(pagina)) then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', 'origen_no_permitido',
        'message', 'Esta dirección no tiene permiso para usar la aplicación. Ábrela desde su página oficial.')::text,
      detail = json_build_object('status', 403, 'headers', json_build_object())::text;
  end if;

  -- Solo puede haber una función previa: esta llama a la de limites.sql, si está instalada.
  if to_regprocedure('private.limitar_solicitudes()') is not null then
    perform private.limitar_solicitudes();
  end if;
end;
$$;
revoke all on function private.comprobar_origen() from public;
grant usage on schema private to anon, authenticated, service_role;
grant execute on function private.comprobar_origen() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'private.comprobar_origen';
notify pgrst, 'reload config';
commit;
