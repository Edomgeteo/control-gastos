// Límite de solicitudes por IP del servidor local (ventana fija, en memoria).
import { ErrorAcceso } from '../modelos/errores.js';

const ACCESO = ['POST sesion', 'POST usuarios'];
// El simulador no guarda nada, y cerrar la sesión siempre debe ser posible.
const SIN_LIMITE = ['POST simulador', 'DELETE sesion'];

export class Limitador {
  /** `maximos` es { acceso, formularios }: solicitudes permitidas por ventana y por IP. */
  constructor(maximos, ventanaMs, ahora = Date.now) {
    Object.assign(this, { maximos, ventanaMs, ahora });
    this.conteos = new Map(); // "grupo ip" -> { cantidad, vence }
  }

  /** Cuenta la solicitud o lanza un error 429 con los segundos que faltan. */
  comprobar(ip, metodo, ruta) {
    const peticion = `${metodo} ${ruta}`;
    if (metodo === 'GET' || SIN_LIMITE.includes(peticion)) return;
    const grupo = ACCESO.includes(peticion) ? 'acceso' : 'formularios';
    const clave = `${grupo} ${ip}`;
    const ahora = this.ahora();

    let conteo = this.conteos.get(clave);
    if (!conteo || conteo.vence <= ahora) {
      for (const [k, c] of this.conteos) if (c.vence <= ahora) this.conteos.delete(k);
      conteo = { cantidad: 0, vence: ahora + this.ventanaMs };
      this.conteos.set(clave, conteo);
    }
    if (conteo.cantidad >= this.maximos[grupo]) {
      const espera = Math.ceil((conteo.vence - ahora) / 1000);
      throw Object.assign(new ErrorAcceso(`Demasiadas solicitudes. Espera ${espera} s y vuelve a probar.`, 429), { espera });
    }
    conteo.cantidad++;
  }
}
