import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarContrapartes, calcularSaldos, dineroEnCuentas, palabrasComercio, plegarCargos, resumir, saldosPrestamos, sugerir, sugerirCategoria } from '../src/dominio/calculos';
import { mesDe, sumarDias, hoy } from '../src/dominio/fechas';
import { conGmf, gmfAutomatico, topeExento, usoExento } from '../src/dominio/gmf';
import type { Cuenta, Datos } from '../src/dominio/tipos';
import {
  ajustarSaldo, eliminarCategoria, eliminarMovimiento, guardarMovimiento, invertir, masUsadas, mover, porNombre, usoCategoria, validarBorrador, type Borrador,
} from '../src/dominio/operaciones';
import { aplicar, borrador, cuenta, datosPrueba, registrar } from './ayudas';

const MARZO = mesDe('2026-03-01');
const saldo = (d: ReturnType<typeof datosPrueba>, id: string) => calcularSaldos(d.cuentas, d.movimientos).get(id);

describe('saldos', () => {
  it('gastos restan, ingresos suman y todo parte del saldo inicial', () => {
    let { datos } = registrar(datosPrueba(), { monto: 50_000_00 });
    datos = registrar(datos, { tipo: 'ingreso', monto: 300_000_00, categoriaId: 'cat-salario' }).datos;
    expect(saldo(datos, 'banco')).toBe(1_250_000_00);
    expect(resumir(datos.movimientos, MARZO)).toEqual({ ingresos: 300_000_00, gastos: 50_000_00, balance: 250_000_00 });
  });
  it('el ajuste lleva al saldo real sin contar como gasto ni ingreso', () => {
    const datos = datosPrueba();
    const banco = datos.cuentas.find((c) => c.id === 'banco')!;
    const cambio = ajustarSaldo(banco, 1_000_000_00, 940_000_00, { fecha: '2026-03-02', hora: '08:00' })!;
    const nuevos = aplicar(datos, [cambio]);
    expect(saldo(nuevos, 'banco')).toBe(940_000_00);
    expect(resumir(nuevos.movimientos, MARZO).gastos).toBe(0);
    expect(ajustarSaldo(banco, 5, 5, { fecha: '2026-03-02', hora: '08:00' })).toBeNull();
  });
  it('el dinero en cuentas suma los ajustes, separa las tarjetas y omite las archivadas', () => {
    const datos = datosPrueba();
    const total = (d: typeof datos) => dineroEnCuentas(d.cuentas, calcularSaldos(d.cuentas, d.movimientos));
    expect(total(datos)).toEqual({ disponible: 1_000_000_00, tarjetas: -200_000_00, tieneTarjetas: true });
    const nequi = datos.cuentas.find((c) => c.id === 'nequi')!;
    const ajustado = aplicar(datos, [ajustarSaldo(nequi, 0, 75_000_00, { fecha: '2026-03-02', hora: '08:00' })!]);
    expect(total(ajustado).disponible).toBe(1_075_000_00);
    expect(resumir(ajustado.movimientos, MARZO).balance).toBe(0);
    const archivada = { ...ajustado, cuentas: ajustado.cuentas.map((c) => (c.id === 'nequi' || c.id === 'visa' ? { ...c, archivada: true } : c)) };
    expect(total(archivada)).toEqual({ disponible: 1_000_000_00, tarjetas: 0, tieneTarjetas: false });
  });
});

describe('transferencias propias', () => {
  it('un retiro y el pago de la tarjeta mueven el saldo de las dos cuentas', () => {
    let { datos } = registrar(datosPrueba(), { tipo: 'transferencia', monto: 100_000_00, cuentaDestinoId: 'cta-efectivo' });
    datos = registrar(datos, { tipo: 'transferencia', monto: 200_000_00, cuentaDestinoId: 'visa' }).datos;
    expect(saldo(datos, 'banco')).toBe(700_000_00);
    expect(saldo(datos, 'cta-efectivo')).toBe(100_000_00);
    expect(saldo(datos, 'visa')).toBe(0);
    expect(resumir(datos.movimientos, MARZO)).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
  });
  it('exige dos cuentas distintas', () => {
    const datos = datosPrueba();
    expect(validarBorrador(borrador({ tipo: 'transferencia', cuentaDestinoId: 'banco' }), datos).destino).toBeTruthy();
    expect(validarBorrador(borrador({ tipo: 'transferencia' }), datos).destino).toBeTruthy();
  });
});

