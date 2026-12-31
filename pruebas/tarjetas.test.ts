import { describe, expect, it } from 'vitest';
import { calcularSaldos, resumir } from '../src/dominio/calculos';
import { agrupar, compararMes } from '../src/dominio/estadisticas';
import { mesDe } from '../src/dominio/fechas';
import { deMisCuentas, deTarjetas, disponibleEnTarjeta, esPagoDeTarjeta, flujo, PAGO_TARJETA } from '../src/dominio/tarjetas';
import type { Datos } from '../src/dominio/tipos';
import { crearRespaldo, leerRespaldo } from '../src/datos/respaldo';
import { describir } from '../src/ui/fila';
import { filtrar, SIN_FILTROS, SIN_TARJETAS, SOLO_TARJETAS } from '../src/ui/filtros';
import { cuenta, datosPrueba, registrar } from './ayudas';

const MARZO = mesDe('2026-03-01');
const poner = (d: Datos, ...bs: Array<Parameters<typeof registrar>[1]>): Datos => bs.reduce((x, b) => registrar(x, b).datos, d);
const gastado = (d: Datos) => resumir(deMisCuentas(d), MARZO).gastos;
const comprado = (d: Datos) => resumir(deTarjetas(d), MARZO).gastos;
const propias = (d: Datos) => d.cuentas.filter((c) => c.tipo !== 'tarjeta');
const enCuentas = (d: Datos) => { const s = calcularSaldos(d.cuentas, d.movimientos); return propias(d).reduce((t, c) => t + s.get(c.id)!, 0); };
const compra = { monto: 80_000_00, cuentaId: 'visa', fecha: '2026-03-05' };
const pago = { tipo: 'transferencia', monto: 80_000_00, cuentaDestinoId: 'visa', gmf: 320_00, fecha: '2026-03-10' } as const;

