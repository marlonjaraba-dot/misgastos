import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { abrirBD, escribirCambios, leerTodo, MIGRACIONES, reemplazarTodo, type Migracion } from '../src/datos/bd';
import { cifrar, ClaveIncorrecta, descifrar } from '../src/datos/cifrado';
import { crearCsv } from '../src/datos/csv';
import { crearRespaldo, debeAvisarCopia, leerRespaldo } from '../src/datos/respaldo';
import { guardarMovimiento, invertir } from '../src/dominio/operaciones';
import { calcularSaldos } from '../src/dominio/calculos';
import type { Datos, Detectado } from '../src/dominio/tipos';
import { borrador, datosPrueba, presupuesto, recurrente, registrar } from './ayudas';

let n = 0;
const nombreBD = () => `prueba-${++n}`;
const ordenar = (d: Datos) => {
  const por = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
  return { ...d, cuentas: [...d.cuentas].sort(por), categorias: [...d.categorias].sort(por), movimientos: [...d.movimientos].sort(por), presupuestos: [...(d.presupuestos ?? [])].sort(por) };
};
function conMovimientos(): Datos {
  const uno = registrar(datosPrueba(), { nota: 'Con "comillas"; tildes á ñ y\nsalto', comision: 500 });
  const dos = registrar(uno.datos, { tipo: 'devolucion', monto: 10_000_00, vinculoId: uno.movimiento.id });
  const { datos } = registrar(dos.datos, { tipo: 'prestamo', contraparte: 'Persona Uno' });
  return {
    ...datos,
    recurrentes: [recurrente()],
    presupuestos: [presupuesto(1_000_000_00), presupuesto(200_000_00, 'cat-mercado', 'semanal')],
  };
}
const plano = (texto: string, m?: Migracion[]) => {
  const c = leerRespaldo(texto, m);
  if (c.tipo !== 'plano') throw new Error('se esperaba una copia sin cifrar');
  return c.respaldo;
};

describe('base de datos', () => {
  it('crea los datos iniciales una sola vez y conserva lo guardado al reabrir', async () => {
    const nombre = nombreBD();
    let bd = await abrirBD(nombre);
    const datos = await leerTodo(bd);
    const r = guardarMovimiento(borrador({ cuentaId: 'cta-efectivo' }), datos);
    if (!r.ok) throw new Error();
    await escribirCambios(bd, r.cambios);
    bd.close();
    bd = await abrirBD(nombre);
    const despues = await leerTodo(bd);
    expect(despues.movimientos).toHaveLength(1);
    expect(despues.categorias).toHaveLength(datos.categorias.length);
    expect(despues.ajustes).toEqual(datos.ajustes);
    await escribirCambios(bd, invertir(r.cambios));
    expect((await leerTodo(bd)).movimientos).toHaveLength(0);
  });

  // Simula una versión futura del esquema: agrega un almacén y un campo nuevo.
  const FUTURA: Migracion = {
    esquema: (bd) => { bd.createObjectStore('futuros', { keyPath: 'id' }); },
    datos: (c) => ({ ...c, movimientos: c.movimientos!.map((m) => ({ ...m, etiqueta: 'nueva' })) }),
  };

  it('una actualización del esquema conserva los datos existentes', async () => {
    const nombre = nombreBD();
    const original = conMovimientos();
    let bd = await abrirBD(nombre);
    await reemplazarTodo(bd, original);
    bd.close();
    bd = await abrirBD(nombre, [...MIGRACIONES, FUTURA]);
    expect(bd.version).toBe(MIGRACIONES.length + 1);
    expect([...bd.objectStoreNames]).toContain('futuros');
    const leidos = ordenar(await leerTodo(bd));
    const esperado = ordenar(original);
    expect(leidos).toEqual({ ...esperado, movimientos: esperado.movimientos.map((m) => ({ ...m, etiqueta: 'nueva' })) });
  });

  it('si la actualización falla, los datos quedan intactos', async () => {
    const nombre = nombreBD();
    const original = conMovimientos();
    let bd = await abrirBD(nombre);
    await reemplazarTodo(bd, original);
    bd.close();
    const rota: Migracion = { esquema: () => {}, datos: () => { throw new Error('falla a propósito'); } };
    await expect(abrirBD(nombre, [...MIGRACIONES, rota])).rejects.toBeTruthy();
    bd = await abrirBD(nombre);
    expect(ordenar(await leerTodo(bd))).toEqual(ordenar(original));
  });

  it('una copia antigua se restaura en una versión nueva', () => {
    const texto = JSON.stringify(crearRespaldo(conMovimientos()));
    const r = plano(texto, [...MIGRACIONES, FUTURA]);
    expect(r.esquema).toBe(MIGRACIONES.length + 1);
    expect(r.datos.movimientos.every((m) => 'etiqueta' in m)).toBe(true);
  });
});