describe('cuotas', () => {
  it('la compra cuenta completa en su fecha y las cuotas son informativas', () => {
    const { datos, movimiento } = registrar(datosPrueba(), { monto: 1_200_000_00, cuentaId: 'visa', cuotas: 12 });
    expect(movimiento.cuotas).toBe(12);
    expect(resumir(datos.movimientos, MARZO).gastos).toBe(1_200_000_00);
    expect(resumir(datos.movimientos, mesDe('2026-04-01')).gastos).toBe(0);
    expect(saldo(datos, 'visa')).toBe(-1_400_000_00);
  });
  it('solo se guardan en tarjetas de crédito', () => {
    expect(registrar(datosPrueba(), { cuotas: 6 }).movimiento.cuotas).toBeNull();
    expect(validarBorrador(borrador({ cuentaId: 'visa', cuotas: 0 }), datosPrueba()).cuotas).toBeTruthy();
  });
});

describe('devoluciones y gastos compartidos', () => {
  it('reducen el gasto original en su mes y suman a la cuenta', () => {
    const uno = registrar(datosPrueba(), { monto: 80_000_00 });
    const { datos } = registrar(uno.datos, {
      tipo: 'devolucion', monto: 30_000_00, vinculoId: uno.movimiento.id, fecha: '2026-04-02', cuentaId: 'nequi', motivoDevolucion: 'compartido',
    });
    expect(resumir(datos.movimientos, MARZO).gastos).toBe(50_000_00);
    expect(resumir(datos.movimientos, mesDe('2026-04-01'))).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
    expect(saldo(datos, 'nequi')).toBe(30_000_00);
  });
  it('no pueden superar el gasto, ni sumadas', () => {
    const uno = registrar(datosPrueba(), { monto: 80_000_00 });
    const dos = registrar(uno.datos, { tipo: 'devolucion', monto: 50_000_00, vinculoId: uno.movimiento.id });
    const otra = borrador({ tipo: 'devolucion', monto: 30_001_00, vinculoId: uno.movimiento.id });
    expect(validarBorrador(otra, dos.datos).monto).toContain('$30.000');
    // Al editar la propia devolución su monto vuelve a estar disponible.
    expect(validarBorrador({ ...otra, monto: 80_000_00 }, dos.datos, dos.movimiento)).toEqual({});
  });
  it('protegen el gasto original al editarlo y se eliminan con él', () => {
    const uno = registrar(datosPrueba(), { monto: 80_000_00 });
    const { datos } = registrar(uno.datos, { tipo: 'devolucion', monto: 50_000_00, vinculoId: uno.movimiento.id });
    expect(validarBorrador(borrador({ monto: 40_000_00 }), datos, uno.movimiento).monto).toBeTruthy();
    expect(validarBorrador(borrador({ tipo: 'ingreso', categoriaId: 'cat-ventas' }), datos, uno.movimiento).tipo).toBeTruthy();
    const sinNada = aplicar(datos, eliminarMovimiento(uno.movimiento, datos.movimientos));
    expect(sinNada.movimientos).toHaveLength(0);
  });
});

