// Informe mensual: totales, desgloses, comparación y verificación de cuadre.
import { sumarDias, sumarMeses, ultimoDia } from './fechas.js';
import { saldoCuenta, sumar, totales } from './saldos.js';

const delMes = (datos, mes) => datos.movimientos.filter((m) => m.fecha.startsWith(mes));

/** Agrupa movimientos por una clave y devuelve Map(clave -> { monto, cantidad }). */
function agrupar(movimientos, clave) {
  const grupos = new Map();
  for (const m of movimientos) {
    const grupo = grupos.get(m[clave]) ?? { monto: 0, cantidad: 0 };
    grupo.monto += m.monto;
    grupo.cantidad += 1;
    grupos.set(m[clave], grupo);
  }
  return grupos;
}

export function informeMensual(datos, mes) {
  const anterior = sumarMeses(mes, -1);
  const fin = ultimoDia(mes);
  const vispera = sumarDias(`${mes}-01`, -1);

  const movimientos = delMes(datos, mes);
  const previos = delMes(datos, anterior);
  const gastos = movimientos.filter((m) => m.tipo === 'gasto');
  const gastosPrevios = previos.filter((m) => m.tipo === 'gasto');
  const resumen = totales(movimientos);

  const cuentas = datos.cuentas.map((c) => {
    const propios = movimientos.filter((m) => m.cuentaId === c.id);
    return {
      id: c.id,
      nombre: c.nombre,
      saldoInicio: saldoCuenta(datos, c, vispera),
      ingresos: totales(propios).ingresos,
      gastos: totales(propios).gastos,
      recibido: sumar(movimientos.filter((m) => m.tipo === 'transferencia' && m.cuentaDestinoId === c.id)),
      enviado: sumar(propios.filter((m) => m.tipo === 'transferencia')),
      saldoFinal: saldoCuenta(datos, c, fin),
    };
  });

  const actuales = agrupar(gastos, 'categoriaId');
  const pasadas = agrupar(gastosPrevios, 'categoriaId');
  const categorias = datos.categorias
    .filter((c) => actuales.has(c.id) || pasadas.has(c.id))
    .map((c) => ({
      id: c.id,
      nombre: c.nombre,
      monto: actuales.get(c.id)?.monto ?? 0,
      cantidad: actuales.get(c.id)?.cantidad ?? 0,
      montoAnterior: pasadas.get(c.id)?.monto ?? 0,
    }))
    .sort((a, b) => b.monto - a.monto);

  const pagosSuscripcion = agrupar(gastos.filter((m) => m.suscripcionId), 'suscripcionId');
  const suscripciones = datos.suscripciones
    .filter((s) => pagosSuscripcion.has(s.id))
    .map((s) => ({ id: s.id, nombre: s.nombre, ...pagosSuscripcion.get(s.id) }))
    .sort((a, b) => b.monto - a.monto);

  const origenes = agrupar(movimientos.filter((m) => m.tipo === 'ingreso'), 'origen');
  const saldoInicio = sumar(cuentas, (c) => c.saldoInicio);
  const saldoFinal = sumar(cuentas, (c) => c.saldoFinal);

  // Cada total se obtiene por dos caminos distintos y se comparan.
  const verificaciones = [
    ['Los ingresos por cuenta suman el total de ingresos', sumar(cuentas, (c) => c.ingresos) === resumen.ingresos],
    ['Los gastos por cuenta suman el total de gastos', sumar(cuentas, (c) => c.gastos) === resumen.gastos],
    ['Los gastos por categoría suman el total de gastos', sumar(categorias) === resumen.gastos],
    ['Las transferencias enviadas y recibidas son iguales',
      sumar(cuentas, (c) => c.enviado) === sumar(cuentas, (c) => c.recibido)],
    ['El saldo final de cada cuenta coincide con sus movimientos', cuentas.every((c) =>
      c.saldoInicio + c.ingresos - c.gastos + c.recibido - c.enviado === c.saldoFinal)],
    ['Saldo inicial + ingresos − gastos = saldo final',
      saldoInicio + resumen.ingresos - resumen.gastos === saldoFinal],
  ].map(([texto, correcto]) => ({ texto, correcto }));

  return {
    mes,
    ...resumen,
    saldoInicio,
    saldoFinal,
    transferido: sumar(movimientos.filter((m) => m.tipo === 'transferencia')),
    ingresosPorOrigen: {
      salario: origenes.get('salario')?.monto ?? 0,
      oficios: origenes.get('oficios')?.monto ?? 0,
    },
    cuentas,
    categorias,
    suscripciones,
    // Solo hay comparación si el mes anterior tiene registros.
    anterior: previos.length
      ? { mes: anterior, ...totales(previos), saldoFinal: saldoInicio }
      : null,
    movimientos,
    verificaciones,
  };
}
