import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bancoDeCuenta, CLAVES_BANCO, nombreBanco } from '../src/dominio/bancos';
import { cambiosImportacion, prepararImportacion } from '../src/dominio/importacion';
import { borradorDetectado, clasificar, guardarDividido, pendientes } from '../src/dominio/bandeja';
import { agrupar, compararMes } from '../src/dominio/estadisticas';
import { etiquetaComercio, etiquetasDe, etiquetasPara, limpiarEtiquetas, renombrarEtiqueta, resumirEtiquetas } from '../src/dominio/etiquetas';
import { guardarMovimiento, invertir } from '../src/dominio/operaciones';
import { registrar as registrarRecurrente } from '../src/dominio/recurrentes';
import type { Datos } from '../src/dominio/tipos';
import { filtrar, SIN_FILTROS as SIN } from '../src/ui/filtros';
import { aplicar, datosPrueba, recurrente, registrar } from './ayudas';

const nombre = (contraparte: string, datos: Datos = datosPrueba()) => etiquetaComercio(contraparte, datos.movimientos)?.nombre ?? null;
const AHORA = new Date('2026-03-10T20:00:00-05:00');
const linea = (id: string, extra: object) => JSON.stringify({ v: '1', id, fecha: '2026-03-10T12:30:00-05:00', ...extra });
const apple = (id: string, comercio: string, monto = '$ 45.900,00') => linea(id, { tipo: 'applepay', monto, comercio, tarjeta: 'Tarjeta Prueba' });
const sms = (id: string, texto: string) => linea(id, { tipo: 'sms', texto });
const importar = (datos: Datos, ...lineas: string[]) => aplicar(datos, cambiosImportacion(prepararImportacion(lineas.join('\n'), datos, AHORA)));

describe('etiqueta de un comercio', () => {
  it('reconoce la misma cadena aunque el banco la escriba distinto', () => {
    for (const [escrito, esperado] of [
      ['AMAZON.COM*2K3AB', 'Amazon'], ['AMZN Mktp US*1A2B', 'Amazon'], ['Amazon Prime', 'Amazon'], ['WWW.AMAZON.COM', 'Amazon'],
      ['PAYPAL *SPOTIFY', 'Spotify'], ['MERCADOPAGO*RAPPI', 'Rappi'], ['UBER *EATS', 'Uber Eats'], ['UBER *TRIP HELP', 'Uber'], ['DLO*UBER RIDES', 'Uber'],
      ['EXITO CALLE 80', 'Éxito'], ['TIENDA D1 SUBA', 'D1'], ['APPLE.COM/BILL', 'Apple'], ['MERCADO LIBRE COLOMBIA', 'Mercado Libre'], ['KFC UNICENTRO', 'KFC'],
    ] as const) expect(nombre(escrito), escrito).toBe(esperado);
  });
  it('de un comercio desconocido quita la sede y los códigos, y conserva las tildes', () => {
    expect(nombre('PANADERIA FICTICIA CALLE 80')).toBe('Panaderia Ficticia');
    expect(nombre('Panadería Ñandú sede 3')).toBe('Panadería Ñandú');
    expect(nombre('BOLD*TALLER INVENTADO SAS')).toBe('Taller Inventado');
    expect(nombre('HOTEL AMAZONAS')).toBe('Hotel Amazonas');
  });
  it('no inventa etiquetas con códigos o palabras sueltas', () => {
    for (const x of ['', '   ', '900123456', 'TIENDA', '***']) expect(nombre(x), x).toBeNull();
  });
  it('limpia lo que escribes', () => {
    expect(limpiarEtiquetas(['  #Viaje   a la costa ', 'viaje a la COSTA', '', ' , ', 'x'.repeat(50)])).toEqual(['Viaje a la costa', 'x'.repeat(30)]);
    expect(limpiarEtiquetas(Array.from({ length: 12 }, (_, i) => `e${i}`))).toHaveLength(8);
  });
});

