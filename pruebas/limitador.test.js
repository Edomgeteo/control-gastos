// Límite de solicitudes por IP: conteo, separación y respuesta real del servidor.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Limitador } from '../src/usuarios/limitador.js';

const IP = '192.168.1.5';

function preparar(maximos = { acceso: 2, formularios: 3 }) {
  const reloj = { ahora: 1_000_000 };
  const limitador = new Limitador(maximos, 60_000, () => reloj.ahora);
  return { reloj, limitador, pedir: (peticion, ip = IP) => () => limitador.comprobar(ip, ...peticion.split(' ')) };
}

test('bloquea al superar el máximo, dice cuánto esperar y se libera', () => {
  const { reloj, pedir, limitador } = preparar();
  pedir('POST sesion')();
  pedir('POST usuarios')(); // crear usuario y entrar comparten el límite
  reloj.ahora += 15_000;
  assert.throws(pedir('POST sesion'), { estado: 429, espera: 45, message: 'Demasiadas solicitudes. Espera 45 s y vuelve a probar.' });
  reloj.ahora += 45_000;
  pedir('POST sesion')();
  assert.equal(limitador.conteos.size, 1); // los conteos vencidos no se acumulan
});

test('cuenta por separado cada IP y el acceso de los formularios', () => {
  const { pedir } = preparar();
  for (let i = 0; i < 2; i++) pedir('POST sesion')();
  assert.throws(pedir('POST sesion'), { estado: 429 });
  pedir('POST sesion', '192.168.1.6')();
  for (const p of ['POST movimientos', 'PUT cuentas/nequi', 'DELETE movimientos/1']) pedir(p)();
  assert.throws(pedir('POST deudas'), { estado: 429 });
});

test('no limita consultas, el simulador ni cerrar sesión', () => {
  const { pedir } = preparar({ acceso: 1, formularios: 1 });
  for (const p of ['GET estado', 'POST simulador', 'DELETE sesion']) for (let i = 0; i < 20; i++) pedir(p)();
});

test('el servidor responde 429 con Retry-After y el mensaje', async (t) => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'limite-'));
  const puerto = 20_000 + (process.pid % 20_000);
  const servidor = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PUERTO: puerto, CARPETA_DATOS: carpeta, LIMITE_ACCESO: 2, LIMITE_FORMULARIOS: 'x' },
  });
  t.after(async () => {
    const cerrado = new Promise((r) => { servidor.once('exit', r); });
    servidor.kill();
    await cerrado;
    fs.rmSync(carpeta, { recursive: true, force: true });
  });
  await new Promise((listo, mal) => { servidor.stdout.once('data', listo); servidor.once('exit', mal); });
  const enviar = (ruta) => fetch(`http://localhost:${puerto}/api/${ruta}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.0.${Math.random()}` }, body: '{}',
  });
  // Inventar X-Forwarded-For no cambia la IP que se cuenta.
  assert.deepEqual([(await enviar('sesion')).status, (await enviar('sesion')).status], [401, 401]);
  const r = await enviar('sesion');
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get('retry-after')) > 0);
  assert.match((await r.json()).error, /^Demasiadas solicitudes\. Espera \d+ s/);
  // Un valor inválido en la configuración deja el límite normal de 10.
  for (let i = 0; i < 10; i++) assert.equal((await enviar('movimientos')).status, 401);
  assert.equal((await enviar('movimientos')).status, 429);
});
