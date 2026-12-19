// Orígenes: el servidor local solo atiende a su propia página y la aplicación explica el rechazo de Supabase.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { crearApiNube } from '../src/nube/api-nube.js';

const PUERTO = 3941;
const PROPIO = `http://localhost:${PUERTO}`;
const RAIZ = path.resolve(import.meta.dirname, '..');

async function arrancar(t) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'origenes-'));
  const servidor = spawn(process.execPath, ['server.js'], { cwd: RAIZ, env: { ...process.env, PUERTO, CARPETA_DATOS: carpeta } });
  t.after(async () => {
    const cerrado = new Promise((r) => { servidor.once('exit', r); });
    servidor.kill();
    await cerrado;
    fs.rmSync(carpeta, { recursive: true, force: true });
  });
  await new Promise((listo, mal) => { servidor.stdout.once('data', listo); servidor.once('exit', mal); });
  return (method, ruta, headers, cuerpo) => new Promise((listo, mal) => {
    http.request(`${PROPIO}/api/${ruta}`, { method, headers }, (r) => {
      r.resume().on('end', () => listo({ estado: r.statusCode, cabeceras: r.headers }));
    }).on('error', mal).end(cuerpo);
  });
}

test('el servidor local no da permiso a otras páginas', async (t) => {
  const pedir = await arrancar(t);
  const cuentas = { nombre: 'Ana', contrasena: 'x'.repeat(12), confirmacion: 'x'.repeat(12) };
  const propia = await pedir('POST', 'usuarios', { origin: PROPIO, 'content-type': 'application/json' }, JSON.stringify(cuentas));
  assert.equal(propia.estado, 200);
  assert.match(propia.cabeceras['set-cookie'][0], /SameSite=Strict/); // otra página no puede usar la sesión

  for (const origin of ['https://sitio-ajeno.example', 'http://localhost:4000', 'null']) {
    // Consulta previa del navegador: sin permiso explícito, no envía la petición real.
    const previa = await pedir('OPTIONS', 'movimientos', {
      origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' });
    assert.ok(previa.estado >= 400);
    // Un formulario simple no necesita consulta previa, pero no puede enviar JSON.
    const formulario = await pedir('POST', 'sesion', { origin, 'content-type': 'text/plain' }, JSON.stringify(cuentas));
    assert.equal(formulario.estado, 415);
    const lectura = await pedir('GET', 'estado', { origin });
    assert.equal(lectura.estado, 401);
    for (const r of [previa, formulario, lectura]) assert.equal(r.cabeceras['access-control-allow-origin'], undefined);
  }
  // Un dominio ajeno que apunte a este equipo tampoco sirve.
  assert.equal((await pedir('GET', 'sesion', { host: `sitio-ajeno.example:${PUERTO}` })).estado, 403);
});

test('la aplicación explica que su dirección no está permitida', async () => {
  const error = { code: 'origen_no_permitido', message: 'Esta dirección no tiene permiso.' };
  const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: async () => ({ data: null, error }) };
  await assert.rejects(crearApiNube({ from: () => consulta }, 'ana')('GET', 'estado'), { message: error.message });
});

test('origenes.sql permite la página publicada y el puerto local, y nada abierto a todos', () => {
  const sql = fs.readFileSync(path.join(RAIZ, 'supabase/origenes.sql'), 'utf8');
  const lista = [...sql.match(/insert into private\.origenes values\n[\s\S]*?on conflict/)[0].matchAll(/\('([^']+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(lista, ['https://edomgeteo.github.io', 'http://localhost:3000', 'http://127.0.0.1:3000']);
});
