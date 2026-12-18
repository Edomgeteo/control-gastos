// Persistencia en un archivo JSON local.
import fs from 'node:fs';
import path from 'node:path';
import { actualizarDatos, datosIniciales } from '../configuracion/opciones.js';

export class Almacen {
  /** `inicial` da el contenido de un archivo nuevo y las secciones que debe tener. */
  constructor(archivo, inicial = datosIniciales) {
    this.archivo = archivo;
    this.inicial = inicial;
    this.datos = this.#leer();
  }

  #leer() {
    if (!fs.existsSync(this.archivo)) return this.inicial();
    try {
      const datos = JSON.parse(fs.readFileSync(this.archivo, 'utf8'));
      for (const [seccion, modelo] of Object.entries(this.inicial())) {
        if (typeof datos[seccion] !== typeof modelo || Array.isArray(datos[seccion]) !== Array.isArray(modelo)) {
          throw new Error(`falta la sección "${seccion}"`);
        }
      }
      return this.inicial === datosIniciales ? actualizarDatos(datos) : datos;
    } catch (error) {
      // No se arranca con datos vacíos: se perdería el archivo al guardar.
      throw Object.assign(new Error(
        `No se pudo leer ${this.archivo} (${error.message}). ` +
        `Puedes recuperar la copia ${this.archivo}.bak, que tiene el estado anterior al último cambio.`), { estado: 500 });
    }
  }

  /**
   * Aplica un cambio sobre una copia y solo lo acepta si se pudo guardar.
   * Si `cambio` lanza un error, los datos quedan intactos.
   */
  modificar(cambio) {
    const copia = structuredClone(this.datos);
    const resultado = cambio(copia);
    this.#guardar(copia);
    this.datos = copia;
    return resultado;
  }

  /** Escribe en un archivo temporal y lo renombra, para no dejar datos a medias. */
  #guardar(datos) {
    fs.mkdirSync(path.dirname(this.archivo), { recursive: true });
    const temporal = `${this.archivo}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify(datos, null, 2), 'utf8');
    if (fs.existsSync(this.archivo)) fs.copyFileSync(this.archivo, `${this.archivo}.bak`);
    fs.renameSync(temporal, this.archivo);
  }
}
