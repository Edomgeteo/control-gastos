-- Límite de guardados por IP. Se ejecuta en Supabase > SQL Editor, después de esquema.sql.
-- Volver a ejecutarlo conserva el límite que hayas elegido.
--
-- AJUSTAR (se aplica de inmediato):
--   update private.limite set maximo = 20, ventana = interval '1 minute';
-- VER QUIÉN ESTÁ CERCA DEL LÍMITE:
--   select * from private.solicitudes order by inicio desc;
-- DESACTIVAR:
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

-- "unlogged": más rápida; si el servidor falla solo se pierden los contadores.
create unlogged table if not exists private.solicitudes (
  ip       text primary key,
  inicio   timestamptz not null,
  cantidad integer not null
);
alter table private.limite enable row level security;
alter table private.solicitudes enable row level security;
revoke all on private.limite, private.solicitudes from public, anon, authenticated;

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
  espera    integer;
begin
  -- Las consultas (GET y HEAD) son de solo lectura: ahí no se puede contar.
  if coalesce(current_setting('request.method', true), 'GET') in ('GET', 'HEAD') then
    return;
  end if;

  -- Cloudflare escribe cf-connecting-ip; x-forwarded-for puede traer datos del visitante.
  origen := left(trim(coalesce(cabeceras->>'cf-connecting-ip',
    split_part(cabeceras->>'x-forwarded-for', ',', 1), 'desconocida')), 64);
  -- Con IPv6 cada equipo dispone de muchas direcciones: se cuenta su red (/64).
  begin
    if family(origen::inet) = 6 then
      origen := network(set_masklen(origen::inet, 64))::text;
    end if;
  exception when others then
    origen := 'desconocida';
  end;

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
    cantidad = case when s.inicio + regla.ventana <= now() then 1 else s.cantidad + 1 end
  returning * into actual;

  if actual.cantidad > regla.maximo then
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
revoke all on function private.limitar_solicitudes() from public;
grant usage on schema private to anon, authenticated, service_role;
grant execute on function private.limitar_solicitudes() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'private.limitar_solicitudes';
notify pgrst, 'reload config';
