// Versión en la nube: inicio de sesión con Supabase.
import { crearApiNube } from '../src/nube/api-nube.js';
import { crearApiAnotar, crearApiSinConexion, puedeAnotar } from '../src/nube/sin-conexion.js';
import { formularioAcceso } from './acceso.js';
import { usarNube } from './api.js';
import { SUPABASE_CLAVE_PUBLICA, SUPABASE_URL } from './configuracion-nube.js';
import { leerMotivo } from './inactividad.js';
import { hayRed } from './sin-conexion.js';

const ESPERA_CIERRE_MS = 4000;
const ESPERA_PETICION_MS = 12_000; // con mala señal, es mejor dejarlo pendiente que esperar sin fin

const MENSAJES = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  email_not_confirmed: 'Falta confirmar tu correo. Abre el enlace que te enviamos.',
  email_address_invalid: 'El correo no es válido.',
  email_address_not_authorized: 'Supabase no puede enviar correos a esa dirección. Crea el usuario desde su panel.',
  user_already_exists: 'Ya existe un usuario con ese correo.',
  signup_disabled: 'El registro de usuarios nuevos está cerrado.',
  weak_password: 'La contraseña es muy débil. Usa una más larga.',
  same_password: 'La contraseña nueva debe ser distinta a la anterior.',
  over_email_send_rate_limit: 'Se enviaron demasiados correos. Espera una hora y vuelve a probar.',
  over_request_rate_limit: 'Demasiados intentos desde esta conexión. Espera unos minutos y vuelve a probar.',
};

const CORREO = { nombre: 'correo', etiqueta: 'Correo', tipo: 'email', autocompletar: 'username' };
const NUEVA = [
  { nombre: 'contrasena', etiqueta: 'Contraseña', tipo: 'password', autocompletar: 'new-password', ayuda: 'Al menos 8 caracteres.' },
  { nombre: 'confirmacion', etiqueta: 'Repite la contraseña', tipo: 'password', autocompletar: 'new-password' },
];

/** Devuelve los datos de Supabase o lanza el error en español. */
function comprobar({ data, error }) {
  if (!error) return data;
  const mensaje = MENSAJES[error.code] ?? (error.status === 429 ? MENSAJES.over_request_rate_limit : null);
  if (mensaje) throw new Error(mensaje);
  console.error(error);
  throw new Error(error.name === 'AuthRetryableFetchError'
    ? 'No hay conexión con Supabase. Revisa tu internet o si el proyecto está pausado.'
    : 'No se pudo completar la operación. Inténtalo de nuevo.');
}

function validar({ correo, contrasena, confirmacion }) {
  const campos = {};
  if (correo !== undefined && (correo.length > 254 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(correo.trim()))) campos.correo = 'Escribe un correo válido.';
  if (contrasena !== undefined && confirmacion === undefined && !contrasena) campos.contrasena = 'Escribe tu contraseña.';
  if (confirmacion !== undefined) {
    if (contrasena.length < 8) campos.contrasena = 'Usa al menos 8 caracteres.';
    // Supabase solo admite 72 bytes; una tilde ocupa dos.
    else if (new TextEncoder().encode(contrasena).length > 72) campos.contrasena = 'La contraseña es demasiado larga. Usa máximo 72 caracteres.';
    else if (contrasena !== confirmacion) campos.confirmacion = 'Las contraseñas no coinciden.';
  }
  if (Object.keys(campos).length) throw Object.assign(new Error('Revisa los campos marcados.'), { campos });
}

function cargarBiblioteca() {
  return new Promise((resolver, rechazar) => {
    const script = document.createElement('script');
    script.src = 'js/externo/supabase.js';
    script.onload = resolver;
    script.onerror = () => rechazar(new Error('No se pudo cargar la aplicación. Revisa tu conexión.'));
    document.head.append(script);
  });
}

/**
 * Prepara la sesión. `alEntrar` recibe el usuario y si acaba de identificarse; `alVencer` se llama
 * si el servidor ya no acepta la sesión y `alAnotar`, para registrar sin haber entrado.
 * Pone en `contexto.salir` la función que cierra la sesión.
 */
