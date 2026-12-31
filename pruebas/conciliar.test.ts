import { describe, expect, it } from 'vitest';
import { calcularSaldos } from '../src/dominio/calculos';
import { claseDe, clasificarGrupo, contraparteDe, cuentaDelExtracto, gruposSinClasificar, guardarExtracto, pasarAPropias, planear, planearVarios } from '../src/dominio/conciliar';
import { voltear, type Extracto, type FilaExtracto } from '../src/dominio/extractos';
import type { Datos, Movimiento } from '../src/dominio/tipos';
import { crearRespaldo, leerRespaldo } from '../src/datos/respaldo';
import type { Borrador } from '../src/dominio/operaciones';
import { aplicar, datosPrueba, registrar } from './ayudas';

const AHORA = '2026-03-20T15:00:00.000Z';
const f = (fecha: string, descripcion: string, monto: number): FilaExtracto => ({ fecha, hora: '00:00', descripcion, monto, duda: false });
function extracto(filas: FilaExtracto[], inicial: number | null, desde = '2026-02-01', hasta = '2026-02-28'): Extracto {
  const suma = filas.reduce((s, x) => s + x.monto, 0);
  return { banco: null, desde, hasta, inicial, final: inicial === null ? null : inicial + suma, filas, diferencia: inicial === null ? null : 0, sinAnio: false };
}
const saldos = (d: Datos) => Object.fromEntries(calcularSaldos(d.cuentas, d.movimientos));
function importar(d: Datos, e: Extracto, cuentaId = 'banco', sinPareja = new Set<Movimiento>()) {
  const plan = planear(e, d.cuentas.find((c) => c.id === cuentaId)!, d);
  return { plan, datos: aplicar(d, guardarExtracto(plan, sinPareja, d, AHORA)) };
}

const FEBRERO = [
  f('2026-02-03', 'PAGO DE NOMINA EMPRESA FALSA', 2_000_000_00), f('2026-02-05', 'COMPRA EN EXITO CENTRO 0012345', -150_000_50),
  f('2026-02-05', 'COBRO 4X1000', -600_00), f('2026-02-10', 'RETIRO CAJERO CENTRO', -300_000_00), f('2026-02-28', 'CUOTA DE MANEJO', -12_900_00),
];

