// Modelo de deuda por pagar y de sus abonos.
import { sumar } from '../finanzas/saldos.js';
import { Validador } from './validador.js';

/** Suma de los abonos registrados. Lo pendiente siempre se calcula; nunca se guarda. */
export const abonado = (datos, deudaId) => sumar(datos.movimientos.filter((m) => m.deudaId === deudaId));

export function construirDeuda(entrada, datos, existente = null) {
  const v = new Validador(entrada);
  const deuda = {
    id: existente?.id ?? crypto.randomUUID(),
    acreedor: v.texto('acreedor', { maximo: 60 }),
    descripcion: v.texto('descripcion', { obligatorio: false }),
    monto: v.monto('monto'),
    // La fecha límite es opcional: no todas las deudas la tienen.
    fechaLimite: entrada?.fechaLimite ? v.fecha('fechaLimite') : '',
    categoriaId: v.opcion('categoriaId', datos.categorias.map((c) => c.id)),
  };
  if (existente && deuda.monto < abonado(datos, existente.id)) {
    v.error('monto', 'No puede ser menor que lo que ya abonaste.');
  }
  v.terminar();
  return deuda;
}

/** Crea el gasto de un abono, que no puede superar lo pendiente. */
export function abonarDeuda(deuda, entrada, datos, hoy) {
  const v = new Validador(entrada);
  const abono = {
    id: crypto.randomUUID(),
    tipo: 'gasto',
    fecha: v.fecha('fecha', { maxima: hoy }),
    hora: v.hora('hora'),
    monto: v.monto('monto'),
    descripcion: `Abono a ${deuda.acreedor}`,
    cuentaId: v.opcion('cuentaId', datos.cuentas.map((c) => c.id)),
    categoriaId: deuda.categoriaId,
    deudaId: deuda.id,
  };
  if (abono.monto > deuda.monto - abonado(datos, deuda.id)) v.error('monto', 'El abono supera lo que falta por pagar.');
  v.terminar();
  return abono;
}
