// Sesiones en memoria: se cierran al reiniciar el servidor, por falta de uso o a las 12 horas.
import { randomBytes } from 'node:crypto';
import { MINUTOS_SIN_USO } from '../configuracion/opciones.js';

// Un minuto más que la interfaz, que avisa al servidor como máximo una vez por minuto.
const SIN_USO_MS = (MINUTOS_SIN_USO + 1) * 60_000;
const MAXIMO_MS = 12 * 60 * 60_000;

export class Sesiones {
  constructor(ahora = Date.now) {
    this.ahora = ahora;
    this.activas = new Map(); // código -> { usuarioId, vence, limite }
  }

  abrir(usuarioId) {
    const codigo = randomBytes(32).toString('hex');
    this.activas.set(codigo, { usuarioId, vence: this.ahora() + SIN_USO_MS, limite: this.ahora() + MAXIMO_MS });
    return codigo;
  }

  /** Id del usuario de la sesión; cada uso la renueva, sin pasar de su límite. */
  usuarioDe(codigo) {
    const sesion = this.activas.get(codigo);
    if (!sesion) return null;
    if (sesion.vence <= this.ahora()) {
      this.activas.delete(codigo);
      return null;
    }
    sesion.vence = Math.min(this.ahora() + SIN_USO_MS, sesion.limite);
    return sesion.usuarioId;
  }

  cerrar(codigo) {
    this.activas.delete(codigo);
  }
}
