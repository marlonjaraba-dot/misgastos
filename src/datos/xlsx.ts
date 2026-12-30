/**
 * Escribe un libro de Excel (.xlsx) sin librerías: es un ZIP con unos pocos XML.
 * Los textos van en `sharedStrings` y las fórmulas llevan su resultado, porque la vista previa del iPhone no calcula.
 */

export type Estilo = 'normal' | 'titulo' | 'encabezado' | 'fuerte' | 'fecha' | 'hora' | 'dinero' | 'dineroFuerte' | 'porcentaje' | 'encabezadoCifra' | 'dineroEntra'
  /** Con sangría, para que no se peguen a la cifra de la columna anterior. */
  | 'texto' | 'textoFuerte' | 'encabezadoTexto';
/** El orden es el de `cellXfs`. */
const ESTILOS: Estilo[] = ['normal', 'titulo', 'encabezado', 'fuerte', 'fecha', 'hora', 'dinero', 'dineroFuerte', 'porcentaje', 'encabezadoCifra', 'dineroEntra', 'texto', 'textoFuerte', 'encabezadoTexto'];

export interface CeldaExcel { valor: string | number; estilo?: Estilo; formula?: string }
export type Celda = CeldaExcel | string | number | null;

export interface HojaExcel {
  nombre: string;
  /** Ancho de cada columna, en caracteres. */
  anchos: number[];
  filas: Celda[][];
  /** Fila de encabezados, desde 1: queda fija y con filtros hasta `ultimaFila`. */
  tabla?: { encabezado: number; ultimaFila: number };
}

/** 0 → A, 26 → AA. */
export function columna(i: number): string {
  let nombre = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) nombre = String.fromCharCode(65 + ((n - 1) % 26)) + nombre;
  return nombre;
}

/** XML 1.0 no admite caracteres de control ni medios emojis: un comercio raro dañaría todo el libro. */
const xml = (s: string): string => s
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CABECERA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PAQUETE = 'http://schemas.openxmlformats.org/package/2006';
const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

