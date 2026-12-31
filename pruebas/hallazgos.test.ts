import { describe, expect, it } from 'vitest';
import { baseDe, cobrosMensuales, describirBase, hallazgos } from '../src/dominio/hallazgos';
import type { Datos } from '../src/dominio/tipos';
import type { Borrador } from '../src/dominio/operaciones';
import { datosPrueba, presupuesto, recurrente, registrar } from './ayudas';

const HOY = '2026-06-15';
const varios = (d: Datos, lista: Array<Partial<Borrador>>): Datos => lista.reduce((x, b) => registrar(x, b).datos, d);
/** Un mes inventado: arriendo fijo, mercado, comidas y un salario. */
const mes = (m: string, comidas = 200_000_00): Array<Partial<Borrador>> => [
  { tipo: 'ingreso', monto: 2_000_000_00, fecha: `${m}-01`, categoriaId: 'cat-salario', contraparte: 'Empresa Falsa' },
  { monto: 800_000_00, fecha: `${m}-05`, categoriaId: 'cat-vivienda', contraparte: 'Arriendo Falso', fijo: true },
  { monto: 150_000_00, fecha: `${m}-06`, categoriaId: 'cat-mercado', contraparte: 'EXITO CENTRO' },
  { monto: 150_000_00, fecha: `${m}-20`, categoriaId: 'cat-mercado', contraparte: 'Éxito Norte' },
  { monto: comidas, fecha: `${m}-12`, categoriaId: 'cat-restaurantes', contraparte: 'Fogón Falso' },
];
const buscar = (d: Datos, clave: string) => hallazgos(d, HOY).find((h) => h.clave === clave);
const espacios = (t: string | undefined) => t?.replace(/\u00a0/g, ' ');