describe('importar un extracto', () => {
  it('no cambia ningún saldo, ni crea ajustes', () => {
    const d = datosPrueba();
    const { datos } = importar(d, extracto(FEBRERO, 80_000_00));
    expect(saldos(datos)).toEqual(saldos(d));
    expect(datos.cuentas).toEqual(d.cuentas);
    expect(datos.movimientos.filter((m) => m.tipo === 'ajuste')).toEqual([]);
    const de = (texto: string) => datos.movimientos.find((m) => m.nota.includes(texto))!;
    expect(de('4X1000')).toMatchObject({ tipo: 'gasto', categoriaId: 'cat-gmf' });
    expect(de('CUOTA')).toMatchObject({ categoriaId: 'cat-comisiones' });
    expect(de('RETIRO')).toMatchObject({ tipo: 'transferencia', cuentaDestinoId: 'cta-efectivo' });
    expect(de('EXITO')).toMatchObject({ tipo: 'gasto', categoriaId: 'cat-sin-clasificar', contraparte: 'Exito Centro', monto: 150_000_50, medio: 'tarjeta' });
    expect(de('EXITO').etiquetas).toContain('Éxito');
    expect(de('NOMINA')).toMatchObject({ tipo: 'ingreso', categoriaId: 'cat-sin-clasificar-ingreso' });
    // La nota queda como la escribió el banco: ayuda a saber qué fue.
    expect(de('EXITO').nota).toBe('COMPRA EN EXITO CENTRO 0012345');
    // Sigue siendo una copia de seguridad válida.
    const copia = leerRespaldo(JSON.stringify(crearRespaldo(datos)));
    expect(copia.tipo === 'plano' && copia.respaldo.datos.extractos).toEqual(datos.extractos);
  });

  it('importarlo otra vez no duplica nada', () => {
    const una = importar(datosPrueba(), extracto(FEBRERO, 80_000_00)).datos;
    const otra = importar(una, extracto(FEBRERO, 80_000_00));
    expect(otra.plan).toMatchObject({ nuevas: [], parejas: [], soloEnApp: [] });
    expect(otra.datos.movimientos.map((m) => m.id).sort()).toEqual(una.movimientos.map((m) => m.id).sort());
    expect(saldos(otra.datos)).toEqual(saldos(una));
    expect(otra.datos.extractos).toHaveLength(1);
  });

  it('corrige los centavos solo si el día y los pesos coinciden, sin mover el saldo', () => {
    let d = registrar(datosPrueba(), { fecha: '2026-02-05', monto: 150_000_00, contraparte: 'Éxito' }).datos;
    d = registrar(d, { fecha: '2026-02-20', monto: 9_999_00, contraparte: 'Algo que el banco no tiene' }).datos;
    const { plan, datos } = importar(d, extracto(FEBRERO, 80_000_00));
    expect(plan.repetidas.map((r) => r.movimiento.contraparte)).toEqual(['Éxito']);
    expect(plan.soloEnApp.map((m) => m.contraparte)).toEqual(['Algo que el banco no tiene']);
    expect(datos.movimientos.filter((m) => m.contraparte === 'Éxito')).toMatchObject([{ monto: 150_000_50, categoriaId: 'cat-mercado', enSaldo: 150_000_00 }]);
    expect(saldos(datos)).toEqual(saldos(d));
    // Si después cambias el monto a mano, vuelve a contar completo. Lo que trajo el extracto sigue sin contar.
    const editar = (id: string, monto: number) => { const m = datos.movimientos.find((x) => x.id === id)!; return registrar(datos, { ...(m as unknown as Borrador), monto, categoriaId: 'cat-mercado' }, m).datos; };
    const exito = datos.movimientos.find((m) => m.contraparte === 'Éxito')!;
    expect(saldos(editar(exito.id, 160_000_00)).banco).toBe(saldos(d).banco! - 10_000_00);
    expect(saldos(editar(exito.id, 150_000_50))).toEqual(saldos(d));
    const cuota = importar(d, extracto([f('2026-02-09', 'COMPRA X', -7_000_00)], 0)).datos;
    const x = cuota.movimientos.find((m) => m.nota === 'COMPRA X')!;
    expect(saldos(registrar(cuota, { ...(x as unknown as Borrador), monto: 8_000_00, categoriaId: 'cat-mercado', gmf: 32_00 }, x).datos)).toEqual(saldos(d));
  });

  it('no toca nada de las fechas que no cubre ni cambia fechas', () => {
    let d = datosPrueba();
    // El banco los registró días después, o ya en el período del extracto.
    d = registrar(d, { fecha: '2026-02-04', monto: 150_000_00, contraparte: 'Un día antes' }).datos;
    d = registrar(d, { fecha: '2026-01-31', monto: 25_000_00, contraparte: 'Mes anterior' }).datos;
    d = registrar(d, { fecha: '2026-03-01', monto: 12_900_00, contraparte: 'Mes siguiente' }).datos;
    d = registrar(d, { tipo: 'ajuste', fecha: '2026-02-12', monto: 40_000_00, categoriaId: null }).datos;
    d = registrar(d, { fecha: '2026-03-10', monto: 600_00, categoriaId: 'cat-gmf', contraparte: '4x1000' }).datos;
    const { plan, datos } = importar(d, extracto([...FEBRERO, f('2026-02-02', 'COMPRA EN TIENDA FALSA', -25_000_30)], 80_000_00));
    // Los reconoce para no repetirlos, pero quedan idénticos.
    expect(plan.repetidas.map((r) => r.movimiento.contraparte).sort()).toEqual(['Mes anterior', 'Mes siguiente', 'Un día antes']);
    for (const m of d.movimientos) expect(datos.movimientos).toContainEqual(m);
    expect(datos.movimientos).toHaveLength(d.movimientos.length + 3);
    expect(saldos(datos)).toEqual(saldos(d));
  });

  it('no baja un gasto por debajo de lo que ya te devolvieron', () => {
    const { datos: con, movimiento } = registrar(datosPrueba(), { fecha: '2026-02-05', monto: 150_001_00 });
    const d = registrar(con, { tipo: 'devolucion', monto: 150_001_00, fecha: '2026-02-06', categoriaId: null, vinculoId: movimiento.id }).datos;
    const { datos } = importar(d, extracto(FEBRERO, 0));
    expect(datos.movimientos.find((m) => m.id === movimiento.id)).toEqual(movimiento);
    expect(() => leerRespaldo(JSON.stringify(crearRespaldo(datos)))).not.toThrow();
  });

  it('dos compras iguales al final de un mes y al empezar el otro son distintas', () => {
    let { datos } = importar(datosPrueba(), extracto([f('2026-01-31', 'COMPRA CAFE UNO', -8_000_00)], 100_000_00, '2026-01-01', '2026-01-31'));
    const febrero = importar(datos, extracto([f('2026-02-01', 'COMPRA CAFE UNO', -8_000_00)], 92_000_00));
    expect(febrero.plan.nuevas).toHaveLength(1);
    // Tampoco se cruzan si la primera la habías escrito tú.
    datos = registrar(datosPrueba(), { fecha: '2026-01-31', monto: 8_000_00 }).datos;
    datos = importar(datos, extracto([f('2026-01-31', 'COMPRA CAFE UNO', -8_000_00)], 100_000_00, '2026-01-01', '2026-01-31')).datos;
    expect(importar(datos, extracto([f('2026-02-01', 'COMPRA CAFE UNO', -8_000_00)], 92_000_00)).plan.nuevas).toHaveLength(1);
  });

  it('del 4x1000 del banco solo agrega lo que la app no había calculado', () => {
    const cobros = (d: Datos) => d.movimientos.filter((m) => m.categoriaId === 'cat-gmf').map((m) => m.monto).sort((a, b) => a - b);
    let d = registrar(datosPrueba(), { fecha: '2026-02-05', monto: 100_000_00, gmf: 400_00 }).datos;
    const uno = importar(d, extracto(FEBRERO, 0));
    expect(cobros(uno.datos)).toEqual([200_00, 400_00]);
    expect(saldos(uno.datos)).toEqual(saldos(d));
    expect(importar(uno.datos, extracto(FEBRERO, 0)).plan.nuevas).toEqual([]);
    // Un solo cobro al final del mes por varios movimientos.
    d = registrar(d, { fecha: '2026-02-08', monto: 200_000_00, gmf: 800_00 }).datos;
    const junto = extracto([f('2026-02-28', 'COBRO 4X1000', -1_200_30)], 0);
    const dos = importar(d, junto);
    expect(dos.plan).toMatchObject({ nuevas: [], repetidas: [{ fila: { monto: -1_200_30 } }] });
    expect(cobros(dos.datos)).toEqual([400_00, 800_00]);
    expect(importar(dos.datos, junto).plan.nuevas).toEqual([]);
  });

  it('une los dos lados de una transferencia entre tus cuentas', () => {
    const d = datosPrueba();
    const uno = importar(d, extracto([f('2026-02-06', 'TRANSFERENCIA A NEQUI', -50_000_00)], 80_000_00)).datos;
    const nequi = extracto([f('2026-02-07', 'Recarga desde otro banco', 50_000_00), f('2026-02-08', 'Pago en Tienda Falsa', -10_000_00)], 5_000_00);
    const { plan, datos } = importar(uno, nequi, 'nequi');
    expect(plan.parejas).toHaveLength(1);
    expect(datos.movimientos.filter((m) => m.tipo === 'transferencia')).toMatchObject([{ cuentaId: 'banco', cuentaDestinoId: 'nequi', monto: 50_000_00, categoriaId: null }]);
    expect(saldos(datos)).toEqual(saldos(d));
    expect(importar(datos, nequi, 'nequi').plan).toMatchObject({ nuevas: [], parejas: [] });
    // Si dices que no era tuya, quedan como dos movimientos.
    const no = importar(uno, nequi, 'nequi', new Set([plan.parejas[0]!.otro])).datos;
    expect(no.movimientos.filter((m) => m.tipo === 'transferencia')).toHaveLength(0);
    expect(saldos(no)).toEqual(saldos(d));
  });

  it('un extracto sin saldos también se puede importar', () => {
    const d = datosPrueba();
    const { datos } = importar(d, extracto(FEBRERO, null));
    expect(saldos(datos)).toEqual(saldos(d));
  });

  it('avisa si el banco no cobró 4x1000', () => {
    const sin = FEBRERO.filter((x) => !x.descripcion.includes('4X1000'));
    expect(importar(datosPrueba(), extracto(sin, 0)).plan.sinGmf).toBe(true);
    expect(importar(datosPrueba(), extracto(FEBRERO, 0)).plan.sinGmf).toBe(false);
  });

  it('propone la cuenta del mismo banco solo si es una', () => {
    const d = datosPrueba();
    const e = { ...extracto(FEBRERO, 0), banco: 'nequi' as const };
    d.cuentas.find((c) => c.id === 'nequi')!.nombre = 'Nequi';
    expect(cuentaDelExtracto(e, d.cuentas)?.id).toBe('nequi');
    d.cuentas.find((c) => c.id === 'banco')!.nombre = 'Nequi de otra persona';
    expect(cuentaDelExtracto(e, d.cuentas)).toBeNull();
  });
});

