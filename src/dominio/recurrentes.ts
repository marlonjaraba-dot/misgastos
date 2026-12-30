import { normalizar } from './calculos';
import { conDia, diasEntre, esFechaValida, mesDe, SIN_HORA, sumarDias, sumarMeses } from './fechas';
import { etiquetasPara } from './etiquetas';
import { alPeso, esMontoValido } from './montos';
import { conGmf } from './gmf';
import { cargosDe, guardarMovimiento, nuevoId, porOrden, type Borrador } from './operaciones';
import type { Cambio, Datos, Frecuencia, Movimiento, Centavos, Recurrente } from './tipos';

const MESES: Partial<Record<Frecuencia, number>> = { mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
/** Veces que ocurre al mes, en promedio. */
const VECES_AL_MES: Record<Frecuencia, number> = {
  semanal: 52 / 12, catorcenal: 26 / 12, quincenal: 2, mensual: 1, bimestral: 1 / 2, trimestral: 1 / 3, semestral: 1 / 6, anual: 1 / 12,
};

/**
 * Fecha que sigue a otra. La quincena cae el día elegido y 15 días antes o después:
 * con el 15 o el 30 son el 15 y el 30; con el 31, el 15 y el último día del mes.
 */
export function siguienteFecha(fecha: string, frecuencia: Frecuencia, dia: number): string {
  if (frecuencia === 'semanal') return sumarDias(fecha, 7);
  if (frecuencia === 'catorcenal') return sumarDias(fecha, 14);
  if (frecuencia === 'quincenal') {
    const primero = dia === 31 ? 15 : dia > 15 ? dia - 15 : dia;
    const segundo = dia === 31 ? 31 : primero + 15;
    const candidatas = [conDia(fecha, primero), conDia(fecha, segundo)];
    return candidatas.find((f) => f > fecha) ?? sumarMeses(fecha, 1, primero);
  }
  return sumarMeses(fecha, MESES[frecuencia]!, dia);
}

const avanzar = (r: Recurrente): Recurrente => ({ ...r, proxima: siguienteFecha(r.proxima, r.frecuencia, r.dia) });

export function borradorRecurrente(r: Recurrente, movimientos: Movimiento[]): Borrador {
  return {
    tipo: r.tipo, monto: r.monto, fecha: r.proxima, hora: SIN_HORA, categoriaId: r.categoriaId, contraparte: r.contraparte,
    medio: r.medio, cuentaId: r.cuentaId, cuentaDestinoId: null, nota: '', cuotas: null, vinculoId: null,
    motivoDevolucion: 'comercio', clasePrestamo: 'preste', comision: 0, gmf: 0, fijo: r.fijo, recurrenteId: r.id,
    etiquetas: r.tipo === 'gasto' ? etiquetasPara(movimientos, r.contraparte, false) : [],
  };
}

/** Días de diferencia en los que otro movimiento puede ser ese mismo pago. */
export const DIAS_CERCA = 5;
const cerca = (r: Recurrente) => (r.frecuencia === 'semanal' || r.frecuencia === 'catorcenal' ? 2 : DIAS_CERCA);

/** Un movimiento que ya registraste y que puede ser este pago: evita contarlo dos veces. */
export function yaRegistrado(r: Recurrente, movimientos: Movimiento[]): Movimiento | null {
  const persona = normalizar(r.contraparte);
  const lejos = (m: Movimiento) => Math.abs(diasEntre(m.fecha, r.proxima));
  return movimientos
    .filter((m) => m.tipo === r.tipo && !m.cargo && !m.recurrenteId && lejos(m) <= cerca(r)
      && (m.monto === r.monto || (persona !== '' && normalizar(m.contraparte) === persona)))
    .sort((a, b) => lejos(a) - lejos(b))[0] ?? null;
}

const utilizable = (r: Recurrente, datos: Datos): boolean =>
  datos.cuentas.some((c) => c.id === r.cuentaId && !c.archivada) && datos.categorias.some((c) => c.id === r.categoriaId && !c.archivada);

/** El ID sale del recurrente y de su fecha: dos ventanas abiertas no crean dos movimientos. */
const idOcurrencia = (r: Recurrente) => `rec-${r.id}-${r.proxima}`;

/** Registra la próxima fecha y pasa a la siguiente. */
export function registrar(r: Recurrente, datos: Datos): Cambio[] {
  const cambios: Cambio[] = [{ almacen: 'recurrentes', antes: r, despues: avanzar(r) }];
  const id = idOcurrencia(r);
  if (datos.movimientos.some((m) => m.id === id)) return cambios;
  const guardado = guardarMovimiento(conGmf(borradorRecurrente(r, datos.movimientos), datos), datos, null, id);
  return guardado.ok ? [...guardado.cambios, ...cambios] : [];
}

/** Esta vez no hubo pago: pasa a la siguiente fecha sin registrar nada. */
export const omitir = (r: Recurrente): Cambio[] => [{ almacen: 'recurrentes', antes: r, despues: avanzar(r) }];

/** Marca un movimiento ya registrado, con sus cargos, como parte del recurrente. */
export function enlazar(r: Recurrente, m: Movimiento, movimientos: Movimiento[]): Cambio[] {
  const fijo = r.tipo === 'gasto' && r.fijo;
  const { comision, gmf } = cargosDe(movimientos, m.id);
  return [
    { almacen: 'movimientos', antes: m, despues: { ...m, fijo, recurrenteId: r.id } },
    ...[comision, gmf].flatMap((c): Cambio[] => (c ? [{ almacen: 'movimientos', antes: c, despues: { ...c, fijo } }] : [])),
  ];
}

/** El movimiento que ya estaba es el pago que tocaba. */
export const vincular = (r: Recurrente, m: Movimiento, movimientos: Movimiento[]): Cambio[] => [...enlazar(r, m, movimientos), ...omitir(r)];

/** Recurrente nuevo. Con `base` toma los datos de un movimiento y empieza en la fecha que sigue. */
export function nuevoRecurrente(datos: Datos, hoy: string, base: Movimiento | null): Recurrente {
  const cuenta = datos.cuentas.filter((c) => !c.archivada).sort(porOrden)[0];
  const r: Recurrente = {
    id: nuevoId(), tipo: base?.tipo === 'ingreso' ? 'ingreso' : 'gasto', monto: base?.monto ?? 0, categoriaId: base?.categoriaId ?? '',
    contraparte: base ? base.contraparte || (datos.categorias.find((c) => c.id === base.categoriaId)?.nombre ?? '') : '',
    medio: base?.medio ?? null, cuentaId: base?.cuentaId ?? cuenta?.id ?? '', frecuencia: 'mensual',
    proxima: base?.fecha ?? hoy, dia: Number((base?.fecha ?? hoy).slice(8)), automatico: true, fijo: true, pausado: false, creado: new Date().toISOString(),
  };
  return base ? pausar(avanzar(r), false, hoy) : r;
}

/**
 * Registra los que se guardan solos y ya llegaron a su fecha, incluidos los de días
 * en que la app no se abrió. Se detiene en el primero que ya parezca registrado.
 */
export function registrarVencidos(datos: Datos, hoy: string): Cambio[] {
  return datos.recurrentes.flatMap((r) => {
    if (r.pausado || !r.automatico || !utilizable(r, datos)) return [];
    const nuevos: Cambio[] = [];
    let actual = r;
    while (actual.proxima <= hoy && !yaRegistrado(actual, datos.movimientos)) {
      const cambios = registrar(actual, datos);
      if (!cambios.length) break;
      nuevos.push(...cambios.filter((c) => c.almacen === 'movimientos'));
      actual = avanzar(actual);
    }
    return actual === r ? [] : [...nuevos, { almacen: 'recurrentes' as const, antes: r, despues: actual }];
  });
}

export interface PorConfirmar {
  recurrente: Recurrente;
  /** Ya hay uno que puede ser el mismo. */
  parecido: Movimiento | null;
}

/** Los que llegaron a su fecha y esperan respuesta, el más antiguo primero. */
export const porConfirmar = (datos: Datos, hoy: string): PorConfirmar[] =>
  datos.recurrentes
    .filter((r) => !r.pausado && r.proxima <= hoy)
    .sort((a, b) => a.proxima.localeCompare(b.proxima) || a.id.localeCompare(b.id))
    .map((recurrente) => ({ recurrente, parecido: yaRegistrado(recurrente, datos.movimientos) }));

export interface Ocurrencia {
  recurrente: Recurrente;
  fecha: string;
}

/** Todas las fechas sin resolver hasta un día, en orden. */
export function proximas(recurrentes: Recurrente[], hasta: string): Ocurrencia[] {
  return recurrentes.filter((r) => !r.pausado).flatMap((r) => {
    const lista: Ocurrencia[] = [];
    for (let x = r; x.proxima <= hasta; x = avanzar(x)) lista.push({ recurrente: r, fecha: x.proxima });
    return lista;
  }).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.recurrente.contraparte.localeCompare(b.recurrente.contraparte, 'es'));
}

