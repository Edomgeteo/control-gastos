// Arma y descarga el informe en PDF con los mismos datos que muestra la pantalla.
import { EFECTIVO, cuentasDe, detalleMovimiento, esCredito, esRetiro, ordenar } from './componentes.js';
import { conSigno, fecha, hora, periodo, pesos } from './formato.js';
import { Pdf } from './pdf.js';

// Versiones oscuras de los colores de la aplicación, legibles sobre papel blanco.
const COLOR = { verde: '#167a4c', rojo: '#c62828', suave: '#5d6b84' };
const TONOS = {
  celeste: '#0a7089', azul: '#1f56b8', indigo: '#4a3fc0', violeta: '#7a2bbf', rosado: '#b3257e',
  naranja: '#b25500', amarillo: '#806300', lima: '#56700a', arena: '#7a5530', gris: '#4f5d73',
};
const NOMBRE = { dia: 'Informe del día', semana: 'Informe semanal', mes: 'Informe mensual' };

const sumar = (lista, campo) => lista.reduce((t, e) => t + e[campo], 0);
const verde = (n) => ({ texto: pesos(n), color: n ? COLOR.verde : undefined });
const rojo = (n) => ({ texto: pesos(n), color: n ? COLOR.rojo : undefined });
const saldo = (n) => ({ texto: pesos(n), color: n < 0 ? COLOR.rojo : undefined });
const num = (titulo, parte) => ({ titulo, parte, num: true });
const col = (titulo, parte) => ({ titulo, parte });

function cifras(pdf, r) {
  const datos = [['Ingresos', r.ingresos, COLOR.verde], ['Gastos', r.gastos, COLOR.rojo],
    ['Ingresos menos gastos', r.resultado], ['Saldo final', r.saldoFinal]];
  const ancho = pdf.ancho / 4;
  pdf.rectangulo(0, pdf.y, pdf.ancho, 48, '#eaf0fb');
  datos.forEach(([titulo, valor, color], i) => {
    pdf.escribir(titulo, i * ancho + 10, pdf.y + 17, { tamano: 8.5, color: COLOR.suave });
    pdf.escribir(pesos(valor), i * ancho + 10, pdf.y + 36, { tamano: 12, negrita: true, color: valor < 0 ? COLOR.rojo : color });
  });
  pdf.y += 54;
}

function movimiento(m, estado) {
  const tono = (id) => TONOS[estado.cuentas.find((c) => c.id === id)?.color];
  const color = { ingreso: COLOR.verde, gasto: COLOR.rojo, transferencia: esRetiro(m) ? tono(EFECTIVO) : COLOR.suave }[m.tipo];
  const signo = { ingreso: '+', gasto: '−', transferencia: '' }[m.tipo];
  return [fecha(m.fecha) + (m.hora ? ` ${hora(m.hora)}` : ''), m.descripcion || '—', detalleMovimiento(m, estado),
    { texto: cuentasDe(m, estado).join(' a '), color: tono(m.cuentaId) }, { texto: signo + pesos(m.monto), color }];
}

