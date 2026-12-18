-- Tabla y reglas de seguridad. Se ejecuta una vez en Supabase > SQL Editor.
-- Volver a ejecutarlo no borra datos.

-- Cada usuario tiene una sola fila con todos sus registros.
create table if not exists public.datos_usuario (
  usuario_id  uuid primary key references auth.users (id) on delete cascade,
  datos       jsonb not null
              check (jsonb_typeof(datos) = 'object' and octet_length(datos::text) < 5000000),
  -- Sube con cada cambio: evita que el laptop y el celular se pisen.
  version     bigint not null check (version > 0),
  actualizado timestamptz not null default now()
);

-- Sin una regla que lo permita, nadie puede leer ni escribir.
alter table public.datos_usuario enable row level security;

-- Quien no ha iniciado sesión no tiene ningún permiso. Borrar tampoco se permite.
revoke all on public.datos_usuario from anon, authenticated;
grant select, insert, update on public.datos_usuario to authenticated;

drop policy if exists "leer solo lo propio" on public.datos_usuario;
create policy "leer solo lo propio" on public.datos_usuario
  for select to authenticated
  using ((select auth.uid()) = usuario_id);

drop policy if exists "crear solo lo propio" on public.datos_usuario;
create policy "crear solo lo propio" on public.datos_usuario
  for insert to authenticated
  with check ((select auth.uid()) = usuario_id);

drop policy if exists "cambiar solo lo propio" on public.datos_usuario;
create policy "cambiar solo lo propio" on public.datos_usuario
  for update to authenticated
  using ((select auth.uid()) = usuario_id)
  with check ((select auth.uid()) = usuario_id);