/** Antes de la versión 4 los montos iban en pesos y las cuentas no tenían la marca de exenta. */
const enPesos = (datos: Datos) => {
  const dividir = <T extends { monto: number | null }>(lista: T[]) => lista.map((x) => ({ ...x, monto: x.monto === null ? null : x.monto / 100 }));
  return {
    ...datos,
    cuentas: datos.cuentas.map(({ exentaGmf: _, ...c }) => ({ ...c, saldoInicial: c.saldoInicial / 100 })),
    movimientos: dividir(datos.movimientos), detectados: dividir(datos.detectados),
    recurrentes: dividir(datos.recurrentes), presupuestos: dividir(datos.presupuestos),
  };
};
const enCentavos = <T extends { monto: number | null }>(lista: T[]) => lista.map((m) => ({ ...m, monto: m.monto! * 100 }));
const cuentasNuevas = <T extends { saldoInicial: number }>(lista: T[]) => lista.map((c) => ({ ...c, saldoInicial: c.saldoInicial * 100, exentaGmf: false }));

/** Los datos tal como los guardaba la versión con la bandeja, antes de los recurrentes. */
const deFase2 = () => {
  const { recurrentes: _, presupuestos: __, movimientos, ajustes, ...resto } = enPesos(conMovimientos());
  const { diaInicioMes: ___, ...ajustesViejos } = ajustes;
  return { ...resto, movimientos: movimientos.map(({ fijo: _f, etiquetas: _e, recurrenteId: _r, ...m }) => m), ajustes: ajustesViejos };
};
const sinFase3 = <T extends { monto: number | null }>(movimientos: T[]) => enCentavos(movimientos).map((m) => ({ ...m, fijo: false, etiquetas: [] as string[], recurrenteId: null }));

