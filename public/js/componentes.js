// Piezas de interfaz compartidas: formularios, avisos y tablas.
import { esc, fecha, hora, leerMonto, miles, pesos } from './formato.js';

const dialogo = document.getElementById('dialogo');

export function avisar(texto, fallo = false) {
  const p = document.createElement('p');
  p.textContent = texto;
  p.classList.toggle('fallo', fallo);
  document.getElementById('avisos').append(p);
  setTimeout(() => p.remove(), fallo ? 7000 : 3500);
}

/**
 * Guarda un archivo creado en este equipo. No se envía a ningún servicio.
 * Devuelve false en la aplicación Android: allí se elige dónde guardarlo y ella misma avisa.
 */
export async function descargar(contenido, tipo, nombre) {
  const archivo = new Blob([contenido], { type: tipo });
  if (window.AppAndroid) {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    let binario = '';
    for (let i = 0; i < bytes.length; i += 8192) binario += String.fromCharCode(...bytes.subarray(i, i + 8192));
    window.AppAndroid.guardar(nombre, tipo, btoa(binario));
    return false;
  }
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(archivo);
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  // Algunos celulares tardan en empezar la descarga.
  setTimeout(() => URL.revokeObjectURL(enlace.href), 60_000);
  return true;
}

export const opciones = (pares, elegida) => pares
  .map(([valor, texto]) => `<option value="${esc(valor)}" ${valor === elegida ? 'selected' : ''}>${esc(texto)}</option>`)
  .join('');

export function htmlCampo(c) {
  const id = `campo-${c.nombre}`;
  const comunes = `id="${id}" name="${c.nombre}" aria-describedby="${id}-error"`;
  const error = `<p class="error" id="${id}-error" hidden></p>`;
  const ayuda = c.ayuda ? `<span class="suave pequeno">${esc(c.ayuda)}</span>` : '';
  if (c.tipo === 'casilla') {
    return `<div class="campo marcable"><label><input type="checkbox" ${comunes} ${c.valor ? 'checked' : ''}>
      <span>${esc(c.etiqueta)}${ayuda ? `<br>${ayuda}` : ''}</span></label>${error}</div>`;
  }
  if (c.tipo === 'color') {
    return `<fieldset class="campo colores"><legend>${esc(c.etiqueta)}</legend>${c.opciones.map(([valor, texto]) =>
      `<label class="c-${esc(valor)}" title="${esc(texto)}"><input type="radio" name="${c.nombre}" value="${esc(valor)}"
        aria-label="${esc(texto)}" ${valor === c.valor ? 'checked' : ''}></label>`).join('')}${error}</fieldset>`;
  }
  let control;
  if (c.tipo === 'lista') {
    control = `<select ${comunes}>${opciones(c.opciones, c.valor)}</select>`;
  } else if (c.tipo === 'monto') {
    control = `<input ${comunes} type="text" inputmode="numeric" autocomplete="off" placeholder="0" data-monto
      value="${c.valor === undefined || c.valor === null ? '' : miles(c.valor)}">`;
  } else {
    control = `<input ${comunes} type="${c.tipo}" autocomplete="${c.autocompletar ?? 'off'}" value="${esc(c.valor)}"
      ${c.maximo ? `max="${c.maximo}"` : ''} ${c.tipo === 'text' ? 'maxlength="120"' : ''}>`;
  }
  return `<div class="campo ${c.mitad ? 'mitad' : ''}"><label for="${id}">${esc(c.etiqueta)}</label>${control}${ayuda}${error}</div>`;
}

// Separa los miles mientras se escribe y conserva la posición del cursor.
document.addEventListener('input', ({ target, inputType }) => {
  if (!target.matches('[data-monto]')) return;
  // Al pegar «25000.00», el punto separa centavos y no miles.
  if (inputType === 'insertFromPaste') target.value = target.value.replace(/\.\d{1,2}\s*$/, '');
  const alFinal = target.value.slice(target.selectionStart).replace(/\D/g, '').length;
  const valor = leerMonto(target.value);
  target.value = valor === null ? '' : miles(Math.min(valor, 999_999_999_999));
  let posicion = target.value.length;
  for (let faltan = alFinal; faltan > 0 && posicion > 0; posicion--) {
    if (/\d/.test(target.value[posicion - 1])) faltan--;
  }
  target.setSelectionRange(posicion, posicion);
});

function leerFormulario(formulario, campos) {
  return Object.fromEntries(campos.map((c) => {
    const control = formulario.elements[c.nombre];
    if (c.tipo === 'casilla') return [c.nombre, control.checked];
    return [c.nombre, c.tipo === 'monto' ? leerMonto(control.value) : control.value];
  }));
}

