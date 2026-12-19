// Punto de entrada: servidor HTTP local que entrega la interfaz y la API.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { crearAcceso } from './src/api/acceso.js';
import { CARPETA_DATOS, CARPETA_PUBLICA, LIMITES, LIMITE_VENTANA_MS, PUERTO, RAIZ } from './src/configuracion/configuracion.js';
import { direccionesLocales } from './src/configuracion/red.js';
import { Limitador } from './src/usuarios/limitador.js';
import { Sesiones } from './src/usuarios/sesiones.js';
import { Usuarios } from './src/usuarios/usuarios.js';

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const TAMANO_MAXIMO = 1_000_000;
// Con --celular la aplicación también se abre desde otros equipos de la misma red.
const MODO_CELULAR = process.argv.includes('--celular');

/** Solo se aceptan las direcciones propias; se consultan cada vez porque el Wi-Fi puede cambiar. */
function anfitrionValido(anfitrion) {
  const propias = ['localhost', '127.0.0.1', ...(MODO_CELULAR ? direccionesLocales() : [])];
  return propias.some((d) => anfitrion === `${d}:${PUERTO}`);
}

function fallo(estado, mensaje) {
  return Object.assign(new Error(mensaje), { estado });
}

function responderJson(res, estado, contenido, cookie) {
  if (cookie) res.setHeader('Set-Cookie', cookie);
  res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(contenido));
}

async function leerCuerpo(req) {
  // Exigir JSON impide que otra página web envíe formularios a esta aplicación.
  if (!req.headers['content-type']?.startsWith('application/json')) throw fallo(415, 'Se esperaba contenido JSON.');
  const partes = [];
  let tamano = 0;
  for await (const parte of req) {
    tamano += parte.length;
    if (tamano > TAMANO_MAXIMO) throw fallo(413, 'La petición es demasiado grande.');
    partes.push(parte);
  }
  let cuerpo;
  try {
    cuerpo = JSON.parse(Buffer.concat(partes).toString('utf8') || '{}');
  } catch {
    throw fallo(400, 'El contenido enviado no es JSON válido.');
  }
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) throw fallo(400, 'Se esperaba un objeto JSON.');
  return cuerpo;
}

function leerRuta(url) {
  try {
    return decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    throw fallo(400, 'La dirección no es válida.');
  }
}

async function servirArchivo(res, ruta) {
  // La versión en la nube ejecuta en el navegador los módulos de src/.
  const base = ruta.startsWith('/src/') ? RAIZ : CARPETA_PUBLICA;
  const archivo = path.join(base, ruta === '/' ? 'index.html' : ruta);
  if (!archivo.startsWith((base === RAIZ ? path.join(RAIZ, 'src') : base) + path.sep)) throw fallo(404, 'Archivo no encontrado.');
  const contenido = await fs.readFile(archivo).catch(() => {
    throw fallo(404, 'Archivo no encontrado.');
  });
  res.writeHead(200, {
    'Content-Type': TIPOS[path.extname(archivo)] ?? 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  res.end(contenido);
}

let atender;
try {
  atender = crearAcceso(new Usuarios(CARPETA_DATOS), new Sesiones());
} catch (error) {
  console.error(`\n${error.message}\n`);
  process.exit(1);
}

const limitador = new Limitador(LIMITES, LIMITE_VENTANA_MS);

const servidor = http.createServer(async (req, res) => {
  try {
    if (!anfitrionValido(req.headers.host)) throw fallo(403, 'Dirección no permitida.');
    const ruta = leerRuta(req.url);
    if (!ruta.startsWith('/api/')) return await servirArchivo(res, ruta);
    // Antes de leer el contenido o comprobar contraseñas, que es lo costoso. Se usa la IP de la
    // conexión y no X-Forwarded-For, que cualquiera puede inventar.
    limitador.comprobar(req.socket.remoteAddress, req.method, ruta.slice(5));
    const cuerpo = req.method === 'GET' ? undefined : await leerCuerpo(req);
    const esEsteEquipo = req.socket.remoteAddress === '127.0.0.1';
    const { contenido, cookie } = atender(req.method, ruta.slice(5), cuerpo, req.headers, esEsteEquipo);
    responderJson(res, 200, contenido, cookie);
  } catch (error) {
    if (!error.estado) console.error(error);
    if (error.espera) res.setHeader('Retry-After', error.espera);
    responderJson(res, error.estado ?? 500, {
      error: error.estado ? error.message : 'Ocurrió un error inesperado. Revisa la consola del servidor.',
      campos: error.campos,
    });
  }
});

servidor.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `El puerto ${PUERTO} está ocupado. Cierra la otra aplicación o usa otro puerto (variable PUERTO).`
    : error);
  process.exit(1);
});

// Sin --celular solo escucha en este computador.
servidor.listen(PUERTO, MODO_CELULAR ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Control de gastos disponible en http://localhost:${PUERTO}`);
  if (MODO_CELULAR) {
    const direcciones = direccionesLocales();
    if (direcciones.length) console.log('En tu celular, conectado al mismo Wi-Fi, abre:');
    else console.log('No hay conexión a una red. Conéctate al Wi-Fi para usar el celular.');
    direcciones.forEach((d) => console.log(`  http://${d}:${PUERTO}`));
  } else {
    console.log('Para usarla también en el celular: node server.js --celular');
  }
  console.log(`Datos guardados en ${CARPETA_DATOS}`);
  console.log('Presiona Ctrl + C para cerrar.');
});
