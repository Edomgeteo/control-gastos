-- Duración máxima de las sesiones. Se ejecuta en Supabase > SQL Editor, después de esquema.sql
-- y de publicar la versión de la aplicación que entiende este rechazo.
-- Volver a ejecutarlo no borra datos ni cambia la duración elegida.
--
-- CAMBIAR la duración:
--   update private.sesion_regla set maximo = interval '30 days';
-- DESACTIVAR:
--   drop policy if exists "sesion vigente" on public.datos_usuario;

begin;
create schema if not exists private;

create table if not exists private.sesion_regla (
  unica  boolean primary key default true check (unica),
  maximo interval not null check (maximo >= interval '5 minutes'),
  -- Las sesiones abiertas antes de activar la regla cuentan desde aquí: nadie sale de golpe.
  desde  timestamptz not null default now()
);
insert into private.sesion_regla (maximo) values (interval '7 days') on conflict do nothing;
alter table private.sesion_regla enable row level security;
revoke all on private.sesion_regla from public, anon, authenticated;

/* Verdadero si la sesión de la petición sigue abierta y no pasó el máximo; si no, rechaza con un
   error. Devolver falso ocultaría la fila y la aplicación creería que la persona no tiene datos. */
create or replace function private.sesion_vigente()
  returns boolean
  language plpgsql
  stable
  security definer
  set search_path = ''
as $$
begin
  if exists (
    select from auth.sessions s, private.sesion_regla r
    where s.id::text = nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'session_id'
      and s.user_id = (select auth.uid())
      and greatest(s.created_at, r.desde) > now() - r.maximo
  ) then
    return true;
  end if;
  raise sqlstate 'PGRST' using
    message = json_build_object('code', 'sesion_vencida',
      'message', 'Tu sesión venció. Entra de nuevo para continuar.')::text,
    detail = json_build_object('status', 401, 'headers', json_build_object())::text;
end;
$$;
revoke all on function private.sesion_vigente() from public;
grant usage on schema private to authenticated;
grant execute on function private.sesion_vigente() to authenticated;

-- «restrictive»: se exige además de las políticas de esquema.sql, no en lugar de ellas.
drop policy if exists "sesion vigente" on public.datos_usuario;
create policy "sesion vigente" on public.datos_usuario
  as restrictive for all to authenticated
  using ((select private.sesion_vigente()))
  with check ((select private.sesion_vigente()));
commit;