function mostrarErrores(formulario, campos, errores) {
  let primero;
  for (const { nombre } of campos) {
    const elemento = formulario.elements[nombre];
    const control = elemento instanceof RadioNodeList ? elemento[0] : elemento;
    const p = document.getElementById(`campo-${nombre}-error`);
    p.hidden = !errores[nombre];
    p.textContent = errores[nombre] ?? '';
    control.setAttribute('aria-invalid', Boolean(errores[nombre]));
    if (errores[nombre]) primero ??= control;
  }
  primero?.focus();
}

/** Muestra un error que no corresponde a un campo concreto. */
function mostrarErrorGeneral(formulario, texto) {
  const p = document.createElement('p');
  p.className = 'error-general negativo';
  p.setAttribute('role', 'alert');
  p.textContent = texto;
  formulario.querySelector('footer').before(p);
}

/**
 * Envía un formulario: `alEnviar` recibe los valores y, si el servidor
 * rechaza algún campo, el mensaje aparece junto a ese campo.
 */
export function conectarFormulario(formulario, campos, alEnviar) {
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const enviar = formulario.querySelector('[data-enviar]');
    if (enviar.disabled) return;
    enviar.disabled = true; // evita envíos dobles
    formulario.querySelector('.error-general')?.remove();
    try {
      await alEnviar(leerFormulario(formulario, campos));
    } catch (error) {
      mostrarErrores(formulario, campos, error.campos ?? {});
      if (!error.campos) mostrarErrorGeneral(formulario, error.message);
    } finally {
      enviar.disabled = false;
    }
  });
}

/** Abre un formulario en una ventana, que se cierra al guardar. */
export function abrirFormulario({ titulo, texto = '', campos = [], boton = 'Guardar', alEnviar }) {
  dialogo.innerHTML = `<form novalidate>
    <h2 id="dialogo-titulo">${esc(titulo)}</h2>
    ${texto ? `<p class="suave">${esc(texto)}</p>` : ''}
    ${campos.map(htmlCampo).join('')}
    <footer><button type="button" class="boton neutro" data-cerrar>Cancelar</button>
    <button class="boton" data-enviar>${esc(boton)}</button></footer></form>`;
  const formulario = dialogo.firstElementChild;
  conectarFormulario(formulario, campos, async (valores) => {
    await alEnviar(valores);
    dialogo.close();
  });
  dialogo.showModal();
  formulario.querySelector('input, select')?.focus();
}

export const confirmar = (titulo, texto, alAceptar) =>
  abrirFormulario({ titulo, texto, boton: 'Borrar', alEnviar: alAceptar });

dialogo.addEventListener('click', (e) => {
  if (e.target.closest('[data-cerrar]')) dialogo.close();
});

export const nombreDe = (lista, id) => lista.find((e) => e.id === id)?.nombre ?? '—';

/** Del más reciente al más antiguo; sin hora o con la misma, primero el último registrado. */
export const ordenar = (movimientos) =>
  [...movimientos].reverse().sort((a, b) =>
    b.fecha.localeCompare(a.fecha) || (b.hora ?? '').localeCompare(a.hora ?? ''));

/** Un retiro es una transferencia hacia Efectivo: cambia de lugar el dinero, no es un gasto. */
export const EFECTIVO = 'efectivo';
export const esRetiro = (m) => m.tipo === 'transferencia' && m.cuentaDestinoId === EFECTIVO;

/** La deuda de una tarjeta de crédito se guarda como saldo negativo. */
export const esCredito = (cuenta) => cuenta?.tipo === 'credito';

/** Clase CSS con el color que el usuario eligió para la cuenta. */
export const claseCuenta = (cuentas, id) => `c-${esc(cuentas.find((c) => c.id === id)?.color)}`;
export const nombreCuenta = (cuentas, id) => `<span class="cuenta ${claseCuenta(cuentas, id)}">${esc(nombreDe(cuentas, id))}</span>`;
/** Color de un saldo: el de su cuenta, o rojo si es negativo. */
export const colorSaldo = (c) => (c.saldo < 0 ? 'negativo' : `c-${esc(c.color)}`);

const SIGNO = { ingreso: '+', gasto: '−', transferencia: '' };
const COLOR = { ingreso: 'positivo', gasto: 'negativo', transferencia: 'suave' };
export const montoMovimiento = (m, estado) =>
  `<span class="monto ${esRetiro(m) ? claseCuenta(estado.cuentas, EFECTIVO) : COLOR[m.tipo]}">${SIGNO[m.tipo]}${pesos(m.monto)}</span>`;

