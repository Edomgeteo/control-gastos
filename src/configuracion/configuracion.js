// Configuración técnica del servidor local.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const PUERTO = Number(process.env.PUERTO) || 3000;
export const CARPETA_PUBLICA = path.join(RAIZ, 'public');
export const CARPETA_DATOS = process.env.CARPETA_DATOS || path.join(RAIZ, 'datos');

/** Entero positivo de una variable de entorno; si falta o no es válido, el valor normal. */
const entero = (nombre, normal) => {
  const n = Number(process.env[nombre]);
  return Number.isInteger(n) && n > 0 ? n : normal;
};
// Solicitudes permitidas por IP en cada ventana.
export const LIMITES = { acceso: entero('LIMITE_ACCESO', 10), formularios: entero('LIMITE_FORMULARIOS', 10) };
export const LIMITE_VENTANA_MS = entero('LIMITE_VENTANA_SEGUNDOS', 60) * 1000;