describe('leer cada renglón', () => {
  it('distingue cobros del banco, retiros, compras y transferencias', () => {
    const clase = (descripcion: string, monto = -1_000_00) => claseDe({ descripcion, monto });
    for (const t of ['COBRO 4X1000', '4 x 1.000', 'IMPTO GOBIERNO 4X1000', 'GRAVAMEN MOVIMIENTOS FINANCIEROS', 'GMF']) expect(clase(t), t).toBe('gmf');
    for (const t of ['CUOTA MANEJO TARJETA DEBITO', 'COMISION TRANSFERENCIA', 'COBRO IVA PAGOS AUTOMATICOS']) expect(clase(t), t).toBe('comision');
    for (const t of ['RETIRO CAJERO', 'Retiro en punto físico']) expect(clase(t), t).toBe('retiro');
    expect(clase('ABONO INTERESES AHORROS', 12_00)).toBe('interes');
    expect(clase('REVERSO CUOTA DE MANEJO', 12_00)).toBe('otro');
    expect(clase('COMPRA EN TIENDA')).toBe('compra');
    expect(clase('TRANSFERENCIA A LA LLAVE')).toBe('traslado');
  });

  it('saca el comercio o la persona', () => {
    const casos: Record<string, string> = {
      'COMPRA EN SUPERMERCADO FICTICIO': 'Supermercado Ficticio', 'COMPRA INTL SERVICIO FALSO': 'Servicio Falso', 'PAGO PSE EMPRESA INVENTADA': 'Empresa Inventada',
      'Pago en Tienda Falsa': 'Tienda Falsa', 'Envío a Persona Prueba': 'Persona Prueba', 'Recibí de Persona Prueba': 'Persona Prueba', 'PAGO QR CAFE PRUEBA 00998877': 'Cafe Prueba',
      'TRANSFERENCIA CTA SUC VIRTUAL': 'Transferencia Cta Suc Virtual', 'PAGO DE NOMINA EMPRESA FALSA': 'Nomina Empresa Falsa',
      'ENVIO POR BRE-B ENLACE DE APLICATIVO': 'Bre-B', 'PAGO CON BRE-B ENLACE DE APLICATIVO': 'Bre-B', 'PAGO LLAVE TIENDAFALSA': 'Tiendafalsa', 'PAGO QR H B C': 'H B C',
      'ABONO DOMI. 900123456 EMPRESA FALSA': 'Empresa Falsa',
    };
    expect(Object.fromEntries(Object.keys(casos).map((t) => [t, contraparteDe(t)]))).toEqual(casos);
  });
});

