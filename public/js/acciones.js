// Acciones del usuario: abren formularios y envían los cambios al servidor.
import { pedir } from './api.js';
import { EFECTIVO, abrirFormulario, avisar, confirmar, descargar, esCredito, esRetiro, nombreDe } from './componentes.js';
import { fecha, fechaHora, miles, pesos } from './formato.js';

/** Campos de fecha y hora; en un registro nuevo proponen el momento actual. */
function camposMomento(hoy, m = null, etiqueta = 'Fecha') {
  const ahora = new Date();
  const hora = [ahora.getHours(), ahora.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  return [
    { nombre: 'fecha', etiqueta, tipo: 'date', valor: m?.fecha ?? hoy, maximo: hoy, mitad: true },
    { nombre: 'hora', etiqueta: 'Hora', tipo: 'time', valor: m ? m.hora : hora, mitad: true },
  ];
}

/** Nequi es la cuenta más usada: va primero al gastar, transferir y retirar. */
const nequiPrimero = (cuentas) => [...cuentas].sort((a, b) => (b.id === 'nequi') - (a.id === 'nequi'));

const pares = (lista) => lista.map((e) => [e.id, e.nombre]);

/** Cuentas con dinero propio, sin las tarjetas de crédito. */
const propias = (estado) => estado.cuentas.filter((c) => !esCredito(c));
/** Con qué se puede pagar: primero las cuentas y después las tarjetas. */
const formasDePago = (estado, { debito = true } = {}) => [
  ...pares(nequiPrimero(propias(estado))),
  ...estado.cuentas.filter(esCredito).map((c) => [c.id, `${c.nombre} (crédito)`]),
  ...(debito ? estado.tarjetasDebito.map((t) => [t.id, `${t.nombre} (débito de ${nombreDe(estado.cuentas, t.cuentaId)})`]) : []),
];

/** `contexto.estado` son los datos actuales; `contexto.recargar` vuelve a pedirlos. */
export function crearAcciones(contexto) {
  const guardar = async (metodo, ruta, cuerpo, mensaje) => {
    const resultado = await pedir(metodo, ruta, cuerpo);
    avisar(resultado?.pendiente ? 'Guardado en este equipo. Se enviará cuando haya conexión.' : mensaje);
    // El cambio ya se guardó: un fallo al refrescar no debe invitar a repetirlo.
    await contexto.recargar().catch((e) => avisar(e.message, true));
  };
  const buscar = (lista, id) => contexto.estado[lista].find((e) => e.id === id);
  const cuentaDeTipo = (tipo) => {
    const cuentas = propias(contexto.estado);
    return (cuentas.find((c) => c.tipo === tipo) ?? cuentas[0]).id;
  };

  // --- Movimientos ---
  function formularioMovimiento(tipo, m = null) {
    const { estado } = contexto;
    const cuentas = tipo === 'ingreso' ? propias(estado) : nequiPrimero(propias(estado));
    const salario = estado.valoresBase.salario || null;
    const momento = camposMomento(estado.hoy, m);
    const campoMonto = { nombre: 'monto', etiqueta: 'Monto en pesos', tipo: 'monto', valor: m?.monto ?? (tipo === 'ingreso' ? salario : null) };
    const descripcion = {
      nombre: 'descripcion', tipo: 'text', valor: m?.descripcion,
      etiqueta: tipo === 'ingreso' ? 'Descripción' : 'Descripción (opcional)',
    };
    const cuenta = (etiqueta, valor, nombre = 'cuentaId', lista = pares(cuentas)) =>
      ({ nombre, etiqueta, tipo: 'lista', opciones: lista, valor: m?.[nombre] ?? valor });

    const campos = {
      ingreso: [
        { nombre: 'origen', etiqueta: 'Tipo de ingreso', tipo: 'lista', opciones: Object.entries(estado.opciones.tiposIngreso), valor: m?.origen ?? 'salario' },
        campoMonto, ...momento, descripcion, cuenta('Cuenta que lo recibe', cuentaDeTipo('ahorros')),
      ],
      gasto: [
        campoMonto,
        { nombre: 'categoriaId', etiqueta: 'Categoría', tipo: 'lista', opciones: pares(estado.categorias), valor: m?.categoriaId },
        { ...cuenta('Pagué con', cuentas[0].id, 'cuentaId', formasDePago(estado)), ...(m?.tarjetaId && { valor: m.tarjetaId }) },
        ...momento, descripcion,
      ],
      transferencia: [
        campoMonto, cuenta('Desde', cuentas[0].id),
        cuenta('Hacia', cuentas[1].id, 'cuentaDestinoId', formasDePago(estado, { debito: false })),
        ...momento, descripcion,
      ],
    }[tipo];

    abrirFormulario({
      titulo: `${m ? 'Editar' : 'Registrar'} ${m && esRetiro(m) ? 'retiro' : tipo}`,
      campos,
      alEnviar: (valores) => guardar(m ? 'PUT' : 'POST', m ? `movimientos/${m.id}` : 'movimientos',
        { ...valores, tipo }, m ? 'Registro actualizado.' : 'Registro guardado.'),
    });
    if (tipo === 'ingreso' && !m) sugerirSegunOrigen(salario);
  }

  function formularioRetiro() {
    const { estado } = contexto;
    const efectivo = nombreDe(estado.cuentas, EFECTIVO);
    abrirFormulario({
      titulo: 'Registrar retiro',
      texto: `El dinero pasa a ${efectivo}. No cuenta como gasto hasta que lo uses.`,
      campos: [
        { nombre: 'monto', etiqueta: 'Monto en pesos', tipo: 'monto' },
        { nombre: 'cuentaId', etiqueta: 'Retiré de', tipo: 'lista', opciones: pares(nequiPrimero(propias(estado)).filter((c) => c.id !== EFECTIVO)) },
        ...camposMomento(estado.hoy),
        { nombre: 'descripcion', etiqueta: 'Descripción (opcional)', tipo: 'text' },
      ],
      alEnviar: (valores) => guardar('POST', 'movimientos',
        { ...valores, tipo: 'transferencia', cuentaDestinoId: EFECTIVO }, 'Retiro guardado.'),
    });
  }

  /** Pagar la tarjeta pasa dinero de una cuenta a la tarjeta: las compras ya se contaron como gasto. */
  function formularioPagoTarjeta(id) {
    const { estado } = contexto;
    const c = buscar('cuentas', id);
    abrirFormulario({
      titulo: `Pagar ${c.nombre}`,
      texto: `Debes ${pesos(c.debe)}. Tus compras ya se contaron como gasto, así que este pago no se cuenta otra vez.`,
      boton: 'Registrar pago',
      campos: [
        { nombre: 'monto', etiqueta: 'Monto en pesos', tipo: 'monto', valor: c.debe || null },
        { nombre: 'cuentaId', etiqueta: 'Pagué desde', tipo: 'lista', opciones: pares(nequiPrimero(propias(estado))) },
        ...camposMomento(estado.hoy),
      ],
      alEnviar: (v) => guardar('POST', 'movimientos',
        { ...v, tipo: 'transferencia', cuentaDestinoId: id, descripcion: '' }, 'Pago de tarjeta guardado.'),
    });
  }

  // Salario -> ahorros y monto base; oficios varios -> Nequi y monto vacío.
  function sugerirSegunOrigen(salario) {
    const { origen, cuentaId, monto } = document.querySelector('#dialogo form').elements;
    origen.addEventListener('change', () => {
      const esSalario = origen.value === 'salario';
      cuentaId.value = cuentaDeTipo(esSalario ? 'ahorros' : 'billetera');
      if (!salario) return;
      // Solo se toca el monto si está vacío o es el sugerido.
      if (esSalario && !monto.value) monto.value = miles(salario);
      else if (!esSalario && monto.value === miles(salario)) monto.value = '';
    });
  }

  // --- Suscripciones ---
  function formularioSuscripcion(s = null) {
    const { estado } = contexto;
    abrirFormulario({
      titulo: s ? 'Editar suscripción' : 'Nueva suscripción',
      campos: [
        { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', valor: s?.nombre },
        { nombre: 'monto', etiqueta: 'Monto en pesos', tipo: 'monto', valor: s?.monto },
        { nombre: 'periodicidad', etiqueta: 'Periodicidad', tipo: 'lista', opciones: Object.entries(estado.opciones.periodicidades), valor: s?.periodicidad ?? 'mensual' },
        { nombre: 'proximoCobro', etiqueta: 'Fecha del próximo cobro', tipo: 'date', valor: s?.proximoCobro ?? estado.hoy },
        { nombre: 'cuentaId', etiqueta: 'Cuenta asociada', tipo: 'lista', opciones: formasDePago(estado, { debito: false }), valor: s?.cuentaId ?? estado.cuentas[0].id },
        { nombre: 'categoriaId', etiqueta: 'Categoría del gasto', tipo: 'lista', opciones: pares(estado.categorias), valor: s?.categoriaId ?? 'suscripciones' },
        { nombre: 'esencial', etiqueta: 'Es un pago esencial', tipo: 'casilla', valor: s?.esencial, ayuda: 'El simulador le dará prioridad.' },
        ...(s ? [{ nombre: 'activa', etiqueta: 'Suscripción activa', tipo: 'casilla', valor: s.activa }] : []),
      ],
      alEnviar: (valores) => guardar(s ? 'PUT' : 'POST', s ? `suscripciones/${s.id}` : 'suscripciones',
        valores, s ? 'Suscripción actualizada.' : 'Suscripción guardada.'),
    });
  }

  function pagarSuscripcion(id) {
    const s = buscar('suscripciones', id);
    const { estado } = contexto;
    abrirFormulario({
      titulo: `Registrar pago de ${s.nombre}`,
      texto: `Cubre el cobro del ${fecha(s.proximoCobro)} y se descuenta de ${nombreDe(estado.cuentas, s.cuentaId)}.`,
      boton: 'Registrar pago',
      campos: [
        { nombre: 'monto', etiqueta: 'Monto en pesos', tipo: 'monto', valor: s.monto },
        ...camposMomento(estado.hoy, null, 'Fecha del pago'),
      ],
      alEnviar: (v) => guardar('POST', `suscripciones/${id}/pagar`, v, 'Pago registrado como gasto.'),
    });
  }

  // --- Deudas por pagar ---
  function formularioDeuda(d = null) {
    const { estado } = contexto;
    abrirFormulario({
      titulo: d ? 'Editar deuda' : 'Nueva deuda',
      campos: [
        { nombre: 'acreedor', etiqueta: 'A quién le debes', tipo: 'text', valor: d?.acreedor },
        { nombre: 'monto', etiqueta: 'Total de la deuda en pesos', tipo: 'monto', valor: d?.monto },
        { nombre: 'fechaLimite', etiqueta: 'Fecha límite (opcional)', tipo: 'date', valor: d?.fechaLimite },
        { nombre: 'categoriaId', etiqueta: 'Categoría de los abonos', tipo: 'lista', opciones: pares(estado.categorias), valor: d?.categoriaId ?? 'otros' },
        { nombre: 'descripcion', etiqueta: 'Descripción (opcional)', tipo: 'text', valor: d?.descripcion },
      ],
      alEnviar: (v) => guardar(d ? 'PUT' : 'POST', d ? `deudas/${d.id}` : 'deudas', v,
        d ? 'Deuda actualizada.' : 'Deuda guardada.'),
    });
  }

  function abonarDeuda(id) {
    const d = buscar('deudas', id);
    const { estado } = contexto;
    abrirFormulario({
      titulo: `Abonar a ${d.acreedor}`,
      texto: `Faltan ${pesos(d.pendiente)} por pagar.`,
      boton: 'Registrar abono',
      campos: [
        { nombre: 'monto', etiqueta: 'Monto en pesos', tipo: 'monto' },
        { nombre: 'cuentaId', etiqueta: 'Cuenta de origen', tipo: 'lista', opciones: formasDePago(estado, { debito: false }) },
        ...camposMomento(estado.hoy),
      ],
      alEnviar: (v) => guardar('POST', `deudas/${id}/abonar`, v, 'Abono registrado como gasto.'),
    });
  }

  // --- Configuración ---
  /** Colores disponibles; al crear, propone uno que no se esté usando. */
  function campoColor(c) {
    const { estado } = contexto;
    const colores = Object.entries(estado.opciones.colores);
    const usados = estado.cuentas.map((x) => x.color);
    const libre = colores.find(([clave]) => !usados.includes(clave)) ?? colores[0];
    return { nombre: 'color', etiqueta: 'Color', tipo: 'color', opciones: colores, valor: c?.color ?? libre[0] };
  }

  function formularioCuenta(c = null) {
    abrirFormulario({
      titulo: c ? `Editar ${c.nombre}` : 'Nueva cuenta',
      campos: [
        { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', valor: c?.nombre },
        campoColor(c),
        { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'lista', opciones: Object.entries(contexto.estado.opciones.tiposCuenta), valor: c?.tipo },
        { nombre: 'saldoInicial', etiqueta: 'Saldo inicial en pesos', tipo: 'monto', valor: c?.saldoInicial ?? 0,
          ayuda: 'Lo que había en la cuenta antes de tu primer registro.' },
      ],
      alEnviar: (v) => guardar(c ? 'PUT' : 'POST', c ? `cuentas/${c.id}` : 'cuentas', v, c ? 'Cuenta actualizada.' : 'Cuenta agregada.'),
    });
  }

  function formularioCredito(c = null) {
    abrirFormulario({
      titulo: c ? `Editar ${c.nombre}` : 'Nueva tarjeta de crédito',
      texto: 'Solo necesitas un nombre para reconocerla. No escribas el número de la tarjeta.',
      campos: [
        { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', valor: c?.nombre },
        campoColor(c),
        { nombre: 'cupo', etiqueta: 'Cupo total en pesos', tipo: 'monto', valor: c?.cupo },
        { nombre: 'deudaInicial', etiqueta: 'Deuda inicial en pesos', tipo: 'monto', valor: Math.abs(c?.saldoInicial ?? 0),
          ayuda: 'Lo que ya debías antes de registrar compras con ella aquí.' },
      ],
      alEnviar: (v) => guardar(c ? 'PUT' : 'POST', c ? `cuentas/${c.id}` : 'cuentas', { ...v, tipo: 'credito' },
        c ? 'Tarjeta actualizada.' : 'Tarjeta agregada.'),
    });
  }

  function formularioDebito(t = null) {
    const cuentas = propias(contexto.estado).filter((c) => c.tipo !== 'efectivo');
    abrirFormulario({
      titulo: t ? `Editar ${t.nombre}` : 'Nueva tarjeta de débito',
      texto: 'Lo que pagues con ella se descuenta de su cuenta. No escribas el número de la tarjeta.',
      campos: [
        { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', valor: t?.nombre },
        { nombre: 'cuentaId', etiqueta: 'Cuenta de la que descuenta', tipo: 'lista', opciones: pares(cuentas), valor: t?.cuentaId },
      ],
      alEnviar: (v) => guardar(t ? 'PUT' : 'POST', t ? `tarjetas-debito/${t.id}` : 'tarjetas-debito', v,
        t ? 'Tarjeta actualizada.' : 'Tarjeta agregada.'),
    });
  }

  function formularioCategoria(c = null) {
    abrirFormulario({
      titulo: c ? 'Editar categoría' : 'Nueva categoría',
      campos: [{ nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', valor: c?.nombre }],
      alEnviar: (v) => guardar(c ? 'PUT' : 'POST', c ? `categorias/${c.id}` : 'categorias', v,
        c ? 'Categoría actualizada.' : 'Categoría creada.'),
    });
  }

  return {
    'nuevo-gasto': () => formularioMovimiento('gasto'),
    'nuevo-ingreso': () => formularioMovimiento('ingreso'),
    'nueva-transferencia': () => formularioMovimiento('transferencia'),
    'nuevo-retiro': formularioRetiro,
    'editar-movimiento': (id) => {
      const m = buscar('movimientos', id);
      formularioMovimiento(m.tipo, m);
    },
    'borrar-movimiento': (id) => {
      const m = buscar('movimientos', id);
      confirmar(m.tipo === 'transferencia' && !esRetiro(m)
        ? '¿Borrar esta transferencia?' : `¿Borrar este ${esRetiro(m) ? 'retiro' : m.tipo}?`,
        `${pesos(m.monto)} del ${fechaHora(m)}${m.descripcion ? ` (${m.descripcion})` : ''}. Los saldos se recalcularán.`,
        () => guardar('DELETE', `movimientos/${id}`, null, 'Registro borrado.'));
    },
    'reintentar-envio': () => contexto.recargar().catch((e) => avisar(e.message, true)),
    'descartar-pendiente': (id) => confirmar('¿Borrar este registro sin enviar?', 'Solo está en este equipo.',
      () => guardar('DELETE', `movimientos/${id}`, null, 'Registro borrado.')),
    'nueva-suscripcion': () => formularioSuscripcion(),
    'editar-suscripcion': (id) => formularioSuscripcion(buscar('suscripciones', id)),
    'borrar-suscripcion': (id) => confirmar('¿Borrar esta suscripción?', buscar('suscripciones', id).nombre,
      () => guardar('DELETE', `suscripciones/${id}`, null, 'Suscripción borrada.')),
    'pagar-suscripcion': pagarSuscripcion,
    'nueva-deuda': () => formularioDeuda(),
    'editar-deuda': (id) => formularioDeuda(buscar('deudas', id)),
    'borrar-deuda': (id) => confirmar('¿Borrar esta deuda?', buscar('deudas', id).acreedor,
      () => guardar('DELETE', `deudas/${id}`, null, 'Deuda borrada.')),
    'abonar-deuda': abonarDeuda,
    'pagar-tarjeta': formularioPagoTarjeta,
    'nueva-cuenta': () => formularioCuenta(),
    'nueva-credito': () => formularioCredito(),
    'nueva-debito': () => formularioDebito(),
    'editar-cuenta': (id) => {
      const c = buscar('cuentas', id);
      (esCredito(c) ? formularioCredito : formularioCuenta)(c);
    },
    'borrar-cuenta': (id) => {
      const c = buscar('cuentas', id);
      confirmar(esCredito(c) ? '¿Borrar esta tarjeta?' : '¿Borrar esta cuenta?', c.nombre,
        () => guardar('DELETE', `cuentas/${id}`, null, esCredito(c) ? 'Tarjeta borrada.' : 'Cuenta borrada.'));
    },
    'editar-debito': (id) => formularioDebito(buscar('tarjetasDebito', id)),
    'borrar-debito': (id) => confirmar('¿Borrar esta tarjeta?', buscar('tarjetasDebito', id).nombre,
      () => guardar('DELETE', `tarjetas-debito/${id}`, null, 'Tarjeta borrada.')),
    'descargar-copia': async () => {
      try {
        const datos = await pedir('GET', 'copia');
        const enDescargas = await descargar(JSON.stringify(datos, null, 2), 'application/json', `control-gastos-copia-${contexto.estado.hoy}.json`);
        if (enDescargas) avisar('Copia creada. Búscala en tus descargas.');
      } catch (error) {
        avisar(error.message, true);
      }
    },
    'editar-salario': () => abrirFormulario({
      titulo: 'Salario base',
      campos: [{ nombre: 'salario', etiqueta: 'Salario en pesos', tipo: 'monto', valor: contexto.estado.valoresBase.salario,
        ayuda: 'Se sugiere al registrar el salario; no crea ingresos por sí solo.' }],
      alEnviar: (v) => guardar('PUT', 'valores-base', v, 'Salario base actualizado.'),
    }),
    'nueva-categoria': () => formularioCategoria(),
    'editar-categoria': (id) => formularioCategoria(buscar('categorias', id)),
    'borrar-categoria': (id) => confirmar('¿Borrar esta categoría?', buscar('categorias', id).nombre,
      () => guardar('DELETE', `categorias/${id}`, null, 'Categoría borrada.')),
  };
}
