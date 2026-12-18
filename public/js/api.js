// Acceso a los datos: servidor local o, si está configurada, la nube.
let enNube = null;

/** Sustituye el servidor local por la API de Supabase. */
export function usarNube(api) {
  enNube = api;
}

let usuarioId = null;

/** Indica de quién son los datos que muestra esta pestaña. */
export function usarUsuario(id) {
  usuarioId = id;
}

export async function pedir(metodo, ruta, cuerpo) {
  if (enNube) return enNube(metodo, ruta, cuerpo);
  let respuesta;
  try {
    respuesta = await fetch(`/api/${ruta}`, {
      method: metodo,
      headers: {
        ...(metodo === 'GET' ? {} : { 'Content-Type': 'application/json' }),
        ...(usuarioId ? { 'X-Usuario': usuarioId } : {}),
      },
      body: metodo === 'GET' ? undefined : JSON.stringify(cuerpo ?? {}),
    });
  } catch {
    throw new Error('No hay conexión con la aplicación. Comprueba que el servidor siga abierto.');
  }
  const datos = await respuesta.json();
  // La sesión terminó: al recargar aparece la pantalla de acceso.
  if (respuesta.status === 401 && usuarioId) location.reload();
  if (!respuesta.ok) throw Object.assign(new Error(datos.error), { campos: datos.campos });
  return datos;
}
