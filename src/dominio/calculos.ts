import type { Categoria, Cuenta, Id, Movimiento, Pesos, TipoCategoria } from './tipos';
import type { Rango } from './fechas';

/** Cuánto suma o resta el movimiento en cada cuenta. */
export function efectos(m: Movimiento): Array<[Id, Pesos]> {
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

export function calcularSaldos(cuentas: Cuenta[], movimientos: Movimiento[]): Map<Id, Pesos> {
  const saldos = new Map(cuentas.map((c) => [c.id, c.saldoInicial]));
  for (const m of movimientos) {
    for (const [id, efecto] of efectos(m)) saldos.set(id, (saldos.get(id) ?? 0) + efecto);
  }
  return saldos;
}

/** Total devuelto por cada gasto. */
export function devueltoPorGasto(movimientos: Movimiento[]): Map<Id, Pesos> {
  const total = new Map<Id, Pesos>();
  for (const m of movimientos) {
    if (m.tipo === 'devolucion' && m.vinculoId) {
      total.set(m.vinculoId, (total.get(m.vinculoId) ?? 0) + m.monto);
    }
  }
  return total;
}

export interface Resumen {
  ingresos: Pesos;
  gastos: Pesos;
  balance: Pesos;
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

export interface SaldoPrestamo {
  persona: string;
  /** Positivo: esa persona me debe. Negativo: yo le debo. */
  saldo: Pesos;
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

/** Última categoría usada con ese comercio o persona, si sigue activa. */
export function sugerirCategoria(
  movimientos: Movimiento[],
  categorias: Categoria[],
  tipo: TipoCategoria,
  contraparte: string,
): Categoria | null {
  const clave = normalizar(contraparte);
  if (!clave) return null;
  const activas = new Map(categorias.filter((c) => !c.archivada).map((c) => [c.id, c]));
  let mejor: Movimiento | null = null;
  for (const m of movimientos) {
    if (m.tipo !== tipo || m.cargo || !m.categoriaId || !activas.has(m.categoriaId)) continue;
    if (normalizar(m.contraparte) !== clave) continue;
    if (!mejor || compararRecientes(m, mejor) < 0) mejor = m;
  }
  return mejor ? activas.get(mejor.categoriaId!)! : null;
}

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
