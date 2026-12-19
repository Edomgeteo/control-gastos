// Cierre por falta de uso, con reloj simulado.
import assert from 'node:assert/strict';
import test from 'node:test';
import { MINUTOS_SIN_USO } from '../src/configuracion/opciones.js';
import { crearApiNube } from '../src/nube/api-nube.js';
import { Actividad, vigilar } from '../public/js/inactividad.js';

const MINUTO = 60_000;

function preparar(t) {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const guardado = new Map();
  const almacen = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v) };
  const pagina = new EventTarget();
  const avisos = [];
  pagina.body = { append: (e) => avisos.push(e) };
  pagina.createElement = () => ({ abierto: false, setAttribute() {}, matches() { return this.abierto; }, togglePopover(si) { this.abierto = si; } });
  globalThis.document = pagina;
  t.after(() => { delete globalThis.document; });
  const r = { cierres: 0, usos: 0, avisos, almacen };
  r.abrir = (id = 'ana') => vigilar(new Actividad(id, MINUTOS_SIN_USO, almacen), { alCerrar: () => r.cierres++, alUsar: () => r.usos++ });
  r.pasar = (minutos) => t.mock.timers.tick(minutos * MINUTO);
  r.tocar = () => pagina.dispatchEvent(new Event('pointerdown'));
  r.volver = () => pagina.dispatchEvent(new Event('visibilitychange'));
  return r;
}

test('avisa un minuto antes y cierra una sola vez', (t) => {
  const r = preparar(t);
  r.abrir();
  r.pasar(MINUTOS_SIN_USO - 2);
  assert.equal(r.avisos[0].abierto, false);
  r.pasar(1);
  assert.equal(r.avisos[0].abierto, true);
  assert.equal(r.cierres, 0);
  r.pasar(1);
  assert.equal(r.avisos[0].abierto, false);
  r.pasar(10);
  assert.equal(r.cierres, 1);
});

test('usarla la mantiene abierta y quita el aviso', (t) => {
  const r = preparar(t);
  r.abrir();
  for (let i = 0; i < 5; i++) {
    r.pasar(MINUTOS_SIN_USO - 0.5);
    r.tocar();
    assert.equal(r.avisos[0].abierto, false);
  }
  assert.equal(r.cierres, 0);
  assert.equal(r.usos, 5);
});

test('tocar la pantalla después del tiempo no revive la sesión', (t) => {
  const r = preparar(t);
  r.abrir();
  t.mock.timers.setTime(1_000_000 + MINUTOS_SIN_USO * MINUTO); // equipo suspendido: el reloj no avisó
  r.tocar();
  r.volver();
  assert.equal(r.cierres, 1);
  assert.ok(new Actividad('ana', MINUTOS_SIN_USO, r.almacen).restante <= 0);
});

test('la actividad se comparte entre pestañas, pero no entre personas', (t) => {
  const r = preparar(t);
  r.abrir();
  r.pasar(MINUTOS_SIN_USO - 5);
  new Actividad('ana', MINUTOS_SIN_USO, r.almacen).anotar(); // otra pestaña
  r.pasar(20);
  assert.equal(r.cierres, 0);
  assert.equal(new Actividad('ana', MINUTOS_SIN_USO, r.almacen).restante, (MINUTOS_SIN_USO - 20) * MINUTO);
  assert.equal(new Actividad('luis', MINUTOS_SIN_USO, r.almacen).restante, MINUTOS_SIN_USO * MINUTO);
});

test('la aplicación reconoce que el servidor ya no acepta la sesión', async () => {
  const error = { code: 'sesion_vencida', message: 'Tu sesión venció.' };
  const consulta = { select: () => consulta, eq: () => consulta, maybeSingle: async () => ({ data: null, error }) };
  await assert.rejects(crearApiNube({ from: () => consulta }, 'ana')('GET', 'estado'), { sesionVencida: true, message: error.message });
});
