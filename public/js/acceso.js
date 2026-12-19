// Acceso en la versión local: iniciar sesión o crear un usuario.
import { pedir } from './api.js';
import { conectarFormulario, htmlCampo } from './componentes.js';
import { esc } from './formato.js';

const NOMBRE = { nombre: 'nombre', etiqueta: 'Usuario', tipo: 'text', autocompletar: 'username' };
const MODOS = {
  entrar: {
    titulo: 'Iniciar sesión',
    ruta: 'sesion',
    campos: [NOMBRE, { nombre: 'contrasena', etiqueta: 'Contraseña', tipo: 'password', autocompletar: 'current-password' }],
    otro: 'Aún no tengo usuario',
  },
  crear: {
    titulo: 'Crear usuario',
    ruta: 'usuarios',
    campos: [
      NOMBRE,
      { nombre: 'contrasena', etiqueta: 'Contraseña', tipo: 'password', autocompletar: 'new-password',
        ayuda: 'Al menos 8 caracteres. Guárdala bien: no se puede recuperar desde la aplicación.' },
      { nombre: 'confirmacion', etiqueta: 'Repite la contraseña', tipo: 'password', autocompletar: 'new-password' },
    ],
    otro: 'Ya tengo usuario',
  },
};

/**
 * Dibuja un formulario de acceso. `enlaces` son pares [texto, acción] que
 * llevan a otro formulario.
 */
export function formularioAcceso(vista, { titulo, texto, campos, boton = titulo, enlaces = [], alEnviar }) {
  document.title = `${titulo} · Control de gastos`;
  vista.innerHTML = `<section class="tarjeta acceso"><h1>${esc(titulo)}</h1>
    <p class="suave">${esc(texto)}</p>
    <form novalidate>${campos.map(htmlCampo).join('')}
      <footer>${boton ? `<button class="boton" data-enviar>${esc(boton)}</button>` : ''}</footer></form>
    ${enlaces.map(([t]) => `<p><button type="button" class="enlace">${esc(t)}</button></p>`).join('')}</section>`;
  const formulario = vista.querySelector('form');
  conectarFormulario(formulario, campos, alEnviar);
  vista.querySelectorAll('.enlace').forEach((b, i) => b.addEventListener('click', enlaces[i][1]));
  formulario.querySelector('input')?.focus();
}

export function mostrarAcceso(vista, { hayUsuarios, puedeCrear, motivo }, alEntrar) {
  function dibujar(modo) {
    const { ruta, otro, ...m } = MODOS[modo];
    formularioAcceso(vista, {
      ...m,
      texto: motivo ?? (puedeCrear ? 'Cada usuario tiene sus propias cuentas y registros.' : 'Los usuarios se crean desde el computador.'),
      enlaces: puedeCrear ? [[otro, () => dibujar(modo === 'entrar' ? 'crear' : 'entrar')]] : [],
      alEnviar: async (valores) => {
        const { usuario } = await pedir('POST', ruta, valores);
        await alEntrar(usuario);
      },
    });
  }
  dibujar(hayUsuarios || !puedeCrear ? 'entrar' : 'crear');
}
