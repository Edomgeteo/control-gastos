// Inicio: saldos, mes en curso y últimos registros.
import { pedir } from '../api.js';
import { botonesRegistro, colorSaldo, cuentaMovimiento, detalleMovimiento, montoMovimiento, nombreCuenta, ordenar } from '../componentes.js';
import { esc, fecha, fechaHora, mes, pesos } from '../formato.js';

const color = (n) => (n < 0 ? 'negativo' : '');

export async function dibujar(estado) {
  const mesActual = estado.hoy.slice(0, 7);
  const resumen = await pedir('GET', `informe/${mesActual}`);
  const total = estado.cuentas.reduce((t, c) => t + c.saldo, 0);
  const ultimos = ordenar(estado.movimientos).slice(0, 5);
  const negativas = estado.cuentas.filter((c) => c.saldo < 0);

  return `
  <div class="encabezado"><div><h1>Inicio</h1><p class="suave">Hoy, ${fecha(estado.hoy)}</p></div>${botonesRegistro}</div>
  ${negativas.length ? `<section class="tarjeta"><p><strong class="negativo">Saldo negativo en ${esc(negativas.map((c) => c.nombre).join(' y '))}.</strong>
    Revisa si falta registrar un ingreso, una transferencia o el <a href="#cuentas">saldo inicial</a>.</p></section>` : ''}
  <section class="saldos" aria-label="Saldos">
    <div><p class="suave">Saldo total</p><p class="cifra ${color(total)}">${pesos(total)}</p></div>
    ${estado.cuentas.map((c) => `<div><p>${nombreCuenta(estado.cuentas, c.id)}</p><p class="cifra ${colorSaldo(c)}">${pesos(c.saldo)}</p></div>`).join('')}
  </section>
  <section class="tarjeta"><header><h2>Este mes: ${mes(mesActual)}</h2><a href="#informe">Ver informe</a></header>
    <div class="cifras">
      <div><p class="suave">Ingresos</p><p class="cifra positivo">${pesos(resumen.ingresos)}</p></div>
      <div><p class="suave">Gastos</p><p class="cifra negativo">${pesos(resumen.gastos)}</p></div>
      <div><p class="suave">Ingresos menos gastos</p><p class="cifra ${color(resumen.resultado)}">${pesos(resumen.resultado)}</p></div>
    </div></section>
  <section class="tarjeta"><header><h2>Últimos registros</h2><a href="#registros">Ver todos</a></header>
      ${ultimos.length ? `<ul class="lista">${ultimos.map((m) => `<li><div class="detalle">${esc(m.descripcion || detalleMovimiento(m, estado))}
        <p class="suave pequeno">${fechaHora(m)} · ${cuentaMovimiento(m, estado)}</p></div>${montoMovimiento(m)}</li>`).join('')}</ul>`
    : '<p class="vacio">Todavía no hay registros.</p>'}</section>`;
}
