import { describe, expect, it } from 'vitest';
import { buscarContrapartes, calcularSaldos, dineroEnCuentas, palabrasComercio, resumir, saldosPrestamos, sugerir, sugerirCategoria } from '../src/dominio/calculos';
import { mesDe, sumarDias, hoy } from '../src/dominio/fechas';
import {
  ajustarSaldo, eliminarCategoria, eliminarMovimiento, guardarMovimiento, invertir, mover, usoCategoria, validarBorrador,
} from '../src/dominio/operaciones';
import { aplicar, borrador, datosPrueba, registrar } from './ayudas';

const MARZO = mesDe('2026-03-01');
const saldo = (d: ReturnType<typeof datosPrueba>, id: string) => calcularSaldos(d.cuentas, d.movimientos).get(id);

describe('saldos', () => {
  it('gastos restan, ingresos suman y todo parte del saldo inicial', () => {
    let { datos } = registrar(datosPrueba(), { monto: 50_000 });
    datos = registrar(datos, { tipo: 'ingreso', monto: 300_000, categoriaId: 'cat-salario' }).datos;
    expect(saldo(datos, 'banco')).toBe(1_250_000);
    expect(resumir(datos.movimientos, MARZO)).toEqual({ ingresos: 300_000, gastos: 50_000, balance: 250_000 });
  });
  it('el ajuste lleva al saldo real sin contar como gasto ni ingreso', () => {
    const datos = datosPrueba();
    const banco = datos.cuentas.find((c) => c.id === 'banco')!;
    const cambio = ajustarSaldo(banco, 1_000_000, 940_000, { fecha: '2026-03-02', hora: '08:00' })!;
    const nuevos = aplicar(datos, [cambio]);
    expect(saldo(nuevos, 'banco')).toBe(940_000);
    expect(resumir(nuevos.movimientos, MARZO).gastos).toBe(0);
    expect(ajustarSaldo(banco, 5, 5, { fecha: '2026-03-02', hora: '08:00' })).toBeNull();
  });
  it('el dinero en cuentas suma los ajustes, separa las tarjetas y omite las archivadas', () => {
    const datos = datosPrueba();
    const total = (d: typeof datos) => dineroEnCuentas(d.cuentas, calcularSaldos(d.cuentas, d.movimientos));
    expect(total(datos)).toEqual({ disponible: 1_000_000, tarjetas: -200_000, tieneTarjetas: true });
    const nequi = datos.cuentas.find((c) => c.id === 'nequi')!;
    const ajustado = aplicar(datos, [ajustarSaldo(nequi, 0, 75_000, { fecha: '2026-03-02', hora: '08:00' })!]);
    expect(total(ajustado).disponible).toBe(1_075_000);
    expect(resumir(ajustado.movimientos, MARZO).balance).toBe(0);
    const archivada = { ...ajustado, cuentas: ajustado.cuentas.map((c) => (c.id === 'nequi' || c.id === 'visa' ? { ...c, archivada: true } : c)) };
    expect(total(archivada)).toEqual({ disponible: 1_000_000, tarjetas: 0, tieneTarjetas: false });
  });
});

describe('transferencias propias', () => {
  it('un retiro y el pago de la tarjeta mueven saldo y no son gasto ni ingreso', () => {
    let { datos } = registrar(datosPrueba(), { tipo: 'transferencia', monto: 100_000, cuentaDestinoId: 'cta-efectivo' });
    datos = registrar(datos, { tipo: 'transferencia', monto: 200_000, cuentaDestinoId: 'visa' }).datos;
    expect(saldo(datos, 'banco')).toBe(700_000);
    expect(saldo(datos, 'cta-efectivo')).toBe(100_000);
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
    const { datos, movimiento } = registrar(datosPrueba(), { monto: 1_200_000, cuentaId: 'visa', cuotas: 12 });
    expect(movimiento.cuotas).toBe(12);
    expect(resumir(datos.movimientos, MARZO).gastos).toBe(1_200_000);
    expect(resumir(datos.movimientos, mesDe('2026-04-01')).gastos).toBe(0);
    expect(saldo(datos, 'visa')).toBe(-1_400_000);
  });
  it('solo se guardan en tarjetas de crédito', () => {
    expect(registrar(datosPrueba(), { cuotas: 6 }).movimiento.cuotas).toBeNull();
    expect(validarBorrador(borrador({ cuentaId: 'visa', cuotas: 0 }), datosPrueba()).cuotas).toBeTruthy();
  });
});