describe('paso de la fase 1 a la actual', () => {
  /** Los datos tal como los guardaba la primera versión publicada. */
  const deFase1 = () => {
    const { detectados: _, reglas: __, ajustes, ...resto } = deFase2();
    const { categoriasEnAtajos: ___, ...ajustesViejos } = ajustes;
    return { ...resto, ajustes: { ...ajustesViejos, ultimaCopia: '2026-02-01T10:00:00.000Z' } };
  };

  it('actualizar la app conserva todo y agrega la bandeja vacía', async () => {
    const nombre = nombreBD();
    const viejos = deFase1();
    let bd = await abrirBD(nombre, MIGRACIONES.slice(0, 1));
    const tx = bd.transaction([...bd.objectStoreNames], 'readwrite');
    for (const a of ['cuentas', 'categorias', 'movimientos'] as const) for (const r of viejos[a]) tx.objectStore(a).put(r);
    tx.objectStore('ajustes').put(viejos.ajustes);
    await new Promise((ok) => { tx.oncomplete = ok; });
    bd.close();
    bd = await abrirBD(nombre);
    const leidos = await leerTodo(bd);
    expect(ordenar(leidos)).toEqual(ordenar({
      ...viejos, cuentas: cuentasNuevas(viejos.cuentas), movimientos: sinFase3(viejos.movimientos), detectados: [], reglas: [], recurrentes: [], presupuestos: [],
      ajustes: { ...viejos.ajustes, categoriasEnAtajos: null, diaInicioMes: 1 },
    } as Datos));
  });

  it('una copia hecha en la fase 1 se puede restaurar', () => {
    const viejos = deFase1();
    const { datos } = plano(JSON.stringify({ app: 'MisGastos', esquema: 1, exportado: '2026-02-01T10:00:00.000Z', datos: viejos }));
    expect(datos).toMatchObject({ movimientos: sinFase3(viejos.movimientos), detectados: [], reglas: [], recurrentes: [], presupuestos: [] });
    expect(datos.ajustes.categoriasEnAtajos).toBeNull();
  });

  it('una copia nueva sin bandeja o con un detectado dañado se rechaza', () => {
    const copia = JSON.parse(JSON.stringify(crearRespaldo(conMovimientos())));
    delete copia.datos.detectados;
    expect(() => leerRespaldo(JSON.stringify(copia))).toThrow(/faltan detectados/);
    copia.datos.detectados = [{ id: 'x', origen: 'sms', estado: 'pendiente', monto: 1.5 }];
    expect(() => leerRespaldo(JSON.stringify(copia))).toThrow(/detectado 1/);
  });
});

describe('paso de la fase 2 a la fase 3', () => {
  it('actualizar conserva movimientos, bandeja y reglas, y agrega lo nuevo vacío', async () => {
    const nombre = nombreBD();
    const viejos = deFase2();
    const detectado = { id: 'd1', origen: 'sms', estado: 'pendiente', texto: 'inventado' };
    const regla = { id: 'r1', nombre: 'Banco Ficticio', palabras: [], frases: [], cuentaId: null, creado: 'x' };
    let bd = await abrirBD(nombre, MIGRACIONES.slice(0, 2));
    const tx = bd.transaction([...bd.objectStoreNames], 'readwrite');
    for (const a of ['cuentas', 'categorias', 'movimientos'] as const) for (const r of viejos[a]) tx.objectStore(a).put(r);
    tx.objectStore('detectados').put(detectado);
    tx.objectStore('reglas').put(regla);
    tx.objectStore('ajustes').put(viejos.ajustes);
    await new Promise((ok) => { tx.oncomplete = ok; });
    bd.close();
    bd = await abrirBD(nombre);
    expect(ordenar(await leerTodo(bd))).toEqual(ordenar({
      ...viejos, cuentas: cuentasNuevas(viejos.cuentas), movimientos: sinFase3(viejos.movimientos), detectados: [detectado], reglas: [regla], recurrentes: [], presupuestos: [],
      ajustes: { ...viejos.ajustes, diaInicioMes: 1 },
    } as unknown as Datos));
  });

  it('lo que ya estaba queda con la etiqueta de su comercio', () => {
    const viejos = deFase2();
    const [a, b, c] = ['AMAZON.COM*1', 'Panadería Ñandú', 'Almuerzo'].map((contraparte, i) => ({ ...viejos.movimientos.find((m) => m.tipo === 'gasto' && !m.cargo)!, id: `x${i}`, contraparte }));
    const detectado = {
      id: 'd1', origen: 'sms', estado: 'clasificado', operacion: 'compra', monto: 100, fecha: '2026-03-01', hora: '10:00', contraparte: 'Panadería Ñandú', banco: '', fuente: '',
      texto: '', dudas: [], respuesta: null, distintoDe: [], duplicadoDe: null, movimientoIds: ['x1'], recibido: 'x',
    };
    const { datos } = plano(JSON.stringify({ app: 'MisGastos', esquema: 2, exportado: '', datos: { ...viejos, movimientos: [...viejos.movimientos, a, b, c], detectados: [detectado] } }));
    expect(datos.movimientos.slice(-3).map((m) => m.etiquetas)).toEqual([['Amazon'], ['Panadería Ñandú'], []]);
  });

  it('una copia hecha en la fase 2 se puede restaurar', () => {
    const viejos = deFase2();
    const { datos } = plano(JSON.stringify({ app: 'MisGastos', esquema: 2, exportado: '2026-02-01T10:00:00.000Z', datos: viejos }));
    expect(datos).toMatchObject({ movimientos: sinFase3(viejos.movimientos), recurrentes: [], presupuestos: [], ajustes: { diaInicioMes: 1 } });
  });
});

