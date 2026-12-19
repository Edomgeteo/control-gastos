// Simulador de pagos. Simular no modifica los saldos; solo "Registrar pago"
// abre el formulario que guarda un gasto real.
import { pedir } from '../api.js';
import { abrirFormulario, esCredito, nombreCuenta, nombreDe, opciones } from '../componentes.js';
import { esc, fecha, pesos } from '../formato.js';

let dias = 30;
let extras = []; // pagos de prueba: solo existen mientras la página está abierta

const PLAZOS = [7, 15, 30, 60].map((n) => [String(n), `${n} días`]);
const GRUPOS = [
  ['pagar', 'Puedes pagar ahora'],
  ['transferir', 'Puedes pagar si transfieres antes'],
  ['aplazar', 'Conviene aplazar'],
];

function pago(p, estado) {
  const quitar = p.extra === undefined ? '' : `<button class="boton neutro chico" data-quitar="${p.extra}">Quitar</button>`;
  const registrar = p.estado === 'pagar' && p.registrable
    ? `<button class="boton chico" data-accion="pagar-suscripcion" data-id="${esc(p.suscripcionId)}">Registrar pago</button>` : '';
  return `<li class="con-accion"><div class="detalle">${esc(p.nombre)} ${p.esencial ? '<span class="etiqueta">Esencial</span>' : ''}
      <p class="suave pequeno">${fecha(p.fecha)} · ${esc(nombreDe(estado.cuentas, p.cuentaId))}</p><p class="pequeno">${esc(p.motivo)}</p></div>
    <span class="monto">${pesos(p.monto)}</span>${quitar}${registrar}</li>`;
}

export async function dibujar(estado) {
  const r = await pedir('POST', 'simulador', { dias, extras });
  const grupos = GRUPOS.map(([clave, titulo]) => {
    const lista = r.pagos.filter((p) => p.estado === clave);
    if (!lista.length) return '';
    return `<section class="tarjeta"><header><h2>${titulo}</h2><span class="monto">${pesos(lista.reduce((t, p) => t + p.monto, 0))}</span></header>
      <ul class="lista">${lista.map((p) => pago(p, estado)).join('')}</ul></section>`;
  }).join('');

  return `
  <div class="encabezado"><div><h1>Simulador de pagos</h1><p class="suave">Cobros vencidos y próximos hasta el ${fecha(r.hasta)}.</p></div>
    <div class="fila"><label for="plazo">Plazo</label><select id="plazo">${opciones(PLAZOS, String(dias))}</select>
      <button class="boton" data-agregar>+ Pago de prueba</button></div></div>
  <section class="tarjeta"><div class="tabla"><table><thead><tr><th>Cuenta</th><th class="num">Saldo actual</th><th class="num">Quedaría disponible</th></tr></thead>
    <tbody>${r.cuentas.map((c) => `<tr><td>${nombreCuenta(r.cuentas, c.id)}${esCredito(c) ? ' <span class="suave pequeno">(cupo)</span>' : ''}</td><td class="num">${pesos(c.saldo)}</td><td class="num">${pesos(c.restante)}</td></tr>`).join('')}</tbody></table></div></section>
  ${grupos || `<section class="tarjeta"><p class="vacio">No hay cobros en este plazo. Agrega una
    <a href="#suscripciones">suscripción</a> o un pago de prueba.</p></section>`}
  <details class="tarjeta" open><summary>Cómo se decide</summary><ol>${r.criterios.map((c) => `<li>${esc(c)}</li>`).join('')}</ol></details>`;
}

export function conectar(vista, redibujar, estado) {
  vista.querySelector('#plazo').addEventListener('change', async (e) => {
    dias = Number(e.target.value);
    await redibujar();
    document.getElementById('plazo')?.focus();
  });
  vista.querySelectorAll('[data-quitar]').forEach((b) => b.addEventListener('click', () => {
    extras.splice(Number(b.dataset.quitar), 1);
    redibujar();
  }));
  vista.querySelector('[data-agregar]').addEventListener('click', () => abrirFormulario({
    titulo: 'Agregar pago de prueba',
    texto: 'Sirve para ver si un pago cabe en tu saldo. No se guarda.',
    boton: 'Agregar',
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text' },
      { nombre: 'monto', etiqueta: 'Monto en pesos', tipo: 'monto' },
      { nombre: 'fecha', etiqueta: 'Fecha límite', tipo: 'date', valor: estado.hoy },
      { nombre: 'cuentaId', etiqueta: 'Cuenta', tipo: 'lista', opciones: estado.cuentas.map((c) => [c.id, c.nombre]) },
      { nombre: 'esencial', etiqueta: 'Es un pago esencial', tipo: 'casilla' },
    ],
    alEnviar: async (valores) => {
      const nuevos = [...extras, valores];
      await pedir('POST', 'simulador', { dias, extras: nuevos }); // valida antes de aceptarlo
      extras = nuevos;
      await redibujar();
    },
  }));
}
