// Opciones y datos iniciales. No usa Node: también funciona en el navegador.

/** Minutos sin usar la aplicación antes de cerrar la sesión. */
export const MINUTOS_SIN_USO = 30;

// Valores admitidos (clave guardada -> texto mostrado).
export const TIPOS_CUENTA = {
  ahorros: 'Cuenta de ahorros', corriente: 'Cuenta corriente', billetera: 'Billetera digital', efectivo: 'Efectivo',
};
/**
 * Una tarjeta de crédito se guarda como una cuenta cuyo saldo negativo es lo que se debe.
 * Así cada compra es un gasto, y pagarla es una transferencia que no se cuenta otra vez.
 */
export const esCredito = (cuenta) => cuenta.tipo === 'credito';
/** Colores para identificar cuentas. Sus tonos están en estilos.css y en informe-pdf.js. */
export const COLORES = {
  celeste: 'Celeste', azul: 'Azul', indigo: 'Índigo', violeta: 'Violeta', rosado: 'Rosado',
  naranja: 'Naranja', amarillo: 'Amarillo', lima: 'Lima', arena: 'Arena', gris: 'Gris',
};
export const TIPOS_INGRESO = { salario: 'Salario', oficios: 'Oficios varios' };
export const PERIODICIDADES = {
  semanal: 'Semanal',
  quincenal: 'Cada 15 días',
  mensual: 'Mensual',
  trimestral: 'Trimestral',
  anual: 'Anual',
};

const EFECTIVO = { id: 'efectivo', nombre: 'Efectivo', tipo: 'efectivo', saldoInicial: 0, color: 'naranja' };

/** Contenido del archivo de datos de un usuario nuevo. */
export function datosIniciales() {
  return {
    version: 4,
    valoresBase: { salario: 0 },
    cuentas: [
      { id: 'ahorros', nombre: 'Cuenta de ahorros', tipo: 'ahorros', saldoInicial: 0, color: 'celeste' },
      { id: 'nequi', nombre: 'Nequi', tipo: 'billetera', saldoInicial: 0, color: 'violeta' },
      { ...EFECTIVO },
    ],
    categorias: [
      ['alimentacion', 'Alimentación'],
      ['transporte', 'Transporte'],
      ['vivienda', 'Vivienda'],
      ['servicios', 'Servicios públicos'],
      ['salud', 'Salud'],
      ['entretenimiento', 'Entretenimiento'],
      ['suscripciones', 'Suscripciones'],
      ['otros', 'Otros'],
    ].map(([id, nombre]) => ({ id, nombre })),
    movimientos: [],
    suscripciones: [],
    deudas: [],
    tarjetasDebito: [],
  };
}

/** Pone al día datos guardados con una versión anterior. Se conserva al guardar el próximo cambio. */
export function actualizarDatos(datos) {
  if (datos.version === 1) {
    // La versión 2 agrega la cuenta de efectivo.
    const ocupado = datos.cuentas.some((c) => c.nombre.toLowerCase() === 'efectivo');
    datos.cuentas.push({ ...EFECTIVO, nombre: ocupado ? 'Dinero en efectivo' : EFECTIVO.nombre });
    datos.version = 2;
  }
  if (datos.version === 2) {
    // La versión 3 agrega las deudas por pagar.
    datos.deudas = [];
    datos.version = 3;
  }
  if (datos.version === 3) {
    // La versión 4 agrega el color de las cuentas y las tarjetas de débito.
    const colores = { ahorros: 'celeste', nequi: 'violeta', efectivo: 'naranja' };
    for (const cuenta of datos.cuentas) cuenta.color = colores[cuenta.id];
    datos.tarjetasDebito = [];
    datos.version = 4;
  }
  return datos;
}
