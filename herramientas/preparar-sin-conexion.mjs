// Escribe en sw.js la versión y los archivos que se guardan para abrir sin internet.
// Uso: node herramientas/preparar-sin-conexion.mjs <carpeta del sitio> <versión>
import fs from 'node:fs';
import path from 'node:path';

const [, , sitio, version] = process.argv;
if (!/^[\w.-]+$/.test(version ?? '')) throw new Error('Falta la versión.');
const archivos = fs.readdirSync(sitio, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.(js|css|svg|png|webmanifest)$/.test(e.name) && e.name !== 'sw.js')
  .map((e) => path.relative(sitio, path.join(e.parentPath, e.name)).replaceAll('\\', '/'))
  .sort();

const ruta = path.join(sitio, 'sw.js');
let texto = fs.readFileSync(ruta, 'utf8');
for (const [antes, despues] of [
  ["const VERSION = '';", `const VERSION = '${version}';`],
  ['const ARCHIVOS = [];', `const ARCHIVOS = ${JSON.stringify(['./', ...archivos])};`],
]) {
  if (!texto.includes(antes)) throw new Error(`sw.js no contiene: ${antes}`);
  texto = texto.replace(antes, () => despues);
}
fs.writeFileSync(ruta, texto);
console.log(`${archivos.length + 1} archivos para abrir sin internet`);
