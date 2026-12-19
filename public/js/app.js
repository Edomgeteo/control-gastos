// Arranque de la interfaz: navegación, datos compartidos y acciones.
import { buscarActualizacion } from './actualizar.js';
import { crearAcciones } from './acciones.js';
import { mostrarAcceso } from './acceso.js';
import { pedir, usarUsuario } from './api.js';
import { SUPABASE_URL } from './configuracion-nube.js';
import { avisar } from './componentes.js';
import { esc } from './formato.js';
import * as configuracion from './vistas/configuracion.js';
import * as cuentas from './vistas/cuentas.js';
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
  cuentas: ['Saldos y cuentas', cuentas, '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11M16 13.5h.01"/>'],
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
  dibujarEnlaces('navegacion', Object.entries(VISTAS).map(([clave, [titulo]]) => [clave, titulo]));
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
  vista.innerHTML = html;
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

document.getElementById('cerrar-sesion').addEventListener('click', async () => {
  try {
    await contexto.salir();
    // Recargar borra de la memoria los datos de este usuario.
    location.replace(location.pathname);
  } catch (error) {
    avisar(error.message, true);
  }
});

// Al abrir la aplicación y cada vez que vuelve a la pantalla.
const actualizar = () => buscarActualizacion(() => contexto.usuario && !document.hidden
  && !document.getElementById('dialogo').open && !document.activeElement?.matches('input, select'));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && contexto.usuario) actualizar();
});

async function iniciar(usuario) {
  contexto.usuario = usuario;
  usarUsuario(usuario.id);
  history.replaceState({ posicion }, '');
  document.querySelectorAll('[data-usuario]').forEach((e) => { e.textContent = usuario.nombre; });
  for (const id of ['controles', 'barra']) document.getElementById(id).hidden = false;
  await abrirVista();
  actualizar();
}

try {
  if (SUPABASE_URL) {
    const { iniciarNube } = await import('./nube.js');
    contexto.salir = await iniciarNube(vista, iniciar);
  } else {
    const { usuario, ...opciones } = await pedir('GET', 'sesion');
    if (usuario) await iniciar(usuario);
    else mostrarAcceso(vista, opciones, iniciar);
  }
} catch (error) {
  vista.innerHTML = `<p class="negativo">${esc(error.message)}</p>`;
}
