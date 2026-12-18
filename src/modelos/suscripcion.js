// Modelo de suscripción o pago recurrente.
import { PERIODICIDADES } from '../configuracion/opciones.js';
import { siguienteCobro } from '../finanzas/fechas.js';
import { Validador } from './validador.js';

export function construirSuscripcion(entrada, datos, existente = null) {
  const v = new Validador(entrada);
  const suscripcion = {
    id: existente?.id ?? crypto.randomUUID(),
    nombre: v.texto('nombre', { maximo: 60 }),
    monto: v.monto('monto'),
    periodicidad: v.opcion('periodicidad', Object.keys(PERIODICIDADES)),
    proximoCobro: v.fecha('proximoCobro'),
    cuentaId: v.opcion('cuentaId', datos.cuentas.map((c) => c.id)),
    categoriaId: v.opcion('categoriaId', datos.categorias.map((c) => c.id)),
    esencial: v.booleano('esencial'),
    activa: v.booleano('activa', true),
  };
  v.terminar();

  // Día original de cobro: permite pasar del 31 de enero al 28 de febrero
  // y volver al 31 en marzo.
  suscripcion.diaCobro =
    existente && existente.proximoCobro === suscripcion.proximoCobro
      ? existente.diaCobro
      : Number(suscripcion.proximoCobro.slice(8));
  return suscripcion;
}

/** Crea el gasto de un cobro y avanza la suscripción a la fecha siguiente. */
export function pagarSuscripcion(suscripcion, entrada, hoy) {
  const v = new Validador(entrada);
  const fecha = v.fecha('fecha', { maxima: hoy });
  const hora = v.hora('hora');
  const monto = v.monto('monto');
  v.terminar();

  const gasto = {
    id: crypto.randomUUID(),
    tipo: 'gasto',
    fecha,
    hora,
    monto,
    descripcion: suscripcion.nombre,
    cuentaId: suscripcion.cuentaId,
    categoriaId: suscripcion.categoriaId,
    suscripcionId: suscripcion.id,
    cobroCubierto: suscripcion.proximoCobro,
  };
  suscripcion.proximoCobro = siguienteCobro(
    suscripcion.proximoCobro, suscripcion.periodicidad, suscripcion.diaCobro);
  return gasto;
}

/**
 * Al borrar el pago más reciente, la suscripción vuelve a quedar pendiente.
 * Si después se cambió la fecha a mano, se respeta ese cambio.
 */
export function revertirPago(suscripcion, gasto) {
  const posterior = siguienteCobro(gasto.cobroCubierto, suscripcion.periodicidad, suscripcion.diaCobro);
  if (suscripcion.proximoCobro === posterior) suscripcion.proximoCobro = gasto.cobroCubierto;
}