const HOJA_ESTILOS = `${CABECERA}<styleSheet xmlns="${NS}">
<numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/><numFmt numFmtId="166" formatCode="&quot;$&quot;#,##0.00"/></numFmts>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF0B6B3A"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3A68"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${ESTILOS.length}">${[
    [0, 0, 0], [0, 1, 0], [0, 2, 2], [0, 3, 0], [164, 0, 0], [165, 0, 0], [166, 0, 0], [166, 3, 0], [9, 0, 0], [0, 2, 2, 'right'], [166, 4, 0], [0, 0, 0, 'left'], [0, 3, 0, 'left'], [0, 2, 2, 'left'],
  ].map(([formato, fuente, relleno, lado]) => `<xf numFmtId="${formato}" fontId="${fuente}" fillId="${relleno}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"${lado ? ` applyAlignment="1"><alignment horizontal="${lado}"${lado === 'left' ? ' indent="1"' : ''}/></xf>` : '/>'}`).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function hojaXml(hoja: HojaExcel, indice: (s: string) => number): string {
  const filas = hoja.filas.map((fila, f) => `<row r="${f + 1}">${fila.map((c, i) => {
    if (c === null || c === '') return '';
    const { valor, estilo = 'normal', formula }: CeldaExcel = typeof c === 'object' ? c : { valor: c };
    const inicio = `<c r="${columna(i)}${f + 1}" s="${ESTILOS.indexOf(estilo)}"`;
    return typeof valor === 'string'
      ? `${inicio} t="s"><v>${indice(valor)}</v></c>`
      : `${inicio}>${formula ? `<f>${xml(formula)}</f>` : ''}<v>${valor}</v></c>`;
  }).join('')}</row>`).join('');
  const { tabla } = hoja;
  const ultima = columna(hoja.anchos.length - 1);
  return `${CABECERA}<worksheet xmlns="${NS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"${tabla ? `><pane ySplit="${tabla.encabezado}" topLeftCell="A${tabla.encabezado + 1}" activePane="bottomLeft" state="frozen"/></sheetView>` : '/>'}</sheetViews>`
    + `<cols>${hoja.anchos.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${filas}</sheetData>`
    + (tabla ? `<autoFilter ref="A${tabla.encabezado}:${ultima}${Math.max(tabla.ultimaFila, tabla.encabezado)}"/>` : '')
    // Al imprimir o pasar a PDF, todas las columnas caben a lo ancho.
    + `<pageSetup paperSize="9" orientation="${tabla ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

export async function crearXlsx(hojas: HojaExcel[]): Promise<Uint8Array<ArrayBuffer>> {
  const textos = new Map<string, number>();
  const indice = (s: string) => {
    if (!textos.has(s)) textos.set(s, textos.size);
    return textos.get(s)!;
  };
  const contenidos = hojas.map((h) => hojaXml(h, indice));
  return comprimir([
    ['[Content_Types].xml', `${CABECERA}<Types xmlns="${PAQUETE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TIPO}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${TIPO}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TIPO}.sharedStrings+xml"/></Types>`],
    ['_rels/.rels', `${CABECERA}<Relationships xmlns="${PAQUETE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${CABECERA}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${hojas.map((h, i) => `<sheet name="${xml(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${CABECERA}<Relationships xmlns="${PAQUETE}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${hojas.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
    ['xl/styles.xml', HOJA_ESTILOS],
    ['xl/sharedStrings.xml', `${CABECERA}<sst xmlns="${NS}">${[...textos.keys()].map((t) => `<si><t xml:space="preserve">${xml(t)}</t></si>`).join('')}</sst>`],
    ...contenidos.map((c, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, c]),
  ]);
}

/* ZIP */

const TABLA_CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc32 = (b: Uint8Array): number => {
  let c = 0xffffffff;
  for (const x of b) c = TABLA_CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const desinflar = async (b: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());

async function comprimir(archivos: Array<[string, string]>): Promise<Uint8Array<ArrayBuffer>> {
  const codificar = new TextEncoder();
  const partes: Uint8Array<ArrayBuffer>[] = [];
  const indice: Uint8Array<ArrayBuffer>[] = [];
  let posicion = 0;
  for (const [ruta, texto] of archivos) {
    const nombre = codificar.encode(ruta);
    const original = codificar.encode(texto);
    const datos = await desinflar(original);
    /** Versión 2.0, nombres en UTF-8, compresión deflate y fecha fija (1 de enero de 1980). */
    const comun = [[20, 2], [0x0800, 2], [8, 2], [0, 2], [0x21, 2], [crc32(original), 4], [datos.length, 4], [original.length, 4], [nombre.length, 2], [0, 2]] as const;
    const local = numeros([[0x04034b50, 4], ...comun]);
    partes.push(local, nombre, datos);
    indice.push(numeros([[0x02014b50, 4], [20, 2], ...comun, [0, 2], [0, 2], [0, 2], [0, 4], [posicion, 4]]), nombre);
    posicion += local.length + nombre.length + datos.length;
  }
  const largo = indice.reduce((t, p) => t + p.length, 0);
  const fin = numeros([[0x06054b50, 4], [0, 2], [0, 2], [archivos.length, 2], [archivos.length, 2], [largo, 4], [posicion, 4], [0, 2]]);
  const salida = new Uint8Array(posicion + largo + fin.length);
  let i = 0;
  for (const p of [...partes, ...indice, fin]) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
}

/** Enteros sin signo en orden little-endian. */
function numeros(campos: ReadonlyArray<readonly [number, 2 | 4]>): Uint8Array<ArrayBuffer> {
  const vista = new DataView(new ArrayBuffer(campos.reduce((t, [, n]) => t + n, 0)));
  let i = 0;
  for (const [valor, bytes] of campos) {
    if (bytes === 2) vista.setUint16(i, valor, true);
    else vista.setUint32(i, valor, true);
    i += bytes;
  }
  return new Uint8Array(vista.buffer);
}