describe('hallazgos', () => {
  const tres = varios(datosPrueba(), [...mes('2026-03'), ...mes('2026-04'), ...mes('2026-05', 290_000_00)]);

  it('usa los meses completos con datos y no el que va en curso', () => {
    const d = varios(tres, [{ monto: 9_000_000_00, fecha: '2026-06-02', categoriaId: 'cat-ropa' }]);
    const base = baseDe(d.movimientos, HOY)!;
    expect(base).toEqual({ meses: ['2026-03-01', '2026-04-01', '2026-05-01'], completos: true, rango: { desde: '2026-03-01', hasta: '2026-05-31' } });
    expect(describirBase(base)).toBe('Promedios de 3 meses completos, de marzo a mayo de 2026.');
    expect(hallazgos(d, HOY).some((h) => /Ropa/.test(h.titulo))).toBe(false);
  });

  it('el mes en que empezaste a mitad no baja los promedios, y sin meses completos usa el actual', () => {
    const tarde = varios(datosPrueba(), [...[10, 12, 14, 16].map((n) => ({ fecha: `2026-04-${n}` })), ...mes('2026-05')]);
    expect(baseDe(tarde.movimientos, HOY)!.meses).toEqual(['2026-05-01']);
    const nuevo = varios(datosPrueba(), [1, 2, 3, 4].map((n) => ({ fecha: `2026-06-0${n}`, monto: 60_000_00 })));
    expect(baseDe(nuevo.movimientos, HOY)).toMatchObject({ meses: ['2026-06-01'], completos: false });
    expect(hallazgos(nuevo, HOY)[0]!.detalle).toContain('este mes');
    expect(hallazgos(datosPrueba(), HOY)).toEqual([]);
  });

  it('un mes con un solo día no cuenta, y avisa si faltan meses', () => {
    const d = varios(datosPrueba(), [...mes('2026-02'), ...mes('2026-03'), ...[1, 2, 3, 4, 5].map((n) => ({ fecha: '2026-04-30', monto: n * 1_000_00 })), ...mes('2026-05')]);
    const base = baseDe(d.movimientos, HOY)!;
    expect(base.meses).toEqual(['2026-02-01', '2026-03-01', '2026-05-01']);
    expect(describirBase(base)).toBe('Promedios de 3 meses con datos, de febrero a mayo de 2026. Entre ellos hay meses sin movimientos o incompletos.');
  });

  it('el 4x1000 no es la categoría principal ni Bre-B una tienda', () => {
    const cobros = Array.from({ length: 30 }, () => ({ fecha: '2026-05-15', monto: 60_000_00, categoriaId: 'cat-gmf', contraparte: '4x1000' }));
    expect(espacios(buscar(varios(tres, cobros), 'categoria')!.titulo)).toMatch(/^Vivienda/);
    const envios = [1, 2, 3].map(() => ({ fecha: '2026-05-15', monto: 900_000_00, categoriaId: 'cat-ocio', contraparte: 'Bre-B', medio: 'transferencia' as const }));
    expect(buscar(varios(tres, envios), 'comercio')!.titulo).toBe('Donde más compras es Éxito');
  });

  it('dice qué categoría pesa más, en qué tienda compras más y cuánto te queda', () => {
    expect(espacios(buscar(tres, 'categoria')!.titulo)).toBe('Vivienda es el 60 % de tus gastos');
    // Junta las sedes y no cuenta el arriendo como tienda.
    expect(buscar(tres, 'comercio')).toMatchObject({ titulo: 'Donde más compras es Éxito', detalle: '$300.000 al mes. En total, 6 compras por $900.000.' });
    expect(espacios(buscar(tres, 'ahorro')!.titulo)).toBe('Te queda el 34 % de lo que recibes');
    const sinPlata = varios(tres, ['03', '04', '05'].map((m) => ({ monto: 1_000_000_00, fecha: `2026-${m}-25`, categoriaId: 'cat-ocio' })));
    expect(buscar(sinPlata, 'ahorro')).toMatchObject({ tono: 'ojo', titulo: 'Gastas $330.000 al mes más de lo que recibes' });
    // Comprar con tarjeta no baja lo que te queda; pagarla, sí. En qué compraste se sigue contando.
    const conTarjeta = varios(tres, ['03', '04', '05'].map((m) => ({ monto: 300_000_00, fecha: `2026-${m}-15`, cuentaId: 'visa', categoriaId: 'cat-ropa' })));
    expect(buscar(conTarjeta, 'ahorro')).toEqual(buscar(tres, 'ahorro'));
    expect(buscar(conTarjeta, 'categoria')!.titulo).not.toBe(buscar(tres, 'categoria')!.titulo);
    const pagada = varios(conTarjeta, ['03', '04', '05'].map((m) => ({ tipo: 'transferencia' as const, monto: 200_000_00, fecha: `2026-${m}-25`, cuentaDestinoId: 'visa' })));
    expect(espacios(buscar(pagada, 'ahorro')!.titulo)).toBe('Te queda el 24 % de lo que recibes');
  });

  it('avisa lo que subió frente a lo normal y cuánto se ahorra al bajarlo', () => {
    expect(espacios(buscar(tres, 'sube')!.titulo)).toBe('Comidas subió 45 %');
    expect(buscar(tres, 'sube')!.detalle).toBe('$290.000 en mayo. Lo normal eran $200.000.');
    expect(buscar(tres, 'baja')).toBeUndefined();
    // Propone recortar lo que se decide, no el arriendo.
    expect(espacios(buscar(tres, 'meta')!.titulo)).toBe('Si bajas Mercado un 10 %, ahorras $360.000 al año');
    expect(buscar(tres, 'meta')!.accion!.texto).toBe('Poner presupuesto');
    expect(buscar({ ...tres, presupuestos: [presupuesto(300_000_00, 'cat-mercado')] }, 'meta')!.accion!.texto).toBe('Ver presupuesto');
  });

  it('las devoluciones se restan', () => {
    const { datos: d, movimiento } = registrar(tres, { monto: 600_000_00, fecha: '2026-05-10', categoriaId: 'cat-ropa', contraparte: 'Ropa Falsa' });
    const devuelto = registrar(d, { tipo: 'devolucion', monto: 600_000_00, fecha: '2026-05-11', categoriaId: null, vinculoId: movimiento.id }).datos;
    expect(espacios(buscar(devuelto, 'categoria')!.titulo)).toBe('Vivienda es el 60 % de tus gastos');
  });

  it('encuentra cobros mensuales que no están en recurrentes', () => {
    const cobro = (fecha: string, monto = 26_900_00) => ({ fecha, monto, categoriaId: 'cat-suscripciones', contraparte: 'NETFLIX.COM' });
    const d = varios(datosPrueba(), [cobro('2026-04-10'), cobro('2026-05-10'), cobro('2026-06-09', 27_900_00)]);
    const [h, ...mas] = cobrosMensuales(d, HOY);
    expect(mas).toEqual([]);
    expect(h).toMatchObject({ titulo: 'Netflix se cobra cada mes', accion: { ruta: expect.stringMatching(/^recurrentes\?desde=/) } });
    expect(h!.detalle).toContain('$27.900, unos $334.800 al año');
    expect(cobrosMensuales({ ...d, recurrentes: [recurrente({ contraparte: 'Netflix' })] }, HOY)).toEqual([]);
    // Montos distintos, varias veces al mes o que ya dejaron de cobrarse no lo son.
    expect(cobrosMensuales(varios(datosPrueba(), [cobro('2026-04-10'), cobro('2026-05-10', 90_000_00), cobro('2026-06-09')]), HOY)).toEqual([]);
    expect(cobrosMensuales(varios(d, [cobro('2026-05-20')]), HOY)).toEqual([]);
    expect(cobrosMensuales(d, '2026-08-20')).toEqual([]);
  });

  it('suma 4x1000 y comisiones, y las compras pequeñas', () => {
    const chicas = Array.from({ length: 10 }, (_, i) => ({ monto: 9_000_00, fecha: `2026-05-1${i}`, categoriaId: 'cat-restaurantes', contraparte: `Tinto ${i}` }));
    const d = varios(datosPrueba(), [...mes('2026-05'), ...chicas, { monto: 12_000_00, fecha: '2026-05-28', categoriaId: 'cat-comisiones', contraparte: 'Cuota de manejo' }, { monto: 4_800_00, fecha: '2026-05-31', categoriaId: 'cat-gmf', contraparte: '4x1000' }]);
    expect(buscar(d, 'banco')).toMatchObject({ titulo: 'Los bancos te cobran $16.800 al mes' });
    expect(buscar(d, 'banco')!.detalle).toContain('$201.600 al año');
    expect(buscar(d, 'banco')!.detalle).toContain('exenta');
    expect(buscar(d, 'pequenas')!.titulo).toBe('Las compras pequeñas suman $90.000 al mes');
    const exenta = { ...d, cuentas: d.cuentas.map((c) => (c.id === 'banco' ? { ...c, exentaGmf: true } : c)) };
    expect(buscar(exenta, 'banco')!.detalle).not.toContain('exenta');
  });

  it('pide clasificar primero si falta mucho', () => {
    const d = { ...tres, movimientos: tres.movimientos.map((m) => (m.categoriaId === 'cat-mercado' ? { ...m, categoriaId: 'cat-sin-clasificar' } : m)) };
    expect(espacios(hallazgos(d, HOY)[0]!.titulo)).toBe('Falta clasificar el 23 % de tus gastos');
  });
});
