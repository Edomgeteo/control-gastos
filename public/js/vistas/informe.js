// Informe mensual detallado.
import { pedir } from '../api.js';
import { opciones, tablaMovimientos } from '../componentes.js';
import { conSigno, esc, mes, pesos } from '../formato.js';
import { mesesConDatos } from './registros.js';

let elegido = null;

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
  if (!r.anterior) return '<p class="suave">No hay registros del mes anterior para comparar.</p>';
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
  return `<div class="tabla"><table><thead><tr><th>Concepto</th><th class="num">${mes(r.anterior.mes)}</th>
    <th class="num">${mes(r.mes)}</th><th class="num">Cambio</th><th class="num">Cambio en %</th></tr></thead><tbody>${filas}</tbody></table></div>`;
}

function porCuenta(r) {
  const columnas = [['saldoInicio', 'Saldo al inicio'], ['ingresos', 'Ingresos'], ['gastos', 'Gastos'],
    ['recibido', 'Transferencias recibidas'], ['enviado', 'Transferencias enviadas'], ['saldoFinal', 'Saldo final']];
  const celdas = (valor) => columnas.map(([campo]) => `<td class="num">${pesos(valor(campo))}</td>`).join('');
  return `<div class="tabla"><table><thead><tr><th>Cuenta</th>${columnas.map(([, t]) => `<th class="num">${t}</th>`).join('')}</tr></thead>
    <tbody>${r.cuentas.map((c) => `<tr><td>${esc(c.nombre)}</td>${celdas((campo) => c[campo])}</tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td>${celdas((campo) => sumar(r.cuentas, campo))}</tr></tfoot></table></div>`;
}

function porCategoria(r) {
  if (!r.categorias.length) return '<p class="suave">No hay gastos en este mes.</p>';
  const mayor = Math.max(...r.categorias.map((c) => c.monto), 1);
  const previa = (monto) => (r.anterior ? `<td class="num">${pesos(monto)}</td>` : '');
  return `<div class="tabla"><table><thead><tr><th>Categoría</th><th aria-label="Proporción"></th><th class="num">Gasto</th>
    <th class="num">% del total</th>${r.anterior ? '<th class="num">Mes anterior</th>' : ''}</tr></thead>
    <tbody>${r.categorias.map((c) => `<tr><td>${esc(c.nombre)}</td>
      <td class="proporcion"><div class="barra" aria-hidden="true"><span style="width:${(c.monto / mayor) * 100}%"></span></div></td>
      <td class="num">${pesos(c.monto)}</td><td class="num">${r.gastos ? porcentaje(c.monto, r.gastos) : '—'}</td>${previa(c.montoAnterior)}</tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td></td><td class="num">${pesos(r.gastos)}</td><td></td>${previa(r.anterior?.gastos)}</tr></tfoot></table></div>`;
}

function porSuscripcion(r) {
  if (!r.suscripciones.length) return '<p class="suave">No hay pagos de suscripciones en este mes.</p>';
  return `<div class="tabla"><table><thead><tr><th>Suscripción</th><th class="num">Pagos</th><th class="num">Total</th></tr></thead>
    <tbody>${r.suscripciones.map((s) => `<tr><td>${esc(s.nombre)}</td><td class="num">${s.cantidad}</td><td class="num">${pesos(s.monto)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${sumar(r.suscripciones, 'cantidad')}</td><td class="num">${pesos(sumar(r.suscripciones, 'monto'))}</td></tr></tfoot></table></div>`;
}

function verificacion(r) {
  const cuadra = r.verificaciones.every((v) => v.correcto);
  return `<details class="tarjeta" ${cuadra ? '' : 'open'}>
    <summary>${cuadra ? '✓ Los totales cuadran con los registros' : '<span class="negativo">✗ Hay totales que no cuadran</span>'}</summary>
    <ul>${r.verificaciones.map((v) => `<li>${v.correcto ? '✓' : '✗'} ${esc(v.texto)}</li>`).join('')}</ul></details>`;
}

export async function dibujar(estado) {
  const meses = mesesConDatos(estado);
  if (!meses.includes(elegido)) elegido = estado.hoy.slice(0, 7);
  const r = await pedir('GET', `informe/${elegido}`);
  return `
  <div class="encabezado"><div><h1>Informe de ${mes(r.mes)}</h1>
    <p class="suave">Las transferencias entre tus cuentas no cuentan como ingreso ni como gasto.</p></div>
    <div class="fila"><label for="mes-informe">Mes</label><select id="mes-informe">${opciones(meses.map((m) => [m, mes(m)]), elegido)}</select></div></div>
  ${tarjeta('Resumen', resumen(r))}
  ${tarjeta('Comparación con el mes anterior', comparacion(r))}
  ${tarjeta('Por cuenta', porCuenta(r))}
  ${tarjeta('Gastos por categoría', porCategoria(r))}
  ${tarjeta('Por suscripción', porSuscripcion(r))}
  ${verificacion(r)}
  ${tarjeta('Registros del mes', tablaMovimientos(r.movimientos, estado, { editable: false }))}`;
}

export function conectar(vista, redibujar) {
  vista.querySelector('#mes-informe').addEventListener('change', async (e) => {
    elegido = e.target.value;
    await redibujar();
    document.getElementById('mes-informe')?.focus();
  });
}
