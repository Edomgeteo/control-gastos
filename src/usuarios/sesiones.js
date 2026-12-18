// Sesiones en memoria: se cierran al reiniciar el servidor o tras 12 horas sin uso.
import { randomBytes } from 'node:crypto';

const DURACION_MS = 12 * 60 * 60 * 1000;

export class Sesiones {
  constructor(ahora = Date.now) {
    this.ahora = ahora;
    this.activas = new Map(); // código -> { usuarioId, vence }
  }

  abrir(usuarioId) {
    const codigo = randomBytes(32).toString('hex');
    this.activas.set(codigo, { usuarioId, vence: this.ahora() + DURACION_MS });
    return codigo;
  }

  /** Id del usuario de la sesión; cada uso renueva su duración. */
  usuarioDe(codigo) {
    const sesion = this.activas.get(codigo);
    if (!sesion) return null;
    if (sesion.vence <= this.ahora()) {
      this.activas.delete(codigo);
      return null;
    }
    sesion.vence = this.ahora() + DURACION_MS;
    return sesion.usuarioId;
  }

  cerrar(codigo) {
    this.activas.delete(codigo);
  }
}