export function detalleMovimiento(m, estado) {
  if (m.tipo === 'ingreso') return estado.opciones.tiposIngreso[m.origen];
  if (m.tipo === 'gasto') return nombreDe(estado.categorias, m.categoriaId);
  if (esRetiro(m)) return 'Retiro en efectivo';
  return esCredito(estado.cuentas.find((c) => c.id === m.cuentaDestinoId)) ? 'Pago de tarjeta' : 'Entre cuentas';
}
/** Nombres de las cuentas del registro: una, o dos si es transferencia. */
export const cuentasDe = (m, estado) =>
  [m.cuentaId, ...(m.tipo === 'transferencia' ? [m.cuentaDestinoId] : [])].map((id) => nombreDe(estado.cuentas, id));
/** HTML con la cuenta del registro, en su color, y la tarjeta de débito usada. */
export const cuentaMovimiento = (m, estado) =>
  nombreCuenta(estado.cuentas, m.cuentaId)
  + (m.tarjetaId ? ` <span class="suave pequeno">(${esc(nombreDe(estado.tarjetasDebito, m.tarjetaId))})</span>` : '')
  + (m.tipo === 'transferencia' ? ` → ${nombreCuenta(estado.cuentas, m.cuentaDestinoId)}` : '');

const TIPO = { ingreso: 'Ingreso', gasto: 'Gasto', transferencia: 'Transferencia' };

export function tablaMovimientos(movimientos, estado, { editable = true } = {}) {
  if (!movimientos.length) return '<p class="vacio">No hay registros para mostrar.</p>';
  const filas = ordenar(movimientos).map((m) => `<tr>
    <td class="fecha">${fecha(m.fecha)}${m.hora ? `<br><span class="suave pequeno">${hora(m.hora)}</span>` : ''}</td>
    <td><span class="etiqueta">${esRetiro(m) ? 'Retiro' : TIPO[m.tipo]}</span>${m.pendiente ? '<br><span class="suave pequeno">Sin enviar</span>' : ''}</td>
    <td class="descripcion">${esc(m.descripcion) || '<span class="suave">Sin descripción</span>'}</td>
    <td>${esc(detalleMovimiento(m, estado))}</td>
    <td>${cuentaMovimiento(m, estado)}</td>
    <td class="num">${montoMovimiento(m, estado)}</td>
    ${editable ? `<td><div class="fila">
      ${m.pendiente ? '' : `<button class="boton neutro chico" data-accion="editar-movimiento" data-id="${esc(m.id)}">Editar</button>`}
      <button class="boton neutro chico" data-accion="borrar-movimiento" data-id="${esc(m.id)}">Borrar</button></div></td>` : ''}
  </tr>`).join('');
  return `<div class="tabla"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Detalle</th>
    <th>Cuenta</th><th class="num">Monto</th>${editable ? '<th aria-label="Acciones"></th>' : ''}</tr></thead>
    <tbody>${filas}</tbody></table></div>`;
}

export function tablaSuscripciones(estado) {
  if (!estado.suscripciones.length) return '<p class="vacio">Aún no tienes suscripciones ni pagos recurrentes.</p>';
  const orden = [...estado.suscripciones].sort((a, b) =>
    Number(b.activa) - Number(a.activa) || a.proximoCobro.localeCompare(b.proximoCobro));
  const cobro = (s) => {
    if (!s.activa) return '<span class="suave">Inactiva</span>';
    return fecha(s.proximoCobro) + (s.proximoCobro < estado.hoy ? ' <span class="negativo">(vencido)</span>' : '');
  };
  return `<div class="tabla"><table><thead><tr><th>Nombre</th><th>Próximo cobro</th><th>Periodicidad</th>
    <th>Cuenta</th><th class="num">Monto</th><th aria-label="Acciones"></th></tr></thead><tbody>${orden.map((s) => `<tr>
    <td class="descripcion">${esc(s.nombre)} ${s.esencial ? '<span class="etiqueta">Esencial</span>' : ''}</td>
    <td class="fecha">${cobro(s)}</td>
    <td>${estado.opciones.periodicidades[s.periodicidad]}</td>
    <td>${nombreCuenta(estado.cuentas, s.cuentaId)}</td>
    <td class="num">${pesos(s.monto)}</td>
    <td><div class="fila">
      ${s.activa ? `<button class="boton chico" data-accion="pagar-suscripcion" data-id="${esc(s.id)}">Registrar pago</button>` : ''}
      <button class="boton neutro chico" data-accion="editar-suscripcion" data-id="${esc(s.id)}">Editar</button>
      <button class="boton neutro chico" data-accion="borrar-suscripcion" data-id="${esc(s.id)}">Borrar</button></div></td>
  </tr>`).join('')}</tbody></table></div>`;
}

export const botonesRegistro = `<div class="fila acciones-registro">
  <button class="boton" data-accion="nuevo-gasto">+ Gasto</button>
  <button class="boton contorno" data-accion="nuevo-ingreso">+ Ingreso</button>
  <button class="boton contorno" data-accion="nueva-transferencia">Transferir</button>
  <button class="boton contorno" data-accion="nuevo-retiro">Retirar</button></div>`;
