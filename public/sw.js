// Permite abrir la aplicación sin internet. Con señal siempre usa la versión publicada.
// Al publicar, herramientas/preparar-sin-conexion.mjs completa estas dos líneas.
const VERSION = '';
const ARCHIVOS = [];

const CACHE = `gastos-${VERSION}`;
const ESPERA_MS = 5000;
const sinRed = new Set(); // pantallas abiertas desde la copia: usan todos sus archivos de ella

self.addEventListener('install', (evento) => {
  if (!VERSION) return;
  evento.waitUntil((async () => {
    // Si GitHub todavía reparte la versión anterior, se intentará la próxima vez.
    const publicada = await (await fetch('version.txt', { cache: 'no-store' })).text();
    if (publicada.trim() !== VERSION) throw new Error('La versión nueva aún no está completa.');
    const cache = await caches.open(CACHE);
    await cache.addAll(ARCHIVOS.map((ruta) => new Request(ruta, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    for (const nombre of await caches.keys()) {
      if (nombre.startsWith('gastos-') && nombre !== CACHE) await caches.delete(nombre);
    }
    await self.clients.claim();
  })());
});

const guardado = (pedido) => caches.match(pedido, { ignoreSearch: true });

async function abrirPagina(evento) {
  try {
    const respuesta = await fetch(evento.request, { signal: AbortSignal.timeout(ESPERA_MS) });
    if (respuesta.status < 500) return respuesta;
  } catch {
    // Sin señal o demasiado lenta.
  }
  const copia = await guardado('./');
  if (!copia) return Response.error();
  sinRed.add(evento.resultingClientId);
  return copia;
}

async function pedirArchivo({ request, clientId }) {
  if (sinRed.has(clientId)) {
    const copia = await guardado(request);
    if (copia) return copia;
  }
  try {
    return await fetch(request);
  } catch (error) {
    const copia = await guardado(request);
    if (copia) return copia;
    throw error;
  }
}

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  // Solo los archivos de la aplicación. Los datos de Supabase nunca pasan por aquí.
  if (!VERSION || request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.url.split('?')[0].endsWith('/version.txt')) return; // dice si hay red y si hay versión nueva
  evento.respondWith(request.mode === 'navigate' ? abrirPagina(evento) : pedirArchivo(evento));
});
