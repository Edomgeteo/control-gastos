// Arranque de la interfaz: navegación, datos compartidos y acciones.
import { buscarActualizacion } from './actualizar.js';
import { crearAcciones } from './acciones.js';
import { mostrarAcceso } from './acceso.js';
import { pedir, usarUsuario } from './api.js';
import { SUPABASE_URL } from './configuracion-nube.js';
import { confirmar } from './componentes.js';
import { esc } from './formato.js';
import { Actividad, anotarMotivo, leerMotivo, vigilar } from './inactividad.js';
import { avisoConexion, dibujarAnotar } from './sin-conexion.js';
import { MINUTOS_SIN_USO } from '../src/configuracion/opciones.js';
import * as configuracion from './vistas/configuracion.js';
import * as deudas from './vistas/deudas.js';
import * as informe from './vistas/informe.js';
import * as panel from './vistas/panel.js';
import * as registros from './vistas/registros.js';
import * as simulador from './vistas/simulador.js';
import * as suscripciones from './vistas/suscripciones.js';

// Cada vista exporta `dibujar(estado)` y, si tiene controles, `conectar(...)`.
const VISTAS = {
  panel: ['Inicio', panel, '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'],
  registros: ['Registros', registros, '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'],
  suscripciones: ['Suscripciones', suscripciones, '<path d="M4 10a8 8 0 0 1 14-4l2 2M20 4v4h-4M20 14a8 8 0 0 1-14 4l-2-2M4 20v-4h4"/>'],
  deudas: ['Deudas por pagar', deudas, '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>'],
  simulador: ['Simulador', simulador, '<path d="M5 3h14v18H5zM8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>'],
  informe: ['Informes y PDF', informe, '<path d="M4 20h16M7 16v-5M12 16V5M17 16V9"/>'],
  configuracion: ['Configuración', configuracion, '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'],
};

// Barra inferior: Inicio en el centro y dos accesos a cada lado.
const BARRA = { registros: 'Registros', informe: 'Informes', panel: 'Inicio', deudas: 'Deudas', suscripciones: 'Suscripciones' };

const vista = document.getElementById('vista');
const menu = document.getElementById('menu');
const contexto = { usuario: null, estado: null, recargar, salir: () => pedir('DELETE', 'sesion') };
const acciones = crearAcciones(contexto);
let turno = 0; // descarta respuestas de una vista que ya no está abierta

function actual() {
  const clave = location.hash.slice(1);
  return Object.hasOwn(VISTAS, clave) ? clave : 'panel';
}

function dibujarNavegacion() {
  const enlace = (clave, texto) => `<a href="#${clave}" ${clave === actual() ? 'aria-current="page"' : ''}>
    <svg viewBox="0 0 24 24" aria-hidden="true">${VISTAS[clave][2]}</svg><span>${texto}</span></a>`;
  const dibujarEnlaces = (id, enlaces) => {
    document.getElementById(id).innerHTML = enlaces.map(([clave, texto]) => enlace(clave, texto)).join('');
  };
  // El menú solo muestra lo que no está en la barra inferior.
  dibujarEnlaces('navegacion', Object.entries(VISTAS)
    .filter(([clave]) => !Object.hasOwn(BARRA, clave)).map(([clave, [titulo]]) => [clave, titulo]));
  dibujarEnlaces('barra', Object.entries(BARRA));
  // En Inicio no hay a dónde volver.
  document.getElementById('regresar').hidden = actual() === 'panel';
}

async function dibujar() {
  const mio = ++turno;
  const [titulo, modulo] = VISTAS[actual()];
  document.title = `${titulo} · Control de gastos`;
  const html = await modulo.dibujar(contexto.estado);
  if (mio !== turno) return;
  vista.innerHTML = avisoConexion(contexto.estado) + html;
  modulo.conectar?.(vista, dibujar, contexto.estado);
}

async function recargar() {
  contexto.estado = await pedir('GET', 'estado');
  await dibujar();
}

async function abrirVista() {
  dibujarNavegacion();
  try {
    await recargar();
  } catch (error) {
    vista.innerHTML = `<p class="negativo">${esc(error.message)}</p>`;
  }
}

document.addEventListener('click', (evento) => {
  const boton = evento.target.closest('[data-accion]');
  if (boton) acciones[boton.dataset.accion](boton.dataset.id);
});

// Cada pantalla abierta ocupa un lugar en el historial, así que también sirven
// los botones y gestos de regreso del celular y del navegador. El número guardado
// indica si hay una pantalla anterior dentro de la aplicación.
let posicion = history.state?.posicion ?? 0;
function anotarPosicion() {
  posicion = history.state?.posicion ?? posicion + 1;
  history.replaceState({ posicion }, '');
}

document.getElementById('regresar').addEventListener('click', () => {
  if (posicion > 0) history.back();
  else location.hash = 'panel';
});

