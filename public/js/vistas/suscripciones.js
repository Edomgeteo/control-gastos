// Gestión de pagos recurrentes.
import { tablaSuscripciones } from '../componentes.js';

export const dibujar = (estado) => `
  <div class="encabezado"><div><h1>Suscripciones</h1>
    <p class="suave">Registrar un pago crea el gasto y programa el cobro siguiente.</p></div>
    <button class="boton" data-accion="nueva-suscripcion">+ Suscripción</button></div>
  <section class="tarjeta">${tablaSuscripciones(estado)}</section>`;
