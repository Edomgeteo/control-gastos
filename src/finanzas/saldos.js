// Cálculos básicos de saldos y totales.

export const sumar = (lista, valor = (x) => x.monto) => lista.reduce((t, x) => t + valor(x), 0);

/** Cuánto cambia el saldo de una cuenta por un movimiento. */
export function efecto(movimiento, cuentaId) {
  const { tipo, monto } = movimiento;
  if (tipo === 'ingreso') return movimiento.cuentaId === cuentaId ? monto : 0;
  if (tipo === 'gasto') return movimiento.cuentaId === cuentaId ? -monto : 0;
  // Transferencia: sale de una cuenta y entra en la otra; en conjunto suma cero.
  if (movimiento.cuentaId === cuentaId) return -monto;
  if (movimiento.cuentaDestinoId === cuentaId) return monto;
  return 0;
}

/** Saldo inicial más todos los movimientos, opcionalmente hasta una fecha inclusive. */
export function saldoCuenta(datos, cuenta, hasta = null) {
  return cuenta.saldoInicial + sumar(
    datos.movimientos.filter((m) => !hasta || m.fecha <= hasta),
    (m) => efecto(m, cuenta.id));
}

/** Totales de ingresos y gastos. Las transferencias no intervienen. */
export function totales(movimientos) {
  const ingresos = sumar(movimientos.filter((m) => m.tipo === 'ingreso'));
  const gastos = sumar(movimientos.filter((m) => m.tipo === 'gasto'));
  return { ingresos, gastos, resultado: ingresos - gastos };
}
