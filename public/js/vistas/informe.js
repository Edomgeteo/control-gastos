// Informe detallado de un día, una semana o un mes, con descarga en PDF.
import { pedir } from '../api.js';
import { avisar, esCredito, nombreCuenta, opciones, tablaMovimientos } from '../componentes.js';
import { conSigno, esc, fecha, mes, periodo, pesos } from '../formato.js';
import { descargarPdf } from '../informe-pdf.js';
import { mesesConDatos } from './registros.js';

const TIPOS = { dia: 'Día', semana: 'Semana', mes: 'Mes' };
let tipo = 'mes';
let elegida = null; // una fecha dentro del periodo
let actual = null; // informe en pantalla, para el PDF

/** Mueve una fecha AAAA-MM-DD la cantidad de días indicada. */
const mover = (texto, dias) => new Date(Date.parse(`${texto}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

const sumar = (lista, campo) => lista.reduce((t, e) => t + e[campo], 0);
const porcentaje = (parte, total) =>
  `${((parte / total) * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
const tarjeta = (titulo, contenido) =>
  `<section class="tarjeta"><header><h2>${titulo}</h2></header>${contenido}</section>`;

function resumen(r) {
  const cifra = (titulo, valor, nota = '', color = valor < 0 ? 'negativo' : '') => `<div><p class="suave">${titulo}</p>
    <p class="cifra ${color}">${pesos(valor)}</p><p class="suave pequeno">${nota}</p></div>`;
  return `<div class="cifras">
    ${cifra('Ingresos', r.ingresos, `Salario: ${pesos(r.ingresosPorOrigen.salario)}<br>Oficios varios: ${pesos(r.ingresosPorOrigen.oficios)}`, 'positivo')}
    ${cifra('Gastos', r.gastos, `Suscripciones: ${pesos(sumar(r.suscripciones, 'monto'))}`, 'negativo')}
    ${cifra('Ingresos menos gastos', r.resultado)}
    ${cifra('Saldo final', r.saldoFinal, `Al inicio: ${pesos(r.saldoInicio)}`)}</div>`;
}

function comparacion(r) {
  if (!r.anterior) return '<p class="suave">No hay registros del periodo anterior para comparar.</p>';
  const conceptos = [
    ['Ingresos', 'ingresos'], ['Gastos', 'gastos'], ['Ingresos menos gastos', 'resultado'], ['Saldo final', 'saldoFinal'],
  ];
  const filas = conceptos.map(([texto, campo]) => {
    const antes = r.anterior[campo];
    const cambio = r[campo] - antes;
    const signo = cambio > 0 ? '+' : cambio < 0 ? '−' : '';
    // El porcentaje solo tiene sentido sobre una base positiva.
    const relativo = antes > 0 ? signo + porcentaje(Math.abs(cambio), antes) : '—';
    return `<tr><td>${texto}</td><td class="num">${pesos(antes)}</td><td class="num">${pesos(r[campo])}</td>
      <td class="num">${conSigno(cambio)}</td><td class="num">${relativo}</td></tr>`;
  }).join('');
  return `<div class="tabla"><table><thead><tr><th>Concepto</th><th class="num">${periodo(r.anterior)}</th>
    <th class="num">${periodo(r)}</th><th class="num">Cambio</th><th class="num">Cambio en %</th></tr></thead><tbody>${filas}</tbody></table></div>`;
}

function porCuenta(r) {
  const columnas = [['saldoInicio', 'Saldo al inicio'], ['ingresos', 'Ingresos'], ['gastos', 'Gastos'],
    ['recibido', 'Transferencias recibidas'], ['enviado', 'Transferencias enviadas'], ['saldoFinal', 'Saldo final']];
  const celdas = (valor) => columnas.map(([campo]) => `<td class="num">${pesos(valor(campo))}</td>`).join('');
  return `<div class="tabla"><table><thead><tr><th>Cuenta</th>${columnas.map(([, t]) => `<th class="num">${t}</th>`).join('')}</tr></thead>
    <tbody>${r.cuentas.map((c) => `<tr><td>${nombreCuenta(r.cuentas, c.id)}</td>${celdas((campo) => c[campo])}</tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td>${celdas((campo) => sumar(r.cuentas, campo))}</tr></tfoot></table></div>`;
}

function porCategoria(r) {
  if (!r.categorias.length) return '<p class="suave">No hay gastos en este periodo.</p>';
  const mayor = Math.max(...r.categorias.map((c) => c.monto), 1);
  const previa = (monto) => (r.anterior ? `<td class="num">${pesos(monto)}</td>` : '');
  return `<div class="tabla"><table><thead><tr><th>Categoría</th><th aria-label="Proporción"></th><th class="num">Gasto</th>
    <th class="num">% del total</th>${r.anterior ? '<th class="num">Periodo anterior</th>' : ''}</tr></thead>
    <tbody>${r.categorias.map((c) => `<tr><td>${esc(c.nombre)}</td>
      <td class="proporcion"><div class="barra" aria-hidden="true"><span style="width:${(c.monto / mayor) * 100}%"></span></div></td>
      <td class="num">${pesos(c.monto)}</td><td class="num">${r.gastos ? porcentaje(c.monto, r.gastos) : '—'}</td>${previa(c.montoAnterior)}</tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td></td><td class="num">${pesos(r.gastos)}</td><td></td>${previa(r.anterior?.gastos)}</tr></tfoot></table></div>`;
}

function porSuscripcion(r) {
  if (!r.suscripciones.length) return '<p class="suave">No hay pagos de suscripciones en este periodo.</p>';
  return `<div class="tabla"><table><thead><tr><th>Suscripción</th><th class="num">Pagos</th><th class="num">Total</th></tr></thead>
    <tbody>${r.suscripciones.map((s) => `<tr><td>${esc(s.nombre)}</td><td class="num">${s.cantidad}</td><td class="num">${pesos(s.monto)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${sumar(r.suscripciones, 'cantidad')}</td><td class="num">${pesos(sumar(r.suscripciones, 'monto'))}</td></tr></tfoot></table></div>`;
}

function porDia(r) {
  if (!r.dias.length) return '<p class="suave">No hay registros en este periodo.</p>';
  return `<div class="tabla"><table><thead><tr><th>Fecha</th><th class="num">Ingresos</th><th class="num">Gastos</th><th class="num">Diferencia</th></tr></thead>
    <tbody>${r.dias.map((d) => `<tr><td class="fecha">${fecha(d.fecha)}</td><td class="num ${d.ingresos ? 'positivo' : ''}">${pesos(d.ingresos)}</td>
      <td class="num ${d.gastos ? 'negativo' : ''}">${pesos(d.gastos)}</td><td class="num">${pesos(d.resultado)}</td></tr>`).join('')}</tbody></table></div>`;
}

function porDeuda(r) {
  return `<div class="tabla"><table><thead><tr><th>A quién</th><th class="num">Abonado en este periodo</th><th class="num">Falta a la fecha de hoy</th></tr></thead>
    <tbody>${r.deudas.map((d) => `<tr><td>${esc(d.nombre)}</td><td class="num">${pesos(d.monto)}</td><td class="num">${pesos(d.pendiente)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${pesos(sumar(r.deudas, 'monto'))}</td><td class="num">${pesos(sumar(r.deudas, 'pendiente'))}</td></tr></tfoot></table></div>`;
}

function verificacion(r) {
  const cuadra = r.verificaciones.every((v) => v.correcto);
  return `<details class="tarjeta" ${cuadra ? '' : 'open'}>
    <summary>${cuadra ? '✓ Los totales cuadran con los registros' : '<span class="negativo">✗ Hay totales que no cuadran</span>'}</summary>
    <ul>${r.verificaciones.map((v) => `<li>${v.correcto ? '✓' : '✗'} ${esc(v.texto)}</li>`).join('')}</ul></details>`;
}

function selector(r, estado) {
  const meses = [...new Set([elegida.slice(0, 7), ...mesesConDatos(estado)])].sort().reverse();
  const control = tipo === 'mes'
    ? `<select id="fecha-informe" aria-label="Mes">${opciones(meses.map((m) => [m, mes(m)]), elegida.slice(0, 7))}</select>`
    : `<input id="fecha-informe" type="date" aria-label="${tipo === 'dia' ? 'Día' : 'Un día de la semana'}" value="${elegida}" max="${estado.hoy}">`;
  return `<section class="tarjeta periodo">
    <div class="pestanas" role="group" aria-label="Ver por">${Object.entries(TIPOS).map(([clave, texto]) =>
    `<button type="button" data-tipo="${clave}" aria-pressed="${clave === tipo}">${texto}</button>`).join('')}</div>
    <div class="fila"><button type="button" class="boton neutro" data-mover="-1" aria-label="Periodo anterior">‹</button>${control}
      <button type="button" class="boton neutro" data-mover="1" aria-label="Periodo siguiente" ${r.hasta >= estado.hoy ? 'disabled' : ''}>›</button></div>
    <button type="button" class="boton" id="descargar-pdf">Descargar PDF</button></section>`;
}

export async function dibujar(estado) {
  elegida ??= estado.hoy;
  const r = await pedir('GET', `informe/${elegida}/${tipo}`);
  actual = r;
  return `
  <div class="encabezado"><div><h1>Informe por ${TIPOS[tipo].toLowerCase()}</h1><p>${periodo(r)}</p></div></div>
  ${selector(r, estado)}
  ${tarjeta('Resumen', `${resumen(r)}<p class="suave pequeno nota">Las transferencias y los retiros no cuentan como ingreso ni como gasto.${r.cuentas.some(esCredito) ? ' El saldo final ya descuenta lo que debes en tarjetas de crédito.' : ''}</p>`)}
  ${tipo === 'dia' ? '' : tarjeta('Día por día', porDia(r))}
  ${tarjeta('Por cuenta', porCuenta(r))}
  ${tarjeta('Gastos por categoría', porCategoria(r))}
  ${tarjeta('Por suscripción', porSuscripcion(r))}
  ${r.deudas.length ? tarjeta('Deudas por pagar', porDeuda(r)) : ''}
  ${tarjeta('Comparación con el periodo anterior', comparacion(r))}
  ${verificacion(r)}
  ${tarjeta('Registros', tablaMovimientos(r.movimientos, estado, { editable: false }))}`;
}

export function conectar(vista, redibujar, estado) {
  const cambiar = async (foco) => {
    await redibujar();
    document.querySelector(foco)?.focus();
  };
  vista.querySelector('#fecha-informe').addEventListener('change', (e) => {
    if (!e.target.value || e.target.value > estado.hoy) return;
    elegida = tipo === 'mes' ? `${e.target.value}-01` : e.target.value;
    cambiar('#fecha-informe');
  });
  vista.querySelectorAll('[data-tipo]').forEach((boton) => boton.addEventListener('click', () => {
    // Si se está viendo el periodo actual, el nuevo también contiene el día de hoy.
    if (actual.desde <= estado.hoy && estado.hoy <= actual.hasta) elegida = estado.hoy;
    tipo = boton.dataset.tipo;
    cambiar(`[data-tipo=${tipo}]`);
  }));
  vista.querySelectorAll('[data-mover]').forEach((boton) => boton.addEventListener('click', () => {
    elegida = boton.dataset.mover === '1' ? mover(actual.hasta, 1) : mover(actual.desde, -1);
    cambiar(`[data-mover="${boton.dataset.mover}"]`);
  }));
  vista.querySelector('#descargar-pdf').addEventListener('click', async () => {
    try {
      if (await descargarPdf(actual, estado)) avisar('Informe en PDF creado. Búscalo en tus descargas.');
    } catch (error) {
      console.error(error);
      avisar('No se pudo crear el PDF.', true);
    }
  });
}
