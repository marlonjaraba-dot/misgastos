import { devueltoPorGasto, normalizar, resumir, type Resumen } from './calculos';
import { etiquetasDe } from './etiquetas';
import { PAGO_TARJETA } from './tarjetas';
import { conDia, mesDe, sumarMeses, type Rango } from './fechas';
import type { Movimiento, Centavos, TipoCategoria } from './tipos';

export interface Comparacion {
  actual: Rango;
  anterior: Rango;
  /** El mes va en curso: el anterior se corta en el mismo día para que sea justo. */
  parcial: boolean;
}

export function compararMes(mes: string, hoy: string): Comparacion {
  const actual = mesDe(mes);
  const anterior = mesDe(sumarMeses(actual.desde, -1));
  const parcial = hoy >= actual.desde && hoy < actual.hasta;
  return { actual, anterior: parcial ? { ...anterior, hasta: conDia(anterior.desde, Number(hoy.slice(8))) } : anterior, parcial };
}

export interface Grupo {
  clave: string;
  /** Como lo escribiste la última vez. Vacío si no tiene comercio. */
  nombre: string;
  total: Centavos;
  anterior: Centavos;
  cantidad: number;
}

export type Agrupacion = 'categoria' | 'comercio' | 'etiqueta';

/**
 * Totales por categoría, comercio o etiqueta, de mayor a menor. Las devoluciones ya van
 * restadas. Lo que tiene varias etiquetas cuenta en cada una, y lo que no tiene, en ninguna.
 */
export function agrupar(movimientos: Movimiento[], tipo: TipoCategoria, por: Agrupacion, { actual, anterior }: Comparacion): Grupo[] {
  const devuelto = devueltoPorGasto(movimientos);
  const grupos = new Map<string, Grupo & { visto: string }>();
  const dentro = (m: Movimiento, r: Rango) => m.fecha >= r.desde && m.fecha <= r.hasta;
  for (const m of movimientos) {
    if (m.tipo !== tipo) continue;
    const ahora = dentro(m, actual);
    if (!ahora && !dentro(m, anterior)) continue;
    const neto = m.monto - (devuelto.get(m.id) ?? 0);
    const nombres = por === 'categoria' ? [m.categoriaId ?? ''] : por === 'comercio' ? [m.contraparte] : etiquetasDe(m, movimientos);
    for (const nombre of nombres) {
      // El pago de una tarjeta va aparte, aunque haya un comercio que se llame igual.
      const clave = por === 'categoria' ? nombre : m.categoriaId === PAGO_TARJETA ? `${PAGO_TARJETA} ${nombre}` : normalizar(nombre);
      const g = grupos.get(clave) ?? { clave, nombre, total: 0, anterior: 0, cantidad: 0, visto: '' };
      if (ahora) {
        g.total += neto;
        g.cantidad++;
      } else g.anterior += neto;
      if (m.fecha >= g.visto) Object.assign(g, { nombre, visto: m.fecha });
      grupos.set(clave, g);
    }
  }
  return [...grupos.values()].filter((g) => g.total > 0)
    .map(({ visto: _, ...g }) => g)
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
}

export interface ResumenMes extends Resumen {
  /** Primer día del mes. */
  mes: string;
}

/** Meses seguidos que terminan en `ultimo`, del más antiguo al más reciente. */
export const resumirMeses = (movimientos: Movimiento[], ultimo: string, cuantos: number): ResumenMes[] =>
  Array.from({ length: cuantos }, (_, i) => {
    const rango = mesDe(sumarMeses(`${ultimo.slice(0, 7)}-01`, i - cuantos + 1));
    return { mes: rango.desde, ...resumir(movimientos, rango) };
  });

export const primerMes = (movimientos: Movimiento[], hoy: string): string =>
  `${movimientos.reduce((min, m) => (m.fecha < min ? m.fecha : min), hoy).slice(0, 7)}-01`;
