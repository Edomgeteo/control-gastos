// Informes por día y semana, y generador de PDF.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codificar, medir, Pdf, repartir } from '../public/js/pdf.js';
import { periodoDe } from '../src/finanzas/fechas.js';
import { gasto, ingreso, preparar, transferencia } from './ayudas.js';

test('la semana va de lunes a domingo, también al cambiar de año', () => {
  for (const dia of ['2026-12-28', '2026-12-31', '2027-01-01', '2027-01-03']) {
    assert.deepEqual(periodoDe('semana', dia), { tipo: 'semana', desde: '2026-12-28', hasta: '2027-01-03' });
  }
  assert.equal(periodoDe('semana', '2027-01-04').desde, '2027-01-04');
  assert.deepEqual(periodoDe('mes', '2028-02-10'), { tipo: 'mes', desde: '2028-02-01', hasta: '2028-02-29' });
});

test('los informes por día y semana cuadran y solo incluyen su periodo', (t) => {
  const { api, iniciales } = preparar(t);
  iniciales(100_000, 50_000);
  // Domingo 8, lunes 9, miércoles 11, domingo 15 y lunes 16 de marzo de 2026.
  for (const m of [gasto('2026-03-08', 1_000), ingreso('2026-03-09', 80_000), gasto('2026-03-11', 7_000, 'salud', 'nequi'),
    transferencia('2026-03-11', 20_000), gasto('2026-03-15', 3_000), gasto('2026-03-16', 500)]) api('POST', 'movimientos', m);

  const semana = api('GET', 'informe/2026-03-12/semana');
  assert.deepEqual([semana.ingresos, semana.gastos, semana.saldoInicio, semana.saldoFinal], [80_000, 10_000, 149_000, 219_000]);
  assert.deepEqual(semana.dias.map((d) => d.fecha), ['2026-03-09', '2026-03-11', '2026-03-15']);
  assert.equal(semana.anterior.gastos, 1_000);

  const dia = api('GET', 'informe/2026-03-11/dia');
  assert.deepEqual([dia.ingresos, dia.gastos, dia.transferido, dia.anterior], [0, 7_000, 20_000, null]);
  for (const i of [semana, dia]) assert.ok(i.verificaciones.every((v) => v.correcto));
  assert.throws(() => api('GET', 'informe/2026-02-30/dia'), { estado: 400 });
});

test('el informe muestra los abonos del periodo y lo que falta', (t) => {
  const { api } = preparar(t);
  const { id } = api('POST', 'deudas', { acreedor: 'Juan', monto: 10_000, categoriaId: 'otros' });
  api('POST', `deudas/${id}/abonar`, { monto: 4_000, cuentaId: 'nequi', fecha: '2026-03-11' });
  assert.deepEqual(api('GET', 'informe/2026-03-11/dia').deudas, [{ id, nombre: 'Juan', monto: 4_000, pendiente: 6_000 }]);
  assert.equal(api('GET', 'informe/2026-03-12/dia').deudas[0].monto, 0);
});

test('el PDF tiene un índice correcto, varias hojas y textos seguros', () => {
  const pdf = new Pdf('Prueba (1)');
  pdf.tabla([{ titulo: 'Texto', parte: 3 }, { titulo: 'Monto', parte: 1, num: true }],
    Array.from({ length: 120 }, (_, i) => [`Año (ñandú) \\ ${i}`, '−$ 1.000']), ['Total', '$ 0']);
  const texto = Buffer.from(pdf.terminar('Pie')).toString('latin1');
  assert.ok(texto.startsWith('%PDF-1.4') && texto.endsWith('%%EOF\n'));
  assert.ok(pdf.hojas.length > 1);
  assert.equal(texto.split('(Texto) Tj').length - 1, pdf.hojas.length); // encabezado en cada hoja
  assert.ok(texto.includes('(Año \\(ñandú\\) \\\\ 0) Tj'));
  const posiciones = [...texto.matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
  assert.equal(posiciones.length, 5 + 2 * pdf.hojas.length);
  posiciones.forEach((p, i) => assert.ok(texto.startsWith(`${i + 1} 0 obj`, p)));
  for (const [, largo, contenido] of texto.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) {
    assert.equal(contenido.length, Number(largo));
  }
});

test('los textos del PDF se codifican y se reparten sin salirse', () => {
  assert.equal(codificar('2:05\u202fp.\u00a0m. −5 😀 ¿Sí?\n'), '2:05 p. m. -5 ? ¿Sí? ');
  assert.equal(codificar(codificar('— “a” 5 €…')), codificar('— “a” 5 €…'));
  assert.ok(!codificar('— “a” 5 €…').includes('?'));
  assert.equal(medir('á1', 10), medir('a1', 10));
  const largo = `Compra de ${'x'.repeat(120)} en la tienda`;
  const renglones = repartir(largo, 100, 9);
  assert.ok(renglones.every((r) => medir(r, 9) <= 100));
  assert.equal(renglones.join('').replaceAll(' ', ''), largo.replaceAll(' ', ''));
  assert.deepEqual(repartir('', 100, 9), ['']);
});
