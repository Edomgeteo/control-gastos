// Utilidades de fechas. Todas las fechas son textos AAAA-MM-DD, que se
// comparan alfabéticamente y no dependen de la zona horaria.
const dos = (n) => String(n).padStart(2, '0');
const aTexto = (d) => d.toISOString().slice(0, 10);
const aFecha = (texto) => new Date(`${texto}T00:00:00Z`);

/** Fecha de hoy según el reloj local del computador. */
export function hoyLocal(ahora = new Date()) {
  return `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
}

export function esFechaValida(texto) {
  if (typeof texto !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(texto)) return false;
  const fecha = aFecha(texto);
  return !Number.isNaN(fecha.getTime()) && aTexto(fecha) === texto; // rechaza 2026-02-30
}

export const esMesValido = (texto) =>
  typeof texto === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(texto);

export function sumarDias(texto, dias) {
  const fecha = aFecha(texto);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return aTexto(fecha);
}

export function sumarMeses(mes, cantidad) {
  const [anio, numero] = mes.split('-').map(Number);
  return aTexto(new Date(Date.UTC(anio, numero - 1 + cantidad, 1))).slice(0, 7);
}

export function ultimoDia(mes) {
  const [anio, numero] = mes.split('-').map(Number);
  return aTexto(new Date(Date.UTC(anio, numero, 0)));
}

/** Día, semana (de lunes a domingo) o mes que contiene una fecha. */
export function periodoDe(tipo, fecha) {
  if (tipo === 'dia') return { tipo, desde: fecha, hasta: fecha };
  if (tipo === 'semana') {
    const desde = sumarDias(fecha, -((aFecha(fecha).getUTCDay() + 6) % 7));
    return { tipo, desde, hasta: sumarDias(desde, 6) };
  }
  return { tipo, desde: `${fecha.slice(0, 7)}-01`, hasta: ultimoDia(fecha.slice(0, 7)) };
}

/** Fecha del cobro siguiente; `diaCobro` conserva el día original (29, 30 o 31). */
export function siguienteCobro(fecha, periodicidad, diaCobro) {
  if (periodicidad === 'semanal') return sumarDias(fecha, 7);
  if (periodicidad === 'quincenal') return sumarDias(fecha, 15);
  const meses = { mensual: 1, trimestral: 3, anual: 12 }[periodicidad];
  const mes = sumarMeses(fecha.slice(0, 7), meses);
  const dia = Math.min(diaCobro, Number(ultimoDia(mes).slice(8)));
  return `${mes}-${dos(dia)}`;
}
