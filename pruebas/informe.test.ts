import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { excelExtracto, extractoDelPeriodo, hojasExtracto } from '../src/datos/informe';
import { columna, crearXlsx } from '../src/datos/xlsx';
import { calcularSaldos, resumir } from '../src/dominio/calculos';
import { deMisCuentas, deTarjetas } from '../src/dominio/tarjetas';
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

/** Las filas de una hoja como objetos, desde la que tiene los títulos. */
function leer(hoja: ReturnType<typeof hojasExtracto>[number], titulo: string) {
  const valor = (c: unknown) => (c && typeof c === 'object' ? (c as { valor: unknown }).valor : c);
  const inicio = hoja.filas.findIndex((f) => valor(f[0]) === titulo);
  const titulos = hoja.filas[inicio]!.map(valor) as string[];
  return hoja.filas.slice(inicio + 1).map((f) => Object.fromEntries(titulos.map((t, i) => [t, valor(f[i]) ?? null])));
}
const ENTERO = { desde: '2026-02-01', hasta: '2026-04-30' };

describe('extracto en Excel', () => {
  it('trae ingresos, gastos y transferencias, y suma lo mismo que la app', () => {
    const d = marzo();
    const e = extractoDelPeriodo(d, MARZO);
    const { ingresos, gastos } = resumir(deMisCuentas(d), MARZO);
    expect([e.totalIngresos, e.totalGastos]).toEqual([ingresos, gastos]);
    expect([ingresos, gastos]).toEqual([900_000_00, 45_900_60 + 183_60 + 400_00 + 2_000_00]);
    // La compra con tarjeta va aparte, con su devolución restada.
    expect(e.totalCompras).toBe(200_000_00 - 50_000_00);
    expect(extractoDelPeriodo(d, MARZO, 'visa')).toMatchObject({ esTarjeta: true, totalGastos: 150_000_00, totalCompras: 150_000_00 });
    // En orden, el 4x1000 debajo de su compra y la transferencia una vez en cada cuenta.
    expect(e.lineas.map((l) => [l.m.fecha.slice(8), l.cuentaId, l.efecto])).toEqual([
      ['02', 'visa', -200_000_00], ['05', 'banco', -45_900_60], ['05', 'banco', -183_60],
      ['10', 'banco', -100_000_00], ['10', 'nequi', 100_000_00], ['10', 'banco', -2_000_00], ['10', 'banco', -400_00], ['11', 'banco', 900_000_00],
    ]);
    // La comisión y el 4x1000 no cuentan como otro movimiento.
    expect(e.cantidad).toBe(4);
  });

  it('el saldo corre como en un banco y termina en el de la app', () => {
    const d = marzo();
    const hoy = calcularSaldos(d.cuentas, d.movimientos);
    for (const rango of [MARZO, ENTERO]) {
      for (const c of extractoDelPeriodo(d, rango).cuentas) {
        expect(c.anterior + c.entradas - c.salidas).toBe(c.final);
        if (rango === ENTERO) expect(c.final).toBe(hoy.get(c.cuenta.id));
      }
    }
    const banco = extractoDelPeriodo(d, MARZO, 'banco');
    // Antes de marzo solo salieron $10.000 del millón inicial. Lo de abril no entra.
    expect(banco.cuentas.map((c) => [c.anterior, c.final])).toEqual([[990_000_00, 990_000_00 - 45_900_60 - 183_60 - 102_400_00 + 900_000_00]]);
    expect(banco.lineas.at(-1)!.saldo).toBe(banco.cuentas[0]!.final);
    expect(banco.lineas.every((l) => l.cuentaId === 'banco')).toBe(true);
    // La tarjeta debe 200 mil, y la compra aumenta la deuda.
    expect(extractoDelPeriodo(d, MARZO, 'visa').lineas.map((l) => l.saldo)).toEqual([-400_000_00]);
    expect(extractoDelPeriodo(d, MARZO, 'nequi')).toMatchObject({ totalIngresos: 0, totalGastos: 0, cantidad: 1 });
  });

  it('lo que vino de un PDF no cambia el saldo de hoy, pero sí el de su fecha', () => {
    const d = marzo();
    const viejo = { ...d.movimientos.find((m) => m.cuentaId === 'banco' && m.tipo === 'gasto' && !m.cargo)!, id: 'ext-1', fecha: '2026-01-15', monto: 30_000_00, enSaldo: 0 };
    const con = { ...d, movimientos: [...d.movimientos, viejo] };
    const enero = extractoDelPeriodo(con, { desde: '2026-01-01', hasta: '2026-01-31' }, 'banco').cuentas[0]!;
    expect([enero.anterior, enero.final]).toEqual([1_030_000_00, 1_000_000_00]);
    expect(extractoDelPeriodo(con, ENTERO, 'banco').cuentas).toEqual(extractoDelPeriodo(d, ENTERO, 'banco').cuentas);
  });

  it('cada fila dice cuándo, cuánto, de qué cuenta y a qué corresponde', () => {
    const [hoja] = hojasExtracto(marzo(), MARZO);
    const filas = leer(hoja!, 'Fecha');
    // Primero el saldo con el que empezó cada cuenta que se movió.
    expect(filas.slice(0, 3).map((f) => [f.Descripción, f.Cuenta, f.Saldo])).toEqual([['Saldo anterior', 'banco', 990_000], ['Saldo anterior', 'nequi', 0], ['Saldo anterior', 'visa', -200_000]]);
    const fila = (texto: string, tipo = '') => filas.find((f) => String(f.Descripción).includes(texto) && String(f.Tipo).includes(tipo));
    expect(fila('Almacén')).toMatchObject({ Fecha: 46083, Hora: null, Entrada: null, Salida: 200_000, Saldo: -400_000, Categoría: 'Ropa', Cuenta: 'visa', Cuotas: 6, 'Registrado con': 'A mano' });
    expect(fila('Tienda')).toMatchObject({ Fecha: 46086, Hora: (14 * 60 + 35) / 1440, Salida: 45_900.6, Etiquetas: 'Viaje, Prueba', Nota: '=SUMA(A1)', Tipo: 'Gasto' });
    expect(fila('Transferencia a nequi')).toMatchObject({ Cuenta: 'banco', Salida: 100_000, Entrada: null, Categoría: 'Transferencia propia' });
    expect(fila('Transferencia desde banco')).toMatchObject({ Cuenta: 'nequi', Entrada: 100_000, Salida: null, Saldo: 100_000 });
    expect(filas.filter((f) => f.Descripción === '4x1000').map((f) => [f.Salida, f.Nota, f['Registrado con']])).toEqual([[183.6, 'Por: gasto a Tienda & Cía <Ficticia>', 'Automático'], [400, 'Por: transferencia propia a nequi', 'Automático']]);
    expect(filas.find((f) => f.Tipo === 'Ingreso')).toMatchObject({ Entrada: 900_000, Salida: null, Categoría: 'Salario', Cuenta: 'banco' });
    expect(hoja!.tabla).toEqual({ encabezado: 4, ultimaFila: 15 });
    expect(hoja!.filas.at(-1)!.slice(5)).toEqual([
      { valor: 1_000_000, estilo: 'dineroFuerte', formula: 'SUBTOTAL(109,F5:F15)' }, { valor: 348_484.2, estilo: 'dineroFuerte', formula: 'SUBTOTAL(109,G5:G15)' }, null,
    ]);
    // De una sola cuenta, el pie trae además su saldo final.
    const una = hojasExtracto(marzo(), MARZO, 'nequi')[0]!;
    expect(una.filas[1]).toEqual(['nequi · Del 1 de marzo de 2026 al 31 de marzo de 2026']);
    expect(una.filas.at(-1)![7]).toEqual({ valor: 100_000, estilo: 'dineroFuerte' });
  });

  it('también explica devoluciones, préstamos, pagos de tarjeta, retiros y ajustes', () => {
    let d = marzo();
    const poner = (b: Parameters<typeof registrar>[1]) => { d = registrar(d, b).datos; };
    const fecha = '2026-05-02';
    const efectivo = d.cuentas.find((c) => c.tipo === 'efectivo')!.id;
    poner({ tipo: 'transferencia', monto: 1_000_00, fecha, cuentaDestinoId: 'visa' });
    poner({ tipo: 'transferencia', monto: 2_000_00, fecha, cuentaDestinoId: efectivo });
    poner({ tipo: 'prestamo', monto: 3_000_00, fecha, contraparte: 'Persona Prueba', clasePrestamo: 'me_pagaron' });
    d = { ...d, movimientos: [...d.movimientos, { ...d.movimientos[0]!, id: 'aj', tipo: 'ajuste', monto: -500_00, fecha, categoriaId: null, contraparte: '', vinculoId: null, cargo: null, enSaldo: null }] };
    const filas = leer(hojasExtracto(d, { desde: '2026-04-02', hasta: fecha }, 'banco')[0]!, 'Fecha').slice(1, -1);
    expect(filas.map((f) => [f.Categoría, f.Entrada, f.Salida]).sort()).toEqual([
      ['Ajuste de saldo', null, 500], ['Me pagaron un préstamo', 3_000, null], ['Pago de tarjeta', null, 1_000], ['Retiro de efectivo', null, 2_000],
    ]);
    const visa = leer(hojasExtracto(d, { desde: '2026-04-02', hasta: fecha }, 'visa')[0]!, 'Fecha');
    expect(visa.map((f) => f.Categoría)).toContain('Devolución del comercio');
  });

  it('el resumen cuadra por categoría, por cuenta y por mes', () => {
    const d = marzo();
    const resumen = hojasExtracto(d, ENTERO)[1]!;
    const { ingresos, gastos } = resumir(deMisCuentas(d), ENTERO);
    const tabla = (titulo: string) => { const f = leer(resumen, titulo); const fin = f.findIndex((x) => !x[titulo]); return fin < 0 ? f : f.slice(0, fin); };
    const total = (filas: Array<Record<string, unknown>>, columna: string) => Math.round(filas.reduce((t, f) => t + Number(f[columna] ?? 0), 0) * 100);
    expect(total(tabla('Gastos por categoría'), 'Total')).toBe(gastos);
    expect(total(tabla('Ingresos por categoría'), 'Total')).toBe(ingresos);
    expect(total(tabla('Compras con tarjeta por categoría'), 'Total')).toBe(resumir(deTarjetas(d), ENTERO).gastos);
    expect(total(tabla('Mes'), 'Ingresos')).toBe(ingresos);
    expect(total(tabla('Mes'), 'Gastos')).toBe(gastos);
    expect(tabla('Mes').map((f) => f.Mes)).toHaveLength(3);
    const cuentas = tabla('Cuenta');
    expect(cuentas.map((f) => f.Cuenta)).toEqual(expect.arrayContaining(['banco', 'nequi', 'visa (tarjeta de crédito)', 'Total sin tarjetas de crédito']));
    const saldos = calcularSaldos(d.cuentas, d.movimientos);
    const plata = d.cuentas.filter((c) => c.tipo !== 'tarjeta').reduce((t, c) => t + saldos.get(c.id)!, 0);
    expect(cuentas.find((f) => f.Cuenta === 'Total sin tarjetas de crédito')!['Saldo final']).toBe(plata / 100);
  });

  it('el archivo es un libro válido, con los textos tal cual', async () => {
    const archivo = await excelExtracto(marzo(), MARZO);
    expect(archivo.name).toBe('extracto-2026-03-01-a-2026-03-31.xlsx');
    expect((await excelExtracto(marzo(), MARZO, 'nequi')).name).toBe('extracto-nequi-2026-03-01-a-2026-03-31.xlsx');
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    if (process.env.EXCEL) writeFileSync(process.env.EXCEL, bytes);
    const partes = await abrir(bytes);
    expect([...partes.keys()]).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']);
    const textos = partes.get('xl/sharedStrings.xml')!;
    expect(textos).toContain('Tienda &amp; Cía &lt;Ficticia&gt;');
    expect(textos).toContain('Almacén Inventado 🛒');
    // Un texto que parece fórmula queda como texto: solo las sumas del pie son fórmulas.
    expect(textos).toContain('=SUMA(A1)');
    expect(partes.get('xl/worksheets/sheet1.xml')!.match(/<f>/g)).toHaveLength(2);
  });

  it('un nombre con caracteres prohibidos no daña el libro', async () => {
    const partes = await abrir(await crearXlsx([{ nombre: 'A', anchos: [10], filas: [['uno\u0000\u0007dos \ud83d tres', null, '']] }]));
    expect(partes.get('xl/sharedStrings.xml')).toContain('>unodos  tres<');
  });

  it('un período sin movimientos no falla', () => {
    expect(hojasExtracto(datosPrueba(), MARZO)[0]!.filas).toHaveLength(5);
  });

  it('nombra las columnas como Excel', () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columna)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
});