describe('etiquetas automáticas', () => {
  it('Apple Pay y SMS de compra quedan etiquetados y se filtran juntos', () => {
    let datos = importar(datosPrueba(),
      apple('a1', 'AMZN Mktp US*1A2B'), sms('s1', 'Banco Ficticio: Compraste $80.000 en AMAZON.COM*99 con tu tarjeta *0000'),
      apple('a2', 'CAFE FICTICIO', '$ 9.000,00'), sms('s2', 'Banco Ficticio: Transferiste $50.000 a PERSONA PRUEBA desde tu cuenta *0000'));
    for (const d of pendientes(datos)) {
      const r = clasificar(d, guardarMovimiento({ ...borradorDetectado(d, datos), cuentaId: 'banco', categoriaId: 'cat-hogar' }, datos));
      if (!r.ok) throw new Error(JSON.stringify(r.errores));
      datos = aplicar(datos, r.cambios);
    }
    expect(resumirEtiquetas(datos.movimientos)).toEqual([
      { nombre: 'Amazon', gastos: 125_900_00, ingresos: 0, cantidad: 2 }, { nombre: 'Cafe Ficticio', gastos: 9_000_00, ingresos: 0, cantidad: 1 },
    ]);
    // Una transferencia a una persona no crea etiqueta.
    expect(datos.movimientos.find((m) => m.contraparte === 'PERSONA PRUEBA')!.etiquetas).toEqual([]);
    expect(filtrar(datos, { ...SIN, etiqueta: 'amazon' }).map((m) => m.monto).sort()).toEqual([45_900_00, 80_000_00]);
    expect(filtrar(datos, { ...SIN, texto: 'amazon' })).toHaveLength(2);
    expect(filtrar(datos, { ...SIN, texto: '$45.900' }).map((m) => m.monto)).toEqual([45_900_00]);
    expect(filtrar(datos, { ...SIN, minimo: '4600000', maximo: '8000000' }).map((m) => m.monto).sort()).toEqual([50_000_00, 80_000_00]);
  });

  it('a mano solo pone las conocidas o las que ya usas', () => {
    const { datos } = registrar(datosPrueba(), { contraparte: 'Panadería Sol', etiquetas: ['Panadería Sol'] });
    const a = (x: string) => etiquetasPara(datos.movimientos, x, false);
    expect(a('almuerzo')).toEqual([]);
    expect(a('netflix')).toEqual(['Netflix']);
    expect(a('PANADERIA SOL CALLE 80')).toEqual(['Panadería Sol']);
    expect(a('Panadería Luna')).toEqual([]);
  });

  it('respeta la etiqueta que elegiste para ese comercio, sin copiar la de un viaje', () => {
    let { datos } = registrar(datosPrueba(), { contraparte: 'AMAZON.COM', etiquetas: ['Amazon', 'Viaje'] });
    expect(etiquetasPara(datos.movimientos, 'AMAZON.COM', true)).toEqual(['Amazon']);
    datos = registrar(datosPrueba(), { contraparte: 'COMERCIAL XYZ 001', etiquetas: ['Ferretería'] }).datos;
    expect(etiquetasPara(datos.movimientos, 'COMERCIAL XYZ 001', true)).toEqual(['Ferretería']);
  });

  it('un recurrente y cada parte de un gasto dividido también la llevan', () => {
    const datos = { ...datosPrueba(), recurrentes: [recurrente({ contraparte: 'Netflix' })] };
    expect(aplicar(datos, registrarRecurrente(datos.recurrentes[0]!, datos)).movimientos[0]!.etiquetas).toEqual(['Netflix']);
    const listo = importar(datosPrueba(), apple('a1', 'AMAZON.COM'));
    const r = guardarDividido({ ...borradorDetectado(pendientes(listo)[0]!, listo), cuentaId: 'banco' }, [{ categoriaId: 'cat-hogar', monto: 40_000_00 }, { categoriaId: 'cat-ropa', monto: 5_900_00 }], listo);
    if (!r.ok) throw new Error();
    expect(resumirEtiquetas(aplicar(listo, r.cambios).movimientos)).toMatchObject([{ nombre: 'Amazon', gastos: 45_900_00, cantidad: 2 }]);
  });
});