export function crearPdf(r, estado) {
  const pdf = new Pdf(`${NOMBRE[r.tipo]}: ${periodo(r)}`);
  pdf.parrafo('Control de gastos', { tamano: 10, color: COLOR.suave });
  pdf.parrafo(NOMBRE[r.tipo], { tamano: 20, negrita: true, color: '#12305f' });
  pdf.parrafo(periodo(r), { tamano: 12 });
  pdf.y += 10;
  cifras(pdf, r);
  const nota = r.cuentas.some(esCredito) ? ' El saldo final ya descuenta lo que debes en tarjetas de crédito.' : '';
  pdf.parrafo(`Las transferencias y los retiros no cuentan como ingreso ni como gasto.${nota}`, { tamano: 8.5, color: COLOR.suave });

  if (r.tipo !== 'dia' && r.dias.length) {
    pdf.seccion('Día por día');
    pdf.tabla([col('Fecha', 3), num('Ingresos', 2), num('Gastos', 2), num('Diferencia', 2)],
      r.dias.map((d) => [fecha(d.fecha), verde(d.ingresos), rojo(d.gastos), saldo(d.resultado)]),
      ['Total', pesos(r.ingresos), pesos(r.gastos), pesos(r.resultado)]);
  }

  pdf.seccion('Por cuenta');
  pdf.tabla([col('Cuenta', 2.2), num('Saldo al inicio', 2), num('Ingresos', 1.8), num('Gastos', 1.8), num('Recibido', 1.8), num('Enviado', 1.8), num('Saldo final', 2)],
    r.cuentas.map((c) => [{ texto: c.nombre, color: TONOS[c.color], negrita: true }, saldo(c.saldoInicio), verde(c.ingresos), rojo(c.gastos),
      pesos(c.recibido), pesos(c.enviado), saldo(c.saldoFinal)]),
    ['Total', ...['saldoInicio', 'ingresos', 'gastos', 'recibido', 'enviado', 'saldoFinal'].map((campo) => pesos(sumar(r.cuentas, campo)))]);

  const categorias = r.categorias.filter((c) => c.monto > 0);
  if (categorias.length) {
    pdf.seccion('Gastos por categoría');
    pdf.tabla([col('Categoría', 4), num('Registros', 1.5), num('Gasto', 2), num('% del total', 1.5)],
      categorias.map((c) => [c.nombre, String(c.cantidad), pesos(c.monto), `${((c.monto / r.gastos) * 100).toFixed(1).replace('.', ',')} %`]),
      ['Total', String(sumar(categorias, 'cantidad')), pesos(r.gastos), '100 %']);
  }
  if (r.suscripciones.length) {
    pdf.seccion('Suscripciones pagadas');
    pdf.tabla([col('Suscripción', 4), num('Pagos', 1.5), num('Total', 2)],
      r.suscripciones.map((s) => [s.nombre, String(s.cantidad), pesos(s.monto)]),
      ['Total', String(sumar(r.suscripciones, 'cantidad')), pesos(sumar(r.suscripciones, 'monto'))]);
  }
  if (r.deudas.length) {
    pdf.seccion('Deudas por pagar');
    pdf.tabla([col('A quién', 4), num('Abonado en este periodo', 2.4), num('Falta a la fecha de hoy', 2.4)],
      r.deudas.map((d) => [d.nombre, pesos(d.monto), rojo(d.pendiente)]),
      ['Total', pesos(sumar(r.deudas, 'monto')), pesos(sumar(r.deudas, 'pendiente'))]);
  }
  if (r.anterior) {
    pdf.seccion('Comparación con el periodo anterior');
    pdf.tabla([col('Concepto', 3), num(periodo(r.anterior), 2.8), num('Este periodo', 2), num('Cambio', 2)],
      [['Ingresos', 'ingresos'], ['Gastos', 'gastos'], ['Ingresos menos gastos', 'resultado'], ['Saldo final', 'saldoFinal']]
        .map(([texto, campo]) => [texto, pesos(r.anterior[campo]), pesos(r[campo]), conSigno(r[campo] - r.anterior[campo])]));
  }

  pdf.seccion('Registros');
  if (r.movimientos.length) {
    pdf.tabla([col('Fecha', 2.9), col('Descripción', 2.8), col('Detalle', 1.9), col('Cuenta', 2), num('Monto', 1.7)],
      ordenar(r.movimientos).map((m) => movimiento(m, estado)));
  } else {
    pdf.parrafo('No hay registros en este periodo.');
  }

  pdf.y += 10;
  pdf.parrafo(r.verificaciones.every((v) => v.correcto)
    ? 'Los totales cuadran con los registros.' : 'Atención: hay totales que no cuadran con los registros.', { color: COLOR.suave });
  return pdf.terminar(`Generado el ${fecha(estado.hoy)}`);
}

export function descargarPdf(r, estado) {
  const cuando = { dia: r.desde, semana: `${r.desde}-a-${r.hasta}`, mes: r.desde.slice(0, 7) }[r.tipo];
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([crearPdf(r, estado)], { type: 'application/pdf' }));
  enlace.download = `informe-${r.tipo}-${cuando}.pdf`;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  // Algunos celulares tardan en empezar la descarga.
  setTimeout(() => URL.revokeObjectURL(enlace.href), 60_000);
}
