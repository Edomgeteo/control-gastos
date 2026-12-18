// Puerta de entrada de la API: gestiona la sesión y entrega a cada usuario
// únicamente sus propios datos.
import { ErrorAcceso } from '../modelos/errores.js';
import { Almacen } from '../persistencia/almacen.js';
import { crearApi } from './rutas.js';

const COOKIE = 'sesion_gastos';
// HttpOnly: el código de la página no puede leerla. Strict: otros sitios no pueden usarla.
const galleta = (valor, extra = '') => `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Strict${extra}`;
const leerGalleta = (cabecera = '') =>
  cabecera.split(';').map((c) => c.trim().split('=')).find(([nombre]) => nombre === COOKIE)?.[1];

export function crearAcceso(usuarios, sesiones) {
  const apis = new Map(); // id de usuario -> API con su archivo de datos
  const publico = (u) => ({ id: u.id, nombre: u.nombre });

  function apiDe(id) {
    if (!apis.has(id)) apis.set(id, crearApi(new Almacen(usuarios.archivoDe(id))));
    return apis.get(id);
  }

  /** Devuelve { contenido, cookie? }. `esEsteEquipo` es falso si la petición llega por la red. */
  return function atender(metodo, ruta, cuerpo, cabeceras, esEsteEquipo = true) {
    const codigo = leerGalleta(cabeceras.cookie);
    const usuario = usuarios.buscar(sesiones.usuarioDe(codigo));
    const entrar = (u) => {
      sesiones.cerrar(codigo);
      return { contenido: { usuario: publico(u) }, cookie: galleta(sesiones.abrir(u.id)) };
    };

    switch (`${metodo} ${ruta}`) {
      case 'GET sesion':
        return { contenido: {
          usuario: usuario ? publico(usuario) : null,
          hayUsuarios: usuarios.hayUsuarios,
          puedeCrear: esEsteEquipo,
        } };
      case 'POST sesion':
        return entrar(usuarios.autenticar(cuerpo));
      case 'DELETE sesion':
        sesiones.cerrar(codigo);
        return { contenido: {}, cookie: galleta('', '; Max-Age=0') };
      case 'POST usuarios':
        // Así otra persona conectada al Wi-Fi no puede crear usuarios.
        if (!esEsteEquipo) throw new ErrorAcceso('Crea el usuario desde el computador.', 403);
        return entrar(usuarios.registrar(cuerpo));
    }

    // La pestaña indica de quién son los datos que muestra: si en otra pestaña
    // entró otra persona, no se mezclan los registros.
    if (!usuario || cabeceras['x-usuario'] !== usuario.id) throw new ErrorAcceso('Inicia sesión para continuar.');
    return { contenido: apiDe(usuario.id)(metodo, ruta, cuerpo) };
  };
}
