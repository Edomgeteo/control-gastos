// Configuración: cuentas y tarjetas, valores base y revisión de todos los registros.
import { tablaMovimientos, tablaSuscripciones } from '../componentes.js';
import { esc, pesos } from '../formato.js';
import { dibujar as cuentas } from './cuentas.js';

let pestana = 'cuentas';
export const elegirCuentas = () => { pestana = 'cuentas'; };

function valores(estado) {
  return `<section class="tarjeta"><header><div><h2>Salario base</h2><p class="suave">Se sugiere al registrar el salario.</p></div>
      <div class="fila"><span class="cifra">${pesos(estado.valoresBase.salario)}</span>
      <button class="boton chico" data-accion="editar-salario">Editar</button></div></header></section>
    <section class="tarjeta"><header><h2>Categorías de gasto</h2><button class="boton chico" data-accion="nueva-categoria">+ Categoría</button></header>
      <ul class="lista">${estado.categorias.map((c) => `<li><span class="detalle">${esc(c.nombre)}</span><div class="fila">
        <button class="boton neutro chico" data-accion="editar-categoria" data-id="${esc(c.id)}">Editar</button>
        <button class="boton neutro chico" data-accion="borrar-categoria" data-id="${esc(c.id)}">Borrar</button></div></li>`).join('')}</ul></section>`;
}

function registros(estado) {
  return `<section class="tarjeta"><header><div><h2>Copia de seguridad</h2><p class="suave">Descarga un archivo con todos tus datos. No lleva contraseña: guárdalo en un lugar privado.</p></div>
      <button class="boton chico" data-accion="descargar-copia">Descargar copia</button></header></section>
    <section class="tarjeta"><header><h2>Movimientos (${estado.movimientos.length})</h2></header>${tablaMovimientos(estado.movimientos, estado)}</section>
    <section class="tarjeta"><header><h2>Suscripciones (${estado.suscripciones.length})</h2></header>${tablaSuscripciones(estado)}</section>`;
}

const PESTANAS = {
  cuentas: ['Cuentas y tarjetas', cuentas],
  valores: ['Valores base', valores],
  registros: ['Todos los registros', registros],
};

export const dibujar = (estado) => `
  <div class="encabezado"><div><h1>Configuración</h1><p class="suave">Tus cuentas, tarjetas, valores base y registros.</p></div></div>
  <div class="pestanas" role="group" aria-label="Apartados">${Object.entries(PESTANAS).map(([clave, [texto]]) =>
    `<button data-pestana="${clave}" aria-pressed="${clave === pestana}">${texto}</button>`).join('')}</div>
  ${PESTANAS[pestana][1](estado)}`;

export function conectar(vista, redibujar) {
  vista.querySelectorAll('[data-pestana]').forEach((b) => b.addEventListener('click', async () => {
    pestana = b.dataset.pestana;
    await redibujar();
    document.querySelector(`[data-pestana="${pestana}"]`)?.focus();
  }));
}
