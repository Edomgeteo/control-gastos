// Simulador de pagos: decide qué pagar ahora y qué aplazar. No modifica datos.
import { siguienteCobro, sumarDias } from './fechas.js';
import { saldoCuenta } from './saldos.js';

export const CRITERIOS = [
  'Se consideran los cobros vencidos y los que caen dentro del plazo elegido, más los pagos que agregues a la simulación.',
  'Solo se usa el dinero que ya está en tus cuentas; no se cuentan ingresos futuros.',
  'Primero van los pagos esenciales; luego, los de fecha más próxima y, si coinciden, los de menor monto.',
  'Cada pago usa el saldo de su propia cuenta. Si no alcanza, se revisa si la otra cuenta puede cubrir lo que falta con una transferencia.',
  'Si un pago esencial no se puede cubrir, se aplazan los no esenciales para reservar dinero.',
  'Se aplaza todo pago que dejaría la cuenta en negativo.',
];

const pesos = (n) => `$ ${n.toLocaleString('es-CO')}`;

/** Todos los cobros de suscripciones activas hasta la fecha límite. */
export function pagosProximos(datos, hasta) {
  const pagos = [];
  for (const s of datos.suscripciones.filter((x) => x.activa)) {
    let fecha = s.proximoCobro;
    let primero = true;
    while (fecha <= hasta) {
      pagos.push({
        suscripcionId: s.id, nombre: s.nombre, monto: s.monto, fecha,
        cuentaId: s.cuentaId, esencial: s.esencial,
        registrable: primero, // solo se registra el cobro más antiguo pendiente
      });
      primero = false;
      fecha = siguienteCobro(fecha, s.periodicidad, s.diaCobro);
    }
  }
  return pagos;
}

const porPrioridad = (a, b) =>
  Number(b.esencial) - Number(a.esencial) || a.fecha.localeCompare(b.fecha) || a.monto - b.monto;

export function simular(datos, { dias, extras = [], hoy }) {
  const hasta = sumarDias(hoy, dias);
  const pagos = [...pagosProximos(datos, hasta), ...extras.map((e, i) => ({ ...e, extra: i }))].sort(porPrioridad);

  const nombre = new Map(datos.cuentas.map((c) => [c.id, c.nombre]));
  const saldos = new Map(datos.cuentas.map((c) => [c.id, saldoCuenta(datos, c)]));
  const restante = new Map(saldos);

  const momento = (p) =>
    p.fecha < hoy ? 'está vencido' : p.fecha === hoy ? 'vence hoy' : 'vence dentro del plazo';

  const pagarConSaldoPropio = (p) => {
    const disponible = restante.get(p.cuentaId);
    restante.set(p.cuentaId, disponible - p.monto);
    p.estado = 'pagar';
    p.motivo = `${p.esencial ? 'Es esencial y ' : ''}${momento(p)}; `
      + `quedarían ${pesos(disponible - p.monto)} en ${nombre.get(p.cuentaId)}.`;
    p.motivo = p.motivo[0].toUpperCase() + p.motivo.slice(1);
  };

  // Cubre lo que falta con el dinero de la otra cuenta o, si no alcanza, aplaza.
  const pagarConTransferencia = (p) => {
    const falta = p.monto - restante.get(p.cuentaId);
    const otra = datos.cuentas.find((c) => c.id !== p.cuentaId && restante.get(c.id) >= falta);
    if (!otra) {
      p.estado = 'aplazar';
      p.motivo = `Faltan ${pesos(falta)} en ${nombre.get(p.cuentaId)} y la otra cuenta no alcanza a cubrirlos.`;
      return;
    }
    restante.set(otra.id, restante.get(otra.id) - falta);
    restante.set(p.cuentaId, 0);
    p.estado = 'transferir';
    p.transferencia = { monto: falta, cuentaId: otra.id, cuentaDestinoId: p.cuentaId };
    p.motivo = `Alcanza si antes transfieres ${pesos(falta)} de ${otra.nombre} a ${nombre.get(p.cuentaId)}.`;
  };

  // Uno por uno y en orden: un pago posterior nunca le quita dinero a uno prioritario.
  const procesar = (grupo) => {
    for (const p of grupo) {
      if (p.monto <= restante.get(p.cuentaId)) pagarConSaldoPropio(p);
      else pagarConTransferencia(p);
    }
  };

  const esenciales = pagos.filter((p) => p.esencial);
  const opcionales = pagos.filter((p) => !p.esencial);
  procesar(esenciales);
  const sinCubrir = esenciales.find((p) => p.estado === 'aplazar');
  if (sinCubrir) {
    for (const p of opcionales) {
      p.estado = 'aplazar';
      p.motivo = `No es esencial: conviene guardar ese dinero para «${sinCubrir.nombre}», que aún no se puede cubrir.`;
    }
  } else {
    procesar(opcionales);
  }

  return {
    hoy, hasta, dias, pagos, criterios: CRITERIOS,
    cuentas: datos.cuentas.map((c) => ({
      id: c.id, nombre: c.nombre, saldo: saldos.get(c.id), restante: restante.get(c.id),
    })),
  };
}
