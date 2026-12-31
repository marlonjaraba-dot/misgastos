import { devueltoPorGasto } from './calculos';
import { diasEntre, mesDesde, semanaDe, sumarDias, type Rango } from './fechas';
import { alPeso, formatearPesos } from './montos';
import { porNombre } from './operaciones';
import type { Datos, Id, Movimiento, Periodo, Centavos, Presupuesto } from './tipos';

export const ID_GENERAL = 'general';

export const rangoPeriodo = (periodo: Periodo, fecha: string, diaInicioMes: number): Rango =>
  (periodo === 'semanal' ? semanaDe(fecha) : mesDesde(fecha, diaInicioMes));

/** Lo que descuenta del presupuesto: gastos menos devoluciones, sin los fijos. */
export function gastoVariable(movimientos: Movimiento[], rango: Rango, categoriaId: Id | null = null): Centavos {
  const devuelto = devueltoPorGasto(movimientos);
  return movimientos.reduce((t, m) => (
    m.tipo === 'gasto' && !m.fijo && m.fecha >= rango.desde && m.fecha <= rango.hasta && (categoriaId === null || m.categoriaId === categoriaId)
      ? t + m.monto - (devuelto.get(m.id) ?? 0) : t), 0);
}

export function gastoFijo(movimientos: Movimiento[], rango: Rango): Centavos {
  const devuelto = devueltoPorGasto(movimientos);
  return movimientos.reduce((t, m) => (
    m.tipo === 'gasto' && m.fijo && m.fecha >= rango.desde && m.fecha <= rango.hasta ? t + m.monto - (devuelto.get(m.id) ?? 0) : t), 0);
}

export type Nivel = 0 | 50 | 80 | 100;

export interface EstadoPresupuesto {
  presupuesto: Presupuesto;
  rango: Rango;
  gastado: Centavos;
  /** Negativo si te pasaste. */
  queda: Centavos;
  /** Hacia abajo: solo dice 100 cuando de verdad se completó. */
  porcentaje: number;
  nivel: Nivel;
  /** Días que faltan, contando hoy. */
  dias: number;
  /** Lo que puedes gastar cada día hasta el final. */
  porDia: Centavos;
}

export function estadoDe(p: Presupuesto, datos: Datos, hoy: string): EstadoPresupuesto {
  const rango = rangoPeriodo(p.periodo, hoy, datos.ajustes.diaInicioMes);
  const gastado = gastoVariable(datos.movimientos, rango, p.categoriaId);
  const queda = p.monto - gastado;
  const dias = diasEntre(hoy, rango.hasta) + 1;
  const nivel = ([100, 80, 50] as const).find((n) => gastado * 100 >= p.monto * n) ?? 0;
  return {
    presupuesto: p, rango, gastado, queda, nivel, dias,
    porcentaje: Math.floor((gastado * 100) / p.monto), porDia: queda > 0 ? Math.floor(queda / dias / 100) * 100 : 0,
  };
}

/** El general primero y después las categorías, de la A a la Z. */
export function estados(datos: Datos, hoy: string): EstadoPresupuesto[] {
  const nombres = new Map(datos.categorias.map((c) => [c.id, c]));
  const de = (e: EstadoPresupuesto) => nombres.get(e.presupuesto.categoriaId ?? '') ?? { nombre: '' };
  return datos.presupuestos.map((p) => estadoDe(p, datos, hoy)).sort((a, b) =>
    Number(b.presupuesto.categoriaId === null) - Number(a.presupuesto.categoriaId === null) || porNombre(de(a), de(b)));
}

export interface ResumenPresupuesto {
  general: EstadoPresupuesto | null;
  items: EstadoPresupuesto[];
  /** Categorías que ya llegaron a lo presupuestado. */
  ejecutados: number;
  /** De esas, las que se pasaron. */
  pasados: number;
  gastado: Centavos;
  monto: Centavos;
  queda: Centavos;
  porcentaje: number;
}

/** Todo el presupuesto en una sola barra: la del general o, si no hay, la suma de las categorías. */
export function resumirPresupuesto(lista: EstadoPresupuesto[]): ResumenPresupuesto {
  const general = lista.find((e) => e.presupuesto.categoriaId === null) ?? null;
  const items = lista.filter((e) => e !== general);
  const base = general ? [general] : items;
  const gastado = base.reduce((t, e) => t + e.gastado, 0);
  const monto = base.reduce((t, e) => t + e.presupuesto.monto, 0);
  return {
    general, items, gastado, monto, queda: monto - gastado, porcentaje: monto ? Math.floor((gastado * 100) / monto) : 0,
    ejecutados: items.filter((e) => e.queda <= 0).length, pasados: items.filter((e) => e.queda < 0).length,
  };
}

export function nombrePresupuesto(p: Presupuesto, datos: Datos): string {
  if (p.categoriaId === null) return p.periodo === 'semanal' ? 'de la semana' : 'del mes';
  return `de ${datos.categorias.find((c) => c.id === p.categoriaId)?.nombre ?? 'esta categoría'}`;
}

export function describirNivel(e: EstadoPresupuesto, datos: Datos): string {
  const de = nombrePresupuesto(e.presupuesto, datos);
  if (e.queda < 0) return `Te pasaste por ${formatearPesos(-e.queda)} del presupuesto ${de}.`;
  if (e.queda === 0) return `Completaste el presupuesto ${de}.`;
  return `Ya usaste el ${e.porcentaje}\u00a0% del presupuesto ${de}.`;
}

/** Aviso cuando un cambio hace pasar un presupuesto del 50, el 80 o el 100 %. */
export function avisoAlCruzar(antes: Datos, despues: Datos, hoy: string): string | null {
  // Al crear o cambiar un presupuesto no hay cruce: el nivel se ve en su pantalla.
  if (antes.presupuestos !== despues.presupuestos || antes.ajustes.diaInicioMes !== despues.ajustes.diaInicioMes) return null;
  const cruces = estados(despues, hoy).filter((e) => e.nivel > estadoDe(e.presupuesto, antes, hoy).nivel);
  const mayor = cruces.sort((a, b) => b.nivel - a.nivel || b.porcentaje - a.porcentaje)[0];
  return mayor ? describirNivel(mayor, despues) : null;
}

export interface Promedio {
  monto: Centavos;
  periodos: number;
}

/** Gasto promedio de los últimos períodos completos, para proponer un monto realista. */
export function promedioVariable(datos: Datos, periodo: Periodo, categoriaId: Id | null, hoy: string, maximo = 3): Promedio | null {
  const primero = datos.movimientos.reduce((min, m) => (m.fecha < min ? m.fecha : min), hoy);
  let { desde } = rangoPeriodo(periodo, hoy, datos.ajustes.diaInicioMes);
  let suma = 0;
  let periodos = 0;
  while (periodos < maximo) {
    const rango = rangoPeriodo(periodo, sumarDias(desde, -1), datos.ajustes.diaInicioMes);
    if (rango.desde < primero) break;
    suma += gastoVariable(datos.movimientos, rango, categoriaId);
    desde = rango.desde;
    periodos++;
  }
  return periodos && suma > 0 ? { monto: alPeso(suma / periodos), periodos } : null;
}
