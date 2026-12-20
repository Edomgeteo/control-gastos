// Avisos de conexión y pantalla para anotar con la sesión cerrada.
import { botonesRegistro } from './componentes.js';
import { esc, fecha, hora, pesos } from './formato.js';

const ESPERA_RED_MS = 4000;
const TIPO = { ingreso: 'Ingreso', gasto: 'Gasto', transferencia: 'Transferencia' };
const cuantos = (n) => `${n} ${n === 1 ? 'registro' : 'registros'}`;

/** Pregunta al sitio, no a `navigator.onLine`: dentro del APK no siempre dice la verdad. */
export async function hayRed() {
  if (navigator.onLine === false) return false;
  try {
    await fetch('version.txt', { cache: 'no-store', signal: AbortSignal.timeout(ESPERA_RED_MS) });
    return true;
  } catch {
    return false;
  }
}

function momento(iso) {
  const d = new Date(iso);
  const dos = (n) => String(n).padStart(2, '0');
  return `${fecha(`${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`)}, ${hora(`${dos(d.getHours())}:${dos(d.getMinutes())}`)}`;
}

/** Aviso sobre la pantalla: datos sin actualizar y registros sin enviar. Vacío si todo está al día. */
export function avisoConexion({ conexion } = {}) {
  if (!conexion || (!conexion.sinRed && !conexion.pendientes.length)) return '';
  const { sinRed, pendientes, problema } = conexion;
  const filas = pendientes.map((p) => `<li><div class="detalle">${TIPO[p.cuerpo.tipo]} de ${pesos(p.cuerpo.monto)}${p.cuerpo.descripcion ? ` · ${esc(p.cuerpo.descripcion)}` : ''}
    <p class="${p.error ? 'negativo' : 'suave'} pequeno">${p.error ? `No se pudo guardar: ${esc(p.error)}` : `Anotado el ${momento(p.creado)}`}</p></div>
    <button class="boton neutro chico" data-accion="descartar-pendiente" data-id="${esc(p.id)}">Borrar</button></li>`).join('');
  return `<section class="tarjeta" role="status"><header><div><h2>${sinRed ? 'Sin conexión' : 'Pendientes de enviar'}</h2>
    <p class="suave">${sinRed ? `Datos del ${momento(conexion.fecha)} ` : ''}${pendientes.length
    ? `${cuantos(pendientes.length)} sin enviar. ${sinRed ? 'El envío es automático cuando vuelve la señal.' : ''}` : 'Puedes seguir registrando.'}</p>
    ${problema ? `<p class="negativo">${esc(problema)}</p>` : ''}</div>
    <button class="boton contorno chico" data-accion="reintentar-envio">Reintentar</button></header>
    ${filas ? `<ul class="lista">${filas}</ul>` : ''}</section>`;
}

/** No muestra saldos ni registros: con la sesión cerrada no se sabe quién tiene el equipo. */
export function dibujarAnotar(vista, { cuantos: n }, alVolver) {
  document.title = 'Anotar sin internet · Control de gastos';
  vista.innerHTML = `<section class="tarjeta acceso"><h1>Anotar sin internet</h1>
    <p class="suave">Lo que anotes queda en este equipo y se envía cuando inicies sesión. Por seguridad, aquí no se ven tus saldos.</p>
    ${botonesRegistro}
    <p>${n ? `<strong>${cuantos(n)} por enviar.</strong>` : 'No hay registros por enviar.'}</p>
    <p><button type="button" class="enlace">Iniciar sesión</button></p></section>`;
  vista.querySelector('.enlace').addEventListener('click', alVolver);
}