window.addEventListener('hashchange', async () => {
  if (!contexto.usuario) return;
  anotarPosicion();
  // Al regresar con una ventana abierta, no debe quedar encima de otra pantalla.
  document.getElementById('dialogo').close();
  if (menu.matches(':popover-open')) menu.hidePopover();
  window.scrollTo(0, 0);
  await abrirVista();
  vista.focus({ preventScroll: true });
});

// El menú se cierra al elegir una sección.
menu.addEventListener('click', (evento) => {
  if (evento.target.closest('a')) menu.hidePopover();
});

document.getElementById('cerrar-sesion').addEventListener('click', () => {
  const sinEnviar = contexto.estado?.conexion?.pendientes.length;
  if (!sinEnviar) return cerrarSesion();
  if (menu.matches(':popover-open')) menu.hidePopover();
  confirmar(`¿Cerrar sesión y borrar lo que falta por enviar (${sinEnviar})?`,
    'Esos registros solo están en este equipo. Si quieres conservarlos, cancela y espera a tener señal.', () => cerrarSesion());
});

/** Quita los datos de la pantalla, cierra la sesión y vuelve al acceso con el motivo, si lo hay. */
async function cerrarSesion(motivo) {
  contexto.usuario = null;
  turno++;
  document.getElementById('dialogo').close();
  if (menu.matches(':popover-open')) menu.hidePopover();
  for (const id of ['controles', 'barra']) document.getElementById(id).hidden = true;
  vista.innerHTML = '<p class="suave">Cerrando sesión…</p>';
  if (motivo) anotarMotivo(motivo); // antes de salir, por si la página se recarga entretanto
  try {
    // Si se cierra sola, lo pendiente se conserva y se envía al volver a entrar.
    await contexto.salir(!motivo);
    // Recargar borra de la memoria los datos de este usuario.
    location.replace(location.pathname);
  } catch (error) {
    vista.innerHTML = `<p class="negativo">${esc(error.message)}</p>`;
  }
}
const cerrarPorInactividad = () => cerrarSesion(`La sesión se cerró tras ${MINUTOS_SIN_USO} minutos sin uso. Entra de nuevo para continuar.`);

const sinInterrumpir = () => contexto.usuario && !document.hidden
  && !document.getElementById('dialogo').open && !document.activeElement?.matches('input, select');

// Envía lo pendiente y trae los datos al volver la señal.
const reconectar = () => {
  if (contexto.estado?.conexion?.sinRed && sinInterrumpir()) recargar().catch(() => {});
};
window.addEventListener('online', reconectar);
setInterval(reconectar, 30_000);

// Al abrir la aplicación y cada vez que vuelve a la pantalla.
const actualizar = () => buscarActualizacion(sinInterrumpir);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !contexto.usuario) return;
  reconectar();
  actualizar();
});

/** `recien` es falso si la sesión ya estaba abierta de antes. */
async function iniciar(usuario, recien = true) {
  contexto.usuario = usuario;
  contexto.recargar = recargar;
  usarUsuario(usuario.id);
  const actividad = new Actividad(usuario.id, MINUTOS_SIN_USO);
  if (!recien && actividad.restante <= 0) return cerrarPorInactividad();
  vigilar(actividad, {
    alCerrar: cerrarPorInactividad,
    // El servidor local cuenta el tiempo por su lado: así sabe que se sigue usando.
    alUsar: SUPABASE_URL ? null : () => pedir('GET', 'sesion').catch(() => {}),
  });
  history.replaceState({ posicion }, '');
  document.querySelectorAll('[data-usuario]').forEach((e) => { e.textContent = usuario.nombre; });
  for (const id of ['controles', 'barra']) document.getElementById(id).hidden = false;
  await abrirVista();
  actualizar();
}

/** Registrar sin haber entrado. `alVolver` muestra de nuevo el inicio de sesión. */
async function anotar(alVolver) {
  contexto.recargar = async () => {
    contexto.estado = await pedir('GET', 'estado');
    dibujarAnotar(vista, contexto.estado, () => {
      contexto.estado = null;
      alVolver();
    });
  };
  await contexto.recargar();
}

try {
  if (SUPABASE_URL) {
    navigator.serviceWorker?.register('sw.js').catch(() => {}); // sin él, solo hace falta internet para abrir
    const { iniciarNube } = await import('./nube.js');
    await iniciarNube(vista, contexto, iniciar, (motivo) => { if (contexto.usuario) cerrarSesion(motivo); }, anotar);
  } else {
    const { usuario, ...opciones } = await pedir('GET', 'sesion');
    if (usuario) await iniciar(usuario, false);
    else mostrarAcceso(vista, { ...opciones, motivo: leerMotivo() }, (u) => iniciar(u));
  }
} catch (error) {
  vista.innerHTML = `<p class="negativo">${esc(error.message)}</p>`;
}
