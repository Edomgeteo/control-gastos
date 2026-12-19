// Validador de entradas: reúne todos los errores y los informa juntos.
import { esFechaValida } from '../finanzas/fechas.js';
import { ErrorValidacion } from './errores.js';

const MONTO_MAXIMO = 1_000_000_000_000;

/**
 * Limpia un texto sin alterar lo que se ve: une las tildes a su letra, cambia saltos y controles
 * por espacios y quita caracteres invisibles o incompletos, que permiten disfrazar un nombre o
 * hacen que Postgres rechace los datos. Los signos como < o ' se conservan: se escapan al mostrarlos.
 */
const limpiar = (texto) => texto.normalize('NFC')
  .replace(/[\p{Cc}\u2028\u2029]/gu, ' ')
  .replace(/[\p{Cs}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, '')
  .trim();

export class Validador {
  constructor(entrada) {
    this.entrada = entrada && typeof entrada === 'object' ? entrada : {};
    this.errores = {};
  }

  error(campo, mensaje) {
    this.errores[campo] ??= mensaje;
  }

  /** Monto en pesos enteros: así las sumas son exactas, sin errores de decimales. */
  monto(campo, { permitirCero = false } = {}) {
    const valor = this.entrada[campo];
    if (valor === undefined || valor === null || valor === '') {
      this.error(campo, 'El monto es obligatorio.');
    } else if (!Number.isSafeInteger(valor)) {
      this.error(campo, 'Escribe un número entero de pesos.');
    } else if (valor < 0 || (valor === 0 && !permitirCero)) {
      this.error(campo, permitirCero ? 'El monto no puede ser negativo.' : 'El monto debe ser mayor que cero.');
    } else if (valor > MONTO_MAXIMO) {
      this.error(campo, 'El monto es demasiado grande.');
    }
    return valor;
  }

  fecha(campo, { maxima } = {}) {
    const valor = this.entrada[campo];
    if (!valor) this.error(campo, 'La fecha es obligatoria.');
    else if (!esFechaValida(valor)) this.error(campo, 'La fecha no es válida.');
    else if (maxima && valor > maxima) this.error(campo, 'La fecha no puede ser futura.');
    return valor;
  }

  /** Hora HH:MM de 24 horas. Es opcional: los registros antiguos no la tienen. */
  hora(campo) {
    const valor = this.entrada[campo] || undefined;
    if (valor !== undefined && (typeof valor !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(valor))) this.error(campo, 'La hora no es válida.');
    return valor;
  }

  texto(campo, { obligatorio = true, maximo = 120 } = {}) {
    const original = this.entrada[campo] ?? '';
    if (typeof original !== 'string') {
      this.error(campo, 'Debe ser un texto.');
      return '';
    }
    const valor = limpiar(original);
    if (obligatorio && !valor) this.error(campo, 'Este campo es obligatorio.');
    if (valor.length > maximo) this.error(campo, `Máximo ${maximo} caracteres.`);
    return valor;
  }

  opcion(campo, permitidas) {
    const valor = this.entrada[campo];
    if (!permitidas.includes(valor)) this.error(campo, 'Selecciona una opción válida.');
    return valor;
  }

  booleano(campo, predeterminado = false) {
    const valor = this.entrada[campo] ?? predeterminado;
    if (typeof valor !== 'boolean') this.error(campo, 'Valor no válido.');
    return valor;
  }

  /** Lanza un único error con todos los campos inválidos, si los hay. */
  terminar() {
    if (Object.keys(this.errores).length) throw new ErrorValidacion(this.errores);
  }
}
