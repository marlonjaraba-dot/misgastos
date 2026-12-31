import { describe, expect, it } from 'vitest';
import { mesDesde, sumarMeses } from '../src/dominio/fechas';
import { avisoAlCruzar, estadoDe, estados, gastoFijo, gastoVariable, promedioVariable, resumirPresupuesto } from '../src/dominio/presupuesto';
import { agrupar, compararMes, primerMes, resumirMeses } from '../src/dominio/estadisticas';
import { resumir } from '../src/dominio/calculos';
import type { Datos } from '../src/dominio/tipos';
import { datosPrueba, presupuesto, registrar } from './ayudas';

const MARZO = { desde: '2026-03-01', hasta: '2026-03-31' };
const cargar = (datos: Datos, ...lista: object[]) => lista.reduce<Datos>((d, b) => registrar(d, b).datos, datos);
const espacio = (t: string | null) => t?.replace(/\u00a0/g, ' ') ?? null;

describe('presupuesto en una sola barra', () => {
  const con = (...lista: ReturnType<typeof presupuesto>[]) => ({ ...datosPrueba(), presupuestos: lista });
  const gasto = (categoriaId: string, monto: number) => ({ categoriaId, monto, fecha: '2026-03-05' });
  const resumen = (d: Datos) => resumirPresupuesto(estados(d, '2026-03-10'));

  it('suma las categorías y cuenta las que ya se completaron', () => {
    const inicio = con(presupuesto(100_000_00, 'cat-ropa'), presupuesto(300_000_00, 'cat-mercado'), presupuesto(100_000_00, 'cat-hogar'));
    expect(resumen(inicio)).toMatchObject({ general: null, ejecutados: 0, pasados: 0, gastado: 0, monto: 500_000_00, porcentaje: 0 });
    expect(resumen(inicio).items.map((e) => e.presupuesto.categoriaId)).toEqual(['cat-hogar', 'cat-mercado', 'cat-ropa']);
    const luego = cargar(inicio, gasto('cat-ropa', 100_000_00), gasto('cat-hogar', 120_000_00), gasto('cat-mercado', 299_999_99), gasto('cat-salud', 50_000_00));
    // Justo el monto ya es completo; un centavo menos, no. Lo que no tiene presupuesto no suma.
    expect(resumen(luego)).toMatchObject({ ejecutados: 2, pasados: 1, gastado: 519_999_99, queda: -19_999_99, porcentaje: 103 });
  });
  it('con presupuesto general, la barra es la del general', () => {
    const d = cargar(con(presupuesto(1_000_000_00, null), presupuesto(100_000_00, 'cat-ropa')), gasto('cat-ropa', 100_000_00), gasto('cat-salud', 150_000_00));
    expect(resumen(d)).toMatchObject({ general: { gastado: 250_000_00 }, ejecutados: 1, pasados: 0, gastado: 250_000_00, monto: 1_000_000_00, queda: 750_000_00, porcentaje: 25 });
    expect(resumirPresupuesto([])).toMatchObject({ general: null, items: [], porcentaje: 0, ejecutados: 0 });
  });
});

describe('mes del presupuesto', () => {
  it('empieza el día elegido y no deja días por fuera', () => {
    expect(mesDesde('2026-03-10', 1)).toEqual(MARZO);
    expect(mesDesde('2026-03-24', 25)).toEqual({ desde: '2026-02-25', hasta: '2026-03-24' });
    expect(mesDesde('2026-03-25', 25)).toEqual({ desde: '2026-03-25', hasta: '2026-04-24' });
    expect(mesDesde('2026-12-31', 15)).toEqual({ desde: '2026-12-15', hasta: '2027-01-14' });
  });
  it('en los meses cortos empieza el último día, y cada día cae en un solo mes', () => {
    expect(mesDesde('2026-02-28', 31)).toEqual({ desde: '2026-02-28', hasta: '2026-03-30' });
    expect(mesDesde('2026-02-27', 30)).toEqual({ desde: '2026-01-30', hasta: '2026-02-27' });
    for (const dia of [1, 15, 29, 30, 31]) {
      let { desde, hasta } = mesDesde('2027-11-20', dia);
      for (let i = 0; i < 18; i++) {
        const siguiente = mesDesde(new Date(Date.parse(hasta) + 86_400_000).toISOString().slice(0, 10), dia);
        expect(Date.parse(siguiente.desde) - Date.parse(hasta)).toBe(86_400_000);
        expect(mesDesde(siguiente.hasta, dia)).toEqual(siguiente);
        ({ desde, hasta } = siguiente);
      }
      expect(desde < hasta).toBe(true);
    }
  });
  it('sumar meses no se queda en el 28', () => {
    expect(sumarMeses('2026-02-28', 1, 31)).toBe('2026-03-31');
    expect(sumarMeses('2026-01-15', -2)).toBe('2025-11-15');
  });
});

