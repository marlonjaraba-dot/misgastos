import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { excelGastos, gastosDelPeriodo, hojasGastos } from '../src/datos/informe';
import { columna, crearXlsx } from '../src/datos/xlsx';
import { devueltoPorGasto, resumir } from '../src/dominio/calculos';
import type { Datos } from '../src/dominio/tipos';
import { datosPrueba, registrar } from './ayudas';

// Datos inventados.
const MARZO = { desde: '2026-03-01', hasta: '2026-03-31' };

/** Descomprime el ZIP para leer lo que quedó escrito. */
async function abrir(b: Uint8Array<ArrayBuffer>): Promise<Map<string, string>> {
  const v = new DataView(b.buffer);
  const archivos = new Map<string, string>();
  for (let i = 0; v.getUint32(i, true) === 0x04034b50;) {
    const [comprimido, original, nombre] = [v.getUint32(i + 18, true), v.getUint32(i + 22, true), v.getUint16(i + 26, true)];
    const inicio = i + 30 + nombre;
    const flujo = new Blob([b.slice(inicio, inicio + comprimido)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const datos = new Uint8Array(await new Response(flujo).arrayBuffer());
    expect(datos.length).toBe(original);
    archivos.set(new TextDecoder().decode(b.slice(i + 30, inicio)), new TextDecoder().decode(datos));
    i = inicio + comprimido;
  }
  return archivos;
}

function marzo(): Datos {
  let d: Datos = datosPrueba();
  const poner = (b: Parameters<typeof registrar>[1]) => { const r = registrar(d, b); d = r.datos; return r.movimiento; };
  poner({ monto: 45_900_60, gmf: 183_60, fecha: '2026-03-05', hora: '14:35', contraparte: 'Tienda & Cía <Ficticia>', nota: '=SUMA(A1)', etiquetas: ['Viaje', 'Prueba'] });
  const compra = poner({ monto: 200_000_00, fecha: '2026-03-02', hora: '00:00', cuentaId: 'visa', cuotas: 6, contraparte: 'Almacén Inventado 🛒', categoriaId: 'cat-ropa' });
  poner({ tipo: 'devolucion', monto: 50_000_00, fecha: '2026-04-02', vinculoId: compra.id, cuentaId: 'visa' });
  poner({ tipo: 'transferencia', monto: 100_000_00, gmf: 400_00, comision: 2_000_00, fecha: '2026-03-10', cuentaDestinoId: 'nequi' });
  poner({ tipo: 'ingreso', monto: 900_000_00, fecha: '2026-03-11', categoriaId: 'cat-salario' });
  poner({ monto: 10_000_00, fecha: '2026-02-28' });
  poner({ monto: 11_000_00, fecha: '2026-04-01' });
  return d;
}

describe('gastos a Excel', () => {
  it('trae solo los gastos del período y suma lo mismo que la app', () => {
    const d = marzo();
    const { filas, total } = gastosDelPeriodo(d, MARZO);
    expect(total).toBe(resumir(d.movimientos, MARZO).gastos);
    expect(total).toBe(45_900_60 + 183_60 + 200_000_00 - 50_000_00 + 400_00 + 2_000_00);
    // La transferencia no es un gasto, pero sus cargos sí. El 4x1000 de la compra va en su fila.
    expect(filas.map((m) => [m.fecha, m.contraparte])).toEqual([
      ['2026-03-02', 'Almacén Inventado 🛒'], ['2026-03-05', 'Tienda & Cía <Ficticia>'], ['2026-03-10', 'Comisión'], ['2026-03-10', '4x1000'],
    ]);
    expect(devueltoPorGasto(d.movimientos).size).toBe(1);
  });

  it('cada fila dice cuándo, cuánto, de qué cuenta y a qué corresponde', () => {
    const [gastos, resumen] = hojasGastos(marzo(), MARZO);
    const [titulos, almacen, tienda, , gmf, pie] = gastos!.filas;
    const fila = (f: unknown[]) => Object.fromEntries(titulos!.map((t, i) => {
      const c = f[i];
      return [(t as { valor: string }).valor, c && typeof c === 'object' ? (c as { valor: unknown }).valor : c];
    }));
    expect(fila(almacen!)).toMatchObject({
      Fecha: 46083, Hora: null, Valor: 200_000, Categoría: 'Ropa', Cuenta: 'visa', 'Tipo de cuenta': 'Tarjeta de crédito', Devuelto: 50_000, Total: 150_000, Cuotas: 6, 'Registrado con': 'A mano',
    });
    expect(fila(tienda!)).toMatchObject({ Fecha: 46086, Hora: (14 * 60 + 35) / 1440, Valor: 45_900.6, '4x1000': 183.6, Total: 46_084.2, Etiquetas: 'Viaje, Prueba', Nota: '=SUMA(A1)' });
    expect(fila(gmf!)).toMatchObject({ Valor: 400, Total: 400, Nota: 'Por: transferencia propia a nequi', 'Registrado con': 'Automático' });
    expect(pie![11]).toEqual({ valor: 198_484.2, estilo: 'dineroFuerte', formula: 'SUBTOTAL(109,L2:L5)' });
    expect(gastos!.tabla).toEqual({ encabezado: 1, ultimaFila: 5 });
    expect(JSON.stringify(resumen!.filas)).toContain('Del 1 de marzo de 2026 al 31 de marzo de 2026');
    // Las cantidades por cuenta suman las filas de la primera hoja.
    expect(resumen!.filas.slice(-2).map((f) => [f[0], f[3]])).toEqual([['visa', 1], ['banco', 3]]);
  });

  it('el resumen suma el mismo total por categoría, por cuenta y por mes', () => {
    const d = marzo();
    const rango = { desde: '2026-02-01', hasta: '2026-04-30' };
    const { filas } = hojasGastos(d, rango)[1]!;
    const sumas = new Map<string, number>();
    let actual = '';
    for (const f of filas) {
      const [a, b] = f as Array<{ valor: number | string; estilo?: string } | string | null | undefined>;
      if (a && typeof a === 'object' && a.estilo === 'encabezado') actual = String(a.valor);
      else if (actual && b && typeof b === 'object') sumas.set(actual, Math.round((sumas.get(actual) ?? 0) * 100 + Number(b.valor) * 100) / 100);
    }
    const total = resumir(d.movimientos, rango).gastos / 100;
    expect([...sumas]).toEqual([['Categoría', total], ['Cuenta', total], ['Mes', total]]);
  });

  it('el archivo es un libro válido, con los textos tal cual', async () => {
    const archivo = await excelGastos(marzo(), MARZO);
    expect(archivo.name).toBe('gastos-2026-03-01-a-2026-03-31.xlsx');
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    if (process.env.EXCEL) writeFileSync(process.env.EXCEL, bytes);
    const partes = await abrir(bytes);
    expect([...partes.keys()]).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']);
    const textos = partes.get('xl/sharedStrings.xml')!;
    expect(textos).toContain('Tienda &amp; Cía &lt;Ficticia&gt;');
    expect(textos).toContain('Almacén Inventado 🛒');
    // Un texto que parece fórmula queda como texto: solo las sumas del pie son fórmulas.
    expect(textos).toContain('=SUMA(A1)');
    expect(partes.get('xl/worksheets/sheet1.xml')!.match(/<f>/g)).toHaveLength(5);
  });

  it('un nombre con caracteres prohibidos no daña el libro', async () => {
    const partes = await abrir(await crearXlsx([{ nombre: 'A', anchos: [10], filas: [['uno\u0000\u0007dos \ud83d tres', null, '']] }]));
    expect(partes.get('xl/sharedStrings.xml')).toContain('>unodos  tres<');
  });

  it('un período sin gastos no falla', () => {
    expect(hojasGastos(datosPrueba(), MARZO)[0]!.filas).toHaveLength(2);
  });

  it('nombra las columnas como Excel', () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columna)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
});
