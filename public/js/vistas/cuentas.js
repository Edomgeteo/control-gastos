// Cuentas y tarjetas: nombre, color, tipo y saldo inicial. Es una pestaña de Configuración.
import { EFECTIVO, colorSaldo, esCredito, nombreCuenta } from '../componentes.js';
import { esc, pesos } from '../formato.js';

const botones = (clase, id, borrable = true) => `<div class="fila">
  <button class="boton chico" data-accion="editar-${clase}" data-id="${esc(id)}">Editar</button>
  ${borrable ? `<button class="boton neutro chico" data-accion="borrar-${clase}" data-id="${esc(id)}">Borrar</button>` : ''}</div>`;

const seccion = (titulo, accion, boton, filas, vacio) => `<section class="tarjeta"><header><h2>${titulo}</h2>
  <button class="boton chico" data-accion="${accion}">${boton}</button></header>
  ${filas.length ? `<ul class="lista">${filas.join('')}</ul>` : `<p class="vacio">${vacio}</p>`}</section>`;

export function dibujar(estado) {
  const nombre = (id) => nombreCuenta(estado.cuentas, id);
  const cuentas = estado.cuentas.filter((c) => !esCredito(c)).map((c) => `<li class="con-accion"><div class="detalle">${nombre(c.id)}
    <p class="suave pequeno">${estado.opciones.tiposCuenta[c.tipo]} · Saldo inicial: ${pesos(c.saldoInicial)}</p>
    <p class="pequeno">Saldo actual: <span class="${colorSaldo(c)}">${pesos(c.saldo)}</span></p></div>${botones('cuenta', c.id, c.id !== EFECTIVO)}</li>`);
  const creditos = estado.cuentas.filter(esCredito).map((c) => `<li class="con-accion"><div class="detalle">${nombre(c.id)}
    <p class="suave pequeno">Cupo: ${pesos(c.cupo)} · Disponible: ${pesos(c.disponible)}</p>
    <p class="pequeno">Debes: ${pesos(c.debe)}</p></div>${botones('cuenta', c.id)}</li>`);
  const debitos = estado.tarjetasDebito.map((t) => `<li class="con-accion"><div class="detalle">${esc(t.nombre)}
    <p class="suave pequeno">Descuenta de ${nombre(t.cuentaId)}</p></div>${botones('debito', t.id)}</li>`);

  return `${seccion('Cuentas', 'nueva-cuenta', '+ Cuenta', cuentas, '')}
  ${seccion('Tarjetas de crédito', 'nueva-credito', '+ Crédito', creditos, 'Aún no tienes tarjetas de crédito.')}
  ${seccion('Tarjetas de débito', 'nueva-debito', '+ Débito', debitos, 'Aún no tienes tarjetas de débito.')}
  <p class="suave pequeno">Con la tarjeta de crédito, cada compra cuenta como gasto y aumenta lo que debes; pagarla no se cuenta otra vez.
    La de débito no tiene saldo propio: usa el de su cuenta.</p>`;
}
