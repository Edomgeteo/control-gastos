// Generador mínimo de PDF: texto, rectángulos y tablas en hojas A4, sin dependencias.
// Usa las fuentes Helvetica que trae todo lector de PDF, con sus anchos oficiales.
const ANCHO = 595;
const ALTO = 842;
const MARGEN = 40;
const PIE = 50;

const anchos = (texto) => texto.trim().split(/\s+/).map(Number);
const NORMAL = anchos(`278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556
  278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611
  278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584`);
const NEGRITA = anchos(`278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556
  333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611
  333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584`);

const ESPECIALES = { '−': '-', '→': '>', '€': '\x80', '…': '\x85', '‘': '\x91', '’': '\x92', '“': '\x93', '”': '\x94', '•': '\x95', '–': '\x96', '—': '\x97' };
const YA_CODIFICADOS = new Set(Object.values(ESPECIALES));

/** Convierte a la codificación de Helvetica (un byte por letra); lo que no existe en ella queda como «?». */
export const codificar = (texto) => Array.from(String(texto ?? '').normalize('NFC'), (c) => {
  if (ESPECIALES[c]) return ESPECIALES[c];
  if (YA_CODIFICADOS.has(c)) return c; // codificar dos veces no cambia el texto
  if (/\s/.test(c) || c < ' ') return ' ';
  return (c <= '~' || (c >= '¡' && c <= 'ÿ')) ? c : '?';
}).join('');

export function medir(texto, tamano, negrita = false) {
  const tabla = negrita ? NEGRITA : NORMAL;
  let total = 0;
  // Una letra con tilde mide lo mismo que sin ella.
  for (const c of codificar(texto)) total += tabla[c.normalize('NFD').charCodeAt(0) - 32] ?? 556;
  return (total * tamano) / 1000;
}

/** Reparte un texto en renglones; corta las palabras que no caben solas. */
export function repartir(texto, ancho, tamano, negrita = false) {
  const renglones = [];
  let actual = '';
  for (let palabra of codificar(texto).split(' ').filter(Boolean)) {
    const junto = actual ? `${actual} ${palabra}` : palabra;
    if (medir(junto, tamano, negrita) <= ancho) {
      actual = junto;
      continue;
    }
    if (actual) renglones.push(actual);
    while (medir(palabra, tamano, negrita) > ancho && palabra.length > 1) {
      let n = palabra.length - 1;
      while (n > 1 && medir(palabra.slice(0, n), tamano, negrita) > ancho) n--;
      renglones.push(palabra.slice(0, n));
      palabra = palabra.slice(n);
    }
    actual = palabra;
  }
  if (actual || !renglones.length) renglones.push(actual);
  return renglones;
}

const tinta = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const escapar = (texto) => codificar(texto).replace(/[\\()]/g, '\\$&');

export class Pdf {
  constructor(titulo) {
    this.titulo = titulo;
    this.hojas = [];
    this.ancho = ANCHO - 2 * MARGEN;
    this.nuevaHoja();
  }

  nuevaHoja() {
    this.hojas.push([]);
    this.y = MARGEN; // distancia desde arriba; avanza al escribir
  }

  /** Pasa a otra hoja si no quedan `alto` puntos libres. */
  reservar(alto) {
    if (this.y + alto <= ALTO - PIE) return false;
    this.nuevaHoja();
    return true;
  }

  rectangulo(x, y, ancho, alto, color) {
    this.hojas.at(-1).push(`${tinta(color)} rg ${(MARGEN + x).toFixed(2)} ${(ALTO - y - alto).toFixed(2)} ${ancho.toFixed(2)} ${alto.toFixed(2)} re f`);
  }

  /** Escribe en una posición; `x` se mide desde el margen y, con `derecha`, marca el final del texto. */
  escribir(texto, x, y, { tamano = 9, negrita = false, color = '#1b2536', derecha = false, hoja = this.hojas.at(-1) } = {}) {
    const inicio = MARGEN + x - (derecha ? medir(texto, tamano, negrita) : 0);
    hoja.push(`BT ${tinta(color)} rg /${negrita ? 'F2' : 'F1'} ${tamano} Tf ${inicio.toFixed(2)} ${(ALTO - y).toFixed(2)} Td (${escapar(texto)}) Tj ET`);
  }

