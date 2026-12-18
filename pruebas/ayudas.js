// Utilidades compartidas por las pruebas: API con datos temporales y fecha fija.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearApi } from '../src/api/rutas.js';
import { Almacen } from '../src/persistencia/almacen.js';

export const HOY = '2026-03-20';

export function preparar(t, hoy = HOY) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'gastos-'));
  t.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
  const archivo = path.join(carpeta, 'datos.json');
  const almacen = new Almacen(archivo);
  const api = crearApi(almacen, () => hoy);
  const saldo = (id) => api('GET', 'estado').cuentas.find((c) => c.id === id).saldo;
  const iniciales = (ahorros, nequi) => {
    api('PUT', 'cuentas/ahorros', { nombre: 'Ahorros', tipo: 'ahorros', saldoInicial: ahorros });
    api('PUT', 'cuentas/nequi', { nombre: 'Nequi', tipo: 'billetera', saldoInicial: nequi });
  };
  return { api, archivo, almacen, saldo, iniciales };
}

export const ingreso = (fecha, monto, origen = 'salario', cuentaId = 'ahorros') =>
  ({ tipo: 'ingreso', fecha, monto, origen, cuentaId, descripcion: 'Ingreso' });
export const gasto = (fecha, monto, categoriaId = 'otros', cuentaId = 'ahorros') =>
  ({ tipo: 'gasto', fecha, monto, categoriaId, cuentaId });
export const transferencia = (fecha, monto, cuentaId = 'ahorros', cuentaDestinoId = 'nequi') =>
  ({ tipo: 'transferencia', fecha, monto, cuentaId, cuentaDestinoId });
export const suscripcion = (cambios = {}) => ({
  nombre: 'Internet', monto: 80000, periodicidad: 'mensual', proximoCobro: '2026-03-25',
  cuentaId: 'ahorros', categoriaId: 'suscripciones', esencial: false, activa: true, ...cambios,
});
