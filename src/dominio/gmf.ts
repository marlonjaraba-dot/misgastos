import { esFechaValida } from './fechas';
import { calcularGmf } from './montos';
import type { Borrador } from './operaciones';
import type { Centavos, Cuenta, Datos, Movimiento } from './tipos';

/*
 * El 4x1000 (gravamen a los movimientos financieros) y sus topes de exención.
 * Estatuto Tributario, artículo 879: 350 UVT al mes para la cuenta marcada (numeral 1)
 * y 65 UVT al mes para cada depósito de bajo monto (numeral 25 y parágrafo 4).
 * El numeral 14, cambiado por la Ley 2646 de 2026 (artículo 137), exime lo que pasas entre tus cuentas y depósitos,
 * aunque sean de bancos distintos. No nombra los retiros en efectivo ni el pago de una tarjeta de crédito.
 */

/** La DIAN publica cada diciembre la UVT del año siguiente: agrégala aquí. */
const UVT: Record<number, Centavos> = {
  2026: 52_374_00, // Resolución 000238 de 2025
  2027: 55_673_00, // Resolución 000045 de 2026
};
const ANIOS = Object.keys(UVT).map(Number).sort((a, b) => a - b);

export const UVT_MARCADA = 350;
export const UVT_BAJO_MONTO = 65;

/** La UVT del año, o la más cercana que se conozca. */
export function uvtDe(fecha: string): Centavos {
  const anio = Math.min(Math.max(Number(fecha.slice(0, 4)), ANIOS[0]!), ANIOS.at(-1)!);
  return UVT[anio]!;
}

export const topeExento = (cuenta: Pick<Cuenta, 'bajoMonto'>, fecha: string): Centavos =>
  uvtDe(fecha) * (cuenta.bajoMonto ? UVT_BAJO_MONTO : UVT_MARCADA);

/** La operación saca dinero de `cuentaId`. */
export const saleDinero = (b: Pick<Movimiento, 'tipo' | 'clasePrestamo'>): boolean =>
  b.tipo === 'gasto' || b.tipo === 'transferencia' || (b.tipo === 'prestamo' && (b.clasePrestamo === 'preste' || b.clasePrestamo === 'pague'));

const cobraGmf = (cuenta: Cuenta | undefined): boolean => cuenta?.tipo === 'banco' || cuenta?.tipo === 'billetera';

export const ENTRE_PROPIAS_DESDE = '2027-01-01';
/** Pasar dinero de una cuenta propia a otra ya no paga. Tampoco gasta el tope de la cuenta exenta. */
export const entrePropiasSinGmf = (b: Pick<Movimiento, 'tipo' | 'fecha' | 'cuentaId' | 'cuentaDestinoId'>, cuentas: Cuenta[]): boolean =>
  b.tipo === 'transferencia' && b.fecha >= ENTRE_PROPIAS_DESDE
  && [b.cuentaId, b.cuentaDestinoId].every((id) => cobraGmf(cuentas.find((c) => c.id === id)));

/** El tope de 350 UVT es uno solo por persona: si marcas varias cuentas, lo comparten. El de bajo monto es de cada depósito. */
export const compartenTope = (cuenta: Cuenta, cuentas: Cuenta[]): Cuenta[] =>
  (cuenta.bajoMonto ? [cuenta] : cuentas.filter((c) => c.id === cuenta.id || (c.exentaGmf && !c.bajoMonto)));

/**
 * Lo que ya salió este mes con cargo al tope. Cuenta en el orden en que se registró, así el total del mes
 * es correcto aunque anotes algo atrasado. Al editar, solo mira lo registrado antes.
 */
export function usoExento(cuenta: Cuenta, fecha: string, datos: Datos, original: Movimiento | null = null): Centavos {
  if (!esFechaValida(fecha)) return 0;
  const ids = new Set(compartenTope(cuenta, datos.cuentas).map((c) => c.id));
  const mes = fecha.slice(0, 7);
  return datos.movimientos
    .filter((m) => ids.has(m.cuentaId) && m.fecha.startsWith(mes) && !m.cargo && m.categoriaId !== datos.ajustes.categoriaGmfId && saleDinero(m)
      && !entrePropiasSinGmf(m, datos.cuentas)
      && (!original || (m.id !== original.id && m.creado < original.creado)))
    .reduce((t, m) => t + m.monto, 0);
}

/**
 * El 4x1000 que corresponde a lo que sale de una cuenta. Solo lo cobran los bancos y las billeteras.
 * En una cuenta exenta, solo sobre lo que pase del tope del mes.
 */
export function gmfAutomatico(b: Pick<Borrador, 'tipo' | 'clasePrestamo' | 'monto' | 'cuentaId' | 'cuentaDestinoId' | 'fecha'>, datos: Datos, original: Movimiento | null = null): Centavos {
  const cuenta = datos.cuentas.find((c) => c.id === b.cuentaId);
  if (!cuenta || !cobraGmf(cuenta) || !saleDinero(b) || b.monto <= 0 || entrePropiasSinGmf(b, datos.cuentas)) return 0;
  if (!cuenta.exentaGmf) return calcularGmf(b.monto);
  const pasado = usoExento(cuenta, b.fecha, datos, original) + b.monto - topeExento(cuenta, b.fecha);
  return calcularGmf(Math.min(b.monto, Math.max(0, pasado)));
}

/** Para lo que se guarda sin pasar por el formulario. */
export const conGmf = (b: Borrador, datos: Datos): Borrador => ({ ...b, gmf: gmfAutomatico(b, datos) });