describe('paso a montos con centavos', () => {
  const detectado: Detectado = {
    id: 'd1', origen: 'sms', estado: 'pendiente', operacion: 'compra', monto: 45_900_00, fecha: '2026-03-01', hora: '10:00', contraparte: 'Tienda Ficticia',
    banco: '', fuente: '', texto: 'inventado', dudas: [], respuesta: null, distintoDe: [], duplicadoDe: null, movimientoIds: [], recibido: '2026-03-01T15:00:00.000Z',
  };
  const completos = (): Datos => ({ ...conMovimientos(), detectados: [detectado, { ...detectado, id: 'd2', monto: null }] });

  it('actualizar la app conserva cada saldo, movimiento, recurrente y presupuesto', async () => {
    const nombre = nombreBD();
    const nuevos = completos();
    const viejos = enPesos(nuevos);
    let bd = await abrirBD(nombre, MIGRACIONES.slice(0, 3));
    const tx = bd.transaction([...bd.objectStoreNames], 'readwrite');
    for (const a of bd.objectStoreNames) for (const r of a === 'ajustes' ? [viejos.ajustes] : (viejos as unknown as Record<string, object[]>)[a]!) tx.objectStore(a).put(r);
    await new Promise((ok) => { tx.oncomplete = ok; });
    bd.close();
    bd = await abrirBD(nombre);
    const leidos = await leerTodo(bd);
    expect(ordenar(leidos)).toEqual(ordenar(nuevos));
    expect(calcularSaldos(leidos.cuentas, leidos.movimientos)).toEqual(calcularSaldos(nuevos.cuentas, nuevos.movimientos));
    bd.close();
    // Abrir otra vez no vuelve a multiplicar.
    bd = await abrirBD(nombre);
    expect(ordenar(await leerTodo(bd))).toEqual(ordenar(nuevos));
  });

  it('una copia anterior se restaura con los mismos valores, y una dañada se rechaza', () => {
    const nuevos = completos();
    const copia = { app: 'MisGastos', esquema: 3, exportado: '', datos: enPesos(nuevos) };
    expect(ordenar(plano(JSON.stringify(copia)).datos)).toEqual(ordenar(nuevos));
    copia.datos.movimientos[0]!.monto = 10.5;
    expect(() => leerRespaldo(JSON.stringify(copia))).toThrow(/datos dañados/);
  });
});

