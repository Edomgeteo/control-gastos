// Registros diarios con filtros por mes, tipo y cuenta.
import { botonesRegistro, esRetiro, opciones, tablaMovimientos } from '../componentes.js';
import { mes } from '../formato.js';

const filtros = { mes: null, tipo: '', cuenta: '' }; // mes '' = todos

export const mesesConDatos = (estado) =>
  [...new Set([estado.hoy.slice(0, 7), ...estado.movimientos.map((m) => m.fecha.slice(0, 7))])].sort().reverse();

export function dibujar(estado) {
  const meses = mesesConDatos(estado);
  if (filtros.mes !== '' && !meses.includes(filtros.mes)) filtros.mes = estado.hoy.slice(0, 7);
  const visibles = estado.movimientos.filter((m) =>
    m.fecha.startsWith(filtros.mes)
    && (!filtros.tipo || m.tipo === filtros.tipo || (filtros.tipo === 'retiro' && esRetiro(m)))
    && (!filtros.cuenta || m.cuentaId === filtros.cuenta || m.cuentaDestinoId === filtros.cuenta
      || m.tarjetaId === filtros.cuenta));

  const filtro = (clave, etiqueta, pares) => `<div><label for="filtro-${clave}">${etiqueta}</label>
    <select id="filtro-${clave}" data-filtro="${clave}">${opciones(pares, filtros[clave])}</select></div>`;

  return `
  <div class="encabezado"><div><h1>Registros</h1><p class="suave">Ingresos, gastos y transferencias entre tus cuentas.</p></div>${botonesRegistro}</div>
  <section class="tarjeta"><header><div class="filtros">
    ${filtro('mes', 'Mes', [['', 'Todos'], ...meses.map((m) => [m, mes(m)])])}
    ${filtro('tipo', 'Tipo', [['', 'Todos'], ['ingreso', 'Ingresos'], ['gasto', 'Gastos'], ['transferencia', 'Transferencias'], ['retiro', 'Retiros']])}
    ${filtro('cuenta', 'Cuenta', [['', 'Todas'], ...[...estado.cuentas, ...estado.tarjetasDebito].map((c) => [c.id, c.nombre])])}
  </div></header>${tablaMovimientos(visibles, estado)}</section>`;
}

export function conectar(vista, redibujar) {
  vista.querySelectorAll('[data-filtro]').forEach((s) => s.addEventListener('change', async () => {
    filtros[s.dataset.filtro] = s.value;
    await redibujar();
    document.getElementById(s.id)?.focus();
  }));
}