export interface ResumenRecurrentes {
  /** De aquí a fin de mes, contando lo que está por confirmar. */
  porPagar: Centavos;
  porRecibir: Centavos;
  /** Lo que suman los gastos en un mes promedio. */
  alMes: Centavos;
}

export function resumirRecurrentes(recurrentes: Recurrente[], hoy: string): ResumenRecurrentes {
  const suma = (tipo: Recurrente['tipo']) =>
    proximas(recurrentes, mesDe(hoy).hasta).reduce((t, o) => t + (o.recurrente.tipo === tipo ? o.recurrente.monto : 0), 0);
  const alMes = recurrentes.reduce((t, r) => t + (r.pausado || r.tipo !== 'gasto' ? 0 : r.monto * VECES_AL_MES[r.frecuencia]), 0);
  return { porPagar: suma('gasto'), porRecibir: suma('ingreso'), alMes: alPeso(alMes) };
}

/** Al reanudar no se registran las fechas que pasaron en pausa. */
export function pausar(r: Recurrente, pausado: boolean, hoy: string): Recurrente {
  let nuevo = { ...r, pausado };
  while (!pausado && nuevo.proxima < hoy) nuevo = avanzar(nuevo);
  return nuevo;
}

/** Tope para no registrar por error años de pagos con una fecha mal escrita. */
const DIAS_ATRAS = 31;
export type ErroresRecurrente = Partial<Record<'monto' | 'categoria' | 'cuenta' | 'contraparte' | 'proxima', string>>;

