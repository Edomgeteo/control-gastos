// Entradas inválidas e intentos de inyección en cada tipo de campo.
import assert from 'node:assert/strict';
import test from 'node:test';
import { esc } from '../public/js/formato.js';
import { codificar } from '../public/js/pdf.js';
import { HOY, gasto, ingreso, preparar, suscripcion } from './ayudas.js';

const ATAQUES = [
  "'; drop table datos_usuario; --",
  "' or '1'='1",
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  '${7*7} {{7*7}}',
  '../../datos/usuarios.json',
];

/** Comprueba que el campo se rechaza y que no se guardó nada. */
function rechaza({ api, almacen }, ruta, valida, campo, valores) {
  const antes = JSON.stringify(almacen.datos);
  for (const valor of valores) {
    assert.throws(() => api('POST', ruta, { ...valida, [campo]: valor }), (e) => e.estado === 400 && campo in e.campos,
      `${campo} aceptó ${JSON.stringify(valor) ?? valor}`);
  }
  assert.equal(JSON.stringify(almacen.datos), antes);
}

test('montos: solo enteros positivos dentro del límite', (t) => {
  rechaza(preparar(t), 'movimientos', gasto(HOY, 1), 'monto',
    [undefined, null, '', 0, -1, 1.5, NaN, Infinity, 1e13, '5000', '1 or 1=1', [5000], { $gt: 0 }, true]);
});

test('fechas y horas: formato exacto, existentes y como texto', (t) => {
  const p = preparar(t);
  rechaza(p, 'movimientos', gasto(HOY, 1), 'fecha',
    ['', '2026-02-30', '20/03/2026', '2026-03-21', `${HOY}' or 1=1`, `${HOY}\n`, [HOY], 20260320]);
  rechaza(p, 'movimientos', gasto(HOY, 1), 'hora', ['24:00', '9:5', '10:00<b>', '10:00\n', ['10:00'], 1000, {}]);
});

test('listas: solo opciones que existen', (t) => {
  const p = preparar(t);
  const malas = [...ATAQUES, '', null, '__proto__', 'constructor', ['ahorros']];
  rechaza(p, 'movimientos', gasto(HOY, 1), 'cuentaId', malas);
  rechaza(p, 'movimientos', gasto(HOY, 1), 'categoriaId', malas);
  rechaza(p, 'movimientos', ingreso(HOY, 1), 'origen', malas);
  rechaza(p, 'movimientos', gasto(HOY, 1), 'tipo', malas);
  rechaza(p, 'suscripciones', suscripcion(), 'periodicidad', malas);
  rechaza(p, 'cuentas', { nombre: 'Otra', tipo: 'ahorros', saldoInicial: 0 }, 'color', malas.filter((m) => m !== null));
  rechaza(p, 'suscripciones', suscripcion(), 'esencial', ['true', 1, {}]);
});

test('textos: tipo, largo y obligatorios', (t) => {
  const p = preparar(t);
  rechaza(p, 'categorias', {}, 'nombre', ['', '   ', '\u200b\u202e', 'x'.repeat(41), 5, {}, ['a']]);
  rechaza(p, 'movimientos', gasto(HOY, 1), 'descripcion', ['x'.repeat(121), { a: 1 }]);
});

test('textos: quita caracteres invisibles y conserva tildes, símbolos y emojis', (t) => {
  const { api } = preparar(t);
  const guardar = (nombre) => api('POST', 'categorias', { nombre }).nombre;
  assert.equal(guardar(' Uno\u0000\ndos\u202e\u200b\ud800 '), 'Uno  dos');
  assert.equal(guardar('Cafe\u0301 & «Ñoño» 50 % 👨‍👩‍👧 ❤️'), 'Café & «Ñoño» 50 % 👨‍👩‍👧 ❤️');
});

test('la inyección se guarda como texto corriente y sale escapada', (t) => {
  const { api, almacen } = preparar(t);
  for (const ataque of ATAQUES) {
    const { id } = api('POST', 'movimientos', { ...gasto(HOY, 1), descripcion: ataque });
    assert.equal(almacen.datos.movimientos.find((m) => m.id === id).descripcion, ataque);
    assert.doesNotMatch(esc(ataque), /[<>"']/);
  }
  assert.equal(almacen.datos.movimientos.length, ATAQUES.length);
  assert.equal(codificar('a\nb\u0000'), 'a b ');
});

test('los campos que no existen se ignoran', (t) => {
  const { api } = preparar(t);
  const malo = JSON.parse('{"__proto__":{"admin":true},"id":"elegido","deudaId":"x","suscripcionId":"y","admin":true}');
  const m = api('POST', 'movimientos', { ...malo, ...gasto(HOY, 1) });
  assert.notEqual(m.id, 'elegido');
  for (const campo of ['deudaId', 'suscripcionId', 'admin']) assert.equal(m[campo], undefined);
  assert.equal({}.admin, undefined);
});

test('rutas e identificadores inventados no encuentran nada', (t) => {
  const { api } = preparar(t);
  for (const id of ["1' or '1'='1", '__proto__', 'constructor', '%2e%2e']) {
    assert.throws(() => api('DELETE', `movimientos/${id}`), { estado: 404 });
  }
  assert.throws(() => api('GET', "informe/2026-03' or 1=1"), { estado: 400 });
  assert.throws(() => api('GET', 'informe/2026-02-30/dia'), { estado: 400 });
  assert.throws(() => api('GET', 'toString'), { estado: 404 });
});

test('simulador: valida los pagos de prueba y limita su cantidad', (t) => {
  const { api } = preparar(t);
  const extra = { nombre: 'Prueba', monto: 1, fecha: HOY, cuentaId: 'ahorros', esencial: false };
  assert.throws(() => api('POST', 'simulador', { dias: 30, extras: [{ ...extra, cuentaId: ATAQUES[0] }] }), { estado: 400 });
  assert.throws(() => api('POST', 'simulador', { dias: 30, extras: Array(51).fill(extra) }), { estado: 400 });
  for (const dias of [1e9, -1, '30', null]) assert.throws(() => api('POST', 'simulador', { dias }), { estado: 400 });
});
