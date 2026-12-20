# Publicar con Supabase y GitHub Pages

Al terminar, la aplicación se abre desde cualquier equipo en una dirección `https://`, sin terminal.

## 1. Supabase

1. En <https://supabase.com/dashboard>, crea un proyecto. Guarda la contraseña de la base de datos; la aplicación no la usa.
2. Abre **SQL Editor**, pega todo el contenido de `supabase/esquema.sql` y pulsa **Run**. Haz lo mismo con `supabase/validacion.sql`.
3. En **Project Settings > API Keys**, copia la clave **publishable** (o **anon**). La URL del proyecto tiene la forma `https://xxxx.supabase.co`.
4. Escribe ambos valores en `public/js/configuracion-nube.js`.

La URL y la clave pública pueden verse en el código sin riesgo: los datos los protegen el inicio de sesión y las reglas del esquema. **La clave `secret` o `service_role` nunca debe estar en este proyecto.**

## 2. GitHub

1. Crea un repositorio vacío. Con el plan gratis debe ser público: se verá el código, no tus registros.
2. En **Settings > Pages > Source**, elige **GitHub Actions**.
3. Sube el proyecto a la rama `main`. La carpeta `datos` queda excluida.
4. En la pestaña **Actions**, espera a que termine «Publicar». La dirección será `https://TU-USUARIO.github.io/TU-REPOSITORIO/`.

Cada vez que se suba un cambio a `main`, se ejecutan las pruebas y, si pasan, se publica.

## 3. Conectar ambos

1. En Supabase, abre **Authentication > URL Configuration** y escribe la dirección de GitHub Pages en **Site URL** y en **Redirect URLs**. Sin esto, los enlaces de los correos no vuelven a la aplicación.
2. Abre la aplicación, crea tu usuario y confirma el correo.
3. Cuando estén todos los usuarios, desactiva el registro de usuarios nuevos en la configuración de **Authentication**. Si queda abierto, cualquiera que encuentre la página puede crear su usuario; no vería tus datos, pero usaría espacio de tu proyecto.

El correo incluido en Supabase envía pocos mensajes por hora y solo a miembros de tu organización. Para otra persona, crea el usuario desde **Authentication > Users > Add user**.

## 4. Límite de solicitudes

Frena a quien intente adivinar contraseñas o saturar la base de datos. La página es estática, así que el límite se aplica en Supabase; ponerlo solo en el navegador no serviría, porque se puede saltar.

| Qué | Dónde se ajusta | Punto de partida |
|---|---|---|
| Iniciar sesión y renovarla | **Authentication > Rate Limits**, solicitudes de token | 50 cada 5 minutos por IP (10 por minuto). Supabase trae 150 |
| Crear usuario y recuperar contraseña | **Authentication > Rate Limits**, registros e inicios de sesión | Déjalo en 30 cada 5 minutos: ya es más estricto |
| Guardar formularios | `supabase/limites.sql` en **SQL Editor** | 10 por minuto por IP |

En el inicio de sesión, Supabase permite ráfagas de hasta 30 solicitudes tras un rato sin uso; eso no se puede cambiar.

Para cambiar el límite de los formularios, ejecuta en **SQL Editor**:

```sql
update private.limite set maximo = 20, ventana = interval '1 minute';
```

- **Súbelo** si aparece «Demasiadas solicitudes» con uso normal. Todos los equipos de un mismo Wi-Fi comparten IP y, por tanto, límite.
- **Bájalo** si ves abuso. Un valor menor que los registros que haces seguidos te bloquearía a ti.
- Consultar no cuenta: Supabase no permite contar las lecturas con este método. Tampoco cuentan las peticiones que la base de datos rechaza por otro motivo, por ejemplo sin haber iniciado sesión.

### Probar sin afectar a nadie

1. **Observar.** Cuenta sin rechazar. Usa la aplicación con normalidad durante una semana:

   ```sql
   update private.limite set modo = 'observar';
   ```

2. **Elegir el límite.** `pico` es el máximo de guardados que hizo cada IP en una ventana. Pon al menos el doble del pico normal y activa el límite:

   ```sql
   select * from private.solicitudes order by pico desc;
   update private.limite set maximo = 20, modo = 'bloquear';
   ```

   Los contadores de una IP se borran tras un día sin guardar: míralos a diario.

3. **Simular un bloqueo** con 203.0.113.10, una IP reservada para ejemplos que nadie usa. Ejecútalo completo; debe terminar en el error `ip_bloqueada` y no deja nada guardado:

   ```sql
   begin;
   select private.bloquear('203.0.113.10', interval '2 minutes', 'simulacro');
   select set_config('request.method', 'GET', true),
     set_config('request.headers', '{"cf-connecting-ip":"203.0.113.10"}', true);
   select private.limitar_solicitudes();
   rollback;
   ```

   Si después aparece «current transaction is aborted», ejecuta `rollback;`.

