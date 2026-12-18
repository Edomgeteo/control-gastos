// Panel principal: saldos, mes en curso, próximos cobros y últimos registros.
import { pedir } from '../api.js';
import { botonesRegistro, cuentaMovimiento, detalleMovimiento, montoMovimiento, ordenar } from '../componentes.js';
import { esc, fecha, mes, pesos } from '../formato.js';

const color = (n) => (n < 0 ? 'negativo' : '');

function cobro(s, hoy) {
  const vencido = s.proximoCobro < hoy;
  const cuando = vencido ? 'Venció el ' : s.proximoCobro === hoy ? 'Hoy, ' : '';
  return `<li><div class="detalle">${esc(s.nombre)}
    <p class="pequeno ${vencido ? 'negativo' : 'suave'}">${cuando}${fecha(s.proximoCobro)}</p></div>
    <span class="monto">${pesos(s.monto)}</span></li>`;
}

export async function dibujar(estado) {
  const mesActual = estado.hoy.slice(0, 7);
  const resumen = await pedir('GET', `informe/${mesActual}`);
  const total = estado.cuentas.reduce((t, c) => t + c.saldo, 0);
  const cobros = estado.suscripciones.filter((s) => s.activa)
    .sort((a, b) => a.proximoCobro.localeCompare(b.proximoCobro)).slice(0, 5);
  const ultimos = ordenar(estado.movimientos).slice(0, 5);
  const sinConfigurar = !estado.movimientos.length && estado.cuentas.every((c) => !c.saldoInicial);
  const negativas = estado.cuentas.filter((c) => c.saldo < 0);

  return `
  <div class="encabezado"><div><h1>Panel principal</h1><p class="suave">Hoy, ${fecha(estado.hoy)}</p></div>${botonesRegistro}</div>
  ${sinConfigurar ? `<section class="tarjeta"><h2>Empieza por tus saldos</h2>
    <p class="suave">Escribe en <a href="#configuracion">Configuración</a> cuánto hay en cada cuenta. Después registra tus ingresos y gastos.</p></section>` : ''}
  ${negativas.length ? `<section class="tarjeta"><p><strong class="negativo">Saldo negativo en ${esc(negativas.map((c) => c.nombre).join(' y '))}.</strong>
    Revisa si falta registrar un ingreso, una transferencia o el saldo inicial.</p></section>` : ''}
  <section class="saldos" aria-label="Saldos">
    <div><p class="suave">Saldo total</p><p class="cifra ${color(total)}">${pesos(total)}</p></div>
    ${estado.cuentas.map((c) => `<div><p class="suave">${esc(c.nombre)}</p><p class="cifra ${color(c.saldo)}">${pesos(c.saldo)}</p></div>`).join('')}
  </section>
  <section class="tarjeta"><header><h2>Este mes: ${mes(mesActual)}</h2><a href="#informe">Ver informe</a></header>
    <div class="cifras">
      <div><p class="suave">Ingresos</p><p class="cifra">${pesos(resumen.ingresos)}</p></div>
      <div><p class="suave">Gastos</p><p class="cifra">${pesos(resumen.gastos)}</p></div>
      <div><p class="suave">Ingresos menos gastos</p><p class="cifra ${color(resumen.resultado)}">${pesos(resumen.resultado)}</p></div>
    </div></section>
  <div class="rejilla">
    <section class="tarjeta"><header><h2>Próximos cobros</h2><a href="#simulador">Simular pagos</a></header>
      ${cobros.length ? `<ul class="lista">${cobros.map((s) => cobro(s, estado.hoy)).join('')}</ul>`
    : '<p class="vacio">No hay cobros pendientes. <a href="#suscripciones">Agrega una suscripción</a>.</p>'}</section>
    <section class="tarjeta"><header><h2>Últimos registros</h2><a href="#registros">Ver todos</a></header>
      ${ultimos.length ? `<ul class="lista">${ultimos.map((m) => `<li><div class="detalle">${esc(m.descripcion || detalleMovimiento(m, estado))}
        <p class="suave pequeno">${fecha(m.fecha)} · ${esc(cuentaMovimiento(m, estado))}</p></div>${montoMovimiento(m)}</li>`).join('')}</ul>`
    : '<p class="vacio">Todavía no hay registros.</p>'}</section>
  </div>`;
}
