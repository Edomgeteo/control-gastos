// API local: conecta las peticiones con los modelos y la lógica financiera.
import { COLORES, esCredito, PERIODICIDADES, TIPOS_CUENTA, TIPOS_INGRESO } from '../configuracion/opciones.js';
import { esFechaValida, esMesValido, hoyLocal } from '../finanzas/fechas.js';
import { informe } from '../finanzas/informe.js';
import { saldoCuenta } from '../finanzas/saldos.js';
import { simular } from '../finanzas/simulador.js';
import { construirCategoria, construirCuenta, construirTarjetaDebito, construirValoresBase } from '../modelos/ajustes.js';
import { abonado, abonarDeuda, construirDeuda } from '../modelos/deuda.js';
import { ErrorConflicto, ErrorNoEncontrado, ErrorValidacion } from '../modelos/errores.js';
import { construirMovimiento } from '../modelos/movimiento.js';
import { construirSuscripcion, pagarSuscripcion, revertirPago } from '../modelos/suscripcion.js';
import { Validador } from '../modelos/validador.js';

function buscar(lista, id, que) {
  const indice = lista.findIndex((e) => e.id === id);
  if (indice < 0) throw new ErrorNoEncontrado(que);
  return indice;
}

/** Crea el despachador de la API. `hoy` se puede sustituir en las pruebas. */
export function crearApi(almacen, hoy = hoyLocal) {
  const informeDe = (tipo) => ({ id }) => {
    if (!esFechaValida(id)) throw new ErrorValidacion({ fecha: 'La fecha no es válida.' });
    return informe(almacen.datos, tipo, id);
  };
  const rutas = {
    'GET estado': () => ({
      ...almacen.datos,
      cuentas: almacen.datos.cuentas.map((c) => {
        const saldo = saldoCuenta(almacen.datos, c);
        return { ...c, saldo, ...(esCredito(c) && { debe: Math.max(0, -saldo), disponible: c.cupo + saldo }) };
      }),
      deudas: almacen.datos.deudas.map((d) => {
        const pagado = abonado(almacen.datos, d.id);
        return { ...d, abonado: pagado, pendiente: d.monto - pagado };
      }),
      hoy: hoy(),
      opciones: { tiposCuenta: TIPOS_CUENTA, colores: COLORES, tiposIngreso: TIPOS_INGRESO, periodicidades: PERIODICIDADES },
    }),

    // Los datos tal como se guardan, sin cálculos: sirven para recuperarlos.
    'GET copia': () => structuredClone(almacen.datos),

    // --- Movimientos ---
    'POST movimientos': ({ cuerpo }) => almacen.modificar((d) => {
      const nuevo = construirMovimiento(cuerpo, d, hoy());
      d.movimientos.push(nuevo);
      return nuevo;
    }),
    'PUT movimientos/:id': ({ id, cuerpo }) => almacen.modificar((d) => {
      const i = buscar(d.movimientos, id, 'el registro');
      return (d.movimientos[i] = construirMovimiento(cuerpo, d, hoy(), d.movimientos[i]));
    }),
    'DELETE movimientos/:id': ({ id }) => almacen.modificar((d) => {
      const [borrado] = d.movimientos.splice(buscar(d.movimientos, id, 'el registro'), 1);
      const suscripcion = d.suscripciones.find((s) => s.id === borrado.suscripcionId);
      if (suscripcion) revertirPago(suscripcion, borrado);
      return borrado;
    }),

    // --- Suscripciones ---
    'POST suscripciones': ({ cuerpo }) => almacen.modificar((d) => {
      const nueva = construirSuscripcion(cuerpo, d);
      d.suscripciones.push(nueva);
      return nueva;
    }),
    'PUT suscripciones/:id': ({ id, cuerpo }) => almacen.modificar((d) => {
      const i = buscar(d.suscripciones, id, 'la suscripción');
      return (d.suscripciones[i] = construirSuscripcion(cuerpo, d, d.suscripciones[i]));
    }),
    'DELETE suscripciones/:id': ({ id }) => almacen.modificar((d) => {
      const i = buscar(d.suscripciones, id, 'la suscripción');
      if (d.movimientos.some((m) => m.suscripcionId === id)) {
        throw new ErrorConflicto('Esta suscripción ya tiene pagos registrados. Edítala y desactívala para conservar el historial.');
      }
      return d.suscripciones.splice(i, 1)[0];
    }),
    'POST suscripciones/:id/pagar': ({ id, cuerpo }) => almacen.modificar((d) => {
      const suscripcion = d.suscripciones[buscar(d.suscripciones, id, 'la suscripción')];
      const gasto = pagarSuscripcion(suscripcion, cuerpo, hoy());
      d.movimientos.push(gasto);
      return gasto;
    }),

    // --- Deudas por pagar ---
    'POST deudas': ({ cuerpo }) => almacen.modificar((d) => {
      const nueva = construirDeuda(cuerpo, d);
      d.deudas.push(nueva);
      return nueva;
    }),
    'PUT deudas/:id': ({ id, cuerpo }) => almacen.modificar((d) => {
      const i = buscar(d.deudas, id, 'la deuda');
      return (d.deudas[i] = construirDeuda(cuerpo, d, d.deudas[i]));
    }),
    'DELETE deudas/:id': ({ id }) => almacen.modificar((d) => {
      const i = buscar(d.deudas, id, 'la deuda');
      if (d.movimientos.some((m) => m.deudaId === id)) {
        throw new ErrorConflicto('Esta deuda ya tiene abonos. Para borrarla, borra primero sus abonos en Registros.');
      }
      return d.deudas.splice(i, 1)[0];
    }),
    'POST deudas/:id/abonar': ({ id, cuerpo }) => almacen.modificar((d) => {
      const abono = abonarDeuda(d.deudas[buscar(d.deudas, id, 'la deuda')], cuerpo, d, hoy());
      d.movimientos.push(abono);
      return abono;
    }),

    // --- Configuración ---
    'POST cuentas': ({ cuerpo }) => almacen.modificar((d) => {
      const nueva = construirCuenta(cuerpo, d);
      d.cuentas.push(nueva);
      return nueva;
    }),
    'DELETE cuentas/:id': ({ id }) => almacen.modificar((d) => {
      const i = buscar(d.cuentas, id, 'la cuenta');
      if (id === 'efectivo') throw new ErrorConflicto('Efectivo no se puede borrar: ahí llegan tus retiros.');
      if (!esCredito(d.cuentas[i]) && d.cuentas.filter((c) => !esCredito(c)).length <= 2) {
        throw new ErrorConflicto('Debe quedar al menos una cuenta además de Efectivo.');
      }
      const enUso = [...d.movimientos, ...d.suscripciones, ...d.tarjetasDebito]
        .some((e) => e.cuentaId === id || e.cuentaDestinoId === id);
      if (enUso) throw new ErrorConflicto('Tiene registros, suscripciones o tarjetas asociadas. Cámbialos primero a otra cuenta.');
      return d.cuentas.splice(i, 1)[0];
    }),
    'POST tarjetas-debito': ({ cuerpo }) => almacen.modificar((d) => {
      const nueva = construirTarjetaDebito(cuerpo, d);
      d.tarjetasDebito.push(nueva);
      return nueva;
    }),
    'PUT tarjetas-debito/:id': ({ id, cuerpo }) => almacen.modificar((d) => {
      const i = buscar(d.tarjetasDebito, id, 'la tarjeta');
      return (d.tarjetasDebito[i] = construirTarjetaDebito(cuerpo, d, d.tarjetasDebito[i]));
    }),
    'DELETE tarjetas-debito/:id': ({ id }) => almacen.modificar((d) => {
      const i = buscar(d.tarjetasDebito, id, 'la tarjeta');
      if (d.movimientos.some((m) => m.tarjetaId === id)) {
        throw new ErrorConflicto('Esta tarjeta ya tiene gastos registrados. Cámbialos primero a otra forma de pago.');
      }
      return d.tarjetasDebito.splice(i, 1)[0];
    }),
    'PUT cuentas/:id': ({ id, cuerpo }) => almacen.modificar((d) => {
      const i = buscar(d.cuentas, id, 'la cuenta');
      return (d.cuentas[i] = construirCuenta(cuerpo, d, d.cuentas[i]));
    }),
    'PUT valores-base': ({ cuerpo }) => almacen.modificar((d) => (d.valoresBase = construirValoresBase(cuerpo))),
    'POST categorias': ({ cuerpo }) => almacen.modificar((d) => {
      const nueva = construirCategoria(cuerpo, d);
      d.categorias.push(nueva);
      return nueva;
    }),
    'PUT categorias/:id': ({ id, cuerpo }) => almacen.modificar((d) => {
      const i = buscar(d.categorias, id, 'la categoría');
      return (d.categorias[i] = construirCategoria(cuerpo, d, d.categorias[i]));
    }),
    'DELETE categorias/:id': ({ id }) => almacen.modificar((d) => {
      const i = buscar(d.categorias, id, 'la categoría');
      if ([...d.movimientos, ...d.suscripciones, ...d.deudas].some((e) => e.categoriaId === id)) {
        throw new ErrorConflicto('Esta categoría está en uso. Cambia primero sus gastos, suscripciones o deudas a otra categoría.');
      }
      return d.categorias.splice(i, 1)[0];
    }),

    // --- Simulador e informe (solo lectura) ---
    'POST simulador': ({ cuerpo }) => {
      const dias = cuerpo?.dias;
      if (!Number.isInteger(dias) || dias < 1 || dias > 90) {
        throw new ErrorValidacion({ dias: 'El plazo debe estar entre 1 y 90 días.' });
      }
      const pruebas = Array.isArray(cuerpo.extras) ? cuerpo.extras : [];
      if (pruebas.length > 50) throw new ErrorValidacion({ nombre: 'Máximo 50 pagos de prueba.' });
      const extras = pruebas.map((extra) => {
        const v = new Validador(extra);
        const pago = {
          nombre: v.texto('nombre', { maximo: 60 }),
          monto: v.monto('monto'),
          fecha: v.fecha('fecha'),
          cuentaId: v.opcion('cuentaId', almacen.datos.cuentas.map((c) => c.id)),
          esencial: v.booleano('esencial'),
        };
        v.terminar();
        return pago;
      });
      return simular(almacen.datos, { dias, extras, hoy: hoy() });
    },
    'GET informe/:id': ({ id }) => {
      if (!esMesValido(id)) throw new ErrorValidacion({ mes: 'El mes no es válido.' });
      return informe(almacen.datos, 'mes', `${id}-01`);
    },
    'GET informe/:id/dia': informeDe('dia'),
    'GET informe/:id/semana': informeDe('semana'),
    'GET informe/:id/mes': informeDe('mes'),
  };

  /** Resuelve "recurso/:id/accion" y ejecuta la ruta correspondiente. */
  return function despachar(metodo, ruta, cuerpo) {
    const [recurso, id, ...resto] = ruta.split('/').filter(Boolean);
    const clave = [recurso, ...(id ? [':id'] : []), ...resto].join('/');
    const manejador = rutas[`${metodo} ${clave}`];
    if (!manejador) throw new ErrorNoEncontrado('la ruta solicitada');
    return manejador({ id, cuerpo });
  };
}
