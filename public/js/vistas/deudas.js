// Deudas por pagar: lo que falta, la fecha límite y los abonos de cada una.
import { esc, fecha, pesos } from '../formato.js';

const fila = (d, hoy) => {
  const vencida = d.pendiente > 0 && d.fechaLimite && d.fechaLimite < hoy;
  const limite = d.fechaLimite && d.pendiente > 0
    ? `<p class="pequeno ${vencida ? 'negativo' : 'suave'}">${vencida ? 'Venció el' : 'Fecha límite:'} ${fecha(d.fechaLimite)}</p>` : '';
  return `<li class="con-accion"><div class="detalle"><strong>${esc(d.acreedor)}</strong>
      ${d.descripcion ? `<p class="suave pequeno">${esc(d.descripcion)}</p>` : ''}
      <p>${d.pendiente > 0 ? `Falta <strong class="negativo">${pesos(d.pendiente)}</strong> de ${pesos(d.monto)}`
    : `<span class="positivo">Pagada</span> · ${pesos(d.monto)}`}</p>
      ${d.abonado > 0 && d.pendiente > 0 ? `<p class="suave pequeno">Has abonado ${pesos(d.abonado)}</p>
      <div class="barra" aria-hidden="true"><span style="width:${Math.floor((d.abonado / d.monto) * 100)}%"></span></div>` : ''}
      ${limite}</div>
    <div class="fila">
      ${d.pendiente > 0 ? `<button class="boton chico" data-accion="abonar-deuda" data-id="${esc(d.id)}">Abonar</button>` : ''}
      <button class="boton neutro chico" data-accion="editar-deuda" data-id="${esc(d.id)}">Editar</button>
      ${d.abonado ? '' : `<button class="boton neutro chico" data-accion="borrar-deuda" data-id="${esc(d.id)}">Borrar</button>`}</div></li>`;
};

export function dibujar(estado) {
  // Primero las que vencen antes; al final, las que no tienen fecha.
  const pendientes = estado.deudas.filter((d) => d.pendiente > 0)
    .sort((a, b) => (a.fechaLimite || '9999').localeCompare(b.fechaLimite || '9999'));
  const pagadas = estado.deudas.filter((d) => d.pendiente === 0);
  const total = pendientes.reduce((t, d) => t + d.pendiente, 0);
  const lista = (deudas) => `<ul class="lista">${deudas.map((d) => fila(d, estado.hoy)).join('')}</ul>`;
  return `
  <div class="encabezado"><div><h1>Deudas por pagar</h1>
    <p class="suave">Anotar una deuda no cambia tus saldos. Cada abono se descuenta de una cuenta y cuenta como gasto.</p></div>
    <button class="boton" data-accion="nueva-deuda">+ Deuda</button></div>
  <section class="tarjeta"><p class="suave">Total por pagar</p><p class="cifra ${total ? 'negativo' : ''}">${pesos(total)}</p></section>
  <section class="tarjeta"><header><h2>Pendientes</h2></header>
    ${pendientes.length ? lista(pendientes) : '<p class="vacio">No tienes deudas pendientes.</p>'}</section>
  ${pagadas.length ? `<section class="tarjeta"><header><h2>Pagadas</h2></header>${lista(pagadas)}</section>` : ''}`;
}
