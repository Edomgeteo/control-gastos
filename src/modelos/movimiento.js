// Modelo de movimiento: ingreso, gasto o transferencia entre cuentas.
import { esCredito, TIPOS_INGRESO } from '../configuracion/opciones.js';
import { abonado } from './deuda.js';
import { Validador } from './validador.js';

export const TIPOS_MOVIMIENTO = ['ingreso', 'gasto', 'transferencia'];

/**
 * Valida la entrada y devuelve un movimiento limpio.
 * Al editar (`existente`) se conservan el id, el tipo y el vínculo con la suscripción o la deuda.
 */
export function construirMovimiento(entrada, datos, hoy, existente = null) {
  // Un gasto se puede pagar con una tarjeta de débito: se descuenta de la cuenta de esa tarjeta.
  // Al editar se conserva la cuenta original, aunque la tarjeta haya pasado a otra.
  const tarjeta = (existente?.tipo ?? entrada?.tipo) === 'gasto'
    ? datos.tarjetasDebito.find((t) => t.id === entrada.cuentaId) : undefined;
  const v = new Validador({
    ...entrada,
    ...(existente && { tipo: existente.tipo }),
    ...(tarjeta && { cuentaId: existente?.tarjetaId === tarjeta.id ? existente.cuentaId : tarjeta.cuentaId }),
  });
  const cuentas = datos.cuentas.map((c) => c.id);
  const propias = datos.cuentas.filter((c) => !esCredito(c)).map((c) => c.id);

  const tipo = v.opcion('tipo', TIPOS_MOVIMIENTO);
  const movimiento = {
    id: existente?.id ?? crypto.randomUUID(),
    tipo,
    fecha: v.fecha('fecha', { maxima: hoy }),
    hora: v.hora('hora'),
    monto: v.monto('monto'),
    // La descripción solo es obligatoria en los ingresos.
    descripcion: v.texto('descripcion', { obligatorio: tipo === 'ingreso' }),
    // Con la tarjeta de crédito solo se gasta; no recibe ingresos ni presta a otras cuentas.
    cuentaId: v.opcion('cuentaId', tipo === 'gasto' ? cuentas : propias),
  };

  if (tipo === 'ingreso') {
    movimiento.origen = v.opcion('origen', Object.keys(TIPOS_INGRESO));
  }
  if (tipo === 'gasto') {
    movimiento.categoriaId = v.opcion('categoriaId', datos.categorias.map((c) => c.id));
    if (tarjeta) movimiento.tarjetaId = tarjeta.id;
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