describe('préstamos', () => {
  it('mueven saldo pero no son gasto ni ingreso', () => {
    let { datos } = registrar(datosPrueba(), { tipo: 'prestamo', clasePrestamo: 'preste', monto: 100_000_00, contraparte: 'Persona Uno' });
    datos = registrar(datos, { tipo: 'prestamo', clasePrestamo: 'me_pagaron', monto: 40_000_00, contraparte: 'persona  uno' }).datos;
    datos = registrar(datos, { tipo: 'prestamo', clasePrestamo: 'me_prestaron', monto: 70_000_00, contraparte: 'Persona Dos' }).datos;
    expect(saldo(datos, 'banco')).toBe(1_010_000_00);
    expect(resumir(datos.movimientos, MARZO)).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
    expect(saldosPrestamos(datos.movimientos)).toEqual([
      { persona: 'Persona Dos', saldo: -70_000_00 }, { persona: 'Persona Uno', saldo: 60_000_00 },
    ]);
  });
});

describe('comisiones y 4x1000', () => {
  it('se guardan como gastos vinculados y siguen al movimiento', () => {
    const uno = registrar(datosPrueba(), {
      tipo: 'transferencia', monto: 500_000_00, cuentaDestinoId: 'nequi', comision: 7_000_00, gmf: 2_000_00,
    });
    expect(resumir(uno.datos.movimientos, MARZO).gastos).toBe(9_000_00);
    expect(saldo(uno.datos, 'banco')).toBe(491_000_00);
    expect(uno.datos.movimientos.find((m) => m.cargo === 'gmf')!.categoriaId).toBe('cat-gmf');

    // Editar: sin comisión y con otra fecha.
    const dos = registrar(uno.datos, {
      tipo: 'transferencia', monto: 500_000_00, cuentaDestinoId: 'nequi', gmf: 2_000_00, fecha: '2026-03-12',
    }, uno.movimiento);
    expect(dos.datos.movimientos).toHaveLength(2);
    expect(dos.datos.movimientos.find((m) => m.cargo)!.fecha).toBe('2026-03-12');

    const tres = aplicar(dos.datos, eliminarMovimiento(dos.movimiento, dos.datos.movimientos));
    expect(tres.movimientos).toHaveLength(0);
  });
});

/** Una fecha futura no se puede guardar: estas pruebas ocurren cuando la norma ya rige. */
const enEnero = () => vi.useFakeTimers({ now: new Date('2027-01-10T15:00:00Z'), toFake: ['Date'] });
afterEach(() => { vi.useRealTimers(); });

