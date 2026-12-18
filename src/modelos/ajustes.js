// Modelos configurables: cuentas, categorías y valores base.
import { TIPOS_CUENTA } from '../configuracion/opciones.js';
import { Validador } from './validador.js';

const repetido = (lista, nombre, id) =>
  lista.some((e) => e.id !== id && e.nombre.toLowerCase() === nombre.toLowerCase());

export function construirCuenta(entrada, datos, existente) {
  const v = new Validador(entrada);
  const cuenta = {
    id: existente.id,
    nombre: v.texto('nombre', { maximo: 40 }),
    tipo: v.opcion('tipo', Object.keys(TIPOS_CUENTA)),
    saldoInicial: v.monto('saldoInicial', { permitirCero: true }),
  };
  if (repetido(datos.cuentas, cuenta.nombre, cuenta.id)) v.error('nombre', 'Ya existe una cuenta con ese nombre.');
  v.terminar();
  return cuenta;
}

export function construirCategoria(entrada, datos, existente = null) {
  const v = new Validador(entrada);
  const categoria = {
    id: existente?.id ?? crypto.randomUUID(),
    nombre: v.texto('nombre', { maximo: 40 }),
  };
  if (repetido(datos.categorias, categoria.nombre, categoria.id)) v.error('nombre', 'Ya existe esa categoría.');
  v.terminar();
  return categoria;
}

export function construirValoresBase(entrada) {
  const v = new Validador(entrada);
  const valores = { salario: v.monto('salario', { permitirCero: true }) };
  v.terminar();
  return valores;
}