describe('actualizar desde la 2.0.0, que ajustaba saldos al importar extractos', () => {
  it('quita esos ajustes y cada saldo queda igual', () => {
    const base = conMovimientos();
    const { enSaldo: _, ...uno } = base.movimientos.find((m) => m.tipo === 'gasto' && !m.cargo)!;
    const viejo = (id: string, cambios: object) => ({ ...uno, id, nota: '', fijo: false, etiquetas: [], cuotas: null, recurrenteId: null, ...cambios });
    const ajuste = { tipo: 'ajuste', categoriaId: null, contraparte: '', medio: null };
    const datos = {
      ...base,
      movimientos: [
        ...base.movimientos.map(({ enSaldo: __, ...m }) => m),
        viejo('ext-a', { cuentaId: 'banco', monto: 70_000_00 }),
        viejo('ext-b', { tipo: 'transferencia', categoriaId: null, contraparte: '', medio: null, cuentaId: 'banco', cuentaDestinoId: 'cta-efectivo', monto: 30_000_00 }),
        viejo('ext-efectivo-c', { ...ajuste, cuentaId: 'cta-efectivo', monto: -30_000_00 }),
        viejo('ext-puente-banco-2026-03-01', { ...ajuste, cuentaId: 'banco', monto: 120_000_00 }),
      ],
      extractos: [{ id: 'ext-banco-2026-02-01-2026-02-28', cuentaId: 'banco', desde: '2026-02-01', hasta: '2026-02-28', inicial: 0, final: 0, vistos: { 'ext-a': '2026-02-03', 'ext-b': '2026-02-04' }, creado: '' }],
    };
    const nuevos = plano(JSON.stringify({ app: 'MisGastos', esquema: 5, exportado: '', datos })).datos;
    const saldosViejos = calcularSaldos(base.cuentas, datos.movimientos.map((m) => ({ ...m, enSaldo: null })) as Datos['movimientos']);
    expect(calcularSaldos(nuevos.cuentas, nuevos.movimientos)).toEqual(saldosViejos);
    expect(nuevos.movimientos.filter((m) => m.id.startsWith('ext-')).map((m) => [m.id, m.enSaldo])).toEqual([['ext-a', 0], ['ext-b', 0]]);
    expect(nuevos.movimientos.filter((m) => !m.id.startsWith('ext-'))).toEqual(base.movimientos);
    // Sin extractos no cambia nada.
    const sin = plano(JSON.stringify({ app: 'MisGastos', esquema: 5, exportado: '', datos: { ...datos, movimientos: base.movimientos } })).datos;
    expect(sin.cuentas).toEqual(base.cuentas);
  });
});

describe('copias de seguridad', () => {
  it('exportar y restaurar devuelve los mismos datos', async () => {
    const original = conMovimientos();
    const { datos } = plano(JSON.stringify(crearRespaldo(original)));
    const bd = await abrirBD(nombreBD());
    await leerTodo(bd);
    await reemplazarTodo(bd, datos);
    expect(ordenar(await leerTodo(bd))).toEqual(ordenar(original));
  });

  it('rechaza archivos ajenos, de una versión futura o dañados', () => {
    const base = () => JSON.parse(JSON.stringify(crearRespaldo(conMovimientos())));
    const con = (f: (r: ReturnType<typeof base>) => void) => { const r = base(); f(r); return JSON.stringify(r); };
    expect(() => leerRespaldo('no es json')).toThrow(/no se pudo leer/);
    expect(() => leerRespaldo('{"app":"Otra"}')).toThrow(/no es una copia/);
    expect(() => leerRespaldo(con((r) => { r.esquema = 99; }))).toThrow(/más nueva/);
    expect(() => leerRespaldo(con((r) => { delete r.datos.cuentas; }))).toThrow(/incompleta/);
    const danar: Array<(d: Datos) => void> = [
      (d) => { d.movimientos[0]!.monto = 10.5; },
      (d) => { d.movimientos[0]!.fecha = '2026-02-31'; },
      (d) => { d.movimientos[0]!.cuentaId = 'no-existe'; },
      (d) => { d.movimientos[0]!.categoriaId = 'cat-salario'; },
      (d) => { d.movimientos[1]!.id = d.movimientos[0]!.id; },
      (d) => { d.movimientos.find((m) => m.tipo === 'devolucion')!.monto = 999_999_00; },
      (d) => { d.movimientos = d.movimientos.filter((m) => m.tipo !== 'gasto'); },
      (d) => { d.ajustes.categoriaGmfId = 'no-existe'; },
      (d) => { d.cuentas[0]!.saldoInicial = NaN; },
      (d) => { d.recurrentes[0]!.proxima = '2026-13-01'; },
      (d) => { d.recurrentes[0]!.categoriaId = 'cat-salario'; },
      (d) => { d.recurrentes[0]!.cuentaId = 'no-existe'; },
      (d) => { d.presupuestos[0]!.monto = 0; },
      (d) => { d.presupuestos[1]!.id = 'cat-ropa'; },
      (d) => { d.movimientos.find((m) => m.tipo === 'prestamo')!.fijo = true; },
      (d) => { d.ajustes.diaInicioMes = 32; },
      (d) => { d.movimientos[0]!.etiquetas = ['Una', 'una']; },
      (d) => { d.movimientos.find((m) => m.tipo === 'prestamo')!.etiquetas = ['Una']; },
    ];
    for (const f of danar) expect(() => leerRespaldo(con((r) => f(r.datos)))).toThrow(/datos dañados/);
  });

  it('avisa después de 14 días sin copia, solo si hay movimientos', () => {
    const datos = conMovimientos();
    datos.ajustes = { ...datos.ajustes, ultimaCopia: '2026-03-01T12:00:00Z' };
    expect(debeAvisarCopia(datos, new Date('2026-03-15T12:00:00Z'))).toBe(false);
    expect(debeAvisarCopia(datos, new Date('2026-03-16T12:00:00Z'))).toBe(true);
    expect(debeAvisarCopia({ ...datos, movimientos: [] }, new Date('2027-03-16T12:00:00Z'))).toBe(false);
  });
});

