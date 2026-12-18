// Saldos y cuentas: nombre, tipo y saldo inicial de cada una.
import { colorSaldo, nombreCuenta } from '../componentes.js';
import { pesos } from '../formato.js';

export const dibujar = (estado) => `
  <div class="encabezado"><div><h1>Saldos y cuentas</h1>
    <p class="suave">El saldo inicial es lo que había antes de tu primer registro.</p></div></div>
  <section class="tarjeta"><ul class="lista">${estado.cuentas.map((c) => `<li><div class="detalle">${nombreCuenta(estado.cuentas, c.id)}
      <p class="suave pequeno">${estado.opciones.tiposCuenta[c.tipo]}</p>
      <p class="pequeno">Saldo inicial: ${pesos(c.saldoInicial)}</p>
      <p class="pequeno">Saldo actual: <span class="${colorSaldo(c)}">${pesos(c.saldo)}</span></p></div>
      <button class="boton chico" data-accion="editar-cuenta" data-id="${c.id}">Editar</button></li>`).join('')}</ul></section>
  <p class="suave pequeno">Al registrar un ingreso, el salario se sugiere en la cuenta de ahorros y los oficios varios, en la billetera digital.
    Cuando saques dinero de una cuenta, usa «Retirar» para pasarlo a Efectivo.</p>`;