describe('4x1000 automático', () => {
  const datos = { ...datosPrueba() };
  datos.cuentas = [...datos.cuentas, { ...cuenta('exenta', 'banco'), exentaGmf: true }];
  const cobra = (b: Partial<Borrador>) => gmfAutomatico(borrador(b), datos);

  it('se cobra al centavo en lo que sale de bancos y billeteras', () => {
    expect(cobra({ monto: 45_900_00 })).toBe(183_60);
    expect(cobra({ monto: 41_565_60, cuentaId: 'nequi' })).toBe(166_26);
    expect(cobra({ tipo: 'transferencia', monto: 200_000_00, cuentaDestinoId: 'cta-efectivo' })).toBe(800_00);
    expect(cobra({ tipo: 'transferencia', monto: 200_000_00, cuentaId: 'nequi', cuentaDestinoId: 'banco' })).toBe(800_00);
    expect(cobra({ tipo: 'prestamo', clasePrestamo: 'preste', monto: 100_000_00 })).toBe(400_00);
  });

  it('no se cobra en lo que entra, en efectivo, en tarjeta de crédito ni en una cuenta exenta', () => {
    for (const b of [
      { tipo: 'ingreso' }, { tipo: 'devolucion' }, { tipo: 'ajuste' }, { tipo: 'prestamo', clasePrestamo: 'me_pagaron' }, { tipo: 'prestamo', clasePrestamo: 'me_prestaron' },
      { cuentaId: 'cta-efectivo' }, { cuentaId: 'visa' }, { cuentaId: 'exenta' }, { tipo: 'transferencia', cuentaId: 'exenta', cuentaDestinoId: 'banco' }, { cuentaId: 'no-existe' },
    ] as Array<Partial<Borrador>>) expect(cobra(b), JSON.stringify(b)).toBe(0);
  });

  it('desde 2027 no se cobra entre cuentas propias, pero sí en retiros, en el pago de la tarjeta y a otras personas', () => {
    enEnero();
    const pasar = (cuentaId: string, cuentaDestinoId: string | null, fecha = '2027-01-01') => cobra({ tipo: 'transferencia', monto: 200_000_00, cuentaId, cuentaDestinoId, fecha });
    expect([pasar('banco', 'nequi'), pasar('nequi', 'banco'), pasar('banco', 'exenta')]).toEqual([0, 0, 0]);
    expect(pasar('banco', 'nequi', '2026-12-31')).toBe(800_00);
    expect([pasar('banco', 'cta-efectivo'), pasar('banco', 'visa'), pasar('banco', null)]).toEqual([800_00, 800_00, 800_00]);
    expect(cobra({ monto: 200_000_00, fecha: '2027-01-01', cuentaDestinoId: 'nequi' })).toBe(800_00);
    // Guardada, no deja un cobro aparte y los saldos quedan exactos.
    const d = registrar(datos, conGmf(borrador({ tipo: 'transferencia', monto: 200_000_00, cuentaDestinoId: 'nequi', fecha: '2027-01-01' }), datos)).datos;
    expect(d.movimientos).toHaveLength(1);
    expect(calcularSaldos(d.cuentas, d.movimientos).get('banco')).toBe(1_000_000_00 - 200_000_00);
  });

  it('queda ligado a su movimiento, suma al gasto y se ve dentro de su fila', () => {
    const b = borrador({ monto: 45_900_00 });
    const uno = registrar(datos, conGmf(b, datos));
    expect(uno.datos.movimientos.map((m) => [m.contraparte, m.monto])).toEqual([['Tienda Ficticia', 45_900_00], ['4x1000', 183_60]]);
    expect(calcularSaldos(uno.datos.cuentas, uno.datos.movimientos).get('banco')).toBe(1_000_000_00 - 45_900_00 - 183_60);
    expect(plegarCargos(uno.datos.movimientos).map((m) => m.id)).toEqual([uno.movimiento.id]);
    // Si se filtra por la categoría 4x1000, se ve suelto.
    const suelto = uno.datos.movimientos.filter((m) => m.categoriaId === 'cat-gmf');
    expect(plegarCargos(suelto)).toHaveLength(1);
  });
});

