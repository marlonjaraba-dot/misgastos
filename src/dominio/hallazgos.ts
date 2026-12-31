import { devueltoPorGasto, normalizar, palabrasComercio, resumir } from './calculos';
import { esSinClasificar } from './conciliar';
import { etiquetaComercio, tieneEtiqueta } from './etiquetas';
import { diasEntre, mesCorto, mesDe, soloMes, sumarMeses, type Rango } from './fechas';
import { alPeso, formatearPesos } from './montos';
import { deMisCuentas } from './tarjetas';
import type { Centavos, Datos, Id, Movimiento } from './tipos';

export type ClaseHallazgo = 'ahorro' | 'categoria' | 'comercio' | 'sube' | 'baja' | 'cobro' | 'pequenas' | 'banco' | 'meta' | 'clasificar';

export interface Hallazgo {
  clave: string;
  clase: ClaseHallazgo;
  titulo: string;
  detalle: string;
  /** Bueno, para revisar o solo un dato. */
  tono: 'bien' | 'ojo' | 'dato';
  accion?: { texto: string; ruta: string };
}

/** Meses que se miran: los últimos completos con gastos. Si no hay ninguno, el que va en curso. */
export interface Base {
  /** Primer día de cada mes, del más antiguo al más reciente. */
  meses: string[];
  completos: boolean;
  rango: Rango;
}

const MESES_MAXIMOS = 6;
/** Con menos gastos que estos, un mes no dice cómo gastas. */
const GASTOS_MINIMOS = 4;
/** Un extracto puede traer un solo día del mes anterior: eso no es un mes. */
const DIAS_MINIMOS = 14;

const enMes = (m: Movimiento): string => `${m.fecha.slice(0, 7)}-01`;

export function baseDe(movimientos: Movimiento[], hoy: string): Base | null {
  const actual = mesDe(hoy).desde;
  const veces = new Map<string, number>();
  for (const m of movimientos) if (m.tipo === 'gasto' && !m.cargo) veces.set(enMes(m), (veces.get(enMes(m)) ?? 0) + 1);
  const primera = movimientos.reduce((min, m) => (m.fecha < min ? m.fecha : min), hoy);
  const abarca = (mes: string): number => {
    const fechas = movimientos.filter((m) => enMes(m) === mes).map((m) => m.fecha).sort();
    return diasEntre(fechas[0]!, fechas.at(-1)!);
  };
  let meses = [...veces].filter(([mes, n]) => mes < actual && n >= GASTOS_MINIMOS).map(([mes]) => mes).sort();
  const llenos = meses.filter((mes) => abarca(mes) >= DIAS_MINIMOS);
  if (llenos.length) meses = llenos;
  // El mes en que empezaste no está completo, salvo que sea lo único que hay.
  if (meses.length > 1 && meses[0] === `${primera.slice(0, 7)}-01` && Number(primera.slice(8)) > 7) meses = meses.slice(1);
  meses = meses.slice(-MESES_MAXIMOS);
  if (meses.length) return { meses, completos: true, rango: { desde: meses[0]!, hasta: mesDe(meses.at(-1)!).hasta } };
  return (veces.get(actual) ?? 0) >= GASTOS_MINIMOS ? { meses: [actual], completos: false, rango: { desde: actual, hasta: hoy } } : null;
}

export function describirBase({ meses, completos }: Base): string {
  const conAnio = (mes: string) => `${mesCorto(mes)} de ${mes.slice(0, 4)}`;
  if (!completos) return 'Con lo que va de este mes. Con meses completos será más preciso.';
  if (meses.length === 1) return `Con lo de ${soloMes(meses[0]!)} de ${meses[0]!.slice(0, 4)}.`;
  const [desde, hasta] = [meses[0]!, meses.at(-1)!];
  const entre = desde.slice(0, 4) === hasta.slice(0, 4) ? `${soloMes(desde)} a ${soloMes(hasta)} de ${hasta.slice(0, 4)}` : `${conAnio(desde)} a ${conAnio(hasta)}`;
  const seguidos = sumarMeses(desde, meses.length - 1) === hasta;
  return seguidos ? `Promedios de ${meses.length} meses completos, de ${entre}.` : `Promedios de ${meses.length} meses con datos, de ${entre}. Entre ellos hay meses sin movimientos o incompletos.`;
}

interface Comercio { nombre: string; total: Centavos; movimientos: Movimiento[] }