describe('devoluciones y gastos compartidos', () => {
  it('reducen el gasto original en su mes y suman a la cuenta', () => {
    const uno = registrar(datosPrueba(), { monto: 80_000 });
    const { datos } = registrar(uno.datos, {
      tipo: 'devolucion', monto: 30_000, vinculoId: uno.movimiento.id, fecha: '2026-04-02', cuentaId: 'nequi', motivoDevolucion: 'compartido',
    });
    expect(resumir(datos.movimientos, MARZO).gastos).toBe(50_000);
    expect(resumir(datos.movimientos, mesDe('2026-04-01'))).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
    expect(saldo(datos, 'nequi')).toBe(30_000);
  });
  it('no pueden superar el gasto, ni sumadas', () => {
    const uno = registrar(datosPrueba(), { monto: 80_000 });
    const dos = registrar(uno.datos, { tipo: 'devolucion', monto: 50_000, vinculoId: uno.movimiento.id });
    const otra = borrador({ tipo: 'devolucion', monto: 30_001, vinculoId: uno.movimiento.id });
    expect(validarBorrador(otra, dos.datos).monto).toContain('$30.000');
    // Al editar la propia devolución su monto vuelve a estar disponible.
    expect(validarBorrador({ ...otra, monto: 80_000 }, dos.datos, dos.movimiento)).toEqual({});
  });
  it('protegen el gasto original al editarlo y se eliminan con él', () => {
    const uno = registrar(datosPrueba(), { monto: 80_000 });
    const { datos } = registrar(uno.datos, { tipo: 'devolucion', monto: 50_000, vinculoId: uno.movimiento.id });
    expect(validarBorrador(borrador({ monto: 40_000 }), datos, uno.movimiento).monto).toBeTruthy();
    expect(validarBorrador(borrador({ tipo: 'ingreso', categoriaId: 'cat-ventas' }), datos, uno.movimiento).tipo).toBeTruthy();
    const sinNada = aplicar(datos, eliminarMovimiento(uno.movimiento, datos.movimientos));
    expect(sinNada.movimientos).toHaveLength(0);
  });
});

describe('préstamos', () => {
  it('mueven saldo pero no son gasto ni ingreso', () => {
    let { datos } = registrar(datosPrueba(), { tipo: 'prestamo', clasePrestamo: 'preste', monto: 100_000, contraparte: 'Persona Uno' });
    datos = registrar(datos, { tipo: 'prestamo', clasePrestamo: 'me_pagaron', monto: 40_000, contraparte: 'persona  uno' }).datos;
    datos = registrar(datos, { tipo: 'prestamo', clasePrestamo: 'me_prestaron', monto: 70_000, contraparte: 'Persona Dos' }).datos;
    expect(saldo(datos, 'banco')).toBe(1_010_000);
    expect(resumir(datos.movimientos, MARZO)).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
    expect(saldosPrestamos(datos.movimientos)).toEqual([
      { persona: 'Persona Dos', saldo: -70_000 }, { persona: 'Persona Uno', saldo: 60_000 },
    ]);
  });
});

describe('comisiones y 4x1000', () => {
  it('se guardan como gastos vinculados y siguen al movimiento', () => {
    const uno = registrar(datosPrueba(), {
      tipo: 'transferencia', monto: 500_000, cuentaDestinoId: 'nequi', comision: 7_000, gmf: 2_000,
    });
    expect(resumir(uno.datos.movimientos, MARZO).gastos).toBe(9_000);
    expect(saldo(uno.datos, 'banco')).toBe(491_000);
    expect(uno.datos.movimientos.find((m) => m.cargo === 'gmf')!.categoriaId).toBe('cat-gmf');

    // Editar: sin comisión y con otra fecha.
    const dos = registrar(uno.datos, {
      tipo: 'transferencia', monto: 500_000, cuentaDestinoId: 'nequi', gmf: 2_000, fecha: '2026-03-12',
    }, uno.movimiento);
    expect(dos.datos.movimientos).toHaveLength(2);
    expect(dos.datos.movimientos.find((m) => m.cargo)!.fecha).toBe('2026-03-12');

    const tres = aplicar(dos.datos, eliminarMovimiento(dos.movimiento, dos.datos.movimientos));
    expect(tres.movimientos).toHaveLength(0);
  });
});

describe('crear, editar, eliminar y deshacer', () => {
  it('deshacer deja los datos exactamente como estaban', () => {
    const inicio = registrar(datosPrueba(), { comision: 1_000 });
    const editar = registrar(inicio.datos, { monto: 10, comision: 0 }, inicio.movimiento);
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
  it('se ordenan', () => {
    const ingresos = datosPrueba().categorias.filter((c) => c.tipo === 'ingreso');
    const cambios = mover(ingresos, 'cat-ventas', -1);
    expect(cambios.map((c) => [c.despues.id, c.despues.orden])).toEqual([['cat-ventas', 0], ['cat-salario', 1]]);
    expect(mover(ingresos, 'cat-salario', -1)).toEqual([]);
  });
});
