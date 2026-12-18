// Usuarios locales: registro, contraseñas y archivo de datos de cada uno.
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ErrorAcceso } from '../modelos/errores.js';
import { Validador } from '../modelos/validador.js';
import { Almacen } from '../persistencia/almacen.js';

const MINIMO = 8;
const MAXIMO = 200;
const INTENTOS = 5;
const ESPERA_MS = 30_000;

const normalizar = (nombre) => nombre.normalize('NFC').toLowerCase();
const cifrar = (contrasena, sal) => scryptSync(contrasena.normalize('NFC'), sal, 64);

export class Usuarios {
  constructor(carpeta, ahora = Date.now) {
    this.carpeta = carpeta;
    this.ahora = ahora;
    this.almacen = new Almacen(path.join(carpeta, 'usuarios.json'), () => ({ version: 1, usuarios: [] }));
    this.fallos = new Map(); // nombre -> { cantidad, hasta }
  }

  get hayUsuarios() {
    return this.almacen.datos.usuarios.length > 0;
  }

  archivoDe(id) {
    return path.join(this.carpeta, 'usuarios', `${id}.json`);
  }

  buscar(id) {
    return this.almacen.datos.usuarios.find((u) => u.id === id);
  }

  registrar(entrada) {
    const v = new Validador(entrada);
    const nombre = v.texto('nombre', { maximo: 30 });
    const { contrasena, confirmacion } = v.entrada;
    if (typeof contrasena !== 'string' || contrasena.length < MINIMO) {
      v.error('contrasena', `Usa al menos ${MINIMO} caracteres.`);
    } else if (contrasena.length > MAXIMO) {
      v.error('contrasena', `Máximo ${MAXIMO} caracteres.`);
    } else if (contrasena !== confirmacion) {
      v.error('confirmacion', 'Las contraseñas no coinciden.');
    }
    if (this.#porNombre(nombre)) v.error('nombre', 'Ya existe un usuario con ese nombre.');
    v.terminar();

    const sal = randomBytes(16).toString('hex');
    // Nunca se guarda la contraseña, solo su huella irreversible.
    const usuario = { id: randomUUID(), nombre, sal, huella: cifrar(contrasena, sal).toString('hex') };
    const anterior = path.join(this.carpeta, 'datos.json');
    const heredar = !this.hayUsuarios && fs.existsSync(anterior);
    if (heredar) {
      new Almacen(anterior); // comprueba que se pueda leer antes de copiarlo
      fs.mkdirSync(path.dirname(this.archivoDe(usuario.id)), { recursive: true });
      fs.copyFileSync(anterior, this.archivoDe(usuario.id));
    }
    this.almacen.modificar((d) => d.usuarios.push(usuario));
    // El original se conserva con otro nombre, como respaldo.
    if (heredar) fs.renameSync(anterior, path.join(this.carpeta, 'datos-sin-usuario.json'));
    return usuario;
  }

  /** Devuelve el usuario o lanza un error que no revela si el nombre existe. */
  autenticar({ nombre, contrasena } = {}) {
    if (typeof nombre !== 'string' || typeof contrasena !== 'string' || contrasena.length > MAXIMO) {
      throw new ErrorAcceso('Usuario o contraseña incorrectos.');
    }
    const usuario = this.#porNombre(nombre.trim());
    const fallo = usuario && this.fallos.get(usuario.id);
    if (fallo?.hasta > this.ahora()) {
      throw new ErrorAcceso('Demasiados intentos. Espera 30 segundos y vuelve a probar.', 429);
    }
    // Se calcula aunque el usuario no exista, para tardar lo mismo.
    const huella = cifrar(contrasena, usuario?.sal ?? 'sin-usuario');
    if (!usuario || !timingSafeEqual(huella, Buffer.from(usuario.huella, 'hex'))) {
      if (usuario) this.#anotarFallo(usuario.id, fallo);
      throw new ErrorAcceso('Usuario o contraseña incorrectos.');
    }
    this.fallos.delete(usuario.id);
    return usuario;
  }

  #porNombre(nombre) {
    return this.almacen.datos.usuarios.find((u) => normalizar(u.nombre) === normalizar(nombre));
  }

  #anotarFallo(id, previo) {
    const cantidad = (previo?.cantidad ?? 0) + 1;
    this.fallos.set(id, cantidad >= INTENTOS
      ? { cantidad: 0, hasta: this.ahora() + ESPERA_MS }
      : { cantidad, hasta: 0 });
  }
}
