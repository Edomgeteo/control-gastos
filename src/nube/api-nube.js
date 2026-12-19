// API en el navegador con los datos en Supabase. Usa las mismas rutas, modelos
// y cálculos que la versión local; solo cambia dónde se guardan los datos.
import { crearApi } from '../api/rutas.js';
import { actualizarDatos, datosIniciales } from '../configuracion/opciones.js';

const TABLA = 'datos_usuario';
const INTENTOS = 4;
const FILA_REPETIDA = '23505';
// Códigos de supabase/limites.sql.
const LIMITE_SUPERADO = 'limite_solicitudes';
const IP_BLOQUEADA = 'ip_bloqueada';
const ORIGEN_NO_PERMITIDO = 'origen_no_permitido'; // ver supabase/origenes.sql
const DATOS_INVALIDOS = 'datos_invalidos'; // ver supabase/validacion.sql
const SESION_VENCIDA = 'sesion_vencida'; // ver supabase/sesiones.sql

/**
 * `cliente` es el cliente de Supabase y `usuarioId`, el dueño de los datos.
 * Devuelve una función con la misma forma que la API local.
 */
export function crearApiNube(cliente, usuarioId, hoy) {
  let fila = null; // última versión conocida: { datos, version }

  async function leer() {
    const { data, error } = await cliente.from(TABLA).select('datos, version')
      .eq('usuario_id', usuarioId).maybeSingle();
    if (error) throw traducir(error, 'No se pudieron cargar tus datos.');
    fila = data ? { ...data, datos: actualizarDatos(data.datos) } : { datos: datosIniciales(), version: 0 };
  }

  /** Guarda solo si nadie cambió los datos entretanto. Devuelve false si hubo un cambio. */
  async function guardar(datos) {
    const version = fila.version + 1;
    const contenido = { datos, version, actualizado: new Date().toISOString() };
    const consulta = fila.version === 0
      ? cliente.from(TABLA).insert({ usuario_id: usuarioId, ...contenido })
      : cliente.from(TABLA).update(contenido).eq('usuario_id', usuarioId).eq('version', fila.version);
    const { data, error } = await consulta.select('version');
    if (error?.code === FILA_REPETIDA) return false;
    if (error) throw traducir(error, 'No se pudo confirmar el cambio. Revisa si quedó guardado antes de repetirlo.');
    if (!data.length) return false;
    fila = { datos, version };
    return true;
  }

  async function atender(metodo, ruta, cuerpo) {
    // Pedir el estado o una copia siempre trae lo último, por si se registró algo en otro equipo.
    if (!fila || (metodo === 'GET' && ['estado', 'copia'].includes(ruta))) await leer();

    for (let intento = 0; intento < INTENTOS; intento++) {
      let cambio = false;
      const memoria = {
        datos: structuredClone(fila.datos),
        modificar(aplicar) {
          cambio = true;
          return aplicar(this.datos);
        },
      };
      const resultado = crearApi(memoria, hoy)(metodo, ruta, cuerpo);
      if (!cambio || await guardar(memoria.datos)) return resultado;
      await leer(); // otro equipo guardó antes: se repite sobre sus datos
    }
    throw new Error('Hay cambios desde otro equipo. Vuelve a intentarlo.');
  }

  // Las peticiones van una tras otra, para no competir consigo mismas.
  let cola = Promise.resolve();
  return (...peticion) => {
    const turno = cola.then(() => atender(...peticion));
    cola = turno.catch(() => {});
    return turno;
  };
}

function traducir(error, mensaje) {
  if (error.code === LIMITE_SUPERADO) return new Error(`${error.message} El cambio no se guardó.`);
  if (error.code === DATOS_INVALIDOS) return new Error(`El servidor rechazó el cambio y no se guardó. ${error.message}`);
  if (error.code === SESION_VENCIDA) return Object.assign(new Error(error.message), { sesionVencida: true });
  if ([IP_BLOQUEADA, ORIGEN_NO_PERMITIDO].includes(error.code)) return new Error(error.message);
  console.error(error);
  const sinConexion = /fetch|network|load failed/i.test(error.message ?? '');
  return new Error(sinConexion ? `Sin conexión a internet. ${mensaje}` : mensaje);
}
