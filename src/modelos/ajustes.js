// Modelos configurables: cuentas, tarjetas, categorías y valores base.
import { COLORES, esCredito, TIPOS_CUENTA } from '../configuracion/opciones.js';
import { Validador } from './validador.js';

const repetido = (lista, nombre, id) =>
  lista.some((e) => e.id !== id && e.nombre.toLowerCase() === nombre.toLowerCase());

export function construirCuenta(entrada, datos, existente = null) {
  const usados = datos.cuentas.map((c) => c.color);
  const claves = Object.keys(COLORES);
  const v = new Validador({
    ...entrada,
    color: entrada?.color ?? existente?.color ?? claves.find((c) => !usados.includes(c)) ?? claves[0],
  });
  // Una cuenta no se puede convertir en tarjeta de crédito, ni al revés.
  const propias = Object.keys(TIPOS_CUENTA);
  const tipos = !existente ? [...propias, 'credito'] : esCredito(existente) ? ['credito'] : propias;
  const cuenta = {
    id: existente?.id ?? crypto.randomUUID(),
    nombre: v.texto('nombre', { maximo: 40 }),
    tipo: v.opcion('tipo', tipos),
    color: v.opcion('color', claves),
  };
  if (esCredito(cuenta)) {
    cuenta.cupo = v.monto('cupo');
    cuenta.saldoInicial = 0 - v.monto('deudaInicial', { permitirCero: true });
  } else {
    cuenta.saldoInicial = v.monto('saldoInicial', { permitirCero: true });
  }
  if (repetido([...datos.cuentas, ...datos.tarjetasDebito], cuenta.nombre, cuenta.id)) {
    v.error('nombre', 'Ya existe una cuenta o tarjeta con ese nombre.');
  }
  v.terminar();
  return cuenta;
}

/** Una tarjeta de débito no tiene saldo propio: usa el de su cuenta. */
export function construirTarjetaDebito(entrada, datos, existente = null) {
  const v = new Validador(entrada);
  const tarjeta = {
    id: existente?.id ?? crypto.randomUUID(),
    nombre: v.texto('nombre', { maximo: 40 }),
    cuentaId: v.opcion('cuentaId', datos.cuentas.filter((c) => !esCredito(c) && c.tipo !== 'efectivo').map((c) => c.id)),
  };
  if (repetido([...datos.cuentas, ...datos.tarjetasDebito], tarjeta.nombre, tarjeta.id)) {
    v.error('nombre', 'Ya existe una cuenta o tarjeta con ese nombre.');
  }
  v.terminar();
  return tarjeta;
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
