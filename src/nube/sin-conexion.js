// Registrar sin internet: guarda en este equipo lo que falta por enviar y los últimos datos vistos.
// Cada pendiente lleva su id desde el principio: si se envía dos veces, se guarda una sola.
import { crearApi } from '../api/rutas.js';
import { datosIniciales } from '../configuracion/opciones.js';
import { hoyLocal } from '../finanzas/fechas.js';
import { construirMovimiento } from '../modelos/movimiento.js';

const PERFIL = 'sin-conexion:perfil';
const claveCopia = (usuarioId) => `sin-conexion:copia:${usuarioId}`;
const claveCola = (usuarioId) => `sin-conexion:pendientes:${usuarioId}`;
const NECESITA_INTERNET = 'Sin conexión a internet. Este cambio no se guardó: hazlo cuando vuelva la señal.';

function leerJson(almacen, clave) {
  try {
    return JSON.parse(almacen.getItem(clave));
  } catch {
    return null;
  }
}

/** Agrega el pendiente a `datos` con las mismas reglas de siempre. Si no cumple alguna, no cambia nada. */
export function aplicarPendiente(datos, pendiente, hoy) {
  const movimiento = { ...construirMovimiento(pendiente.cuerpo, datos, hoy()), id: pendiente.id };
  datos.movimientos.push(movimiento);
  return movimiento;
}

// Se lee del almacén en cada uso: otra pestaña también puede cambiarla.
function crearCola(almacen, usuarioId) {
  const clave = claveCola(usuarioId);
  const leer = () => leerJson(almacen, clave) ?? [];
  const escribir = (lista) => (lista.length ? almacen.setItem(clave, JSON.stringify(lista)) : almacen.removeItem(clave));
  return {
    leer,
    agregar(cuerpo) {
      const pendiente = { id: crypto.randomUUID(), cuerpo, creado: new Date().toISOString() };
      try {
        escribir([...leer(), pendiente]);
      } catch {
        throw new Error('No hay espacio en este equipo para guardar el registro.');
      }
      return pendiente;
    },
    quitar: (ids) => escribir(leer().filter((p) => !ids.includes(p.id))),
    anotarFallos: (fallos) => escribir(leer().map(({ error, ...p }) => (fallos[p.id] ? { ...p, error: fallos[p.id] } : p))),
  };
}

/** Lo mínimo para anotar con la sesión cerrada: nombres de cuentas y categorías, sin saldos ni registros. */
const perfilDe = (datos) => ({
  cuentas: datos.cuentas.map(({ id, nombre, tipo, color }) => ({ id, nombre, tipo, color, saldoInicial: 0 })),
  tarjetasDebito: datos.tarjetasDebito.map(({ id, nombre, cuentaId }) => ({ id, nombre, cuentaId })),
  categorias: datos.categorias.map(({ id, nombre }) => ({ id, nombre })),
});

/**
 * Envuelve la API de la nube. `crearRemota` recibe a quién avisar cuando llegan datos nuevos;
 * `hayRed` comprueba la conexión y solo se consulta al empezar o después de un fallo.
 */
