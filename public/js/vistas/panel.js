// Inicio: saldo total, cuentas, tarjetas, mes en curso y últimos registros.
import { pedir } from '../api.js';
import { botonesRegistro, colorSaldo, cuentaMovimiento, detalleMovimiento, esCredito, montoMovimiento, nombreCuenta, ordenar } from '../componentes.js';
import { esc, fecha, fechaHora, mes, pesos } from '../formato.js';
import { elegirCuentas } from './configuracion.js';

const color = (n) => (n < 0 ? 'negativo' : '');

function tarjetas(estado) {
  const { cuentas, tarjetasDebito } = estado;
  const creditos = cuentas.filter(esCredito).map((c) => `<li class="con-accion"><div class="detalle">${nombreCuenta(cuentas, c.id)} <span class="etiqueta">Crédito</span>
    <p class="suave pequeno">Disponible: ${pesos(c.disponible)} de ${pesos(c.cupo)}</p></div>
    <p class="monto">Debes <span class="${c.debe ? 'negativo' : ''}">${pesos(c.debe)}</span></p>
    ${c.debe ? `<button class="boton chico" data-accion="pagar-tarjeta" data-id="${esc(c.id)}">Pagar</button>` : ''}</li>`);
  const debitos = tarjetasDebito.map((t) => `<li><div class="detalle">${esc(t.nombre)} <span class="etiqueta">Débito</span>
    <p class="suave pequeno">Usa el saldo de ${nombreCuenta(cuentas, t.cuentaId)}</p></div></li>`);
  const filas = [...creditos, ...debitos];
  return `<section class="tarjeta"><header><h2>Tarjetas</h2>${filas.length ? '<a href="#configuracion">Administrar</a>' : ''}</header>
    ${filas.length ? `<ul class="lista">${filas.join('')}</ul>` : `<div class="fila">
      <button class="boton contorno chico" data-accion="nueva-credito">+ Crédito</button>
      <button class="boton contorno chico" data-accion="nueva-debito">+ Débito</button></div>`}</section>`;
}

export async function dibujar(estado) {
  const mesActual = estado.hoy.slice(0, 7);
  const resumen = await pedir('GET', `informe/${mesActual}`);
  // El saldo total es el dinero propio; lo que se debe en tarjetas se muestra aparte.
  const cuentas = estado.cuentas.filter((c) => !esCredito(c));
  const total = cuentas.reduce((t, c) => t + c.saldo, 0);
  const debe = estado.cuentas.reduce((t, c) => t + (c.debe ?? 0), 0);
  const ultimos = ordenar(estado.movimientos).slice(0, 5);
  const negativas = cuentas.filter((c) => c.saldo < 0);

  return `
  <div class="encabezado"><div><h1>Inicio</h1><p class="suave">Hoy, ${fecha(estado.hoy)}</p></div>${botonesRegistro}</div>
  ${negativas.length ? `<section class="tarjeta"><p><strong class="negativo">Saldo negativo en ${esc(negativas.map((c) => c.nombre).join(' y '))}.</strong>
    Revisa si falta registrar un ingreso, una transferencia o el <a href="#configuracion">saldo inicial</a>.</p></section>` : ''}
  <section class="tarjeta saldo-total"><p class="suave">Saldo total</p><p class="cifra ${color(total)}">${pesos(total)}</p>
    ${debe ? `<p class="suave pequeno">Debes ${pesos(debe)} en tarjetas de crédito.</p>` : ''}</section>
  <section class="tarjeta"><header><h2>Cuentas</h2><a href="#configuracion">Administrar</a></header>
    <ul class="lista">${cuentas.map((c) => `<li><div class="detalle">${nombreCuenta(cuentas, c.id)}</div>
      <p class="cifra ${colorSaldo(c)}">${pesos(c.saldo)}</p></li>`).join('')}</ul></section>
  ${tarjetas(estado)}
  <section class="tarjeta"><header><h2>Este mes: ${mes(mesActual)}</h2><a href="#informe">Ver informe</a></header>
    <div class="cifras">
      <div><p class="suave">Ingresos</p><p class="cifra positivo">${pesos(resumen.ingresos)}</p></div>
      <div><p class="suave">Gastos</p><p class="cifra negativo">${pesos(resumen.gastos)}</p></div>
      <div><p class="suave">Ingresos menos gastos</p><p class="cifra ${color(resumen.resultado)}">${pesos(resumen.resultado)}</p></div>
    </div></section>
  <section class="tarjeta"><header><h2>Últimos registros</h2><a href="#registros">Ver todos</a></header>
      ${ultimos.length ? `<ul class="lista">${ultimos.map((m) => `<li><div class="detalle">${esc(m.descripcion || detalleMovimiento(m, estado))}
        <p class="suave pequeno">${fechaHora(m)} · ${cuentaMovimiento(m, estado)}</p></div>${montoMovimiento(m, estado)}</li>`).join('')}</ul>`
    : '<p class="vacio">Todavía no hay registros.</p>'}</section>`;
}

/** «Administrar» abre Configuración directamente en las cuentas y tarjetas. */
export function conectar(vista) {
  vista.querySelectorAll('a[href="#configuracion"]').forEach((a) => a.addEventListener('click', elegirCuentas));
}
