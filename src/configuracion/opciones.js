// Opciones y datos iniciales. No usa Node: también funciona en el navegador.

// Valores admitidos (clave guardada -> texto mostrado).
export const TIPOS_CUENTA = { ahorros: 'Cuenta de ahorros', billetera: 'Billetera digital', efectivo: 'Efectivo' };
export const TIPOS_INGRESO = { salario: 'Salario', oficios: 'Oficios varios' };
export const PERIODICIDADES = {
  semanal: 'Semanal',
  quincenal: 'Cada 15 días',
  mensual: 'Mensual',
  trimestral: 'Trimestral',
  anual: 'Anual',
};

const EFECTIVO = { id: 'efectivo', nombre: 'Efectivo', tipo: 'efectivo', saldoInicial: 0 };

/** Contenido del archivo de datos de un usuario nuevo. */
export function datosIniciales() {
  return {
    version: 3,
    valoresBase: { salario: 0 },
    cuentas: [
      { id: 'ahorros', nombre: 'Cuenta de ahorros', tipo: 'ahorros', saldoInicial: 0 },
      { id: 'nequi', nombre: 'Nequi', tipo: 'billetera', saldoInicial: 0 },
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
  return datos;
}
