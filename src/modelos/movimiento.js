// Modelo de movimiento: ingreso, gasto o transferencia entre cuentas.
import { TIPOS_INGRESO } from '../configuracion/opciones.js';
import { abonado } from './deuda.js';
import { Validador } from './validador.js';

export const TIPOS_MOVIMIENTO = ['ingreso', 'gasto', 'transferencia'];

/**
 * Valida la entrada y devuelve un movimiento limpio.
 * Al editar (`existente`) se conservan el id, el tipo y el vínculo con la suscripción o la deuda.
 */
export function construirMovimiento(entrada, datos, hoy, existente = null) {
  const v = new Validador(existente ? { ...entrada, tipo: existente.tipo } : entrada);
  const cuentas = datos.cuentas.map((c) => c.id);

  const tipo = v.opcion('tipo', TIPOS_MOVIMIENTO);
  const movimiento = {
    id: existente?.id ?? crypto.randomUUID(),
    tipo,
    fecha: v.fecha('fecha', { maxima: hoy }),
    hora: v.hora('hora'),
    monto: v.monto('monto'),
    // La descripción solo es obligatoria en los ingresos.
    descripcion: v.texto('descripcion', { obligatorio: tipo === 'ingreso' }),
    cuentaId: v.opcion('cuentaId', cuentas),
  };

  if (tipo === 'ingreso') {
    movimiento.origen = v.opcion('origen', Object.keys(TIPOS_INGRESO));
  }
  if (tipo === 'gasto') {
    movimiento.categoriaId = v.opcion('categoriaId', datos.categorias.map((c) => c.id));
    if (existente?.suscripcionId) {
      movimiento.suscripcionId = existente.suscripcionId;
      movimiento.cobroCubierto = existente.cobroCubierto;
    }
    if (existente?.deudaId) {
      movimiento.deudaId = existente.deudaId;
      const deuda = datos.deudas.find((d) => d.id === existente.deudaId);
      const otros = abonado(datos, deuda.id) - existente.monto;
      if (movimiento.monto > deuda.monto - otros) v.error('monto', 'El abono supera lo que falta por pagar.');
    }
  }
  if (tipo === 'transferencia') {
    movimiento.cuentaDestinoId = v.opcion('cuentaDestinoId', cuentas);
    if (movimiento.cuentaDestinoId === movimiento.cuentaId) {
      v.error('cuentaDestinoId', 'La cuenta de destino debe ser distinta a la de origen.');
    }
  }

  v.terminar();
  return movimiento;
}
