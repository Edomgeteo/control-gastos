-- Prueba de la duración máxima. Se ejecuta en Supabase > SQL Editor, después de sesiones.sql.
-- Usa usuarios y sesiones ficticios y deshace todo al terminar: no toca tus datos ni cierra sesiones.
-- Todas las filas deben decir «bien».

do $$
declare
  ana    uuid := gen_random_uuid();
  luis   uuid := gen_random_uuid();
  sesion uuid := gen_random_uuid();
  tope   interval := (select maximo from private.sesion_regla);
  prueba record;
  filas  integer;
  respuesta text;
  informe jsonb := '[]';
begin
  begin
    alter table public.datos_usuario disable trigger user; -- sin validación, para probar solo la sesión
    insert into auth.users (id) values (ana), (luis);
    insert into public.datos_usuario (usuario_id, datos, version) values (ana, '{}', 1);

    for prueba in select * from (values
      (1, 'Sesión recién abierta', ana, interval '0', interval '1 year', true),
      (2, 'Un minuto antes del máximo', ana, tope - interval '1 minute', interval '1 year', true),
      (3, 'Un minuto después del máximo', ana, tope + interval '1 minute', interval '1 year', false),
      (4, 'Sesión antigua, regla recién activada', ana, interval '300 days', interval '0', true),
      (5, 'Sesión antigua, regla activada hace más del máximo', ana, interval '300 days', tope + interval '1 minute', false),
      (6, 'Sesión ya cerrada', null, interval '0', interval '1 year', false),
      (7, 'Sesión de otra persona', luis, interval '0', interval '1 year', false)
    ) as casos(n, nombre, dueno, edad, activada, debe_pasar),
      (values ('leer', 'select * from public.datos_usuario'),
        ('guardar', 'update public.datos_usuario set version = 2')) as acciones(accion, consulta)
      order by n, accion desc
    loop
      begin
        update private.sesion_regla set desde = now() - prueba.activada;
        if prueba.dueno is not null then
          insert into auth.sessions (id, user_id, created_at, updated_at)
            values (sesion, prueba.dueno, now() - prueba.edad, now());
        end if;
        perform set_config('request.jwt.claims',
          json_build_object('sub', ana, 'role', 'authenticated', 'session_id', sesion)::text, true),
          set_config('request.jwt.claim.sub', ana::text, true);
        set local role authenticated;
        execute prueba.consulta;
        get diagnostics filas = row_count;
        respuesta := case when filas = 1 then 'aceptada' else 'filas: ' || filas end;
        raise exception using errcode = 'P0099'; -- deshace este caso antes de seguir
      exception
        when sqlstate 'P0099' then null;
        when sqlstate 'PGRST' then respuesta := 'rechazada: ' || (sqlerrm::json->>'message');
        when others then respuesta := 'error inesperado: ' || sqlerrm;
      end;
      informe := informe || jsonb_build_object('prueba', prueba.nombre, 'accion', prueba.accion, 'respuesta', respuesta,
        'resultado', case when respuesta like case when prueba.debe_pasar then 'aceptada' else 'rechazada%' end then 'bien' else 'MAL' end);
    end loop;
    raise exception using errcode = 'P0098'; -- deshace los usuarios ficticios
  exception when sqlstate 'P0098' then null;
  end;
  perform set_config('pruebas.sesiones', informe::text, false);
end;
$$;

select resultado, prueba, accion, respuesta
from jsonb_to_recordset(current_setting('pruebas.sesiones')::jsonb) as t(resultado text, prueba text, accion text, respuesta text);
