// Descargas: en el navegador usan un enlace; en la aplicación Android, se le entregan a ella.
import assert from 'node:assert/strict';
import test from 'node:test';

const enlaces = [];
globalThis.window = globalThis;
globalThis.document = {
  getElementById: () => ({ addEventListener() {} }),
  addEventListener() {},
  createElement: () => ({ click() { enlaces.push(this.download); }, remove() {} }),
  body: { append() {} },
};
const { descargar } = await import('../public/js/componentes.js');

test('en Android entrega el archivo completo, sin crear un enlace', async (t) => {
  const recibidos = [];
  globalThis.AppAndroid = { guardar: (...datos) => recibidos.push(datos) };
  t.after(() => delete globalThis.AppAndroid);
  const texto = JSON.stringify({ nota: 'Café ñ 👍 "x"'.repeat(5000) });
  assert.equal(await descargar(texto, 'application/json', 'copia.json'), false);
  const [[nombre, tipo, base64]] = recibidos;
  assert.deepEqual([nombre, tipo], ['copia.json', 'application/json']);
  assert.equal(Buffer.from(base64, 'base64').toString('utf8'), texto);
  assert.deepEqual(enlaces, []);
});

test('en el navegador sigue usando las descargas', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(await descargar('{}', 'application/json', 'copia.json'), true);
  assert.deepEqual(enlaces, ['copia.json']);
});