describe('tarjeta de crédito en su propio apartado', () => {
  it('comprar no baja tus cuentas: cuenta en tus gastos al pagar, y una sola vez', () => {
    const conCompra = poner(datosPrueba(), compra);
    expect([gastado(conCompra), comprado(conCompra), enCuentas(conCompra)]).toEqual([0, 80_000_00, 1_000_000_00]);
    const pagada = poner(conCompra, pago);
    // El pago y su 4x1000: justo lo que salió de la cuenta.
    expect([gastado(pagada), comprado(pagada), enCuentas(pagada)]).toEqual([80_320_00, 80_000_00, 1_000_000_00 - 80_320_00]);
  });

  it('el balance del mes es lo que cambió el dinero de tus cuentas', () => {
    const d = poner(datosPrueba(), compra, pago, { tipo: 'ingreso', monto: 500_000_00, categoriaId: 'cat-salario' }, { monto: 12_345_67 },
      { tipo: 'transferencia', monto: 30_000_00, cuentaDestinoId: 'nequi' }, { monto: 9_000_00, cuentaId: 'nequi' });
    expect(resumir(deMisCuentas(d), MARZO).balance).toBe(enCuentas(d) - 1_000_000_00);
  });

  it('pagar una deuda que venía de antes también es gasto, y un pago de otro mes no', () => {
    expect(gastado(poner(datosPrueba(), { ...pago, gmf: 0 }))).toBe(80_000_00);
    expect(gastado(poner(datosPrueba(), { ...pago, fecha: '2026-02-28' }))).toBe(0);
  });

  it('pasar deuda entre tarjetas y sacar un avance no son un pago', () => {
    const base = { ...datosPrueba() };
    base.cuentas = [...base.cuentas, cuenta('master', 'tarjeta')];
    const d = poner(base, { tipo: 'transferencia', monto: 9_000_00, cuentaId: 'visa', cuentaDestinoId: 'master' }, { tipo: 'transferencia', monto: 5_000_00, cuentaId: 'visa', cuentaDestinoId: 'banco' });
    expect(gastado(d)).toBe(0);
    expect(d.movimientos.some((m) => esPagoDeTarjeta(m, d.cuentas))).toBe(false);
  });

  it('una devolución a la tarjeta baja la compra; si te pagan en tu cuenta, baja lo que gastaste', () => {
    const r = registrar(datosPrueba(), compra);
    const aTarjeta = poner(r.datos, { tipo: 'devolucion', monto: 30_000_00, vinculoId: r.movimiento.id, cuentaId: 'visa', fecha: '2026-03-06' });
    expect([gastado(aTarjeta), comprado(aTarjeta)]).toEqual([0, 50_000_00]);
    // Pagas 80 mil de la tarjeta y un amigo te pasa 30 mil: de tu bolsillo salieron 50 mil.
    const aCuenta = poner(r.datos, { ...pago, gmf: 0 }, { tipo: 'devolucion', monto: 30_000_00, vinculoId: r.movimiento.id, motivoDevolucion: 'compartido', cuentaId: 'nequi', fecha: '2026-03-12' });
    expect([gastado(aCuenta), comprado(aCuenta), enCuentas(aCuenta)]).toEqual([50_000_00, 50_000_00, 950_000_00]);
  });

  it('sin tarjetas nada cambia, y archivar una no borra lo que pagaste', () => {
    const sin = { ...datosPrueba(), cuentas: datosPrueba().cuentas.filter((c) => c.tipo !== 'tarjeta') };
    const d = poner(sin, { monto: 5_000_00 });
    expect(deMisCuentas(d)).toBe(d.movimientos);
    const pagada = poner(datosPrueba(), compra, pago);
    expect(gastado({ ...pagada, cuentas: pagada.cuentas.map((c) => ({ ...c, archivada: c.tipo === 'tarjeta' })) })).toBe(80_320_00);
  });

  it('en las estadísticas el pago va aparte y dice de cuál tarjeta es', () => {
    const d = poner(datosPrueba(), compra, pago, { monto: 40_000_00, contraparte: 'Pago de visa' });
    const mes = compararMes('2026-03-01', '2026-03-31');
    expect(agrupar(deMisCuentas(d), 'gasto', 'categoria', mes).map((g) => [g.clave, g.total])).toEqual([[PAGO_TARJETA, 80_000_00], ['cat-mercado', 40_000_00], ['cat-gmf', 320_00]]);
    // Un comercio que se llame igual no se mezcla con el pago.
    expect(agrupar(deMisCuentas(d), 'gasto', 'comercio', mes).filter((g) => g.nombre === 'Pago de visa').map((g) => g.total)).toEqual([80_000_00, 40_000_00]);
    expect(agrupar(deTarjetas(d), 'gasto', 'categoria', mes).map((g) => [g.clave, g.total])).toEqual([['cat-mercado', 80_000_00]]);
    const movimiento = d.movimientos.find((m) => m.tipo === 'transferencia')!;
    expect(describir(movimiento, d)).toMatchObject({ titulo: 'Pago de visa', categoria: 'Pago de tarjeta' });
  });

  it('lo que entra y sale de un grupo de cuentas no cuenta lo que se mueve adentro ni los ajustes', () => {
    const d = poner(datosPrueba(), compra, pago, { tipo: 'transferencia', monto: 30_000_00, cuentaDestinoId: 'nequi' }, { tipo: 'ingreso', monto: 500_000_00, categoriaId: 'cat-salario' });
    const de = (...ids: string[]) => flujo(d.cuentas.filter((c) => ids.includes(c.id)), d.movimientos, MARZO);
    expect(flujo(propias(d), d.movimientos, MARZO)).toEqual({ entra: 500_000_00, sale: 80_320_00 });
    expect(de('banco')).toEqual({ entra: 500_000_00, sale: 110_320_00 });
    expect(de('nequi')).toEqual({ entra: 30_000_00, sale: 0 });
    expect(de('visa')).toEqual({ entra: 80_000_00, sale: 80_000_00 });
  });

  it('se filtra por mis cuentas o por tarjetas', () => {
    const d = poner(datosPrueba(), compra, pago, { monto: 40_000_00 });
    const ver = (cuentaId: string) => filtrar(d, { ...SIN_FILTROS, cuentaId }).map((m) => m.monto).sort((a, b) => a - b);
    expect(ver(SIN_TARJETAS)).toEqual([320_00, 40_000_00, 80_000_00]);
    expect(ver(SOLO_TARJETAS)).toEqual([80_000_00, 80_000_00]);
  });
});

describe('cupo', () => {
  it('es lo que queda después de la deuda, y sin cupo no se muestra', () => {
    expect(disponibleEnTarjeta({ cupo: 1_000_000_00 }, -250_000_50)).toBe(749_999_50);
    expect(disponibleEnTarjeta({ cupo: 100_00 }, -150_00)).toBe(-50_00);
    expect(disponibleEnTarjeta({ cupo: 100_00 }, 20_00)).toBe(120_00);
    expect([disponibleEnTarjeta({}, -5), disponibleEnTarjeta({ cupo: null }, -5)]).toEqual([null, null]);
  });

  it('va en la copia de seguridad, y las copias anteriores sin cupo siguen sirviendo', () => {
    const con = (cupo: unknown) => { const d = datosPrueba(); return { ...d, cuentas: d.cuentas.map((c) => (c.id === 'visa' ? { ...c, cupo } : c)) } as Datos; };
    const leer = (d: Datos) => { const c = leerRespaldo(JSON.stringify(crearRespaldo(d))); return c.tipo === 'plano' ? c.respaldo.datos.cuentas.find((x) => x.id === 'visa')!.cupo : 'cifrado'; };
    expect([leer(con(3_000_000_00)), leer(con(null)), leer(con(undefined))]).toEqual([3_000_000_00, null, undefined]);
    for (const malo of [0, -5, 1.5, 'mucho']) expect(() => leer(con(malo))).toThrow();
  });
});