describe('tope de la cuenta exenta de 4x1000', () => {
  const base = datosPrueba();
  const exenta = (id: string, extra: object = {}) => ({ ...cuenta(id, 'billetera'), exentaGmf: true, ...extra });
  const conCuentas = (...cuentas: Cuenta[]): Datos => ({ ...base, cuentas: [...base.cuentas, ...cuentas] });
  const de = (cuentaId: string, monto: number, fecha = '2026-03-10') => borrador({ cuentaId, monto, fecha });
  const TOPE = 18_330_900_00;

  it('350 UVT para la cuenta marcada y 65 para un depósito de bajo monto, según el año', () => {
    expect(topeExento({}, '2026-12-31')).toBe(TOPE);
    expect(topeExento({ bajoMonto: true }, '2026-12-31')).toBe(3_404_310_00);
    expect(topeExento({}, '2027-01-01')).toBe(19_485_550_00);
    expect(topeExento({ bajoMonto: true }, '2027-01-01')).toBe(3_618_745_00);
    // Sin la UVT de ese año se usa la más cercana.
    expect(topeExento({}, '2031-01-01')).toBe(19_485_550_00);
    expect(topeExento({}, '2024-01-01')).toBe(TOPE);
  });

  it('se cobra solo sobre lo que pasa del tope, y el mes siguiente empieza de cero', () => {
    const datos = conCuentas(exenta('marcada'));
    expect(gmfAutomatico(de('marcada', TOPE), datos)).toBe(0);
    expect(gmfAutomatico(de('marcada', 20_000_000_00), datos)).toBe(6_676_40);
    const casi = registrar(datos, conGmf(de('marcada', 18_000_000_00), datos)).datos;
    expect(casi.movimientos).toHaveLength(1);
    expect(gmfAutomatico(de('marcada', 330_900_00), casi)).toBe(0);
    expect(gmfAutomatico(de('marcada', 430_900_00), casi)).toBe(400_00);
    expect(gmfAutomatico(de('marcada', 430_900_00, '2026-04-01'), casi)).toBe(0);
    const pasado = registrar(casi, conGmf(de('marcada', 430_900_00), casi)).datos;
    // El cobro mismo no gasta el tope, y desde aquí se cobra todo.
    expect(usoExento(datos.cuentas.at(-1)!, '2026-03-31', pasado)).toBe(18_430_900_00);
    expect(gmfAutomatico(de('marcada', 50_000_00, '2026-03-02'), pasado)).toBe(200_00);
  });

  it('lo que entra o sale de otra cuenta no gasta el tope', () => {
    let datos = conCuentas(exenta('marcada'));
    for (const b of [{ tipo: 'ingreso', categoriaId: 'cat-salario', cuentaId: 'marcada' }, { tipo: 'transferencia', cuentaId: 'banco', cuentaDestinoId: 'marcada' }, { cuentaId: 'banco' }] as Array<Partial<Borrador>>) {
      datos = registrar(datos, borrador({ monto: 19_000_000_00, fecha: '2026-03-10', ...b })).datos;
    }
    expect(usoExento(datos.cuentas.at(-1)!, '2026-03-10', datos)).toBe(0);
    datos = registrar(datos, borrador({ tipo: 'transferencia', monto: 100_000_00, fecha: '2026-03-10', cuentaId: 'marcada', cuentaDestinoId: 'banco' })).datos;
    expect(usoExento(datos.cuentas.find((c) => c.id === 'marcada')!, '2026-03-10', datos)).toBe(100_000_00);
  });

  it('desde 2027, pasar dinero entre tus cuentas no gasta el tope', () => {
    enEnero();
    let datos = conCuentas(exenta('marcada'));
    const mover = (cuentaDestinoId: string) => { datos = registrar(datos, borrador({ tipo: 'transferencia', monto: 100_000_00, fecha: '2027-01-05', cuentaId: 'marcada', cuentaDestinoId })).datos; };
    mover('banco');
    expect(usoExento(datos.cuentas.at(-1)!, '2027-01-05', datos)).toBe(0);
    mover('cta-efectivo');
    expect(usoExento(datos.cuentas.at(-1)!, '2027-01-05', datos)).toBe(100_000_00);
  });

  it('dos cuentas marcadas comparten un solo tope; un depósito de bajo monto tiene el suyo', () => {
    const datos = conCuentas(exenta('una'), exenta('otra'), exenta('bajo', { bajoMonto: true }));
    const d = registrar(datos, de('una', TOPE)).datos;
    expect(gmfAutomatico(de('otra', 10_000_00), d)).toBe(40_00);
    expect(gmfAutomatico(de('bajo', 3_404_310_00), d)).toBe(0);
    expect(gmfAutomatico(de('bajo', 3_414_310_00), d)).toBe(40_00);
  });

  it('editar un movimiento viejo no le agrega un cobro por lo que vino después', () => {
    const datos = conCuentas(exenta('marcada'));
    const uno = registrar(datos, de('marcada', 10_000_000_00));
    const antes = { ...uno.movimiento, creado: '2026-03-01T00:00:00.000Z' };
    const d = registrar({ ...uno.datos, movimientos: [antes] }, de('marcada', 10_000_000_00)).datos;
    expect(gmfAutomatico(de('marcada', 10_000_000_00), d, antes)).toBe(0);
    expect(gmfAutomatico(de('marcada', 10_000_000_00), d, d.movimientos.find((m) => m.id !== antes.id)!)).toBe(6_676_40);
  });
});