export function crearApiSinConexion(crearRemota, { almacen, usuarioId, hoy = hoyLocal, hayRed = async () => true }) {
  const cola = crearCola(almacen, usuarioId);
  let copia = leerJson(almacen, claveCopia(usuarioId));
  let conectado = null; // null: todavía no se sabe
  let cerrada = false;

  const remota = crearRemota((datos) => {
    if (cerrada) return; // una respuesta tardía no debe dejar datos tras cerrar la sesión
    copia = { datos, fecha: new Date().toISOString() };
    try {
      almacen.setItem(claveCopia(usuarioId), JSON.stringify(copia));
      almacen.setItem(PERFIL, JSON.stringify({ usuarioId, datos: perfilDe(datos) }));
    } catch {
      almacen.removeItem(claveCopia(usuarioId)); // sin espacio: solo se pierde la consulta sin internet
    }
  });

  const puedeConectar = async () => conectado || (conectado = await hayRed());
  /** Repite el error, salvo que sea por falta de conexión. */
  function soloSinConexion(error) {
    if (!error.sinConexion) throw error;
    conectado = false;
  }

  function datosLocales() {
    const datos = structuredClone(copia.datos);
    for (const p of cola.leer()) {
      if (datos.movimientos.some((m) => m.id === p.id)) continue;
      try {
        aplicarPendiente(datos, p, hoy);
      } catch {
        // Ya no cumple las reglas: aparece en el aviso, pero no en los saldos.
      }
    }
    return datos;
  }
  const enLocal = (...peticion) => crearApi({
    datos: datosLocales(),
    modificar() { throw Object.assign(new Error(NECESITA_INTERNET), { necesitaInternet: true }); },
  }, hoy)(...peticion);

  /** Envía todos en un solo guardado. Devuelve los que ya no cumplen las reglas, con su motivo. */
  async function enviar() {
    const lista = cola.leer();
    if (!lista.length) return {};
    const fallos = await remota.registrar(lista);
    cola.quitar(lista.map((p) => p.id).filter((id) => !fallos[id]));
    if (Object.keys(fallos).length) cola.anotarFallos(fallos);
    return fallos;
  }

  async function estado() {
    let problema;
    let resultado;
    if (!copia || await puedeConectar()) {
      try {
        await enviar().catch((error) => {
          if (error.sinConexion || error.sesionVencida) throw error;
          problema = error.message; // no impide ver los datos
        });
        resultado = await remota('GET', 'estado');
        conectado = true;
      } catch (error) {
        soloSinConexion(error);
        if (!copia) throw error;
      }
    }
    const sinRed = !resultado;
    resultado ??= enLocal('GET', 'estado');
    const pendientes = cola.leer();
    const ids = new Set(pendientes.map((p) => p.id));
    return {
      ...resultado,
      movimientos: resultado.movimientos.map((m) => (ids.has(m.id) ? { ...m, pendiente: true } : m)),
      conexion: { sinRed, fecha: copia?.fecha, pendientes, problema },
    };
  }

  async function registrar(cuerpo) {
    if (!copia) return remota('POST', 'movimientos', cuerpo);
    aplicarPendiente(datosLocales(), { cuerpo }, hoy); // avisa de los errores antes de guardar nada
    const pendiente = cola.agregar(cuerpo);
    if (await puedeConectar()) {
      try {
        const fallos = await enviar();
        if (fallos[pendiente.id]) throw new Error(fallos[pendiente.id]);
        return { id: pendiente.id };
      } catch (error) {
        if (!error.sinConexion) cola.quitar([pendiente.id]); // rechazado: se corrige en el formulario
        soloSinConexion(error);
      }
    }
    return { id: pendiente.id, pendiente: true };
  }

  async function atender(metodo, ruta, cuerpo) {
    const peticion = `${metodo} ${ruta}`;
    if (peticion === 'GET estado') return estado();
    if (peticion === 'POST movimientos') return registrar(cuerpo);
    const [, id] = ruta.split('/');
    if (id && cola.leer().some((p) => p.id === id)) {
      if (metodo === 'DELETE') return cola.quitar([id]);
      throw new Error('Este registro aún no se ha enviado. Edítalo cuando vuelva la conexión, o bórralo y anótalo de nuevo.');
    }
    // Una copia de seguridad siempre debe tener lo último del servidor.
    if (conectado === false && copia && ruta !== 'copia') {
      try {
        return enLocal(metodo, ruta, cuerpo);
      } catch (error) {
        if (!error.necesitaInternet || !await puedeConectar()) throw error;
      }
    }
    return remota(metodo, ruta, cuerpo);
  }

  let turno = Promise.resolve();
  const api = (...peticion) => {
    const mio = turno.then(() => atender(...peticion));
    turno = mio.catch(() => {});
    return mio;
  };
  /**
   * Borra los datos de este equipo. Sin `olvidar` conserva lo pendiente de enviar y los nombres
   * de cuentas y categorías, para poder seguir anotando con la sesión cerrada.
   */
  api.cerrar = (olvidar) => {
    cerrada = true;
    copia = null;
    almacen.removeItem(claveCopia(usuarioId));
    if (!olvidar) return;
    almacen.removeItem(claveCola(usuarioId));
    almacen.removeItem(PERFIL);
  };
  return api;
}

export const puedeAnotar = (almacen) => Boolean(leerJson(almacen, PERFIL));

/** API para la sesión cerrada: solo anota. No muestra saldos, registros ni lo ya anotado. */
export function crearApiAnotar(almacen, hoy = hoyLocal) {
  const { usuarioId, datos: perfil } = leerJson(almacen, PERFIL);
  const cola = crearCola(almacen, usuarioId);
  const datos = () => ({ ...datosIniciales(), ...structuredClone(perfil) });
  return async (metodo, ruta, cuerpo) => {
    if (`${metodo} ${ruta}` === 'GET estado') {
      return { ...crearApi({ datos: datos() }, hoy)('GET', 'estado'), cuantos: cola.leer().length };
    }
    if (`${metodo} ${ruta}` !== 'POST movimientos') throw new Error('Inicia sesión para hacer este cambio.');
    aplicarPendiente(datos(), { cuerpo }, hoy);
    return { id: cola.agregar(cuerpo).id, pendiente: true };
  };
}