export function validarRecurrente(r: Recurrente, antes: Recurrente | null, datos: Datos, hoy: string): ErroresRecurrente {
  const e: ErroresRecurrente = {};
  if (!esMontoValido(r.monto) || r.monto <= 0) e.monto = 'Escribe un monto mayor que cero.';
  if (!datos.categorias.some((c) => c.id === r.categoriaId && c.tipo === r.tipo)) e.categoria = 'Elige una categoría.';
  if (!datos.cuentas.some((c) => c.id === r.cuentaId)) e.cuenta = 'Elige una cuenta.';
  if (!r.contraparte.trim()) e.contraparte = 'Escribe un nombre para reconocerlo.';
  if (!esFechaValida(r.proxima)) e.proxima = 'Elige una fecha.';
  else if (r.proxima !== antes?.proxima && r.proxima < sumarDias(hoy, -DIAS_ATRAS)) e.proxima = 'Elige una fecha del último mes o futura.';
  return e;
}

/** Guarda el recurrente y, si es de los que se registran solos, lo que ya haya vencido. */
export function guardarRecurrente(r: Recurrente, antes: Recurrente | null, datos: Datos, hoy: string): Cambio[] {
  const limpio = { ...r, contraparte: r.contraparte.trim().replace(/\s+/g, ' '), fijo: r.tipo === 'gasto' && r.fijo };
  const vencidos = registrarVencidos({ ...datos, recurrentes: [limpio] }, hoy);
  const final = vencidos.flatMap((c) => (c.almacen === 'recurrentes' && c.despues ? [c.despues] : []))[0] ?? limpio;
  return [{ almacen: 'recurrentes', antes, despues: final }, ...vencidos.filter((c) => c.almacen !== 'recurrentes')];
}
