# Control de gastos

Aplicación web local para llevar tus finanzas personales: salario en la cuenta de ahorros, oficios varios en Nequi, gastos diarios, suscripciones, deudas por pagar, transferencias, simulador de pagos e informes por día, semana o mes, con descarga en PDF.

Funciona de dos formas: en tu computador, como se explica aquí, o publicada en internet con Supabase y GitHub Pages, como explica [PUBLICAR.md](PUBLICAR.md). Los datos de una y otra son independientes.

## Instalación y ejecución

Solo necesitas [Node.js](https://nodejs.org) 20 o posterior. No hay que instalar paquetes.

1. Abre una terminal en la carpeta del proyecto.
2. Ejecuta `node server.js`.
3. Abre <http://localhost:3000> en el navegador.

Para cerrarla, presiona `Ctrl + C` en la terminal. Si el puerto 3000 está ocupado, usa otro desde PowerShell:

```powershell
$env:PUERTO = 3001; node server.js
```

Para ejecutar las pruebas de cálculo: `node --test`.

## Usarla también en el celular

El laptop guarda los datos y el celular entra por el mismo Wi-Fi, así que ambos ven lo mismo.

1. En el laptop, ejecuta `node server.js --celular`.
2. Crea tu usuario en el laptop, en <http://localhost:3000>. Por seguridad, desde el celular solo se puede iniciar sesión.
3. En el navegador del celular, escribe la dirección que muestra la terminal, parecida a `http://192.168.1.50:3000`.

- El laptop debe estar encendido, sin suspender y con la aplicación abierta. Fuera de casa no funciona.
- Si no abre, comprueba que ambos estén en el mismo Wi-Fi (no en una red de invitados), apaga la VPN y permite Node.js si Windows lo pregunta.
- La dirección puede cambiar si el router asigna otra: usa siempre la que muestre la terminal.
- **Úsalo solo en una red de confianza.** La conexión es HTTP, sin cifrar: en un Wi-Fi público alguien podría ver la contraseña y los datos. Ahí usa `node server.js`, que solo acepta conexiones del laptop.

## Primeros pasos

1. Crea tu usuario y contraseña. La barra inferior abre las secciones de uso diario. **Simulador**, **Configuración** y **Cerrar sesión** están en el botón de tres líneas, arriba a la derecha.
2. En **Configuración > Cuentas y tarjetas**, agrega tus cuentas, ponles nombre y color, y escribe el saldo inicial: lo que había en cada cuenta **antes** del primer movimiento que vas a registrar.
3. En **Configuración > Valores base**, escribe tu salario y ajusta las categorías.
4. Agrega tus **Suscripciones**. También sirven para otros pagos que se repiten, como el arriendo. Marca como esenciales los que no puedes dejar de pagar.
5. Registra ingresos, gastos y transferencias desde **Inicio** o **Registros**.

## Dónde están los datos

Cada usuario tiene su propio archivo en `datos/usuarios/`, y `datos/usuarios.json` indica a quién pertenece cada uno. Antes de cada cambio se guarda una copia del estado anterior con la extensión `.bak`.

- **Copia de seguridad:** copia la carpeta `datos`, o usa **Configuración > Todos los registros > Descargar copia**. Para recuperarla, cierra la aplicación y reemplaza con ella tu archivo en `datos/usuarios/`.
- **Recuperación:** si la aplicación avisa que el archivo está dañado, reemplázalo por su copia `.bak`.
- Abre la aplicación una sola vez: dos servidores con el mismo archivo se sobrescribirían los cambios.

## Usuarios y contraseñas

- Cada usuario ve solo sus cuentas, registros, categorías y suscripciones.
- Las contraseñas no se guardan, solo una huella irreversible (scrypt). Tras 5 intentos fallidos hay que esperar 30 segundos.
- Cada IP puede hacer 10 intentos de acceso y 10 guardados por minuto. Al superarlos, la aplicación dice cuántos segundos esperar (respuesta 429). Se ajusta con las variables `LIMITE_ACCESO`, `LIMITE_FORMULARIOS` y `LIMITE_VENTANA_SEGUNDOS` antes de iniciar el servidor. La versión publicada se ajusta en Supabase: ver `PUBLICAR.md`.
- La sesión termina al cerrarla, al reiniciar el servidor tras 30 minutos sin uso o a las 12 horas.
- **Los archivos de datos no están cifrados.** La contraseña protege el acceso desde la aplicación, pero quien pueda abrir la carpeta `datos` puede leerlos.
- **Si olvidas la contraseña:** crea otro usuario, cierra la aplicación y copia el contenido de tu archivo anterior en el archivo del usuario nuevo, dentro de `datos/usuarios/`. En `datos/usuarios.json` está el `id` de cada uno. Si el archivo nuevo no existe, créalo con el nombre `<id>.json`.
- Si había datos de antes de existir los usuarios, los hereda el primero que se cree. El original queda en `datos/datos-sin-usuario.json`.

## Criterios del simulador

1. Considera los cobros vencidos y los que caen dentro del plazo elegido (7, 15, 30 o 60 días), más los pagos de prueba que agregues.
2. Solo usa el dinero que ya está en tus cuentas. No cuenta ingresos futuros.
3. Ordena así: primero los esenciales, luego los de fecha más próxima y, si coinciden, los de menor monto. Asigna el dinero uno por uno en ese orden.
4. Cada pago usa el saldo de su cuenta. Si no alcanza, revisa si las otras cuentas pueden cubrir lo que falta e indica cuánto pasar de cada una.
5. Si un pago esencial no se puede cubrir, aplaza todos los no esenciales para reservar dinero.
6. Aplaza todo pago que dejaría la cuenta en negativo.
7. En una tarjeta de crédito usa su cupo disponible, pero no presta ese cupo para cubrir otros pagos.

Simular no cambia nada. Los pagos de prueba desaparecen al recargar la página.

## Cómo se calculan los totales

- **Saldo de una cuenta** = saldo inicial + ingresos − gastos + transferencias recibidas − transferencias enviadas.
- **Transferencias:** cambian el saldo de cada cuenta, pero no el total de ingresos, el de gastos ni el saldo conjunto.
- **Tarjeta de crédito:** cada compra cuenta como gasto y aumenta la deuda. Pagarla es una transferencia, así que no se cuenta otra vez. En **Inicio**, el saldo total no incluye esa deuda; en los informes, el saldo final ya la descuenta.
- **Tarjeta de débito:** no tiene saldo propio; lo que pagas con ella se descuenta de su cuenta.
- **Suscripciones:** solo cuentan como gasto cuando registras su pago. Aparecen en su categoría y, además, en el desglose por suscripción; no se suman dos veces.
- **Semana:** va de lunes a domingo.
- **Cuadre:** el informe calcula cada total por dos caminos y muestra si coinciden.

## Decisiones técnicas

| Decisión | Motivo |
|---|---|
| Node.js sin dependencias y JavaScript sin compilación | Se ejecuta con un solo comando y no hay paquetes que mantener. |
| En la nube, una fila por usuario con número de versión | Reutiliza los mismos cálculos, y un cambio hecho en el celular no pisa otro del laptop. |
| Archivo JSON en la versión local | Es suficiente para una persona, y es fácil de copiar y revisar. |
| Pesos enteros, sin centavos | Las sumas son exactas. |
| Empieza con ahorros, Nequi y efectivo, y permite agregar más cuentas y tarjetas | Solo se borran las que no tienen registros. Efectivo se conserva porque «Retirar» guarda una transferencia hacia efectivo, por eso no cuenta como gasto. |
| No se registran movimientos con fecha futura | El saldo siempre refleja lo que ya ocurrió. Lo pendiente va en Suscripciones o en Deudas por pagar. |
| Los pagos de suscripciones se confirman a mano | La aplicación no está conectada al banco y no puede saber si el cobro se hizo. |
| Anotar una deuda no cambia los saldos; cada abono es un gasto | El dinero solo sale de la cuenta cuando pagas. Si ya registraste esa compra como gasto, no la anotes también como deuda: contaría dos veces. |
| El PDF se crea en el propio equipo, sin bibliotecas | Tus datos no se envían a ningún servicio. No admite emojis: se ven como «?». |
| La versión en la nube se actualiza sola | Al abrirla o volver a ella compara `version.txt`; si hay una versión nueva, recarga. |
| Una suscripción con pagos no se borra, se desactiva; una categoría en uso tampoco se borra | Así los informes anteriores no cambian. |
| El acceso desde la red es opcional (`--celular`) | Sin esa opción, nadie más en la red puede conectarse. |

## Estructura

```
server.js                    Servidor local
src/configuracion/           Opciones, datos iniciales y configuración del servidor
src/modelos/                 Movimientos, suscripciones, deudas, ajustes y validación
src/finanzas/                Fechas, saldos, simulador e informe
src/nube/                    Guardado en Supabase
supabase/                    Tabla y reglas de seguridad
.github/workflows/           Publicación automática
src/usuarios/                Usuarios, contraseñas y sesiones
src/persistencia/            Lectura y escritura del archivo JSON
src/api/                     Control de acceso y rutas que conectan la interfaz con la lógica
public/                      Interfaz: página, estilos y vistas
pruebas/                     Pruebas automáticas
datos/                       Tus datos (se crea sola; excluida de Git)
```
