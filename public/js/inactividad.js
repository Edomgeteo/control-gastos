// Cierre de la sesión por falta de uso. La última actividad se comparte entre pestañas.

const CLAVE = 'ultima-actividad';
const MOTIVO = 'motivo-cierre';
const AVISO_MS = 60_000;
const RENOVAR_MS = 60_000;

export class Actividad {
  constructor(usuarioId, minutos, almacen = localStorage) {
    Object.assign(this, { usuarioId, limite: minutos * 60_000, almacen });
  }

  /** Milisegundos que faltan para cerrar. Sin una marca de este usuario, se empieza a contar ahora. */
  get restante() {
    const [id, marca] = (this.almacen.getItem(CLAVE) ?? '').split('|');
    return id === this.usuarioId && marca ? Number(marca) + this.limite - Date.now() : this.limite;
  }

  anotar() {
    this.almacen.setItem(CLAVE, `${this.usuarioId}|${Date.now()}`);
  }
}

/** Avisa un minuto antes y cierra al cumplirse el tiempo. `alUsar` se llama como máximo una vez por minuto. */
export function vigilar(actividad, { alCerrar, alUsar }) {
  const aviso = document.createElement('div');
  aviso.id = 'inactividad';
  aviso.popover = 'manual'; // se ve también encima de un formulario abierto
  aviso.setAttribute('role', 'alert');
  document.body.append(aviso);
  let terminada = false;
  let renovada = Date.now();

  function revisar() {
    if (terminada) return false;
    const { restante } = actividad;
    const avisar = restante > 0 && restante <= AVISO_MS;
    if (avisar !== aviso.matches(':popover-open')) {
      aviso.textContent = avisar ? 'Tu sesión se cerrará en un minuto por falta de uso. Toca la pantalla o pulsa una tecla para seguir.' : '';
      aviso.togglePopover(avisar);
    }
    if (restante > 0) return true;
    terminada = true;
    clearInterval(reloj);
    alCerrar();
    return false;
  }

  function usar() {
    // Primero se revisa: tocar la pantalla después del tiempo no revive la sesión.
    if (!revisar() || actividad.restante > actividad.limite - 1000) return;
    actividad.anotar();
    revisar();
    if (Date.now() - renovada < RENOVAR_MS) return;
    renovada = Date.now();
    alUsar?.();
  }

  const reloj = setInterval(revisar, 5000);
  for (const evento of ['pointerdown', 'keydown', 'wheel', 'touchmove']) {
    document.addEventListener(evento, usar, { capture: true, passive: true });
  }
  // Al volver a la aplicación, antes de esperar al reloj.
  document.addEventListener('visibilitychange', revisar);
  actividad.anotar();
}

/** Guarda por qué se cerró, para explicarlo en la pantalla de acceso tras recargar. */
export const anotarMotivo = (texto) => sessionStorage.setItem(MOTIVO, texto);
export function leerMotivo() {
  const texto = sessionStorage.getItem(MOTIVO) ?? undefined;
  sessionStorage.removeItem(MOTIVO);
  return texto;
}
