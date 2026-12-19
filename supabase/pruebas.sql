-- Pruebas de las reglas del servidor. Se ejecuta en Supabase > SQL Editor, después de validacion.sql.
-- Imita peticiones manipuladas, como si alguien se saltara la aplicación.
-- Usa dos usuarios ficticios y deshace todo al terminar: no toca tus datos ni deja nada guardado.
-- Todas las filas deben decir «bien».

do $$
declare
  ana   uuid := gen_random_uuid();
  luis  uuid := gen_random_uuid();
  hoy   text := to_char((now() at time zone 'utc')::date, 'YYYY-MM-DD');
  base  jsonb;
  prueba record;
  resultado text;
  filas integer;
  informe jsonb := '[]';
begin
  base := jsonb_build_object(
    'version', 4, 'valoresBase', '{"salario": 0}'::jsonb,
    'cuentas', '[{"id":"ahorros","nombre":"Ahorros","tipo":"ahorros","saldoInicial":0},
      {"id":"efectivo","nombre":"Efectivo","tipo":"efectivo","saldoInicial":0},
      {"id":"visa","nombre":"Visa","tipo":"credito","cupo":1000,"saldoInicial":0},
      {"id":"nequi","nombre":"Nequi","tipo":"billetera","saldoInicial":0}]'::jsonb,
    'categorias', '[{"id":"otros","nombre":"Otros"},{"id":"hogar","nombre":"Hogar"}]'::jsonb,
    'tarjetasDebito', '[]'::jsonb,
    'deudas', '[{"id":"d1","acreedor":"Banco","descripcion":"","monto":100,"fechaLimite":"","categoriaId":"otros"}]'::jsonb,
    'suscripciones', '[{"id":"s1","nombre":"Internet","monto":50,"periodicidad":"mensual","proximoCobro":"2026-01-31",
      "diaCobro":31,"cuentaId":"ahorros","categoriaId":"otros","esencial":true,"activa":true}]'::jsonb,
    'movimientos', jsonb_build_array(jsonb_build_object('id', 'm1', 'tipo', 'gasto', 'fecha', hoy, 'monto', 60,
      'descripcion', '', 'cuentaId', 'ahorros', 'categoriaId', 'otros', 'deudaId', 'd1')));

  begin
    -- Los usuarios ficticios no tienen sesión real. Se deshace con lo demás.
    drop policy if exists "sesion vigente" on public.datos_usuario;
    insert into auth.users (id) values (ana), (luis);
    insert into public.datos_usuario (usuario_id, datos, version) values (ana, base, 1), (luis, base, 1);
    perform set_config('request.jwt.claims', json_build_object('sub', ana, 'role', 'authenticated')::text, true),
      set_config('request.jwt.claim.sub', ana::text, true);
    set local role authenticated;

    for prueba in
      with gasto as (select jsonb_build_object('id', 'm2', 'tipo', 'gasto', 'fecha', hoy, 'monto', 10,
        'descripcion', '', 'cuentaId', 'ahorros', 'categoriaId', 'otros') as g),
      agregar as (select g, base->'movimientos' as m from gasto)
      select * from agregar, lateral (values
        (1, 'Crear: gasto normal', true, jsonb_set(base, '{movimientos}', m || g), 2, ana),
        (2, 'Crear: monto negativo', false, jsonb_set(base, '{movimientos}', m || (g || '{"monto":-10}')), 2, ana),
        (3, 'Crear: monto como texto', false, jsonb_set(base, '{movimientos}', m || (g || '{"monto":"10"}')), 2, ana),
        (4, 'Crear: monto con decimales', false, jsonb_set(base, '{movimientos}', m || (g || '{"monto":1.5}')), 2, ana),
        (5, 'Crear: fecha que no existe', false, jsonb_set(base, '{movimientos}', m || (g || '{"fecha":"2026-02-30"}')), 2, ana),
        (6, 'Crear: fecha futura', false, jsonb_set(base, '{movimientos}', m || (g || '{"fecha":"2099-01-01"}')), 2, ana),
        (7, 'Crear: hora falsa', false, jsonb_set(base, '{movimientos}', m || (g || '{"hora":"25:00"}')), 2, ana),
        (8, 'Crear: cuenta inventada', false, jsonb_set(base, '{movimientos}', m || (g || '{"cuentaId":"x"}')), 2, ana),
        (9, 'Crear: identificador con HTML', false, jsonb_set(base, '{movimientos}', m || (g || '{"id":"\"><img>"}')), 2, ana),
        (10, 'Crear: identificador repetido', false, jsonb_set(base, '{movimientos}', m || (g || '{"id":"m1"}')), 2, ana),
        (11, 'Crear: ingreso a tarjeta de crédito', false, jsonb_set(base, '{movimientos}',
          m || (g || '{"tipo":"ingreso","origen":"salario","descripcion":"x","cuentaId":"visa"}')), 2, ana),
        (12, 'Editar: monto válido', true, jsonb_set(base, '{movimientos,0,monto}', '70'), 2, ana),
        (13, 'Editar: cambiar gasto por ingreso', false, jsonb_set(base, '{movimientos,0}',
          (m->0) - 'deudaId' || '{"tipo":"ingreso","origen":"salario","descripcion":"x"}'), 2, ana),
        (14, 'Editar: quitar el vínculo con la deuda', false, jsonb_set(base, '{movimientos,0}', (m->0) - 'deudaId'), 2, ana),
        (15, 'Editar: convertir cuenta en crédito', false, jsonb_set(base, '{cuentas,0}',
          base->'cuentas'->0 || '{"tipo":"credito","cupo":5}'), 2, ana),
        (16, 'Eliminar: registro', true, jsonb_set(base, '{movimientos}', '[]'), 2, ana),
        (17, 'Eliminar: categoría en uso', false, base #- '{categorias,0}', 2, ana),
        (18, 'Eliminar: deuda con abonos', false, base #- '{deudas,0}', 2, ana),
        (19, 'Eliminar: cuenta Efectivo', false, base #- '{cuentas,1}', 2, ana),
        (20, 'Eliminar: una sección completa', false, base - 'movimientos', 2, ana),
        (21, 'Pagar: suscripción', true, jsonb_set(jsonb_set(base, '{suscripciones,0,proximoCobro}', '"2026-02-28"'), '{movimientos}',
          m || (g || '{"suscripcionId":"s1","cobroCubierto":"2026-01-31"}')), 2, ana),
        (22, 'Pagar: sin avanzar el cobro', false, jsonb_set(base, '{movimientos}',
          m || (g || '{"suscripcionId":"s1","cobroCubierto":"2026-01-31"}')), 2, ana),
        (23, 'Pagar: un cobro que no es el pendiente', false, jsonb_set(jsonb_set(base, '{suscripciones,0,proximoCobro}', '"2026-02-28"'),
          '{movimientos}', m || (g || '{"suscripcionId":"s1","cobroCubierto":"2025-12-31"}')), 2, ana),
        (24, 'Pagar: suscripción inventada', false, jsonb_set(base, '{movimientos}',
          m || (g || '{"suscripcionId":"x","cobroCubierto":"2026-01-31"}')), 2, ana),
        (25, 'Pagar: abono mayor que la deuda', false, jsonb_set(base, '{movimientos}', m || (g || '{"monto":41,"deudaId":"d1"}')), 2, ana),
        (26, 'Pagar: abono exacto', true, jsonb_set(base, '{movimientos}', m || (g || '{"monto":40,"deudaId":"d1"}')), 2, ana),
        (27, 'Saltarse el número de cambio', false, base, 9, ana),
        (28, 'Cambiar los datos de otra persona', false, base, 2, luis)
      ) as casos(n, nombre, debe_pasar, datos, version, dueno) order by n
    loop
      begin
        update public.datos_usuario set datos = prueba.datos, version = prueba.version where usuario_id = prueba.dueno;
        get diagnostics filas = row_count;
        resultado := case when filas = 1 then 'aceptada' else 'rechazada: no tiene permiso' end;
        raise exception using errcode = 'P0099'; -- deshace este caso antes de seguir
      exception
        when sqlstate 'P0099' then null;
        when sqlstate 'PGRST' then resultado := 'rechazada: ' || (sqlerrm::json->>'message');
        when others then resultado := 'error inesperado: ' || sqlerrm;
      end;
      informe := informe || jsonb_build_object('prueba', prueba.nombre, 'respuesta', resultado, 'resultado',
        case when resultado like case when prueba.debe_pasar then 'aceptada' else 'rechazada%' end then 'bien' else 'MAL' end);
    end loop;
    raise exception using errcode = 'P0098'; -- deshace los usuarios ficticios
  exception when sqlstate 'P0098' then null;
  end;
  perform set_config('pruebas.informe', informe::text, false);
end;
$$;

select resultado, prueba, respuesta
from jsonb_to_recordset(current_setting('pruebas.informe')::jsonb) as t(resultado text, prueba text, respuesta text);
