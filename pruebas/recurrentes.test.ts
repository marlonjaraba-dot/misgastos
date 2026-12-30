import { describe, expect, it } from 'vitest';
import { cambiosImportacion, prepararImportacion } from '../src/dominio/importacion';
import { parecidos, pendientes, sonElMismo } from '../src/dominio/bandeja';
import { calcularSaldos, resumir } from '../src/dominio/calculos';
import { eliminarCategoria, eliminarMovimiento, invertir, usaCuenta, usoCategoria } from '../src/dominio/operaciones';
import {
  guardarRecurrente, omitir, pausar, porConfirmar, proximas, registrar as registrarUno, registrarVencidos, resumirRecurrentes, siguienteFecha,
  validarRecurrente, vincular, yaRegistrado,
} from '../src/dominio/recurrentes';
import type { Datos, Frecuencia, Recurrente } from '../src/dominio/tipos';
import { aplicar, cuenta, datosPrueba, presupuesto, recurrente, registrar } from './ayudas';

const con = (...recurrentes: Recurrente[]): Datos => ({ ...datosPrueba(), recurrentes });
/** Sin los cargos de 4x1000, que van pegados a cada uno. */
const propios = (datos: Datos) => datos.movimientos.filter((m) => !m.cargo);
const abrir = (datos: Datos, hoy: string): Datos => aplicar(datos, registrarVencidos(datos, hoy));
const serie = (inicio: string, frecuencia: Frecuencia, dia: number, n: number) => {
  const lista = [inicio];
  while (lista.length <= n) lista.push(siguienteFecha(lista[lista.length - 1]!, frecuencia, dia));
  return lista.slice(1);
};

