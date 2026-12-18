// Configuración técnica del servidor local.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const PUERTO = Number(process.env.PUERTO) || 3000;
export const CARPETA_PUBLICA = path.join(RAIZ, 'public');
export const CARPETA_DATOS = process.env.CARPETA_DATOS || path.join(RAIZ, 'datos');
