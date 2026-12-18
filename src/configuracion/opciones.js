// Opciones y datos iniciales. No usa Node: también funciona en el navegador.

// Valores admitidos (clave guardada -> texto mostrado).
export const TIPOS_CUENTA = { ahorros: 'Cuenta de ahorros', billetera: 'Billetera digital' };
export const TIPOS_INGRESO = { salario: 'Salario', oficios: 'Oficios varios' };
export const PERIODICIDADES = {
  semanal: 'Semanal',
  quincenal: 'Cada 15 días',
  mensual: 'Mensual',
  trimestral: 'Trimestral',
  anual: 'Anual',
};

/** Contenido del archivo de datos de un usuario nuevo. */
export function datosIniciales() {
  return {
    version: 1,
    valoresBase: { salario: 0 },
    cuentas: [
      { id: 'ahorros', nombre: 'Cuenta de ahorros', tipo: 'ahorros', saldoInicial: 0 },
      { id: 'nequi', nombre: 'Nequi', tipo: 'billetera', saldoInicial: 0 },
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
  };
}