describe('fechas de los recurrentes', () => {
  it('el día 31 cae el último día de los meses cortos y vuelve al 31', () => {
    expect(serie('2026-01-31', 'mensual', 31, 4)).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(serie('2028-01-30', 'mensual', 30, 2)).toEqual(['2028-02-29', '2028-03-30']);
    expect(serie('2028-02-29', 'anual', 29, 4)).toEqual(['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  });
  it('la quincena cae el 15 y el 30, o en las fechas que uses', () => {
    expect(serie('2026-01-15', 'quincenal', 15, 4)).toEqual(['2026-01-30', '2026-02-15', '2026-02-28', '2026-03-15']);
    expect(serie('2026-01-30', 'quincenal', 30, 3)).toEqual(['2026-02-15', '2026-02-28', '2026-03-15']);
    expect(serie('2026-01-31', 'quincenal', 31, 3)).toEqual(['2026-02-15', '2026-02-28', '2026-03-15']);
    expect(serie('2026-01-20', 'quincenal', 20, 3)).toEqual(['2026-02-05', '2026-02-20', '2026-03-05']);
    expect(serie('2026-12-30', 'quincenal', 30, 1)).toEqual(['2027-01-15']);
  });
  it('las demás frecuencias', () => {
    expect(serie('2026-12-28', 'semanal', 28, 2)).toEqual(['2027-01-04', '2027-01-11']);
    expect(serie('2026-12-28', 'catorcenal', 28, 1)).toEqual(['2027-01-11']);
    expect(['bimestral', 'trimestral', 'semestral', 'anual'].map((f) => siguienteFecha('2026-11-30', f as Frecuencia, 30)))
      .toEqual(['2027-01-30', '2027-02-28', '2027-05-30', '2027-11-30']);
  });
});

describe('registro sin duplicados', () => {
  it('abrir la app muchas veces lo registra una sola vez', () => {
    let datos = con(recurrente());
    for (const dia of ['2026-03-04', '2026-03-05', '2026-03-05', '2026-03-06', '2026-03-31']) datos = abrir(datos, dia);
    expect(propios(datos)).toHaveLength(1);
    expect(propios(datos)[0]).toMatchObject({ fecha: '2026-03-05', monto: 1_100_000_00, fijo: true, recurrenteId: 'r1', contraparte: 'Arriendo Ficticio' });
    expect(datos.recurrentes[0]!.proxima).toBe('2026-04-05');
    expect(calcularSaldos(datos.cuentas, datos.movimientos).get('banco')).toBe(-104_400_00);
  });

  it('si no abriste en meses registra cada fecha, una vez', () => {
    let datos = abrir(con(recurrente()), '2026-06-20');
    expect(propios(datos).map((m) => m.fecha)).toEqual(['2026-03-05', '2026-04-05', '2026-05-05', '2026-06-05']);
    datos = abrir(datos, '2026-06-20');
    expect(propios(datos)).toHaveLength(4);
    expect(datos.movimientos).toHaveLength(8);
  });

  it('dos ventanas que registran a la vez dejan un solo movimiento', () => {
    const datos = con(recurrente());
    const [una, otra] = [registrarVencidos(datos, '2026-03-05'), registrarVencidos(datos, '2026-03-05')];
    const listo = aplicar(aplicar(datos, una), otra);
    expect(propios(listo)).toHaveLength(1);
    // El 4x1000 tampoco se repite.
    expect(listo.movimientos).toHaveLength(2);
  });

  it('si eliminas el movimiento no vuelve a aparecer', () => {
    let datos = abrir(con(recurrente()), '2026-03-05');
    datos = aplicar(datos, eliminarMovimiento(propios(datos)[0]!, datos.movimientos));
    expect(abrir(datos, '2026-03-20').movimientos).toHaveLength(0);
  });

  it('pausado, sin fecha cumplida o con la cuenta archivada no se registra', () => {
    expect(abrir(con(recurrente({ pausado: true })), '2026-05-01').movimientos).toHaveLength(0);
    expect(abrir(con(recurrente()), '2026-03-04').movimientos).toHaveLength(0);
    const datos = con(recurrente({ cuentaId: 'vieja' }));
    datos.cuentas.push({ ...cuenta('vieja', 'banco'), archivada: true });
    expect(abrir(datos, '2026-03-05').movimientos).toHaveLength(0);
    expect(porConfirmar(datos, '2026-03-05')).toHaveLength(1);
  });

  it('al reanudar no registra lo que pasó en pausa', () => {
    expect(pausar(recurrente({ pausado: true }), false, '2026-06-20')).toMatchObject({ pausado: false, proxima: '2026-07-05' });
    expect(pausar(recurrente(), true, '2026-06-20')).toMatchObject({ pausado: true, proxima: '2026-03-05' });
  });
});

describe('confirmar cuando la app pregunta', () => {
  const manual = recurrente({ automatico: false });
  it('no registra sola: pregunta, y al registrar u omitir pasa a la siguiente fecha', () => {
    const datos = abrir(con(manual), '2026-03-06');
    expect(datos.movimientos).toHaveLength(0);
    expect(porConfirmar(datos, '2026-03-04')).toHaveLength(0);
    expect(porConfirmar(datos, '2026-03-06')).toEqual([{ recurrente: manual, parecido: null }]);
    const cambios = registrarUno(manual, datos);
    const listo = aplicar(datos, cambios);
    expect(propios(listo)).toHaveLength(1);
    expect(porConfirmar(listo, '2026-03-06')).toHaveLength(0);
    expect(aplicar(listo, invertir(cambios))).toMatchObject({ movimientos: [], recurrentes: [manual] });
    expect(aplicar(datos, omitir(manual))).toMatchObject({ movimientos: [], recurrentes: [{ proxima: '2026-04-05' }] });
  });

  it('si ya registraste uno parecido, pregunta en vez de duplicarlo', () => {
    const r = recurrente();
    const { datos, movimiento } = registrar(con(r), { monto: 1_100_000_00, fecha: '2026-03-03', contraparte: 'Pago PSE', categoriaId: 'cat-vivienda', gmf: 4_400_00 });
    expect(abrir(datos, '2026-03-05').movimientos.filter((m) => !m.cargo)).toHaveLength(1);
    expect(porConfirmar(datos, '2026-03-05')[0]!.parecido?.id).toBe(movimiento.id);
    const listo = aplicar(datos, vincular(r, movimiento, datos.movimientos));
    expect(listo.movimientos.every((m) => m.fijo)).toBe(true);
    expect(listo.recurrentes[0]!.proxima).toBe('2026-04-05');
    expect(resumir(listo.movimientos, { desde: '2026-03-01', hasta: '2026-03-31' }).gastos).toBe(1_104_400_00);
  });

  it('reconoce el mismo comercio con otro monto, pero no uno lejano ni de otro tipo', () => {
    const r = recurrente({ contraparte: 'Energía Ficticia', monto: 90_000_00 });
    const probar = (b: object) => yaRegistrado(r, registrar(con(r), b).datos.movimientos);
    expect(probar({ monto: 87_300_00, fecha: '2026-03-08', contraparte: 'energia ficticia' })).not.toBeNull();
    expect(probar({ monto: 87_300_00, fecha: '2026-03-08', contraparte: 'Otra' })).toBeNull();
    expect(probar({ monto: 90_000_00, fecha: '2026-03-15' })).toBeNull();
    expect(probar({ tipo: 'ingreso', categoriaId: 'cat-ventas', monto: 90_000_00, fecha: '2026-03-05' })).toBeNull();
  });

  it('el aviso del banco no duplica lo que ya se registró, y corrige el monto', () => {
    const datos = abrir(con(recurrente({ contraparte: 'ENERGIA FICT', monto: 90_000_00 })), '2026-03-05');
    const linea = JSON.stringify({ v: '1', tipo: 'sms', id: 's1', fecha: '2026-03-07T09:00:00-05:00', texto: 'Banco Ficticio: Pagaste $87.300 a ENERGIA FICT desde tu cuenta *0000' });
    const importado = aplicar(datos, cambiosImportacion(prepararImportacion(linea, datos, new Date('2026-03-07T20:00:00-05:00'))));
    const d = pendientes(importado)[0]!;
    const [p] = parecidos(d, importado);
    expect(p?.tipo).toBe('movimiento');
    const listo = aplicar(importado, sonElMismo(d, p!, importado).cambios);
    expect(propios(listo)).toHaveLength(1);
    expect(listo.movimientos.find((m) => m.cargo)).toMatchObject({ monto: 349_20, fecha: '2026-03-07' });
    expect(propios(listo)[0]).toMatchObject({ monto: 87_300_00, fecha: '2026-03-07', fijo: true, recurrenteId: 'r1' });
    expect(pendientes(listo)).toHaveLength(0);
  });
});

describe('guardar, validar y resumir', () => {
  it('al crearlo con la fecha de hoy lo registra de una vez y se puede deshacer', () => {
    const datos = datosPrueba();
    const cambios = guardarRecurrente(recurrente({ contraparte: '  Arriendo   Ficticio ' }), null, datos, '2026-03-05');
    const listo = aplicar(datos, cambios);
    expect(listo).toMatchObject({ movimientos: [{ fecha: '2026-03-05', contraparte: 'Arriendo Ficticio' }, { cargo: 'gmf', monto: 4_400_00 }], recurrentes: [{ proxima: '2026-04-05' }] });
    expect(aplicar(listo, invertir(cambios))).toMatchObject({ movimientos: [], recurrentes: [] });
  });
  it('un ingreso recurrente no puede quedar como gasto fijo', () => {
    const [c] = guardarRecurrente(recurrente({ tipo: 'ingreso', categoriaId: 'cat-salario', proxima: '2026-03-30' }), null, datosPrueba(), '2026-03-05');
    expect(c!.despues).toMatchObject({ tipo: 'ingreso', fijo: false });
  });
  it('valida los datos y no acepta fechas muy viejas', () => {
    const datos = datosPrueba();
    expect(validarRecurrente(recurrente(), null, datos, '2026-03-05')).toEqual({});
    expect(Object.keys(validarRecurrente(recurrente({ monto: 0, categoriaId: 'cat-salario', cuentaId: 'x', contraparte: ' ', proxima: '2025-03-05' }), null, datos, '2026-03-05')))
      .toEqual(['monto', 'categoria', 'cuenta', 'contraparte', 'proxima']);
    const vencido = recurrente({ proxima: '2025-03-05' });
    expect(validarRecurrente(vencido, vencido, datos, '2026-03-05')).toEqual({});
  });
  it('suma lo que falta en el mes y el promedio mensual', () => {
    const lista = [
      recurrente({ proxima: '2026-03-28' }), recurrente({ id: 'r2', monto: 50_000_00, frecuencia: 'semanal', proxima: '2026-03-16' }),
      recurrente({ id: 'r3', tipo: 'ingreso', categoriaId: 'cat-salario', monto: 1_500_000_00, frecuencia: 'quincenal', dia: 15, proxima: '2026-03-15' }),
      recurrente({ id: 'r4', monto: 1_200_000_00, frecuencia: 'anual', proxima: '2026-09-01' }), recurrente({ id: 'r5', pausado: true }),
    ];
    expect(resumirRecurrentes(lista, '2026-03-14')).toEqual({ porPagar: 1_250_000_00, porRecibir: 3_000_000_00, alMes: 1_100_000_00 + 216_667_00 + 100_000_00 });
    expect(proximas(lista, '2026-03-24').map((o) => o.fecha)).toEqual(['2026-03-15', '2026-03-16', '2026-03-23']);
  });
  it('al eliminar una categoría, el recurrente pasa a la otra y su presupuesto se va', () => {
    const datos = { ...con(recurrente()), presupuestos: [presupuesto(100_000_00, 'cat-vivienda'), presupuesto(900_000_00)] };
    const [vivienda, hogar] = ['cat-vivienda', 'cat-hogar'].map((id) => datos.categorias.find((c) => c.id === id)!);
    expect(usoCategoria('cat-vivienda', datos).recurrentes).toHaveLength(1);
    expect(() => eliminarCategoria(vivienda!, null, datos)).toThrow();
    const cambios = eliminarCategoria(vivienda!, hogar!, datos);
    const listo = aplicar(datos, cambios);
    expect(listo.recurrentes[0]!.categoriaId).toBe('cat-hogar');
    expect(listo.presupuestos.map((p) => p.id)).toEqual(['general']);
    expect(aplicar(listo, invertir(cambios)).presupuestos).toHaveLength(2);
    expect(usaCuenta('banco', datos)).toBe(true);
    expect(usaCuenta('nequi', datos)).toBe(false);
  });
});