  parrafo(texto, opciones = {}) {
    const tamano = opciones.tamano ?? 9;
    for (const renglon of repartir(texto, this.ancho, tamano, opciones.negrita)) {
      this.reservar(tamano * 1.4);
      this.escribir(renglon, 0, this.y + tamano, opciones);
      this.y += tamano * 1.4;
    }
  }

  seccion(titulo) {
    this.y += 14;
    this.reservar(70); // evita un título solo al final de la hoja
    this.escribir(titulo, 0, this.y + 12, { tamano: 12, negrita: true, color: '#12305f' });
    this.y += 20;
  }

  /**
   * Columnas: { titulo, parte, num }. `parte` es la proporción del ancho.
   * Celdas: un texto o { texto, color, negrita }. El encabezado se repite en cada hoja.
   */
  tabla(columnas, filas, total = null) {
    const suma = columnas.reduce((t, c) => t + c.parte, 0);
    let x = 0;
    const medidas = columnas.map((c) => {
      const ancho = (c.parte / suma) * this.ancho;
      x += ancho;
      return { ...c, ancho, x: x - ancho };
    });
    const preparar = (celdas, general = {}, fondo = null) => {
      const partes = medidas.map((c, i) => {
        const celda = celdas[i] && typeof celdas[i] === 'object' ? celdas[i] : { texto: celdas[i] };
        const negrita = celda.negrita ?? general.negrita;
        return { tamano: 8.5, color: celda.color ?? general.color, negrita, renglones: repartir(celda.texto, c.ancho - 8, 8.5, negrita) };
      });
      return { partes, fondo, alto: Math.max(...partes.map((p) => p.renglones.length)) * 11 + 7 };
    };
    const pintar = ({ partes, fondo, alto }) => {
      if (fondo) this.rectangulo(0, this.y, this.ancho, alto, fondo);
      partes.forEach(({ renglones, ...estilo }, i) => {
        const c = medidas[i];
        renglones.forEach((r, n) =>
          this.escribir(r, c.num ? c.x + c.ancho - 4 : c.x + 4, this.y + 11.5 + n * 11, { ...estilo, derecha: c.num }));
      });
      this.y += alto;
      this.rectangulo(0, this.y - 0.5, this.ancho, 0.5, '#d5dceb');
    };
    const encabezado = preparar(columnas.map((c) => c.titulo), { negrita: true, color: '#ffffff' }, '#1b3563');
    const cuerpo = filas.map((f) => preparar(f));
    if (total) cuerpo.push(preparar(total, { negrita: true }, '#eaf0fb'));
    this.reservar(encabezado.alto + (cuerpo[0]?.alto ?? 0));
    pintar(encabezado);
    for (const f of cuerpo) {
      if (this.reservar(f.alto)) pintar(encabezado);
      pintar(f);
    }
  }

  /** Numera las hojas y devuelve los bytes del archivo. */
  terminar(pie) {
    this.hojas.forEach((hoja, i) => {
      const estilo = { tamano: 8, color: '#5d6b84', hoja };
      this.escribir(pie, 0, ALTO - 24, estilo);
      this.escribir(`Página ${i + 1} de ${this.hojas.length}`, this.ancho, ALTO - 24, { ...estilo, derecha: true });
    });
    const fuente = (nombre) => `<< /Type /Font /Subtype /Type1 /BaseFont /${nombre} /Encoding /WinAnsiEncoding >>`;
    const objetos = [
      '<< /Type /Catalog /Pages 2 0 R /Lang (es) >>',
      `<< /Type /Pages /Count ${this.hojas.length} /Kids [${this.hojas.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
      fuente('Helvetica'),
      fuente('Helvetica-Bold'),
      `<< /Title (${escapar(this.titulo)}) >>`,
    ];
    this.hojas.forEach((hoja, i) => {
      const contenido = hoja.join('\n');
      objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO} ${ALTO}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
      objetos.push(`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`);
    });
    let archivo = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const posiciones = objetos.map((objeto, i) => {
      const posicion = archivo.length;
      archivo += `${i + 1} 0 obj\n${objeto}\nendobj\n`;
      return posicion;
    });
    const indice = archivo.length;
    archivo += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
      + posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
      + `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${indice}\n%%EOF\n`;
    return Uint8Array.from(archivo, (c) => c.charCodeAt(0));
  }
}
