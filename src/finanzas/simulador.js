// Simulador de pagos: decide qué pagar ahora y qué aplazar. No modifica datos.
import { esCredito } from '../configuracion/opciones.js';
import { siguienteCobro, sumarDias } from './fechas.js';
import { saldoCuenta, sumar } from './saldos.js';

export const CRITERIOS = [
  'Se consideran los cobros vencidos y los que caen dentro del plazo elegido, más los pagos que agregues a la simulación.',
  'Solo se usa el dinero que ya está en tus cuentas; no se cuentan ingresos futuros.',
  'Primero van los pagos esenciales; luego, los de fecha más próxima y, si coinciden, los de menor monto.',
  'Cada pago usa el saldo de su propia cuenta. Si no alcanza, se revisa si tus otras cuentas pueden cubrir lo que falta.',
  'Si un pago esencial no se puede cubrir, se aplazan los no esenciales para reservar dinero.',
  'Se aplaza todo pago que dejaría la cuenta en negativo.',
  'En una tarjeta de crédito se usa su cupo disponible, y ese cupo no se presta para cubrir otros pagos.',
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
  const saldos = new Map(datos.cuentas.map((c) => [c.id, saldoCuenta(datos, c) + (esCredito(c) ? c.cupo : 0)]));
  const propias = datos.cuentas.filter((c) => !esCredito(c));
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

  // Cubre lo que falta con dinero de las otras cuentas o, si no alcanza, aplaza.
  const pagarConTransferencia = (p) => {
    let falta = p.monto - restante.get(p.cuentaId);
    const otras = propias
      .filter((c) => c.id !== p.cuentaId && restante.get(c.id) > 0)
      .sort((a, b) => restante.get(b.id) - restante.get(a.id));
    if (sumar(otras, (c) => restante.get(c.id)) < falta) {
      p.estado = 'aplazar';
      p.motivo = `Faltan ${pesos(falta)} en ${nombre.get(p.cuentaId)} y tus otras cuentas no alcanzan a cubrirlos.`;
      return;
    }
    // Si una sola cuenta alcanza, basta un movimiento; si no, se suman desde la de mayor saldo.
    const unica = propias.find((c) => c.id !== p.cuentaId && restante.get(c.id) >= falta);
    p.transferencias = [];
    for (const c of unica ? [unica] : otras) {
      const monto = Math.min(falta, restante.get(c.id));
      if (!monto) break;
      restante.set(c.id, restante.get(c.id) - monto);
      falta -= monto;
      p.transferencias.push({ monto, cuentaId: c.id, cuentaDestinoId: p.cuentaId });
    }
    restante.set(p.cuentaId, 0);
    p.estado = 'transferir';
    const origenes = p.transferencias.map((x) => `${pesos(x.monto)} de ${nombre.get(x.cuentaId)}`).join(' y ');
    p.motivo = `Alcanza si antes pasas ${origenes} a ${nombre.get(p.cuentaId)}.`;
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
      id: c.id, nombre: c.nombre, tipo: c.tipo, color: c.color, saldo: saldos.get(c.id), restante: restante.get(c.id),
    })),
  };
}
