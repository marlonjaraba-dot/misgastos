import type { Categoria, Cuenta, Id, Movimiento, Centavos, TipoCategoria } from './tipos';
import type { Rango } from './fechas';

/** Cuánto suma o resta el movimiento en cada cuenta. */
export function efectos(m: Movimiento): Array<[Id, Centavos]> {
  switch (m.tipo) {
    case 'gasto':
      return [[m.cuentaId, -m.monto]];
    case 'ingreso':
    case 'devolucion':
    case 'ajuste':
      return [[m.cuentaId, m.monto]];
    case 'transferencia':
      return m.cuentaDestinoId
        ? [[m.cuentaId, -m.monto], [m.cuentaDestinoId, m.monto]]
        : [[m.cuentaId, -m.monto]];
    case 'prestamo':
      return [[m.cuentaId, entraDinero(m) ? m.monto : -m.monto]];
  }
}

export const entraDinero = (m: Pick<Movimiento, 'clasePrestamo'>): boolean =>
  m.clasePrestamo === 'me_prestaron' || m.clasePrestamo === 'me_pagaron';

export function calcularSaldos(cuentas: Cuenta[], movimientos: Movimiento[]): Map<Id, Centavos> {
  const saldos = new Map(cuentas.map((c) => [c.id, c.saldoInicial]));
  for (const m of movimientos) {
    for (const [id, efecto] of efectos(m.enSaldo === null ? m : { ...m, monto: m.enSaldo })) saldos.set(id, (saldos.get(id) ?? 0) + efecto);
  }
  return saldos;
}

/** Total devuelto por cada gasto. */
export function devueltoPorGasto(movimientos: Movimiento[]): Map<Id, Centavos> {
  const total = new Map<Id, Centavos>();
  for (const m of movimientos) {
    if (m.tipo === 'devolucion' && m.vinculoId) {
      total.set(m.vinculoId, (total.get(m.vinculoId) ?? 0) + m.monto);
    }
  }
  return total;
}

export interface Resumen {
  ingresos: Centavos;
  gastos: Centavos;
  balance: Centavos;
}

/**
 * Ingresos y gastos de un período. Las devoluciones reducen el gasto original en
 * la fecha de ese gasto; transferencias, préstamos y ajustes no cuentan.
 */
export function resumir(movimientos: Movimiento[], rango: Rango): Resumen {
  const devuelto = devueltoPorGasto(movimientos);
  let ingresos = 0;
  let gastos = 0;
  for (const m of movimientos) {
    if (m.fecha < rango.desde || m.fecha > rango.hasta) continue;
    if (m.tipo === 'ingreso') ingresos += m.monto;
    else if (m.tipo === 'gasto') gastos += m.monto - (devuelto.get(m.id) ?? 0);
  }
  return { ingresos, gastos, balance: ingresos - gastos };
}

/** Salió de un extracto en PDF: tiene la fecha del banco, pero casi nunca la hora. */
export const esDeExtracto = (m: Movimiento): boolean => m.id.startsWith('ext-');

/** Comisión y 4x1000 de cada movimiento. */
export const cargosPorMovimiento = recordar((movimientos: Movimiento[]): Map<Id, Movimiento[]> => {
  const mapa = new Map<Id, Movimiento[]>();
  for (const m of movimientos) if (m.cargo && m.vinculoId) mapa.set(m.vinculoId, [...(mapa.get(m.vinculoId) ?? []), m]);
  return mapa;
});

/** En una lista, los cargos se ven dentro de su movimiento. Si él no está, quedan sueltos. */
export function plegarCargos(lista: Movimiento[]): Movimiento[] {
  const ids = new Set(lista.map((m) => m.id));
  return lista.filter((m) => !m.cargo || !ids.has(m.vinculoId!));
}

export interface SaldoPrestamo {
  persona: string;
  /** Positivo: esa persona me debe. Negativo: yo le debo. */
  saldo: Centavos;
}

