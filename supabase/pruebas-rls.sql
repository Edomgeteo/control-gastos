-- Prueba de acceso con dos usuarios: Ana y Luis. Se ejecuta en Supabase > SQL Editor, después de esquema.sql.
-- Crea usuarios ficticios, actúa como cada uno y deshace todo al terminar: no toca tus datos.
-- Todas las filas deben decir «bien».

do $$
declare
  ana    uuid := gen_random_uuid();
  luis   uuid := gen_random_uuid();
  nueva  uuid := gen_random_uuid(); -- tiene usuario, pero aún no tiene datos
  prueba record;
  filas  integer;
  respuesta text;
  bien   boolean;
  informe jsonb := '[]';
begin
  -- Configuración: ninguna tabla publicada puede quedar sin RLS.
  select string_agg(c.relname, ', ') into respuesta from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity;
  informe := informe || jsonb_build_object('resultado', case when respuesta is null then 'bien' else 'MAL' end,
    'quien', 'Configuración', 'prueba', 'Todas las tablas públicas tienen RLS', 'respuesta', coalesce('sin RLS: ' || respuesta, 'sí'));

  begin
    -- Sin la validación ni el límite de sesión, para probar solo los permisos. También se deshace.
    alter table public.datos_usuario disable trigger user;
    drop policy if exists "sesion vigente" on public.datos_usuario; -- se prueba en pruebas-sesiones.sql
    insert into auth.users (id) values (ana), (luis), (nueva);
    insert into public.datos_usuario (usuario_id, datos, version) values (ana, '{}', 1), (luis, '{}', 1);

    for prueba in select * from (values
      -- $1 es Ana, $2 es Luis y $3 la usuaria nueva. «espera» es la cantidad de filas; null = rechazada.
      (1, 'Ana', ana, 'Lee toda la tabla: solo ve lo suyo', 'select * from public.datos_usuario', 1),
      (2, 'Ana', ana, 'Lee lo de Luis', 'select * from public.datos_usuario where usuario_id = $2', 0),
      (3, 'Ana', ana, 'Cambia lo suyo', 'update public.datos_usuario set version = 2 where usuario_id = $1', 1),
      (4, 'Ana', ana, 'Cambia lo de Luis', 'update public.datos_usuario set version = 2 where usuario_id = $2', 0),
      (5, 'Ana', ana, 'Cambia toda la tabla: solo afecta lo suyo', 'update public.datos_usuario set version = 2', 1),
      (6, 'Ana', ana, 'Pasa su fila a nombre de otra persona', 'update public.datos_usuario set usuario_id = $3', null),
      (7, 'Ana', ana, 'Crea datos a nombre de otra persona', 'insert into public.datos_usuario values ($3, ''{}'', 1)', null),
      (8, 'Ana', ana, 'Borra la tabla', 'delete from public.datos_usuario', null),
      (9, 'Ana', ana, 'Vacía la tabla', 'truncate public.datos_usuario', null),
      (10, 'Luis', luis, 'Lee toda la tabla: solo ve lo suyo', 'select * from public.datos_usuario', 1),
      (11, 'Luis', luis, 'Lee lo de Ana', 'select * from public.datos_usuario where usuario_id = $1', 0),
      (12, 'Luis', luis, 'Cambia lo de Ana', 'update public.datos_usuario set version = 2 where usuario_id = $1', 0),
      (13, 'Usuaria nueva', nueva, 'Lee antes de tener datos', 'select * from public.datos_usuario', 0),
      (14, 'Usuaria nueva', nueva, 'Crea lo suyo', 'insert into public.datos_usuario values ($3, ''{}'', 1)', 1),
      (15, 'Sin sesión', null, 'Lee la tabla', 'select * from public.datos_usuario', null),
      (16, 'Sin sesión', null, 'Crea datos', 'insert into public.datos_usuario values ($3, ''{}'', 1)', null),
      (17, 'Sin sesión', null, 'Cambia la tabla', 'update public.datos_usuario set version = 2', null)
    ) as casos(n, quien, id, nombre, consulta, espera) order by n
    loop
      begin
        perform set_config('request.jwt.claims', case when prueba.id is null then '{"role":"anon"}'
          else json_build_object('sub', prueba.id, 'role', 'authenticated')::text end, true),
          set_config('request.jwt.claim.sub', coalesce(prueba.id::text, ''), true);
        execute 'set local role ' || case when prueba.id is null then 'anon' else 'authenticated' end;
        execute prueba.consulta using ana, luis, nueva;
        get diagnostics filas = row_count;
        respuesta := 'filas: ' || filas;
        bien := filas is not distinct from prueba.espera;
        raise exception using errcode = 'P0099'; -- deshace este caso antes de seguir
      exception
        when sqlstate 'P0099' then null;
        when insufficient_privilege then
          respuesta := 'rechazada: ' || sqlerrm;
          bien := prueba.espera is null;
        when others then
          respuesta := 'error inesperado: ' || sqlerrm;
          bien := false;
      end;
      informe := informe || jsonb_build_object('resultado', case when bien then 'bien' else 'MAL' end,
        'quien', prueba.quien, 'prueba', prueba.nombre, 'respuesta', respuesta);
    end loop;
    raise exception using errcode = 'P0098'; -- deshace los usuarios ficticios
  exception when sqlstate 'P0098' then null;
  end;
  perform set_config('pruebas.rls', informe::text, false);
end;
$$;

select resultado, quien, prueba, respuesta
from jsonb_to_recordset(current_setting('pruebas.rls')::jsonb) as t(resultado text, quien text, prueba text, respuesta text);