### Bloquear una IP por un tiempo

Impide consultar y guardar, y vence solo. La duración máxima es un día.

```sql
select private.bloquear('203.0.113.10', interval '15 minutes', 'motivo');
select * from private.bloqueos; -- ver
delete from private.bloqueos;   -- desbloquear a todas
```

Antes de bloquear, comprueba que no sea tu IP. Una IP de datos móviles puede ser compartida por muchas personas: usa tiempos cortos. El bloqueo no cubre la pantalla de inicio de sesión, que tiene su propio límite, pero quien entre no podrá ver ni guardar datos.

### Desactivar

Si algo falla (esto también apaga la restricción de orígenes de la sección 8):

```sql
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
```

La aplicación no usa IA. Si algún día se agrega, la clave no puede ir en el navegador: la llamada debe pasar por una función del servidor (Supabase Edge Function) con límite por usuario y tope de gasto.

## 5. Validación en el servidor

La aplicación valida en el navegador para avisar al instante, pero alguien podría enviar peticiones sin pasar por ella. Con `supabase/validacion.sql`, Postgres revisa cada guardado y rechaza montos, fechas, cuentas o pagos que no cumplan las reglas.

1. En **SQL Editor**, ejecuta todo `supabase/validacion.sql`. Antes comprueba tus datos guardados; si alguno no cumple, muestra el motivo y no instala nada.
2. Ejecuta todo `supabase/pruebas.sql`. Imita 28 peticiones, casi todas manipuladas, con usuarios ficticios que se deshacen al terminar. Todas las filas deben decir **bien**.

Para desactivarla:

```sql
drop trigger if exists validar_datos on public.datos_usuario;
```

Las reglas están en dos lugares. Si cambias `src/modelos`, las opciones o la versión de los datos, actualiza también `validacion.sql` y ejecútalo en Supabase **antes** de publicar. Una prueba automática avisa si faltan opciones o no coincide la versión.

## 6. Quién puede ver cada dato (RLS)

Los registros de todos están en `public.datos_usuario`, con una fila por persona. Las políticas de `supabase/esquema.sql` solo permiten leer, crear y cambiar la fila propia. Borrar no se permite, y sin iniciar sesión no hay acceso.

Para comprobarlo, ejecuta todo `supabase/pruebas-rls.sql` en **SQL Editor**. Actúa como dos usuarios ficticios, Ana y Luis, y deshace todo al terminar. Todas las filas deben decir **bien**.

Antes de cambiar una política en producción:

1. Crea otro proyecto gratis en Supabase, solo para pruebas.
2. Ejecuta ahí `esquema.sql`, el cambio y `pruebas-rls.sql`.
3. Si todo dice **bien**, aplica el cambio en el proyecto real y repite la prueba.

Si agregas una tabla, activa RLS, crea sus políticas y añade sus casos a `pruebas-rls.sql`. La prueba avisa si una tabla pública no tiene RLS, pero no conoce las reglas de las tablas nuevas.

## 7. Duración de las sesiones

- **Sin uso:** la aplicación se cierra a los 30 minutos y avisa un minuto antes. Si estaba cerrada, pide la contraseña al abrirla. Se cambia en `MINUTOS_SIN_USO`, en `src/configuracion/opciones.js`.
- **Máximo:** con `supabase/sesiones.sql`, Postgres deja de aceptar una sesión a los 7 días, aunque se use a diario.

El cierre por falta de uso ocurre en el navegador: protege un equipo desatendido, pero no a quien ya copió la sesión. Para eso está el máximo.

Para activar el máximo:

1. Publica primero la aplicación y ábrela en cada equipo para que se actualice.
2. Ejecuta todo `supabase/sesiones.sql` en **SQL Editor**. Nadie sale en ese momento: para las sesiones abiertas, los 7 días empiezan ahí.
3. Ejecuta todo `supabase/pruebas-sesiones.sql`. Usa usuarios ficticios y deshace todo. Las filas deben decir **bien**.

Para probar con tiempos cortos usa otro proyecto de Supabase, nunca el real: `update private.sesion_regla set maximo = interval '10 minutes', desde = now();` y `MINUTOS_SIN_USO = 2`.

Para desactivar el máximo:

```sql
drop policy if exists "sesion vigente" on public.datos_usuario;
```

## 8. Páginas que pueden usar la API (CORS)

Supabase responde a cualquier página web y no ofrece un ajuste documentado para limitarlo. `supabase/origenes.sql` rechaza en Postgres las peticiones de datos que no vengan de la página publicada o de `localhost:3000`.

1. Ejecuta todo `supabase/origenes.sql` en **SQL Editor**.
2. En el laptop, ejecuta `node supabase/pruebas-origenes.mjs`. Todas las líneas deben decir **bien**.
3. Abre la aplicación, registra un gasto y confirma que se guarda.