/** Lo que hay hoy en las cuentas activas. La deuda de las tarjetas va aparte. */
export function dineroEnCuentas(cuentas: Cuenta[], saldos: Map<Id, Centavos>): { disponible: Centavos; tarjetas: Centavos; tieneTarjetas: boolean } {
  const activas = cuentas.filter((c) => !c.archivada);
  const total = (deTarjeta: boolean) => activas.filter((c) => (c.tipo === 'tarjeta') === deTarjeta).reduce((s, c) => s + (saldos.get(c.id) ?? 0), 0);
  return { disponible: total(false), tarjetas: total(true), tieneTarjetas: activas.some((c) => c.tipo === 'tarjeta') };
}

export function saldosPrestamos(movimientos: Movimiento[]): SaldoPrestamo[] {
  const porPersona = new Map<string, SaldoPrestamo>();
  for (const m of movimientos) {
    if (m.tipo !== 'prestamo') continue;
    const clave = normalizar(m.contraparte);
    const actual = porPersona.get(clave) ?? { persona: m.contraparte, saldo: 0 };
    actual.saldo += entraDinero(m) ? -m.monto : m.monto;
    porPersona.set(clave, actual);
  }
  return [...porPersona.values()]
    .filter((p) => p.saldo !== 0)
    .sort((a, b) => a.persona.localeCompare(b.persona, 'es'));
}

/** Minúsculas, sin tildes ni espacios repetidos: "Éxito  Centro" → "exito centro". */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Más reciente primero. */
export function compararRecientes(a: Movimiento, b: Movimiento): number {
  return (
    b.fecha.localeCompare(a.fecha) ||
    b.hora.localeCompare(a.hora) ||
    b.creado.localeCompare(a.creado) ||
    // Un cargo queda debajo del movimiento que lo originó.
    (a.cargo ? 1 : 0) - (b.cargo ? 1 : 0)
  );
}

/**
 * Guarda el resultado de `crear` mientras la lista sea la misma. Las pantallas
 * preguntan lo mismo por cada pendiente y recorrer todo cada vez se nota.
 */
export function recordar<T extends object, R>(crear: (lista: T[]) => R): (lista: T[]) => R {
  const guardados = new WeakMap<T[], { largo: number; valor: R }>();
  return (lista) => {
    const previo = guardados.get(lista);
    if (previo?.largo === lista.length) return previo.valor;
    const valor = crear(lista);
    guardados.set(lista, { largo: lista.length, valor });
    return valor;
  };
}

/** Pasarelas que se anteponen al comercio: "MERCADOPAGO*TIENDA". */
const PASARELA = /^(?:mercado ?pago|merpago|mp|bold|pay ?u|wompi|epayco|dlo|sumup|paypal|placetopay)\s*\*\s*(?=\S)/;
const RELLENO = new Set(['sas', 'sa', 'ltda', 'calle', 'cll', 'carrera', 'cra', 'kr', 'avenida', 'av', 'local', 'sede', 'suc', 'sucursal', 'colombia', 'col', 'bogota', 'medellin', 'cali']);
/** Palabras con las que empiezan comercios que no tienen relación entre sí. */
export const GENERICAS = new Set([
  'almacen', 'bar', 'cafe', 'cafeteria', 'casa', 'centro', 'clinica', 'club', 'colegio', 'comercializadora', 'cooperativa', 'corporacion',
  'distribuidora', 'drogueria', 'edificio', 'estacion', 'farmacia', 'ferreteria', 'fundacion', 'grupo', 'hotel', 'inversiones', 'las', 'los',
  'mercado', 'mini', 'minimercado', 'nueva', 'nuevo', 'pago', 'panaderia', 'papeleria', 'parque', 'parqueadero', 'peluqueria', 'restaurante',
  'san', 'santa', 'super', 'supermercado', 'taller', 'tienda', 'universidad', 'cuenta',
]);

/** "MERCADOPAGO*TIENDA" → TIENDA, sin cambiar tildes ni mayúsculas. */
export const sinPasarela = (nombre: string): string => (PASARELA.test(normalizar(nombre)) ? nombre.slice(nombre.indexOf('*') + 1).trim() : nombre);