describe('varios extractos a la vez', () => {
  const enero = extracto([f('2026-01-10', 'COMPRA EN TIENDA FALSA', -10_000_00), f('2026-01-31', 'ABONO INTERESES', 5_00)], 100_000_00, '2025-12-31', '2026-01-31');
  // Como en los extractos reales, empieza el último día del anterior.
  const febrero = extracto([f('2026-02-04', 'TRANSFERENCIA CTA SUC VIRTUAL', -40_000_00)], 90_005_00, '2026-01-31', '2026-02-28');
  const nequi = extracto([f('2026-02-04', 'RECIBISTE DE BANCO', 40_000_00)], 0);
  const lista = (separadas: number[] = []) => [{ extracto: nequi, cuentaId: 'nequi', separadas }, { extracto: febrero, cuentaId: 'banco', separadas: [] }, { extracto: enero, cuentaId: 'banco', separadas: [] }];

  it('se ordenan solos, cada uno cuenta con el anterior y el saldo de hoy no cambia', () => {
    const d = datosPrueba();
    const { planes, cambios } = planearVarios(lista(), d);
    // Los intereses del 31 de enero son del primer extracto: no "faltan" en el segundo.
    expect(planes[1]!.soloEnApp).toEqual([]);
    expect(planes.map((p) => [p!.nuevas.length, p!.parejas.length])).toEqual([[0, 1], [1, 0], [2, 0]]);
    const listo = aplicar(d, cambios);
    expect(saldos(listo)).toEqual(saldos(d));
    expect(listo.movimientos.filter((m) => m.tipo === 'transferencia')).toHaveLength(1);
  });

  it('lo que separas se importa como dos movimientos', () => {
    const d = datosPrueba();
    const listo = aplicar(d, planearVarios(lista([0]), d).cambios);
    expect(listo.movimientos.filter((m) => m.tipo === 'transferencia')).toHaveLength(0);
    expect(listo.movimientos.filter((m) => m.monto === 40_000_00).map((m) => m.tipo).sort()).toEqual(['gasto', 'ingreso']);
    expect(saldos(listo)).toEqual(saldos(d));
  });

  it('sin cuenta elegida no se planea nada', () => {
    expect(planearVarios([{ extracto: enero, cuentaId: null, separadas: [] }], datosPrueba())).toEqual({ planes: [null], cambios: [] });
  });

  it('corregir si un renglón entró o salió recalcula la diferencia', () => {
    const malo = { ...enero, filas: enero.filas.map((x, i) => (i === 0 ? { ...x, monto: 10_000_00 } : x)), diferencia: -20_000_00 };
    expect(voltear(malo, 0)).toMatchObject({ diferencia: 0, filas: enero.filas });
  });
});