export async function iniciarNube(vista, contexto, alEntrar, alVencer, alAnotar) {
  // Los enlaces de los correos vuelven con su resultado en la dirección.
  // Se lee antes de crear el cliente, que la limpia.
  const enlace = new URLSearchParams(location.hash.slice(1));
  const recuperando = enlace.get('type') === 'recovery';
  const enlaceVencido = enlace.has('error');
  const desdeEnlace = enlace.has('access_token');
  const pagina = location.origin + location.pathname;

  await cargarBiblioteca();
  const cliente = window.supabase.createClient(SUPABASE_URL, SUPABASE_CLAVE_PUBLICA, {
    global: { fetch: (url, o) => fetch(url, { ...o, signal: o?.signal ?? AbortSignal.timeout(ESPERA_PETICION_MS) }) },
  });
  let usuarioId = null;
  let apiActual = null;
  /** Usuario de la sesión guardada en este equipo, aunque no se pueda renovar sin internet. */
  const usuarioGuardado = () => {
    try {
      return JSON.parse(localStorage.getItem(cliente.auth.storageKey))?.user ?? null;
    } catch {
      return null;
    }
  };

  // Con `olvidar` también se borra lo que faltaba por enviar.
  contexto.salir = async (olvidar = false) => {
    usuarioId = null;
    apiActual?.cerrar(olvidar);
    // "local": cierra la sesión de este equipo y deja abiertos los demás.
    const cierre = cliente.auth.signOut({ scope: 'local' }).catch(() => {});
    await Promise.race([cierre, new Promise((listo) => { setTimeout(listo, ESPERA_CIERRE_MS); })]);
    // Sin conexión, la biblioteca conserva la sesión: se borra igual de este equipo.
    localStorage.removeItem(cliente.auth.storageKey);
  };

  async function entrar(usuario, recien = true) {
    usuarioId = usuario.id;
    const api = crearApiSinConexion((alActualizar) => crearApiNube(cliente, usuario.id, undefined, alActualizar),
      { almacen: localStorage, usuarioId: usuario.id, hayRed });
    apiActual = api;
    usarNube(async (...peticion) => {
      try {
        return await api(...peticion);
      } catch (error) {
        if (error.sesionVencida) alVencer(error.message);
        throw error;
      }
    });
    await alEntrar({ id: usuario.id, nombre: usuario.email }, recien);
  }

  const pantallas = {
    entrar: (texto = 'Entra con tu correo para ver tus cuentas y registros.') => formularioAcceso(vista, {
      titulo: 'Iniciar sesión',
      texto,
      campos: [CORREO, { nombre: 'contrasena', etiqueta: 'Contraseña', tipo: 'password', autocompletar: 'current-password' }],
      enlaces: [
        ...(puedeAnotar(localStorage) ? [['Anotar sin internet', () => {
          usarNube(crearApiAnotar(localStorage));
          alAnotar(() => pantallas.entrar());
        }]] : []),
        ['Aún no tengo usuario', () => pantallas.crear()], ['Olvidé mi contraseña', () => pantallas.recuperar()],
      ],
      alEnviar: async (v) => {
        validar(v);
        const { user } = comprobar(await cliente.auth.signInWithPassword({ email: v.correo.trim(), password: v.contrasena }));
        await entrar(user);
      },
    }),
    crear: () => formularioAcceso(vista, {
      titulo: 'Crear usuario',
      texto: 'Cada usuario tiene sus propias cuentas y registros.',
      campos: [CORREO, ...NUEVA],
      enlaces: [['Ya tengo usuario', () => pantallas.entrar()]],
      alEnviar: async (v) => {
        validar(v);
        const { user, session } = comprobar(await cliente.auth.signUp({
          email: v.correo.trim(), password: v.contrasena, options: { emailRedirectTo: pagina } }));
        if (session) await entrar(user);
        else pantallas.entrar('Te enviamos un correo. Abre su enlace para activar el usuario y después entra aquí.');
      },
    }),
    recuperar: () => formularioAcceso(vista, {
      titulo: 'Recuperar contraseña',
      texto: 'Te enviaremos un enlace para elegir una contraseña nueva.',
      campos: [CORREO],
      boton: 'Enviar enlace',
      enlaces: [['Volver', () => pantallas.entrar()]],
      alEnviar: async (v) => {
        validar(v);
        comprobar(await cliente.auth.resetPasswordForEmail(v.correo.trim(), { redirectTo: pagina }));
        pantallas.entrar('Si el correo tiene un usuario, recibirás un enlace para cambiar la contraseña.');
      },
    }),
    nueva: () => formularioAcceso(vista, {
      titulo: 'Elige una contraseña nueva',
      texto: 'La usarás la próxima vez que inicies sesión.',
      campos: NUEVA,
      boton: 'Guardar contraseña',
      alEnviar: async (v) => {
        validar(v);
        const { user } = comprobar(await cliente.auth.updateUser({ password: v.contrasena }));
        await entrar(user);
      },
    }),
  };

  // Sin internet no se puede renovar la sesión: se confía en la guardada, que solo abre la copia local.
  const guardado = usuarioGuardado();
  const { session } = guardado && !await hayRed()
    ? { session: { user: guardado } } : comprobar(await cliente.auth.getSession());
  if (recuperando && session) pantallas.nueva();
  else if (session) await entrar(session.user, desdeEnlace);
  else pantallas.entrar(enlaceVencido ? 'El enlace ya no es válido o venció. Pide uno nuevo.' : leerMotivo());

  // Si en otra pestaña se cierra la sesión o entra otra persona, se recarga
  // para no mostrar ni guardar datos de un usuario equivocado.
  cliente.auth.onAuthStateChange((_evento, nueva) => {
    // Sin internet llega una sesión vacía, pero la guardada sigue ahí.
    const id = nueva?.user.id ?? usuarioGuardado()?.id;
    if (usuarioId && id !== usuarioId) location.reload();
  });
}
