# Publicar con Supabase y GitHub Pages

Al terminar, la aplicación se abre desde cualquier equipo en una dirección `https://`, sin terminal.

## 1. Supabase

1. En <https://supabase.com/dashboard>, crea un proyecto. Guarda la contraseña de la base de datos; la aplicación no la usa.
2. Abre **SQL Editor**, pega todo el contenido de `supabase/esquema.sql` y pulsa **Run**.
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

Si algo falla, desactívalo:

```sql
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
```

La aplicación no usa IA. Si algún día se agrega, la clave no puede ir en el navegador: la llamada debe pasar por una función del servidor (Supabase Edge Function) con límite por usuario y tope de gasto.

## Instalarla en el celular

- **Android (Chrome):** menú ⋮ > **Agregar a la pantalla principal** > **Instalar**.
- **iPhone (Safari):** Compartir > **Agregar a inicio**.

La aplicación instalada también necesita internet. Se actualiza sola al abrirla o al volver a ella.

## Mantenimiento

- **Pausa:** el plan gratis pausa los proyectos tras cerca de una semana sin uso. Se reactivan desde el panel de Supabase.
- **Copias:** el plan gratis no incluye copias automáticas. Descarga de vez en cuando la tabla `datos_usuario` desde **Table Editor**.
- **Biblioteca incluida:** `public/js/externo/supabase.js` es `@supabase/supabase-js` 2.120.1 (licencia MIT), sin modificar.
