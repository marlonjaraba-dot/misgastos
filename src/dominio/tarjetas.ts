import { devueltoPorGasto, efectos } from './calculos';
import type { Rango } from './fechas';
import type { Centavos, Cuenta, Datos, Id, Movimiento } from './tipos';

type Libro = Pick<Datos, 'cuentas' | 'movimientos'>;

/** Hace de categoría para lo que se paga de las tarjetas. No existe en los datos. */
export const PAGO_TARJETA = 'pago-tarjeta';

const idsTarjetas = (cuentas: Cuenta[]): Set<Id> => new Set(cuentas.filter((c) => c.tipo === 'tarjeta').map((c) => c.id));

/** De una cuenta mía a una tarjeta de crédito. Pasar deuda entre tarjetas no es pagarla. */
export const esPagoDeTarjeta = (m: Pick<Movimiento, 'tipo' | 'cuentaId' | 'cuentaDestinoId'>, cuentas: Cuenta[]): boolean => m.tipo === 'transferencia'
  && cuentas.some((c) => c.id === m.cuentaDestinoId && c.tipo === 'tarjeta') && !cuentas.some((c) => c.id === m.cuentaId && c.tipo === 'tarjeta');

/**
 * Lo que entra y sale de verdad de mis cuentas, para sumarlo como cualquier gasto. Comprar con la
 * tarjeta no saca dinero: sale el día que se paga, y ese pago cuenta como gasto. Así ninguna compra
 * suma dos veces. Si alguien me devuelve en mi cuenta parte de una compra con tarjeta, resta ese día.
 */
export function deMisCuentas({ cuentas, movimientos }: Libro): Movimiento[] {
  const tarjetas = idsTarjetas(cuentas);
  if (!tarjetas.size) return movimientos;
  const nombres = new Map(cuentas.map((c) => [c.id, c.nombre]));
  const compras = new Map(movimientos.filter((m) => m.tipo === 'gasto' && tarjetas.has(m.cuentaId)).map((m) => [m.id, m.cuentaId]));
  const comoPago = (m: Movimiento, tarjeta: Id, monto: Centavos): Movimiento => ({
    ...m, tipo: 'gasto', monto, categoriaId: PAGO_TARJETA, contraparte: `Pago de ${nombres.get(tarjeta)}`, cuentaDestinoId: null, vinculoId: null,
    motivoDevolucion: null, etiquetas: [],
  });
  return movimientos.flatMap((m) => {
    const conTarjeta = tarjetas.has(m.cuentaId);
    if (m.tipo === 'gasto' || m.tipo === 'ingreso') return conTarjeta ? [] : [m];
    if (m.tipo === 'transferencia' && !conTarjeta && tarjetas.has(m.cuentaDestinoId ?? '')) return [comoPago(m, m.cuentaDestinoId!, m.monto)];
    const compra = m.tipo === 'devolucion' && compras.get(m.vinculoId ?? '');
    if (compra) return conTarjeta ? [] : [comoPago(m, compra, -m.monto)];
    return [m];
  });
}

/** Las compras con tarjeta de crédito y lo que me devolvieron de ellas. */
export function deTarjetas({ cuentas, movimientos }: Libro): Movimiento[] {
  const tarjetas = idsTarjetas(cuentas);
  const compras = new Set<Id>();
  for (const m of movimientos) if (m.tipo === 'gasto' && tarjetas.has(m.cuentaId)) compras.add(m.id);
  return movimientos.filter((m) => compras.has(m.id) || (m.tipo === 'devolucion' && compras.has(m.vinculoId ?? '')));
}

/** Gastos netos de una lista ya filtrada. `todos` hace falta para saber qué se devolvió. */
export function sumarGastos(lista: Movimiento[], todos: Movimiento[]): Centavos {
  const devuelto = devueltoPorGasto(todos);
  return lista.reduce((t, m) => (m.tipo === 'gasto' ? t + m.monto - (devuelto.get(m.id) ?? 0) : t), 0);
}

export interface Flujo { entra: Centavos; sale: Centavos }

/**
 * Lo que entró y salió de un grupo de cuentas. Lo que se mueve entre ellas no cuenta, y un ajuste tampoco:
 * corrige el saldo, no mueve dinero. En una tarjeta, lo que sale son las compras y lo que entra, los pagos.
 */
export function flujo(cuentas: Cuenta[], movimientos: Movimiento[], rango: Rango): Flujo {
  const ids = new Set(cuentas.map((c) => c.id));
  const total: Flujo = { entra: 0, sale: 0 };
  for (const m of movimientos) {
    if (m.tipo === 'ajuste' || m.fecha < rango.desde || m.fecha > rango.hasta) continue;
    const neto = efectos(m).reduce((t, [id, efecto]) => (ids.has(id) ? t + efecto : t), 0);
    if (neto > 0) total.entra += neto; else total.sale -= neto;
  }
  return total;
}

/** Cuánto queda para comprar con la tarjeta. Negativo si te pasaste. */
export const disponibleEnTarjeta = (cuenta: Pick<Cuenta, 'cupo'>, saldo: Centavos): Centavos | null => (cuenta.cupo ? cuenta.cupo + saldo : null);