describe('presupuesto', () => {
  const base = () => cargar(
    { ...datosPrueba(), presupuestos: [presupuesto(1_000_000_00), presupuesto(100_000_00, 'cat-restaurantes', 'semanal')] },
    { monto: 300_000_00, fecha: '2026-03-02' },
    { monto: 1_100_000_00, fecha: '2026-03-05', categoriaId: 'cat-vivienda', fijo: true, gmf: 4_400_00 },
    { tipo: 'ingreso', categoriaId: 'cat-salario', monto: 3_000_000_00, fecha: '2026-03-01' },
    { tipo: 'transferencia', monto: 200_000_00, cuentaDestinoId: 'visa', fecha: '2026-03-06' },
  );

  it('los fijos suman al total, pero no descuentan', () => {
    const datos = base();
    expect(resumir(datos.movimientos, MARZO).gastos).toBe(1_404_400_00);
    expect(gastoVariable(datos.movimientos, MARZO)).toBe(300_000_00);
    expect(gastoFijo(datos.movimientos, MARZO)).toBe(1_104_400_00);
    expect(gastoVariable(datos.movimientos, MARZO, 'cat-vivienda')).toBe(0);
  });

  it('dice cuánto queda, por día y hasta cuándo', () => {
    expect(estadoDe(presupuesto(1_000_000_00), base(), '2026-03-22')).toMatchObject({
      gastado: 300_000_00, queda: 700_000_00, porcentaje: 30, nivel: 0, dias: 10, porDia: 70_000_00, rango: MARZO,
    });
  });

  it('las devoluciones lo reducen y el día de inicio cambia el período', () => {
    const datos = base();
    const compra = datos.movimientos.find((m) => m.monto === 300_000_00)!;
    const { datos: con } = registrar(datos, { tipo: 'devolucion', monto: 100_000_00, vinculoId: compra.id, fecha: '2026-04-02' });
    expect(estadoDe(presupuesto(1_000_000_00), con, '2026-03-22').gastado).toBe(200_000_00);
    const desde15 = { ...con, ajustes: { ...con.ajustes, diaInicioMes: 15 } };
    expect(estadoDe(presupuesto(1_000_000_00), desde15, '2026-03-22')).toMatchObject({ gastado: 0, rango: { desde: '2026-03-15', hasta: '2026-04-14' } });
  });

  it('avisa una sola vez al pasar del 50, el 80 y el 100 %', () => {
    let datos = base();
    const gastar = (monto: number, mas: object = {}) => {
      const antes = datos;
      datos = registrar(datos, { monto, fecha: '2026-03-10', ...mas }).datos;
      return espacio(avisoAlCruzar(antes, datos, '2026-03-10'));
    };
    expect(gastar(199_999_00)).toBeNull();
    expect(gastar(1_00)).toBe('Ya usaste el 50 % del presupuesto del mes.');
    expect(gastar(100_000_00)).toBeNull();
    expect(gastar(900_000_00, { fijo: true })).toBeNull();
    expect(gastar(210_000_00)).toBe('Ya usaste el 81 % del presupuesto del mes.');
    expect(gastar(189_999_00)).toBeNull();
    expect(estadoDe(presupuesto(1_000_000_00), datos, '2026-03-10')).toMatchObject({ porcentaje: 99, nivel: 80 });
    expect(gastar(1_00)).toBe('Completaste el presupuesto del mes.');
    expect(gastar(20_000_00)).toBeNull();
    expect(estadoDe(presupuesto(1_000_000_00), datos, '2026-03-10').queda).toBe(-20_000_00);
  });

  it('si cruza dos a la vez avisa el más grave, y editar el presupuesto no avisa', () => {
    const antes = base();
    const despues = registrar(antes, { monto: 220_000_00, categoriaId: 'cat-restaurantes', fecha: '2026-03-10' }).datos;
    expect(avisoAlCruzar(antes, despues, '2026-03-10')).toBe('Te pasaste por $120.000 del presupuesto de Comidas.');
    expect(estados(despues, '2026-03-10').map((e) => [e.presupuesto.id, e.nivel])).toEqual([['general', 50], ['cat-restaurantes', 100]]);
    // La semana siguiente la categoría empieza de cero.
    expect(estados(despues, '2026-03-16').map((e) => e.gastado)).toEqual([520_000_00, 0]);
    expect(avisoAlCruzar(antes, { ...antes, presupuestos: [presupuesto(1_000_00)] }, '2026-03-10')).toBeNull();
  });

  it('propone el promedio de los períodos completos', () => {
    const datos = cargar(datosPrueba(),
      { monto: 50_000_00, fecha: '2025-12-20' }, { monto: 300_000_00, fecha: '2026-01-10' }, { monto: 500_000_00, fecha: '2026-02-10' },
      { monto: 900_000_00, fecha: '2026-02-11', fijo: true }, { monto: 999_000_00, fecha: '2026-03-01' });
    // Diciembre empezó a medias, así que no cuenta.
    expect(promedioVariable(datos, 'mensual', null, '2026-03-10')).toEqual({ monto: 400_000_00, periodos: 2 });
    expect(promedioVariable(datosPrueba(), 'mensual', null, '2026-03-10')).toBeNull();
  });
});