/** Palabras que identifican al comercio, sin sede, dirección ni códigos: "EXITO CALLE 80" → exito. */
export function palabrasComercio(nombre: string): string[] {
  const limpio = normalizar(nombre).replace(PASARELA, '').split('*')[0]!;
  return limpio.replace(/[^a-z0-9ñ]+/g, ' ').trim().split(' ')
    .filter((p, i) => p && (i === 0 || (p.length > 1 && !/\d/.test(p) && !RELLENO.has(p))));
}

interface Usado { nombre: string; palabras: string[]; movimientos: Movimiento[] }
/** Gastos e ingresos con categoría, agrupados por comercio y del más reciente al más antiguo. */
export const usadosPor = recordar((movimientos: Movimiento[]) => {
  const mapa = new Map<string, Usado>();
  for (const m of [...movimientos].sort(compararRecientes)) {
    if (m.cargo || !m.categoriaId || !m.contraparte) continue;
    const clave = `${m.tipo}|${normalizar(m.contraparte)}`;
    const usado = mapa.get(clave);
    if (usado) usado.movimientos.push(m);
    else mapa.set(clave, { nombre: m.contraparte, palabras: palabrasComercio(m.contraparte), movimientos: [m] });
  }
  return mapa;
});

export interface Sugerencia {
  categoria: Categoria;
  /** Comercio con el que la usaste: el mismo, o uno que se le parece. */
  con: string;
}

/**
 * Última categoría usada con ese comercio o persona, si sigue activa. Si es nuevo,
 * la de uno muy parecido: los bancos escriben distinto la misma cadena en cada sede.
 */
export function sugerir(movimientos: Movimiento[], categorias: Categoria[], tipo: TipoCategoria, contraparte: string): Sugerencia | null {
  const clave = normalizar(contraparte);
  if (!clave) return null;
  const activas = new Map(categorias.filter((c) => !c.archivada).map((c) => [c.id, c]));
  const usados = usadosPor(movimientos);
  const ultimo = (u: Usado | undefined) => u?.movimientos.find((m) => activas.has(m.categoriaId!));
  const crear = (u: Usado, m: Movimiento): Sugerencia => ({ categoria: activas.get(m.categoriaId!)!, con: u.nombre });

  const igual = usados.get(`${tipo}|${clave}`);
  const conocido = ultimo(igual);
  if (conocido) return crear(igual!, conocido);

  const palabras = palabrasComercio(contraparte);
  const primera = palabras[0];
  if (!primera || primera.length < 3) return null;
  const candidatos = [...usados].flatMap(([k, u]) => {
    const m = k.startsWith(`${tipo}|`) && u.palabras[0] === primera ? ultimo(u) : undefined;
    return m ? [{ u, m }] : [];
  }).sort((a, b) => compararRecientes(a.m, b.m));
  const sirve = (comunes: number) => comunes > 1 || !GENERICAS.has(primera);
  const parecido = candidatos.find(({ u }) => {
    const comunes = Math.min(u.palabras.length, palabras.length);
    return sirve(comunes) && u.palabras.slice(0, comunes).every((p, i) => p === palabras[i]);
  });
  if (parecido) return crear(parecido.u, parecido.m);
  // Misma cadena en otras sedes: solo si siempre fue la misma categoría.
  const unanime = candidatos.length > 1 && sirve(1) && new Set(candidatos.map(({ m }) => m.categoriaId)).size === 1;
  return unanime ? crear(candidatos[0]!.u, candidatos[0]!.m) : null;
}

export const sugerirCategoria = (movimientos: Movimiento[], categorias: Categoria[], tipo: TipoCategoria, contraparte: string): Categoria | null =>
  sugerir(movimientos, categorias, tipo, contraparte)?.categoria ?? null;

/** Comercios o personas ya usados que coinciden con lo escrito, sin repetir. */
export function buscarContrapartes(movimientos: Movimiento[], texto: string, limite = 4): string[] {
  const clave = normalizar(texto);
  if (!clave) return [];
  const vistos = new Map<string, string>();
  for (const m of [...movimientos].sort(compararRecientes)) {
    const n = normalizar(m.contraparte);
    if (n && n !== clave && n.includes(clave) && !vistos.has(n)) vistos.set(n, m.contraparte);
    if (vistos.size >= limite) break;
  }
  return [...vistos.values()];
}
