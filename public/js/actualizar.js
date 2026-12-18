// Pone al día la aplicación cuando se publica una versión nueva. Hace falta porque la
// aplicación instalada puede quedar abierta en segundo plano con la versión anterior.
const CLAVE = 'version-aplicacion';

/** `puede()` indica si recargar ahora no interrumpe nada. */
export async function buscarActualizacion(puede) {
  try {
    const respuesta = await fetch('version.txt', { cache: 'no-store' });
    if (!respuesta.ok) return; // la versión local no tiene este archivo
    const nueva = (await respuesta.text()).trim();
    if (!nueva || localStorage.getItem(CLAVE) === nueva || !puede()) return;
    // Vuelve a bajar los archivos en uso, sin aceptar copias guardadas.
    const base = new URL('.', location.href).href;
    const archivos = performance.getEntriesByType('resource').map((e) => e.name)
      .filter((url) => url.startsWith(base) && /\.(js|css|svg)$/.test(url));
    const bajados = await Promise.all([...new Set([location.pathname, ...archivos])].map((url) => fetch(url, { cache: 'reload' })));
    if (!bajados.every((r) => r.ok) || !puede()) return;
    localStorage.setItem(CLAVE, nueva); // se anota antes de recargar para no repetirlo sin fin
    location.reload();
  } catch {
    // Sin conexión: se intentará la próxima vez que se abra.
  }
}