describe('estadísticas', () => {
  const datos = () => cargar(datosPrueba(),
    { monto: 100_000_00, fecha: '2026-02-05', contraparte: 'Tienda Uno' }, { monto: 70_000_00, fecha: '2026-02-20', contraparte: 'Tienda Uno' },
    { monto: 80_000_00, fecha: '2026-03-05', contraparte: 'TIENDA  UNO' }, { monto: 20_000_00, fecha: '2026-03-06', contraparte: 'tienda uno' },
    { monto: 150_000_00, fecha: '2026-03-07', contraparte: 'Café Dos', categoriaId: 'cat-restaurantes' }, { monto: 5_000_00, fecha: '2026-03-08', contraparte: '' },
    { tipo: 'ingreso', categoriaId: 'cat-ventas', monto: 400_000_00, fecha: '2026-03-09', contraparte: 'Cliente' },
    { tipo: 'transferencia', monto: 90_000_00, cuentaDestinoId: 'visa', fecha: '2026-03-06' });

  it('compara el mes en curso con los mismos días del anterior', () => {
    expect(compararMes('2026-03-01', '2026-03-10')).toEqual({ actual: MARZO, anterior: { desde: '2026-02-01', hasta: '2026-02-10' }, parcial: true });
    expect(compararMes('2026-03-01', '2026-03-31')).toMatchObject({ anterior: { hasta: '2026-02-28' }, parcial: false });
    expect(compararMes('2026-03-01', '2026-03-30').anterior.hasta).toBe('2026-02-28');
    expect(compararMes('2026-01-01', '2026-03-10')).toMatchObject({ anterior: { desde: '2025-12-01', hasta: '2025-12-31' }, parcial: false });
  });

  it('por categoría y por comercio, de mayor a menor y con el mes anterior', () => {
    const c = compararMes('2026-03-01', '2026-03-10');
    const m = datos().movimientos;
    expect(agrupar(m, 'gasto', 'categoria', c).map((g) => [g.clave, g.total, g.anterior, g.cantidad]))
      .toEqual([['cat-restaurantes', 150_000_00, 0, 1], ['cat-mercado', 105_000_00, 100_000_00, 3]]);
    expect(agrupar(m, 'gasto', 'comercio', c).map((g) => [g.nombre, g.total, g.anterior]))
      .toEqual([['Café Dos', 150_000_00, 0], ['tienda uno', 100_000_00, 100_000_00], ['', 5_000_00, 0]]);
    expect(agrupar(m, 'ingreso', 'comercio', c).map((g) => g.total)).toEqual([400_000_00]);
    const total = agrupar(m, 'gasto', 'categoria', c).reduce((t, g) => t + g.total, 0);
    expect(total).toBe(resumir(m, MARZO).gastos);
  });

  it('una devolución baja su categoría en el mes de la compra', () => {
    const base = datos();
    const cafe = base.movimientos.find((m) => m.contraparte === 'Café Dos')!;
    const con = registrar(base, { tipo: 'devolucion', monto: 150_000_00, vinculoId: cafe.id, fecha: '2026-04-01' }).datos;
    expect(agrupar(con.movimientos, 'gasto', 'categoria', compararMes('2026-03-01', '2026-05-01')).map((g) => g.clave)).toEqual(['cat-mercado']);
  });

  it('mes a mes, también al cambiar de año', () => {
    const m = datos().movimientos;
    expect(resumirMeses(m, '2026-03-10', 4).map((x) => [x.mes, x.gastos, x.ingresos]))
      .toEqual([['2025-12-01', 0, 0], ['2026-01-01', 0, 0], ['2026-02-01', 170_000_00, 0], ['2026-03-01', 255_000_00, 400_000_00]]);
    expect(primerMes(m, '2026-03-10')).toBe('2026-02-01');
    expect(primerMes([], '2026-03-10')).toBe('2026-03-01');
  });
});
