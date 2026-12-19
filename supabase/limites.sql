-- Límite de guardados y bloqueo temporal por IP. Se ejecuta en Supabase > SQL Editor, después de esquema.sql.
-- Volver a ejecutarlo conserva el límite que hayas elegido.
--
-- AJUSTAR (se aplica de inmediato):
--   update private.limite set maximo = 20, ventana = interval '1 minute';
-- SOLO OBSERVAR, sin rechazar a nadie por el límite ('bloquear' lo vuelve a activar):
--   update private.limite set modo = 'observar';
-- VER EL USO ("pico" es el máximo de guardados en una ventana):
--   select * from private.solicitudes order by pico desc;
-- BLOQUEAR UNA IP POR UN TIEMPO, también para consultar (vence solo):
--   select private.bloquear('203.0.113.10', interval '15 minutes', 'motivo');
-- DESBLOQUEAR:
--   delete from private.bloqueos;
-- DESACTIVAR (también apaga origenes.sql):
--   alter role authenticator reset pgrst.db_pre_request;
--   notify pgrst, 'reload config';

-- El esquema "private" no se publica en la API.
create schema if not exists private;

create table if not exists private.limite (
  unica   boolean primary key default true check (unica), -- una sola fila
  maximo  integer not null check (maximo > 0),
  ventana interval not null check (ventana > interval '0')
);
insert into private.limite (maximo, ventana) values (10, interval '1 minute') on conflict do nothing;

alter table private.limite add column if not exists modo text not null default 'bloquear'
  check (modo in ('observar', 'bloquear'));

create table if not exists private.bloqueos (
  ip     text primary key,
  hasta  timestamptz not null,
  motivo text
);

-- "unlogged": más rápida; si el servidor falla solo se pierden los contadores.
create unlogged table if not exists private.solicitudes (
  ip       text primary key,
  inicio   timestamptz not null,
  cantidad integer not null
);
alter table private.solicitudes add column if not exists pico integer not null default 1;
alter table private.limite enable row level security;
alter table private.bloqueos enable row level security;
alter table private.solicitudes enable row level security;
revoke all on private.limite, private.solicitudes, private.bloqueos from public, anon, authenticated;

-- Con IPv6 cada equipo dispone de muchas direcciones: se usa su red (/64).
-- Devuelve null si el texto no es una IP.
create or replace function private.normalizar_ip(texto text)
  returns text
  language plpgsql
  immutable
  set search_path = ''
as $$
declare
  ip inet;
begin
  ip := trim(texto)::inet; -- aquí y no arriba, para que se capture el error
  return case when family(ip) = 6 then network(set_masklen(ip, 64))::text else host(ip) end;
exception when others then
  return null;
end;
$$;

/* Bloquea una IP por un tiempo. Solo se puede usar desde SQL Editor. */
create or replace function private.bloquear(direccion text, duracion interval, razon text default null)
  returns timestamptz
  language plpgsql
  set search_path = ''
as $$
declare
  origen text := private.normalizar_ip(direccion);
  fin    timestamptz := now() + duracion;
begin
  if origen is null then
    raise exception 'La IP no es válida: %', direccion;
  end if;
  if duracion is null or duracion <= interval '0' or duracion > interval '1 day' then
    raise exception 'La duración debe ser de máximo un día.';
  end if;
  delete from private.bloqueos where hasta <= now();
  insert into private.bloqueos (ip, hasta, motivo) values (origen, fin, razon)
  on conflict (ip) do update set hasta = excluded.hasta, motivo = excluded.motivo;
  return fin;
end;
$$;

-- Se ejecuta antes de cada petición a la API de datos.
create or replace function private.limitar_solicitudes()
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  cabeceras json := nullif(current_setting('request.headers', true), '')::json;
  origen    text;
  regla     private.limite;
  actual    private.solicitudes;
  fin       timestamptz;
  espera    integer;
begin
  -- Cloudflare escribe cf-connecting-ip; x-forwarded-for puede traer datos del visitante.
  origen := coalesce(private.normalizar_ip(coalesce(cabeceras->>'cf-connecting-ip',
    split_part(cabeceras->>'x-forwarded-for', ',', 1))), 'desconocida');

  select hasta into fin from private.bloqueos where ip = origen and hasta > now();
  if found then
    espera := ceil(extract(epoch from fin - now()) / 60)::integer;
    raise sqlstate 'PGRST' using
      message = json_build_object(
        'code', 'ip_bloqueada',
        'message', format('Acceso bloqueado temporalmente desde esta conexión. Vuelve a probar en %s min.', espera))::text,
      detail = json_build_object(
        'status', 403,
        'headers', json_build_object('Retry-After', (espera * 60)::text))::text;
  end if;

  -- Las consultas (GET y HEAD) son de solo lectura: ahí no se puede contar.
  if coalesce(current_setting('request.method', true), 'GET') in ('GET', 'HEAD') then
    return;
  end if;

  select * into regla from private.limite;
  if not found then
    return;
  end if;

  -- Las IP no se conservan más de un día.
  delete from private.solicitudes where ip in (
    select s.ip from private.solicitudes s
    where s.inicio < now() - greatest(interval '1 day', regla.ventana) limit 100 for update skip locked);

  -- Contar y guardar en un solo paso evita que peticiones simultáneas se salten el límite.
  insert into private.solicitudes as s (ip, inicio, cantidad) values (origen, now(), 1)
  on conflict (ip) do update set
    inicio   = case when s.inicio + regla.ventana <= now() then now() else s.inicio end,
    cantidad = case when s.inicio + regla.ventana <= now() then 1 else s.cantidad + 1 end,
    pico     = case when s.inicio + regla.ventana <= now() then s.pico else greatest(s.pico, s.cantidad + 1) end
  returning * into actual;

  if actual.cantidad > regla.maximo and regla.modo = 'bloquear' then
    espera := greatest(1, ceil(extract(epoch from actual.inicio + regla.ventana - now())))::integer;
    raise sqlstate 'PGRST' using
      message = json_build_object(
        'code', 'limite_solicitudes',
        'message', format('Demasiadas solicitudes. Espera %s s y vuelve a probar.', espera))::text,
      detail = json_build_object(
        'status', 429,
        'headers', json_build_object('Retry-After', espera::text))::text;
  end if;
end;
$$;

-- La API la ejecuta con el rol de quien hace la petición; las tablas siguen cerradas.
revoke all on function private.limitar_solicitudes(), private.normalizar_ip(text),
  private.bloquear(text, interval, text) from public;
grant usage on schema private to anon, authenticated, service_role;
grant execute on function private.limitar_solicitudes() to anon, authenticated, service_role;

-- Solo puede haber una función previa. Si origenes.sql está instalado, la suya ya llama a esta.
do $$
begin
  execute format('alter role authenticator set pgrst.db_pre_request = %L',
    case when to_regprocedure('private.comprobar_origen()') is null
      then 'private.limitar_solicitudes' else 'private.comprobar_origen' end);
end;
$$;
notify pgrst, 'reload config';
