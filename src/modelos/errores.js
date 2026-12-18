// Errores de negocio. La API traduce cada uno a su código HTTP.

/** Datos de entrada inválidos. `campos` relaciona cada campo con su mensaje. */
export class ErrorValidacion extends Error {
  constructor(campos) {
    super('Revisa los campos marcados.');
    this.campos = campos;
    this.estado = 400;
  }
}

export class ErrorNoEncontrado extends Error {
  constructor(que) {
    super(`No se encontró ${que}.`);
    this.estado = 404;
  }
}

/** La operación es válida, pero choca con datos que ya existen. */
export class ErrorConflicto extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.estado = 409;
  }
}

/** Falta iniciar sesión o las credenciales no son correctas. */
export class ErrorAcceso extends Error {
  constructor(mensaje, estado = 401) {
    super(mensaje);
    this.estado = estado;
  }
}