function porComercio(gastos: Movimiento[], neto: (m: Movimiento) => Centavos): Comercio[] {
  const mapa = new Map<string, Comercio>();
  for (const m of gastos) {
    if (!m.contraparte) continue;
    const e = etiquetaComercio(m.contraparte, []);
    const clave = e?.conocida ? normalizar(e.nombre) : palabrasComercio(m.contraparte).slice(0, 3).join(' ') || normalizar(m.contraparte);
    const c = mapa.get(clave) ?? { nombre: e?.conocida ? e.nombre : m.contraparte, total: 0, movimientos: [] };
    c.total += neto(m);
    c.movimientos.push(m);
    mapa.set(clave, c);
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Filtro del historial que muestra justo esos movimientos, o lo más parecido. */
function rutaComercio(c: Comercio, rango: Rango): string {
  const [primero] = c.movimientos;
  const filtro: Record<string, string> = c.movimientos.every((m) => normalizar(m.contraparte) === normalizar(primero!.contraparte)) ? { comercio: primero!.contraparte }
    : c.movimientos.every((m) => tieneEtiqueta(m.etiquetas, c.nombre)) ? { etiqueta: c.nombre } : { texto: palabrasComercio(c.nombre)[0] ?? c.nombre };
  return `movimientos?${new URLSearchParams({ ...filtro, tipo: 'gasto', ...rango })}`;
}

/** No dependen de lo que decidas cada semana: no se propone recortarlos. */
const NECESARIOS = new Set(['cat-vivienda', 'cat-servicios', 'cat-salud', 'cat-educacion', 'cat-comisiones', 'cat-gmf']);
const PEQUENA = 20_000_00;
const porcentaje = (parte: number, total: number): number => Math.round((parte * 100) / total);
const veces = (n: number): string => (n === 1 ? '1 compra' : `${n} compras`);

/** Lo que más ayuda a decidir, de mayor a menor importancia. */
export function hallazgos(datos: Datos, hoy: string): Hallazgo[] {
  const base = baseDe(datos.movimientos, hoy);
  if (!base) return [];
  const { meses, completos, rango } = base;
  const n = meses.length;
  const suyos = new Set(meses);
  const devuelto = devueltoPorGasto(datos.movimientos);
  const neto = (m: Movimiento): Centavos => m.monto - (devuelto.get(m.id) ?? 0);
  const dentro = datos.movimientos.filter((m) => suyos.has(enMes(m)) && m.fecha <= hoy);
  const gastos = dentro.filter((m) => m.tipo === 'gasto' && neto(m) > 0);
  const sumar = (lista: Movimiento[]) => lista.reduce((s, m) => s + neto(m), 0);
  const total = sumar(gastos);
  if (total <= 0) return [];
  // El ahorro es lo que de verdad queda en tus cuentas: la tarjeta cuenta cuando la pagas.
  const propios = deMisCuentas(datos);
  const [ingresos, sale] = meses.map((mes) => resumir(propios, mesDe(mes))).reduce(([a, b], r) => [a + r.ingresos, b + r.gastos], [0, 0]) as [number, number];
  const alMes = (v: Centavos): string => (completos ? `${formatearPesos(alPeso(v / n))} al mes` : `${formatearPesos(alPeso(v))} este mes`);
  const lista: Hallazgo[] = [];

  const sinClasificar = gastos.filter((m) => esSinClasificar(m.categoriaId));
  const falta = porcentaje(sumar(sinClasificar), total);
  if (falta >= 10) {
    lista.push({
      clave: 'clasificar', clase: 'clasificar', tono: 'ojo', titulo: `Falta clasificar el ${falta}\u00a0% de tus gastos`,
      detalle: 'Hasta que digas en qué fueron, lo demás es aproximado.', accion: { texto: 'Clasificar', ruta: 'extractos/clasificar' },
    });
  }

  if (ingresos > 0 && completos) {
    const queda = ingresos - sale;
    const parte = porcentaje(Math.abs(queda), ingresos);
    lista.push(queda >= 0
      ? {
        clave: 'ahorro', clase: 'ahorro', tono: parte >= 10 ? 'bien' : 'ojo', titulo: `Te queda el ${parte}\u00a0% de lo que recibes`,
        detalle: `Recibes ${alMes(ingresos)} y gastas ${formatearPesos(alPeso(sale / n))}.${parte < 10 ? ' Una meta común es guardar al menos el 10\u00a0%.' : ''}`,
      }
      : { clave: 'ahorro', clase: 'ahorro', tono: 'ojo', titulo: `Gastas ${alMes(-queda)} más de lo que recibes`, detalle: `Recibes ${formatearPesos(alPeso(ingresos / n))} y gastas ${formatearPesos(alPeso(sale / n))}. Si falta registrar ingresos, agrégalos.` });
  }

  const { categoriaGmfId, categoriaComisionId } = datos.ajustes;
  const delBanco = (id: Id | null) => id === categoriaGmfId || id === categoriaComisionId;
  const grupos = new Map<Id, Movimiento[]>();
  // Lo que cobra el banco tiene su propio hallazgo.
  for (const m of gastos) if (m.categoriaId && !esSinClasificar(m.categoriaId) && !delBanco(m.categoriaId)) grupos.set(m.categoriaId, [...(grupos.get(m.categoriaId) ?? []), m]);
  const categorias = [...grupos]
    .map(([id, movimientos]) => ({ id, nombre: datos.categorias.find((c) => c.id === id)?.nombre ?? 'Sin categoría', movimientos, total: sumar(movimientos) }))
    .sort((a, b) => b.total - a.total);
  const [mayor, segunda, tercera] = categorias;
  if (mayor && falta < 50) {
    const tres = tercera ? porcentaje(mayor.total + segunda!.total + tercera.total, total) : 0;
    lista.push({
      clave: 'categoria', clase: 'categoria', tono: 'dato', titulo: `${mayor.nombre} es el ${porcentaje(mayor.total, total)}\u00a0% de tus gastos`,
      detalle: `${alMes(mayor.total)}.${tercera ? ` Con ${segunda!.nombre} y ${tercera.nombre} suman el ${tres}\u00a0%.` : ''}`,
      accion: { texto: 'Ver', ruta: `movimientos?${new URLSearchParams({ tipo: 'gasto', categoriaId: mayor.id, ...rango })}` },
    });
  }

  // El arriendo casi siempre es lo más grande: interesa el comercio donde decides cada vez.
  // Una transferencia sin clasificar puede ser para cualquiera, y Bre-B es el medio, no la tienda.
  const esTienda = (m: Movimiento) => !/^bre-?b\b/i.test(m.contraparte) && !(esSinClasificar(m.categoriaId) && m.medio !== 'tarjeta' && m.medio !== 'pse');
  const comercios = porComercio(gastos.filter((m) => esTienda(m) && !m.fijo && !m.cargo && !(m.categoriaId && NECESARIOS.has(m.categoriaId))), neto);
  const tienda = comercios.find((c) => c.movimientos.length >= 2);
  if (tienda) {
    lista.push({
      clave: 'comercio', clase: 'comercio', tono: 'dato', titulo: `Donde más compras es ${tienda.nombre}`,
      detalle: `${alMes(tienda.total)}. En total, ${veces(tienda.movimientos.length)} por ${formatearPesos(alPeso(tienda.total))}.`,
      accion: { texto: 'Ver', ruta: rutaComercio(tienda, rango) },
    });
  }

  // El último mes completo frente al promedio de los anteriores.
  if (n >= 3) {
    const ultimo = meses.at(-1)!;
    const cambios = categorias.map((c) => {
      const ahora = sumar(c.movimientos.filter((m) => enMes(m) === ultimo));
      const antes = (c.total - ahora) / (n - 1);
      return { c, ahora, antes, cambio: ahora - antes };
    }).filter((x) => x.antes > 0 && Math.abs(x.cambio) >= 30_000_00 && Math.abs(x.cambio) >= x.antes * 0.2).sort((a, b) => b.cambio - a.cambio);
    const sube = cambios[0];
    const baja = cambios.at(-1);
    const detalle = (x: (typeof cambios)[number]) => `${formatearPesos(alPeso(x.ahora))} en ${soloMes(ultimo)}. Lo normal eran ${formatearPesos(alPeso(x.antes))}.`;
    const accion = (x: (typeof cambios)[number]) => ({ texto: 'Ver', ruta: `movimientos?${new URLSearchParams({ tipo: 'gasto', categoriaId: x.c.id, ...mesDe(ultimo) })}` });
    if (sube && sube.cambio > 0) lista.push({ clave: 'sube', clase: 'sube', tono: 'ojo', titulo: `${sube.c.nombre} subió ${porcentaje(sube.cambio, sube.antes)}\u00a0%`, detalle: detalle(sube), accion: accion(sube) });
    if (baja && baja.cambio < 0) lista.push({ clave: 'baja', clase: 'baja', tono: 'bien', titulo: `${baja.c.nombre} bajó ${porcentaje(-baja.cambio, baja.antes)}\u00a0%`, detalle: detalle(baja), accion: accion(baja) });
  }

  const recortable = categorias.map((c) => ({ ...c, total: sumar(c.movimientos.filter((m) => !m.fijo)) }))
    .filter((c) => !NECESARIOS.has(c.id)).sort((a, b) => b.total - a.total)[0];
  if (recortable && completos && recortable.total / n >= 50_000_00) {
    const conPresupuesto = datos.presupuestos.some((p) => p.categoriaId === recortable.id);
    lista.push({
      clave: 'meta', clase: 'meta', tono: 'dato', titulo: `Si bajas ${recortable.nombre} un 10\u00a0%, ahorras ${formatearPesos(alPeso((recortable.total / n) * 1.2))} al año`,
      detalle: `Hoy son ${alMes(recortable.total)}. ${conPresupuesto ? 'Ya tienes un presupuesto: puedes bajarlo un poco.' : 'Un presupuesto te avisa antes de pasarte.'}`,
      accion: { texto: conPresupuesto ? 'Ver presupuesto' : 'Poner presupuesto', ruta: 'presupuesto' },
    });
  }

  const chicas = gastos.filter((m) => !m.fijo && !m.cargo && neto(m) <= PEQUENA && !(m.categoriaId && NECESARIOS.has(m.categoriaId)));
  if (chicas.length / n >= 8 && sumar(chicas) >= total * 0.03) {
    lista.push({
      clave: 'pequenas', clase: 'pequenas', tono: 'dato', titulo: `Las compras pequeñas suman ${alMes(sumar(chicas))}`,
      detalle: `Son ${Math.round(chicas.length / n)} de hasta ${formatearPesos(PEQUENA)}${completos ? ' cada mes' : ''}. Casi no se notan una por una.`,
      accion: { texto: 'Ver', ruta: `movimientos?${new URLSearchParams({ tipo: 'gasto', maximo: String(PEQUENA), ...rango })}` },
    });
  }

  lista.push(...cobrosMensuales(datos, hoy));

  const gmf = sumar(gastos.filter((m) => m.categoriaId === categoriaGmfId));
  const comisiones = sumar(gastos.filter((m) => m.categoriaId === categoriaComisionId));
  if (completos && (gmf + comisiones) / n >= 5_000_00) {
    const sinExencion = gmf > 0 && !datos.cuentas.some((c) => c.exentaGmf && !c.archivada);
    lista.push({
      clave: 'banco', clase: 'banco', tono: 'ojo', titulo: `Los bancos te cobran ${alMes(gmf + comisiones)}`,
      detalle: `${formatearPesos(alPeso(gmf / n))} de 4x1000 y ${formatearPesos(alPeso(comisiones / n))} de comisiones: ${formatearPesos(alPeso(((gmf + comisiones) / n) * 12))} al año.${sinExencion ? ' Pregunta en tu banco si puedes marcar tu cuenta como exenta de 4x1000.' : ''}`,
      accion: { texto: 'Ver', ruta: `movimientos?${new URLSearchParams({ tipo: 'gasto', categoriaId: gmf >= comisiones ? categoriaGmfId : categoriaComisionId, ...rango })}` },
    });
  }
  return lista;
}

/** Cobros que se repiten cada mes por un valor parecido y que aún no están en Recurrentes. */
export function cobrosMensuales(datos: Datos, hoy: string): Hallazgo[] {
  const desde = sumarMeses(mesDe(hoy).desde, -MESES_MAXIMOS);
  const { categoriaGmfId, categoriaComisionId } = datos.ajustes;
  const gastos = datos.movimientos.filter((m) => m.tipo === 'gasto' && !m.cargo && !m.recurrenteId && m.fecha >= desde && m.fecha <= hoy && m.categoriaId !== categoriaGmfId && m.categoriaId !== categoriaComisionId);
  const ya = datos.recurrentes.map((r) => normalizar(etiquetaComercio(r.contraparte, [])?.nombre ?? r.contraparte));
  return porComercio(gastos, (m) => m.monto).flatMap((c): Hallazgo[] => {
    const suyos = [...c.movimientos].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const ultimo = suyos.at(-1)!;
    const seguidos = suyos.every((m, i) => i === 0 || Math.abs(diasEntre(suyos[i - 1]!.fecha, m.fecha) - 30.5) <= 5);
    const parecidos = suyos.every((m) => Math.abs(m.monto - ultimo.monto) <= ultimo.monto * 0.1);
    if (suyos.length < 3 || !seguidos || !parecidos || diasEntre(ultimo.fecha, hoy) > 40) return [];
    if (ya.includes(normalizar(etiquetaComercio(c.nombre, [])?.nombre ?? c.nombre))) return [];
    return [{
      clave: `cobro-${ultimo.id}`, clase: 'cobro', tono: 'dato', titulo: `${c.nombre} se cobra cada mes`,
      detalle: `${formatearPesos(ultimo.monto)}, unos ${formatearPesos(alPeso(ultimo.monto * 12))} al año. Si no lo usas, cancélalo. Si sí, ponlo en Recurrentes para que la app lo espere.`,
      accion: { texto: 'Agregar', ruta: `recurrentes?desde=${ultimo.id}` },
    }];
  }).slice(0, 3);
}