Si cambias de dominio, agrégalo **antes** de publicar ahí, sin barra final ni carpeta:

```sql
insert into private.origenes values ('https://mi-dominio.com');
```

Para desactivarlo, vacía la lista: `delete from private.origenes;`

- El origen no incluye la carpeta: cualquier página publicada en `edomgeteo.github.io` cuenta como permitida.
- Un programa que no sea un navegador puede inventar el origen. Los datos los protegen el inicio de sesión y las políticas RLS; esto es una capa más.
- No cubre el inicio de sesión, que Supabase atiende aparte.

## 9. Aplicación para Android (APK)

La carpeta `android/` contiene una aplicación pequeña que muestra la página publicada en su propia ventana. Las mejoras de la página llegan solas; solo hace falta un APK nuevo si cambia `android/`.

- Solo abre la página publicada y no acepta conexiones inseguras. Su único permiso es usar internet.
- Los PDF y las copias se guardan donde elijas.
- La sesión no se incluye en las copias automáticas de Android.

**Crear la firma (una sola vez).** En PowerShell, desde la carpeta del proyecto:

```powershell
& "C:\Program Files\Git\bin\bash.exe" android/crear-firma.sh
```

Crea `Documents\Firma control-gastos`. Guarda una copia privada: **sin esa clave no se puede actualizar el APK instalado**.

**Guardar los secretos.** En GitHub, **Settings > Environments > New environment**, crea `firma-apk` y limítalo a la rama `main` en **Deployment branches**. Agrega ahí dos secretos con el contenido de los archivos del mismo nombre: `APK_FIRMA_BASE64` y `APK_CLAVE`.

**Fabricar el APK.** **Actions > APK > Run workflow**, en `main`. Queda en **Releases**.

**Instalarlo.** Descarga `control-gastos.apk` en el celular, ábrelo y permite instalar desde esa fuente cuando Android lo pida.

**Deshacerlo.** Desinstala la aplicación. Los datos siguen en Supabase y la página sigue funcionando.

## Instalarla en el celular sin APK

- **Android (Chrome):** menú ⋮ > **Agregar a la pantalla principal** > **Instalar**.
- **iPhone (Safari):** Compartir > **Agregar a inicio**.

Se actualiza sola al abrirla o al volver a ella.

## Usarla sin internet

Después de abrirla una vez con señal, se puede abrir sin ella. Muestra los últimos datos vistos y permite registrar gastos, ingresos, transferencias y retiros. Se envían solos al volver la señal, y cada uno se guarda una sola vez. Los demás cambios y las copias de seguridad necesitan internet.

- **Qué queda en el equipo:** los últimos datos vistos y lo pendiente de enviar, sin cifrado propio. Protege el celular con bloqueo de pantalla.
- **Al cerrarse por falta de uso:** se borran los saldos y registros. Se conservan lo pendiente y los nombres de cuentas y categorías, para poder anotar sin entrar. Nunca se envía nada sin iniciar sesión.
- **Al cerrar sesión a mano:** se borra todo. Si hay pendientes, antes avisa.
- **Pendientes:** se pierden si se desinstala la aplicación o se borran sus datos antes de enviarlos.
- **Desactivarlo:** reemplaza `public/sw.js` por estas líneas y publica. Los pendientes se siguen enviando.

  ```js
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', (e) => e.waitUntil((async () => {
    for (const c of await caches.keys()) await caches.delete(c);
    await self.registration.unregister();
  })()));
  ```

  Quita también la línea de `preparar-sin-conexion.mjs` en `.github/workflows/publicar.yml`.

## Mantenimiento

- **Pausa:** el plan gratis pausa los proyectos tras cerca de una semana sin uso. Se reactivan desde el panel de Supabase.
- **Copias:** el plan gratis no incluye copias automáticas. Una vez al mes, usa **Configuración > Todos los registros > Descargar copia** en la aplicación. El archivo no lleva contraseña: guárdalo en un lugar privado.
- **Recuperar una copia:** reemplaza **todos** los datos actuales de esa persona. Descarga antes una copia de lo que hay. Después ejecuta en **SQL Editor**, con tu correo y el contenido completo del archivo:

  ```sql
  insert into public.datos_usuario as d (usuario_id, datos, version)
  select id, $copia$ PEGA AQUÍ EL ARCHIVO $copia$::jsonb, 1 from auth.users where email = 'TU CORREO'
  on conflict (usuario_id) do update set datos = excluded.datos, version = d.version + 1, actualizado = now()
  returning version, coalesce(private.problema(datos), 'copia válida') as resultado;
  ```

  Debe mostrar una fila con **copia válida**.
- **Biblioteca incluida:** `public/js/externo/supabase.js` es `@supabase/supabase-js` 2.120.1 (licencia MIT), sin modificar.