describe('clasificar por comercio', () => {
  const varios = [
    f('2026-02-01', 'COMPRA EN EXITO CENTRO', -10_000_00), f('2026-02-09', 'COMPRA EN EXITO NORTE', -20_000_00), f('2026-02-02', 'COMPRA LUGAR RARO', -5_000_00),
    f('2026-02-04', 'PAGO DE NOMINA EMPRESA FALSA', 900_000_00), f('2026-02-06', 'TRANSFERENCIA A MI OTRA CUENTA', -70_000_00),
  ];
  it('junta las sedes, sugiere la categoría y clasifica todo de una vez', () => {
    const { datos } = importar(datosPrueba(), extracto(varios, 500_000_00));
    const grupos = gruposSinClasificar(datos);
    expect(grupos.map((g) => [g.nombre, g.movimientos.length, g.sugerida?.id ?? null])).toEqual([
      ['Nomina Empresa Falsa', 1, 'cat-salario'], ['Mi Otra Cuenta', 1, null], ['Éxito', 2, 'cat-mercado'], ['Lugar Raro', 1, null],
    ]);
    const listo = aplicar(datos, clasificarGrupo(grupos[2]!, grupos[2]!.sugerida!));
    expect(gruposSinClasificar(listo).map((g) => g.nombre)).not.toContain('Éxito');
    // El siguiente extracto ya sugiere lo que elegiste para ese comercio.
    const raro = aplicar(listo, clasificarGrupo(grupos[3]!, listo.categorias.find((c) => c.id === 'cat-ocio')!));
    const marzo = importar(raro, extracto([f('2026-03-02', 'COMPRA LUGAR RARO', -5_000_00)], 0, '2026-03-01', '2026-03-10')).datos;
    expect(gruposSinClasificar(marzo).find((g) => g.nombre === 'Lugar Raro')!.sugerida!.id).toBe('cat-ocio');
  });

  it('marcarlo como entre mis cuentas no cambia lo que hay hoy en ninguna', () => {
    const { datos } = importar(datosPrueba(), extracto(varios, 500_000_00));
    const g = gruposSinClasificar(datos)[1]!;
    const listo = aplicar(datos, pasarAPropias(g.movimientos, datos.cuentas.find((c) => c.id === 'nequi')!, AHORA));
    expect(saldos(listo)).toEqual(saldos(datos));
    expect(listo.movimientos.find((m) => m.id === g.movimientos[0]!.id)).toMatchObject({ tipo: 'transferencia', cuentaId: 'banco', cuentaDestinoId: 'nequi' });
  });
});