describe('cifrado', () => {
  it('solo abre con la contraseña correcta y no deja texto a la vista', async () => {
    const texto = JSON.stringify(crearRespaldo(conMovimientos()));
    const sobre = await cifrar(texto, 'contraseña ficticia', 1_000);
    const archivo = JSON.stringify(sobre);
    expect(archivo).not.toContain('Tienda Ficticia');
    const leido = leerRespaldo(archivo);
    if (leido.tipo !== 'cifrado') throw new Error();
    expect(await descifrar(leido.sobre, 'contraseña ficticia')).toBe(texto);
    // La ñ descompuesta debe dar la misma clave.
    expect(await descifrar(leido.sobre, 'contraseña ficticia'.normalize('NFD'))).toBe(texto);
    await expect(descifrar(leido.sobre, 'otra')).rejects.toBeInstanceOf(ClaveIncorrecta);
  });
  it('detecta un archivo alterado', async () => {
    const sobre = await cifrar('hola', 'clave-ficticia', 1_000);
    const cambiado = { ...sobre, contenido: (sobre.contenido[0] === 'A' ? 'B' : 'A') + sobre.contenido.slice(1) };
    await expect(descifrar(cambiado, 'clave-ficticia')).rejects.toBeInstanceOf(ClaveIncorrecta);
  });
  it('usa sal y vector distintos en cada copia', async () => {
    const [a, b] = await Promise.all([cifrar('x', 'clave-ficticia', 1_000), cifrar('x', 'clave-ficticia', 1_000)]);
    expect(a.sal).not.toBe(b.sal);
    expect(a.iv).not.toBe(b.iv);
  });
});

describe('CSV', () => {
  it('protege comillas, saltos de línea y fórmulas', () => {
    const { datos } = registrar(conMovimientos(), { contraparte: '=SUMA(A1)', nota: '', fecha: '2026-03-20' });
    const csv = crearCsv(datos);
    expect(csv.startsWith('\uFEFFFecha;Hora;Tipo;Monto')).toBe(true);
    expect(csv).toContain("'=SUMA(A1)");
    expect(csv).toContain('"Con ""comillas""; tildes á ñ y\nsalto"');
    expect(csv).toContain(';50000;-50000;Mercado;');
    expect(crearCsv(registrar(datos, { monto: 41_565_60 }).datos)).toContain(';41565,60;-41565,60;Mercado;');
  });
});
