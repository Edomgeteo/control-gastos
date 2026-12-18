// Formato de montos, fechas y textos para mostrar en pantalla.
const numero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

export const pesos = (n) => `${n < 0 ? '−' : ''}$ ${numero.format(Math.abs(n))}`;
export const conSigno = (n) => (n > 0 ? `+${pesos(n)}` : pesos(n));
export const miles = (n) => numero.format(n);

const conUtc = (opciones) => new Intl.DateTimeFormat('es-CO', { ...opciones, timeZone: 'UTC' });
const formatoFecha = conUtc({ day: 'numeric', month: 'short', year: 'numeric' });
const formatoMes = conUtc({ month: 'long', year: 'numeric' });
export const fecha = (texto) => formatoFecha.format(new Date(`${texto}T00:00:00Z`));
const formatoHora = conUtc({ hour: 'numeric', minute: '2-digit', hour12: true });
export const hora = (texto) => formatoHora.format(new Date(`2000-01-01T${texto}:00Z`));
/** Fecha y, si el registro la tiene, hora. */
export const fechaHora = (m) => fecha(m.fecha) + (m.hora ? `, ${hora(m.hora)}` : '');
export const mes = (texto) => formatoMes.format(new Date(`${texto}-01T00:00:00Z`));

const formatoDia = conUtc({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** Nombre de un día, una semana o un mes: { tipo, desde, hasta }. */
export const periodo = ({ tipo, desde, hasta }) => {
  if (tipo === 'dia') return formatoDia.format(new Date(`${desde}T00:00:00Z`));
  return tipo === 'semana' ? `${fecha(desde)} al ${fecha(hasta)}` : mes(desde.slice(0, 7));
};

/** Escapa texto escrito por el usuario antes de insertarlo en el HTML. */
export const esc = (texto) => String(texto ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Convierte "1.500.000" en 1500000; ignora los decimales después de la coma. */
export function leerMonto(texto) {
  const digitos = texto.split(',')[0].replace(/\D/g, '');
  return digitos ? Number(digitos) : null;
}