describe('crear, editar, eliminar y deshacer', () => {
  it('deshacer deja los datos exactamente como estaban', () => {
    const inicio = registrar(datosPrueba(), { comision: 1_000_00 });
    const editar = registrar(inicio.datos, { monto: 10_00, comision: 0 }, inicio.movimiento);
    const orden = (d: typeof inicio.datos) => [...d.movimientos].sort((a, b) => a.id.localeCompare(b.id));
    expect(orden(aplicar(editar.datos, invertir(editar.cambios)))).toEqual(orden(inicio.datos));
    const borrar = eliminarMovimiento(inicio.movimiento, inicio.datos.movimientos);
    expect(orden(aplicar(aplicar(inicio.datos, borrar), invertir(borrar)))).toEqual(orden(inicio.datos));
  });
  it('rechaza montos vacíos, fechas futuras y categorías del otro tipo', () => {
    const datos = datosPrueba();
    expect(guardarMovimiento(borrador({ monto: 0 }), datos).ok).toBe(false);
    expect(guardarMovimiento(borrador({ monto: 10.5 }), datos).ok).toBe(false);
    expect(validarBorrador(borrador({ fecha: sumarDias(hoy(), 1) }), datos).fecha).toBeTruthy();
    expect(validarBorrador(borrador({ categoriaId: 'cat-salario' }), datos).categoria).toBeTruthy();
  });
});