describe('totales y cambios', () => {
  const conTodo = () => {
    const uno = registrar(datosPrueba(), { monto: 100_000_00, fecha: '2026-03-05', etiquetas: ['Amazon', 'Regalos'], comision: 2_000_00 });
    const dos = registrar(uno.datos, { tipo: 'devolucion', monto: 30_000_00, vinculoId: uno.movimiento.id, fecha: '2026-03-08' });
    return registrar(dos.datos, { monto: 10_000_00, fecha: '2026-03-06', etiquetas: ['Regalos'] }).datos;
  };

  it('la devolución y la comisión siguen a su gasto', () => {
    const datos = conTodo();
    expect(resumirEtiquetas(datos.movimientos)).toEqual([
      { nombre: 'Regalos', gastos: 82_000_00, ingresos: 0, cantidad: 2 }, { nombre: 'Amazon', gastos: 72_000_00, ingresos: 0, cantidad: 1 },
    ]);
    expect(filtrar(datos, { ...SIN, etiqueta: 'Amazon' }).map((m) => m.tipo).sort()).toEqual(['devolucion', 'gasto', 'gasto']);
    expect(datos.movimientos.every((m) => etiquetasDe(m, datos.movimientos).includes('Regalos'))).toBe(true);
    expect(agrupar(datos.movimientos, 'gasto', 'etiqueta', compararMes('2026-03-01', '2026-03-31')).map((g) => [g.nombre, g.total])).toEqual([['Regalos', 82_000_00], ['Amazon', 72_000_00]]);
  });

  it('renombrar, unir, eliminar y deshacer', () => {
    const datos = conTodo();
    const nombres = (d: Datos) => resumirEtiquetas(d.movimientos).map((e) => e.nombre).sort();
    expect(nombres(aplicar(datos, renombrarEtiqueta(datos.movimientos, 'amazon', 'Compras web')))).toEqual(['Compras web', 'Regalos']);
    const cambios = renombrarEtiqueta(datos.movimientos, 'Amazon', 'Regalos');
    const unidas = aplicar(datos, cambios);
    expect(nombres(unidas)).toEqual(['Regalos']);
    expect(nombres(aplicar(unidas, invertir(cambios)))).toEqual(['Amazon', 'Regalos']);
    expect(nombres(aplicar(datos, renombrarEtiqueta(datos.movimientos, 'Regalos', null)))).toEqual(['Amazon']);
    expect(renombrarEtiqueta(datos.movimientos, 'Amazon', 'Amazon')).toEqual([]);
  });
});

describe('ícono del banco', () => {
  it('lo reconoce por el nombre de la cuenta, sin confundir los parecidos', () => {
    expect(['Nequi', 'Mi Bancolombia', 'BBVA ahorros', 'DaviPlata', 'Davi Plata', 'Davivienda', 'Visa BANCOLOMBIA'].map(bancoDeCuenta))
      .toEqual(['nequi', 'bancolombia', 'bbva', 'daviplata', 'daviplata', 'davivienda', 'bancolombia']);
    expect(['Ahorros', 'Banco Ficticio', 'Efectivo', '', 'Fondo popular', 'Casa Bogotá', 'Menú del día', 'Pichincha'].map(bancoDeCuenta)).toEqual(Array(8).fill(null));
    expect(['Banco de Bogotá', 'Bogotá', 'Bco Occidente', 'AV Villas', 'Scotiabank Colpatria', 'Davibank', 'Nu', 'NuBank', 'CMR Falabella', 'Itaú nómina', 'Ualá', 'Global 66', 'Bancoomeva'].map(bancoDeCuenta))
      .toEqual(['bogota', 'bogota', 'occidente', 'avvillas', 'davibank', 'davibank', 'nu', 'nu', 'falabella', 'itau', 'uala', 'global66', 'bancoomeva']);
  });

  it('cada banco tiene su ícono y se reconoce por su nombre', () => {
    expect(readdirSync('src/bancos').sort()).toEqual(CLAVES_BANCO.map((b) => `${b}.webp`).sort());
    for (const b of CLAVES_BANCO) expect(bancoDeCuenta(nombreBanco(b))).toBe(b);
  });
});
