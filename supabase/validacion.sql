-- Validación en el servidor. Se ejecuta en Supabase > SQL Editor, después de esquema.sql.
-- Volver a ejecutarlo no borra datos.
--
-- La aplicación valida en el navegador para dar mensajes claros, pero eso se puede saltar.
-- Aquí Postgres revisa cada guardado y rechaza el que no cumpla las mismas reglas.
-- Si cambias las reglas en src/modelos o la versión de los datos, actualiza también este archivo.
--
-- DESACTIVAR:
--   drop trigger if exists validar_datos on public.datos_usuario;

begin;
create schema if not exists private;

-- --- Tipos de dato. Devuelven siempre verdadero o falso, nunca null ---

create or replace function private.es_entero(v jsonb, minimo numeric, maximo numeric default 1000000000000)
  returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number'
    then (v #>> '{}')::numeric between minimo and maximo and (v #>> '{}')::numeric = trunc((v #>> '{}')::numeric)
    else false end;
$$;

create or replace function private.es_texto(v jsonb, minimo integer, maximo integer)
  returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'string'
    then char_length(btrim(v #>> '{}')) >= minimo and char_length(v #>> '{}') <= maximo and (v #>> '{}') !~ '[\x01-\x1f\x7f]'
    else false end;
$$;

-- Fecha AAAA-MM-DD que existe en el calendario.
create or replace function private.es_fecha(v jsonb)
  returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'string' and (v #>> '{}') ~ '^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
    then substr(v #>> '{}', 9)::integer <= extract(day from
      make_date(substr(v #>> '{}', 1, 4)::integer, substr(v #>> '{}', 6, 2)::integer, 1) + interval '1 month' - interval '1 day')
    else false end;
$$;

-- --- Reglas del conjunto de datos ---

/* Devuelve el primer problema encontrado, o null si todo es válido. */
create or replace function private.problema(datos jsonb)
  returns text
  language plpgsql
  stable
  set search_path = ''
as $$
declare
  seccion   text;
  lista     jsonb;
  cuentas   text[]; -- todas, con las tarjetas de crédito
  propias   text[]; -- con dinero propio
  categorias text[];
  -- Un día de margen: el reloj del servidor puede ir detrás del de quien registra.
  limite    text := to_char((now() at time zone 'utc')::date + 1, 'YYYY-MM-DD');
begin
  if not private.es_entero(datos->'version', 1, 4) then return 'La versión de los datos no es válida.'; end if;
  if not private.es_entero(datos->'valoresBase'->'salario', 0) then return 'El salario no es válido.'; end if;

  -- Los datos de versiones anteriores no tienen todas las secciones.
  if (datos->>'version')::integer < 4 then
    datos := '{"deudas": [], "tarjetasDebito": []}'::jsonb || datos;
  end if;
  foreach seccion in array array['cuentas', 'categorias', 'movimientos', 'suscripciones', 'deudas', 'tarjetasDebito'] loop
    lista := datos->seccion;
    if jsonb_typeof(lista) is distinct from 'array' then return format('Falta la sección %s.', seccion); end if;
    if exists (select from jsonb_array_elements(lista) e
      where jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'id') is distinct from 'string'
        or coalesce(e->>'id', '') !~ '^[A-Za-z0-9-]{1,64}$') then
      return format('Hay un identificador no válido en %s.', seccion);
    end if;
    if (select count(*) <> count(distinct e->>'id') from jsonb_array_elements(lista) e) then
      return format('Hay identificadores repetidos en %s.', seccion);
    end if;
  end loop;

  -- Cuentas y tarjetas de crédito
  if exists (select from jsonb_array_elements(datos->'cuentas') c where
    not private.es_texto(c->'nombre', 1, 40)
    or coalesce(c->>'tipo', '') not in ('ahorros', 'corriente', 'billetera', 'efectivo', 'credito')
    or coalesce(c->>'color', 'gris') not in
      ('celeste', 'azul', 'indigo', 'violeta', 'rosado', 'naranja', 'amarillo', 'lima', 'arena', 'gris')
    or case when c->>'tipo' = 'credito'
      then not private.es_entero(c->'cupo', 1) or not private.es_entero(c->'saldoInicial', -1000000000000, 0)
      else not private.es_entero(c->'saldoInicial', 0) end) then
    return 'Hay una cuenta o tarjeta no válida.';
  end if;
  select coalesce(array_agg(c->>'id'), '{}'), coalesce(array_agg(c->>'id') filter (where c->>'tipo' <> 'credito'), '{}')
    into cuentas, propias from jsonb_array_elements(datos->'cuentas') c;
  if (datos->>'version')::integer > 1 and not 'efectivo' = any(propias) then return 'La cuenta Efectivo no se puede borrar.'; end if;
  if cardinality(propias) < 2 then return 'Debe quedar al menos una cuenta además de Efectivo.'; end if;
  if exists (select from jsonb_array_elements(datos->'tarjetasDebito') t where
    not private.es_texto(t->'nombre', 1, 40) or not coalesce(t->>'cuentaId' = any(propias), false)) then
    return 'Hay una tarjeta de débito no válida o su cuenta no existe.';
  end if;

  -- Categorías
  if exists (select from jsonb_array_elements(datos->'categorias') c where not private.es_texto(c->'nombre', 1, 40)) then
    return 'Hay una categoría no válida.';
  end if;
  select coalesce(array_agg(c->>'id'), '{}') into categorias from jsonb_array_elements(datos->'categorias') c;

  -- Suscripciones
  if exists (select from jsonb_array_elements(datos->'suscripciones') s where
    not private.es_texto(s->'nombre', 1, 60) or not private.es_entero(s->'monto', 1)
    or coalesce(s->>'periodicidad', '') not in ('semanal', 'quincenal', 'mensual', 'trimestral', 'anual')
    or not private.es_fecha(s->'proximoCobro') or not private.es_entero(s->'diaCobro', 1, 31)
    or jsonb_typeof(s->'esencial') is distinct from 'boolean' or jsonb_typeof(s->'activa') is distinct from 'boolean'
    or not coalesce(s->>'cuentaId' = any(cuentas), false) or not coalesce(s->>'categoriaId' = any(categorias), false)) then
    return 'Hay una suscripción no válida, o su cuenta o categoría no existe.';
  end if;

  -- Movimientos: datos propios
  if exists (select from jsonb_array_elements(datos->'movimientos') m where
    coalesce(m->>'tipo', '') not in ('ingreso', 'gasto', 'transferencia')
    or not private.es_entero(m->'monto', 1)
    or not private.es_texto(m->'descripcion', case when m->>'tipo' = 'ingreso' then 1 else 0 end, 120)) then
    return 'Hay un registro con tipo, monto o descripción no válidos.';
  end if;
  if exists (select from jsonb_array_elements(datos->'movimientos') m where
    not private.es_fecha(m->'fecha') or (m->>'fecha') collate "C" > limite
    or (m ? 'hora' and (jsonb_typeof(m->'hora') <> 'string' or m->>'hora' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))) then
    return 'Hay un registro con fecha u hora no válidas.';
  end if;

  -- Movimientos: cuentas, categorías y vínculos que existan. También impide borrar lo que está en uso.
  if exists (select from jsonb_array_elements(datos->'movimientos') m where case m->>'tipo'
    when 'ingreso' then not coalesce(m->>'cuentaId' = any(propias), false)
      or coalesce(m->>'origen', '') not in ('salario', 'oficios')
    when 'transferencia' then not coalesce(m->>'cuentaId' = any(propias), false)
      or not coalesce(m->>'cuentaDestinoId' = any(cuentas), false) or m->>'cuentaDestinoId' = m->>'cuentaId'
    else not coalesce(m->>'cuentaId' = any(cuentas), false) or not coalesce(m->>'categoriaId' = any(categorias), false) end) then
    return 'Hay un registro cuya cuenta, categoría u origen no es válido.';
  end if;
  if exists (select from jsonb_array_elements(datos->'movimientos') m where m ?| array['suscripcionId', 'deudaId', 'tarjetaId'] and (
    m->>'tipo' <> 'gasto'
    or (m ? 'suscripcionId' and (not private.es_fecha(m->'cobroCubierto')
      or not exists (select from jsonb_array_elements(datos->'suscripciones') s where s->>'id' = m->>'suscripcionId')))
    or (m ? 'deudaId' and not exists (select from jsonb_array_elements(datos->'deudas') d where d->>'id' = m->>'deudaId'))
    or (m ? 'tarjetaId' and not exists (select from jsonb_array_elements(datos->'tarjetasDebito') t where t->>'id' = m->>'tarjetaId')))) then
    return 'Hay un registro vinculado a una suscripción, deuda o tarjeta que no existe.';
  end if;

  -- Deudas
  if exists (select from jsonb_array_elements(datos->'deudas') d where
    not private.es_texto(d->'acreedor', 1, 60) or not private.es_texto(d->'descripcion', 0, 120)
    or not private.es_entero(d->'monto', 1) or not coalesce(d->>'categoriaId' = any(categorias), false)
    or not (coalesce(d->>'fechaLimite', 'x') = '' or private.es_fecha(d->'fechaLimite'))) then
    return 'Hay una deuda no válida o su categoría no existe.';
  end if;
  if exists (select from jsonb_array_elements(datos->'deudas') d where (d->>'monto')::numeric < (
    select coalesce(sum((m->>'monto')::numeric), 0) from jsonb_array_elements(datos->'movimientos') m where m->>'deudaId' = d->>'id')) then
    return 'Los abonos superan el total de una deuda.';
  end if;
  return null;
end;
$$;

-- --- Reglas de cada cambio: comparan lo que había con lo que llega ---

create or replace function private.problema_cambio(antes jsonb, despues jsonb)
  returns text
  language sql
  stable
  set search_path = ''
as $$
  select case
    -- Editar un registro no cambia su tipo ni a qué suscripción o deuda pertenece.
    when exists (select from jsonb_array_elements(antes->'movimientos') a
      join jsonb_array_elements(despues->'movimientos') d on a->>'id' = d->>'id'
      where row(a->'tipo', a->'suscripcionId', a->'cobroCubierto', a->'deudaId')
        is distinct from row(d->'tipo', d->'suscripcionId', d->'cobroCubierto', d->'deudaId'))
      then 'No se puede cambiar el tipo ni el vínculo de un registro.'
    when exists (select from jsonb_array_elements(antes->'cuentas') a
      join jsonb_array_elements(despues->'cuentas') d on a->>'id' = d->>'id'
      where (a->>'tipo' = 'credito') <> (d->>'tipo' = 'credito'))
      then 'Una cuenta no se puede convertir en tarjeta de crédito, ni al revés.'
    -- Un pago cubre el cobro pendiente de la suscripción y la hace avanzar.
    when exists (select from jsonb_array_elements(despues->'movimientos') m
      left join jsonb_array_elements(antes->'suscripciones') a on a->>'id' = m->>'suscripcionId'
      left join jsonb_array_elements(despues->'suscripciones') d on d->>'id' = m->>'suscripcionId'
      where m ? 'suscripcionId'
        and not exists (select from jsonb_array_elements(antes->'movimientos') v where v->>'id' = m->>'id')
        and (m->>'cobroCubierto' is distinct from a->>'proximoCobro'
          or not coalesce((d->>'proximoCobro') collate "C" > m->>'cobroCubierto', false)))
      then 'El pago no corresponde al cobro pendiente de la suscripción.'
  end;
$$;

create or replace function private.validar_datos()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  antes  jsonb := '{"movimientos": [], "cuentas": [], "suscripciones": []}';
  motivo text;
begin
  if tg_op = 'UPDATE' then
    antes := antes || old.datos;
    if new.usuario_id <> old.usuario_id then motivo := 'El dueño de los datos no se puede cambiar.'; end if;
  end if;
  if new.version <> (case when tg_op = 'UPDATE' then old.version else 0 end) + 1 then
    motivo := coalesce(motivo, 'El número de cambio no es el siguiente.');
  end if;
  if new.datos->'version' is distinct from '4'::jsonb then
    motivo := coalesce(motivo, 'Actualiza la aplicación: estos datos son de otra versión.');
  end if;
  motivo := coalesce(motivo, private.problema(new.datos), private.problema_cambio(antes, new.datos));

  if motivo is not null then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', 'datos_invalidos', 'message', motivo)::text,
      detail = json_build_object('status', 400, 'headers', json_build_object())::text;
  end if;
  new.actualizado := now();
  return new;
end;
$$;

revoke all on function private.es_entero(jsonb, numeric, numeric), private.es_texto(jsonb, integer, integer),
  private.es_fecha(jsonb), private.problema(jsonb), private.problema_cambio(jsonb, jsonb), private.validar_datos() from public;

-- Si lo que ya está guardado no cumple, se detiene aquí y no instala nada:
-- de lo contrario, esa persona no podría volver a guardar.
do $$
declare
  motivo text;
begin
  select private.problema(datos) into motivo from public.datos_usuario where private.problema(datos) is not null limit 1;
  if motivo is not null then
    raise exception 'No se instaló nada. Primero hay que corregir datos ya guardados: %', motivo;
  end if;
end;
$$;

-- Solo revisa lo que llega por la API. Desde SQL Editor o Table Editor puedes restaurar una copia.
drop trigger if exists validar_datos on public.datos_usuario;
create trigger validar_datos before insert or update on public.datos_usuario
  for each row when (current_user in ('anon', 'authenticated')) execute function private.validar_datos();
commit;