describe('categorías', () => {
  it('recuerda la última usada con cada comercio, sin importar tildes', () => {
    let { datos } = registrar(datosPrueba(), { contraparte: 'Café Ficticio', categoriaId: 'cat-mercado' });
    datos = registrar(datos, { contraparte: 'cafe ficticio', categoriaId: 'cat-restaurantes', fecha: '2026-03-11' }).datos;
    const sugerir = (tipo: 'gasto' | 'ingreso', d = datos) => sugerirCategoria(d.movimientos, d.categorias, tipo, ' CAFÉ  ficticio')?.id;
    expect(sugerir('gasto')).toBe('cat-restaurantes');
    expect(sugerir('ingreso')).toBeUndefined();
    const archivada = { ...datos, categorias: datos.categorias.map((c) => (c.id === 'cat-restaurantes' ? { ...c, archivada: true } : c)) };
    expect(sugerir('gasto', archivada)).toBe('cat-mercado');
    expect(buscarContrapartes(datos.movimientos, 'fict')).toEqual(['cafe ficticio']);
  });
  it('reconoce la misma cadena escrita de otra forma, sin mezclar comercios', () => {
    expect(palabrasComercio('ÉXITO CALLE 80')).toEqual(['exito']);
    expect(palabrasComercio('MERCADOPAGO*LUZ FALSA SAS')).toEqual(['luz', 'falsa']);
    expect(palabrasComercio('D1')).toEqual(['d1']);
    let { datos } = registrar(datosPrueba(), { contraparte: 'ÉXITO CALLE 80', categoriaId: 'cat-mercado' });
    datos = registrar(datos, { contraparte: 'VIAJES*IDA', categoriaId: 'cat-transporte' }).datos;
    datos = registrar(datos, { contraparte: 'Tienda Azul', categoriaId: 'cat-hogar' }).datos;
    datos = registrar(datos, { contraparte: 'Farma Norte', categoriaId: 'cat-salud' }).datos;
    const con = (c: string) => sugerir(datos.movimientos, datos.categorias, 'gasto', c);
    expect(con('EXITO UNICENTRO')).toMatchObject({ categoria: { id: 'cat-mercado' }, con: 'ÉXITO CALLE 80' });
    expect(con('Viajes *Vuelta')?.categoria.id).toBe('cat-transporte');
    expect(con('Tienda Roja')).toBeNull();
    expect(con('Tienda')).toBeNull();
    // Una sola sede no basta para suponer que otra es igual.
    expect(con('Farma Sur')).toBeNull();
    datos = registrar(datos, { contraparte: 'Farma Centro', categoriaId: 'cat-salud' }).datos;
    expect(con('Farma Sur')?.categoria.id).toBe('cat-salud');
    datos = registrar(datos, { contraparte: 'Farma Oriente', categoriaId: 'cat-hogar' }).datos;
    expect(con('Farma Sur')).toBeNull();
  });
  it('al eliminar una en uso mueve sus movimientos', () => {
    const { datos } = registrar(datosPrueba(), {});
    const de = (id: string) => datos.categorias.find((c) => c.id === id)!;
    expect(usoCategoria('cat-mercado', datos).movimientos).toHaveLength(1);
    expect(() => eliminarCategoria(de('cat-mercado'), null, datos)).toThrow();
    expect(() => eliminarCategoria(de('cat-mercado'), de('cat-salario'), datos)).toThrow();
    const nuevos = aplicar(datos, eliminarCategoria(de('cat-mercado'), de('cat-hogar'), datos));
    expect(nuevos.movimientos[0]!.categoriaId).toBe('cat-hogar');
    expect(nuevos.categorias.some((c) => c.id === 'cat-mercado')).toBe(false);
  });
  it('si se elimina la de 4x1000, los próximos cargos usan la nueva', () => {
    const datos = datosPrueba();
    const de = (id: string) => datos.categorias.find((c) => c.id === id)!;
    const nuevos = aplicar(datos, eliminarCategoria(de('cat-gmf'), de('cat-comisiones'), datos));
    expect(nuevos.ajustes.categoriaGmfId).toBe('cat-comisiones');
  });
  it('las categorías van de la A a la Z, sin importar tildes ni mayúsculas, y los números al final', () => {
    const nombres = ['Zapatos', '4x1000', 'educación', 'Ñoquis', 'Éxito', 'Arriendo', 'Nómina', 'Otros gastos'];
    expect(nombres.map((nombre) => ({ nombre })).sort(porNombre).map((c) => c.nombre))
      .toEqual(['Arriendo', 'educación', 'Éxito', 'Nómina', 'Ñoquis', 'Otros gastos', 'Zapatos', '4x1000']);
  });
  it('la lista corta trae las que más usas, sin contar lo que la app anota sola ni lo viejo', () => {
    let datos = datosPrueba();
    const gastos = datos.categorias.filter((c) => c.tipo === 'gasto');
    const ids = (d: typeof datos, n = 3) => masUsadas(gastos, d, '2026-03-10', n).map((c) => c.id);
    // Sin historia, las primeras que trae la app.
    expect(ids(datos)).toEqual(['cat-restaurantes', 'cat-mercado', 'cat-transporte']);
    const gastar = (categoriaId: string, fecha: string) => { datos = registrar(datos, { categoriaId, fecha }).datos; };
    for (let i = 0; i < 3; i++) gastar('cat-gmf', '2026-03-01');
    for (let i = 0; i < 4; i++) gastar('cat-salud', '2025-10-01');
    gastar('cat-ropa', '2026-03-01');
    gastar('cat-hogar', '2026-03-02');
    gastar('cat-hogar', '2026-03-03');
    expect(ids(datos)).toEqual(['cat-hogar', 'cat-mercado', 'cat-ropa']);
    expect(ids(datos, 1)).toEqual(['cat-hogar']);
  });
  it('se ordenan', () => {
    const ingresos = datosPrueba().categorias.filter((c) => c.tipo === 'ingreso');
    const cambios = mover(ingresos, 'cat-ventas', -1);
    expect(cambios.map((c) => [c.despues.id, c.despues.orden])).toEqual([['cat-ventas', 0], ['cat-salario', 1]]);
    expect(mover(ingresos, 'cat-salario', -1)).toEqual([]);
  });
});
