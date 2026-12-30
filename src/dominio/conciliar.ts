import { bancoDeCuenta } from './bancos';
import { calcularSaldos, efectos, normalizar, palabrasComercio, recordar, sugerir } from './calculos';
import { etiquetaComercio, etiquetasPara } from './etiquetas';
import type { Extracto, FilaExtracto } from './extractos';
import { diasEntre, SIN_HORA, sumarDias } from './fechas';
import { conCambios, nuevoId } from './operaciones';
import type { Cambio, Categoria, Centavos, Cuenta, Datos, ExtractoGuardado, Id, Medio, Movimiento, TipoCategoria } from './tipos';

/** Categorías de lo que viene de un extracto y aún no clasificas. Van archivadas: no se ofrecen al registrar. */
export const SIN_CLASIFICAR: Record<TipoCategoria, Id> = { gasto: 'cat-sin-clasificar', ingreso: 'cat-sin-clasificar-ingreso' };
export const esSinClasificar = (id: Id | null): boolean => id === SIN_CLASIFICAR.gasto || id === SIN_CLASIFICAR.ingreso;

/** Lo que un renglón es para el banco, sin importar a quién le pagaste. */
export type Clase = 'gmf' | 'comision' | 'interes' | 'retiro' | 'compra' | 'traslado' | 'otro';

const CLASES: Array<[Clase, RegExp]> = [
  ['gmf', /\b4 ?x ?(1 ?000|mil)\b|\bgmf\b|\bgravamen\b|\bimpto? gobierno\b/],
  ['comision', /\bcuota (de )?manejo\b|\bcomision(es)?\b|\b(cobro|iva) (de )?(iva|servicio|comision|cuota|uso|transferencia|retiro)\b/],
  ['interes', /\b(intereses|rendimientos?)\b/],
  ['retiro', /\bretiros?\b|\b(avance|disposicion) (en )?(cajero|efectivo)\b/],
  ['compra', /\bcompras?\b|\bpse\b|\bpagos? (en|qr|con)\b/],
  ['traslado', /\btransf|\benvio\b|\benviaste\b|\bllave\b|\bbre ?-?b\b|\btraslado\b|\brecib|\babono\b|\bconsignacion\b|\brecarga\b/],
];
export function claseDe(f: Pick<FilaExtracto, 'descripcion' | 'monto'>): Clase {
  const texto = normalizar(f.descripcion).replace(/[^a-z0-9-]+/g, ' ');
  const clase = CLASES.find(([, patron]) => patron.test(texto))?.[0] ?? 'otro';
  if (clase === 'interes') return f.monto > 0 ? clase : 'otro';
  if ((clase === 'gmf' || clase === 'comision' || clase === 'retiro') && f.monto > 0) return 'otro';
  return clase;
}

const PREFIJOS = [
  /^(compra|pago)s? (?:con (?:tarjeta|td|tc) )?(?:debito |credito )?(?:intl |internacional |nacional )?(?:en |a |de |por |con )?(?:linea |internet |establecimiento |comercio )?(?:pse |qr |pos |tc |td )?(?:en |a |de )?/i,
  /^(?:transferencia|transf|transfer|traslado|envio|env[ií]o)s?\.? (?:virtual |inmediata |otros? bancos? |bre-?b )?(?:(?:cta|cuenta|suc(?:ursal)?|virtual)\b ?)*(?:enviad[ao] |recibid[ao] )?(?:a la llave |a |para |de |desde |hacia |por )?/i,
  /^(?:enviaste|recibiste|recib[ií]|te envi[oó]|abono|consignaci[oó]n|dep[oó]sito|recarga) (?:transferencia |desde |de |a |en |por |pse )*/i,
];
/** "PANADERIA LA 14" se lee mejor como "Panaderia La 14". Las siglas y los nombres ya escritos se respetan. */
const sinGritar = (t: string): string => (/\p{Ll}/u.test(t) ? t
  : t.replace(/\p{L}[\p{L}\d]*/gu, (p) => (p.length > 1 && !/[AEIOUÁÉÍÓÚÜY]/.test(p) ? p : p[0]! + p.slice(1).toLowerCase())));
/** El comercio o la persona, sin "COMPRA EN" ni números de documento. */
export function contraparteDe(descripcion: string): string {
  const limpia = descripcion.replace(/(^|\s)[#*]*\d{4,}(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  for (const p of PREFIJOS) {
    const resto = limpia.replace(p, '').replace(/^[\s:*\-.]+/, '').trim();
    if (resto !== limpia && /\p{L}{2}/u.test(resto)) return sinGritar(resto.slice(0, 60));
  }
  return sinGritar(limpia.slice(0, 60));
}

export interface Pareja {
  fila: FilaExtracto;
  /** El otro lado, que ya está en la app en otra cuenta tuya. */
  otro: Movimiento;
}

export interface Plan {
  extracto: Extracto;
  cuenta: Cuenta;
  nuevas: FilaExtracto[];
  /** Ya los habías registrado. */
  repetidas: Array<{ fila: FilaExtracto; movimiento: Movimiento }>;
  /** Plata que pasó entre dos cuentas tuyas. */
  parejas: Pareja[];
  /** Están en la app con esa cuenta y esas fechas, pero no en el extracto. */
  soloEnApp: Movimiento[];
  /** Ajustes de saldo y 4x1000 calculado que el extracto reemplaza por lo real. */
  reemplazados: Movimiento[];
  /** Lo que la app dice que hay hoy. No cambia. */
  saldoHoy: Centavos;
  /** El banco no cobró 4x1000 aunque salió dinero. */
  sinGmf: boolean;
}

const efectoEn = (m: Movimiento, cuentaId: Id): Centavos => efectos(m).reduce((s, [id, v]) => (id === cuentaId ? s + v : s), 0);
const PUENTE = 'ext-puente-';
const esPuente = (m: Movimiento): boolean => m.id.startsWith(PUENTE);
/** Días que puede tardar el banco en registrar algo que ya anotaste. */
const HOLGURA = 3;

export function planear(extracto: Extracto, cuenta: Cuenta, datos: Datos): Plan {
  const { desde, hasta, filas } = extracto;
  const propios = datos.movimientos.filter((m) => !esPuente(m) && efectoEn(m, cuenta.id) !== 0);
  const dentro = (m: Movimiento, dias = 0) => m.fecha >= sumarDias(desde, -dias) && m.fecha <= sumarDias(hasta, dias);
  const calculado = (m: Movimiento) => m.tipo === 'ajuste' || m.cargo === 'gmf';
  const reemplazados = propios.filter((m) => calculado(m) && dentro(m));

  const libres = new Set(propios.filter((m) => !calculado(m) && dentro(m, HOLGURA)));
  const repetidas: Plan['repetidas'] = [];
  // Lo que ya salió en otro extracto solo es el mismo si el banco le puso la misma fecha.
  const vistos = new Map(datos.extractos.filter((e) => e.cuentaId === cuenta.id).flatMap((e) => Object.entries(e.vistos)));
  const cerca = (m: Movimiento, fila: FilaExtracto, dias: number) =>
    vistos.has(m.id) ? dias === 0 && vistos.get(m.id) === fila.fecha : Math.abs(diasEntre(m.fecha, fila.fecha)) === dias;
  // Primero los de la misma fecha: así un pago igual al día siguiente no le quita su pareja.
  let faltan = filas;
  for (let dias = 0; dias <= HOLGURA; dias++) {
    const siguen: FilaExtracto[] = [];
    for (const fila of faltan) {
      const movimiento = [...libres].find((m) => {
        const valor = efectoEn(m, cuenta.id);
        // Antes de guardar centavos la app redondeaba al peso.
        const igual = valor === fila.monto || (valor % 100 === 0 && Math.sign(valor) === Math.sign(fila.monto) && Math.abs(valor - fila.monto) < 100);
        return igual && cerca(m, fila, dias);
      });
      if (movimiento) { libres.delete(movimiento); repetidas.push({ fila, movimiento }); } else siguen.push(fila);
    }
    faltan = siguen;
  }

  // El otro lado de una transferencia propia: mismo valor al revés, en otra cuenta tuya y casi el mismo día.
  const otras = new Set(datos.cuentas.filter((c) => c.id !== cuenta.id && c.tipo !== 'efectivo').map((c) => c.id));
  const candidatos = new Set(datos.movimientos.filter((m) => otras.has(m.cuentaId) && (m.tipo === 'gasto' || m.tipo === 'ingreso') && esSinClasificar(m.categoriaId) && dentro(m, HOLGURA)));
  const parejas: Pareja[] = [];
  const nuevas: FilaExtracto[] = [];
  for (const fila of faltan) {
    const clase = claseDe(fila);
    const otro = clase === 'traslado' || clase === 'otro'
      ? [...candidatos].filter((m) => efectoEn(m, m.cuentaId) === -fila.monto && Math.abs(diasEntre(m.fecha, fila.fecha)) <= 1)
        .sort((a, b) => Math.abs(diasEntre(a.fecha, fila.fecha)) - Math.abs(diasEntre(b.fecha, fila.fecha)))[0]
      : undefined;
    if (otro) { candidatos.delete(otro); parejas.push({ fila, otro }); } else nuevas.push(fila);
  }
  const salidas = filas.filter((f) => f.monto < 0);
  return {
    extracto, cuenta, nuevas, repetidas, parejas, reemplazados,
    // El último día de un extracto suele repetirse como el primero del siguiente.
    soloEnApp: [...libres].filter((m) => dentro(m) && !vistos.has(m.id)),
    saldoHoy: calcularSaldos(datos.cuentas, datos.movimientos).get(cuenta.id) ?? 0,
    sinGmf: salidas.length >= 3 && !cuenta.exentaGmf && cuenta.tipo !== 'tarjeta' && !filas.some((f) => claseDe(f) === 'gmf'),
  };
}

const medioDe = (clase: Clase, descripcion: string, cuenta: Cuenta): Medio =>
  /\bpse\b/i.test(descripcion) ? 'pse' : bancoDeCuenta(cuenta.nombre) === 'nequi' ? 'nequi' : clase === 'compra' ? 'tarjeta' : cuenta.tipo === 'banco' ? 'transferencia' : 'otro';

function categoriaNueva(tipo: TipoCategoria, creado: string): Categoria {
  return { id: SIN_CLASIFICAR[tipo], tipo, nombre: 'Sin clasificar', icono: 'puntos', color: 'gris', orden: 999, archivada: true, creado };
}

const vacio = (id: Id, creado: string) => ({
  id, hora: SIN_HORA, categoriaId: null, contraparte: '', medio: null, cuentaDestinoId: null, nota: '', cuotas: null, vinculoId: null, cargo: null,
  motivoDevolucion: null, clasePrestamo: null, fijo: false, etiquetas: [] as string[], recurrenteId: null, creado, actualizado: creado,
});

/**
 * Guarda el extracto sin mover el saldo de hoy: lo que había al empezar sale del extracto, y lo
 * que quede sin explicar entre los extractos y hoy se anota como un solo ajuste.
 */
export function guardarExtracto(plan: Plan, sinPareja: Set<Movimiento>, datos: Datos, hoy: string, creado = new Date().toISOString()): Cambio[] {
  const { extracto, cuenta } = plan;
  const cambios: Cambio[] = [];
  const id = `ext-${cuenta.id}-${extracto.desde}-${extracto.hasta}`;
  const activa = (c: Id) => datos.categorias.some((x) => x.id === c);
  const usadas = new Set<TipoCategoria>();
  const sinClasificar = (tipo: TipoCategoria): Id => { usadas.add(tipo); return SIN_CLASIFICAR[tipo]; };
  const efectivo = datos.cuentas.filter((c) => c.tipo === 'efectivo' && !c.archivada && c.id !== cuenta.id).sort((a, b) => a.orden - b.orden)[0];

  const crear = (fila: FilaExtracto): Movimiento => {
    const clase = claseDe(fila);
    const base = { ...vacio(`ext-${nuevoId()}`, creado), fecha: fila.fecha, hora: fila.hora, monto: Math.abs(fila.monto), cuentaId: cuenta.id, nota: fila.descripcion.slice(0, 200) };
    if (clase === 'retiro' && efectivo) return { ...base, tipo: 'transferencia', cuentaDestinoId: efectivo.id, medio: 'efectivo' };
    if (clase === 'gmf') return { ...base, tipo: 'gasto', categoriaId: datos.ajustes.categoriaGmfId, contraparte: '4x1000' };
    if (clase === 'comision') return { ...base, tipo: 'gasto', categoriaId: datos.ajustes.categoriaComisionId, contraparte: contraparteDe(fila.descripcion) };
    const tipo: TipoCategoria = fila.monto > 0 ? 'ingreso' : 'gasto';
    const contraparte = contraparteDe(fila.descripcion);
    return {
      ...base, tipo, contraparte, medio: medioDe(clase, fila.descripcion, cuenta),
      categoriaId: clase === 'interes' && activa('cat-otros-ingresos') ? 'cat-otros-ingresos' : sinClasificar(tipo),
      etiquetas: tipo === 'gasto' ? etiquetasPara(datos.movimientos, contraparte, clase === 'compra') : [],
    };
  };

  const movimientos = new Map(datos.movimientos.map((m) => [m.id, m]));
  const poner = (antes: Movimiento | null, despues: Movimiento | null) => {
    cambios.push({ almacen: 'movimientos', antes, despues });
    if (despues) movimientos.set(despues.id, despues); else if (antes) movimientos.delete(antes.id);
  };
  const vistos: Record<Id, string> = {};
  for (const m of plan.reemplazados) poner(m, null);
  for (const { fila, movimiento: m } of plan.repetidas) {
    // El banco sabe los centavos exactos y, en los bordes del período, la fecha que cuenta.
    const fecha = m.fecha < extracto.desde || m.fecha > extracto.hasta ? fila.fecha : m.fecha;
    vistos[m.id] = fila.fecha;
    // Una transferencia también mueve la otra cuenta: su monto se deja como está.
    const monto = m.tipo === 'transferencia' ? m.monto : Math.abs(fila.monto);
    if (m.monto !== monto || fecha !== m.fecha) poner(m, { ...m, monto, fecha, actualizado: creado });
  }
  let aEfectivo = 0;
  for (const fila of [...plan.nuevas, ...plan.parejas.filter((p) => sinPareja.has(p.otro)).map((p) => p.fila)]) {
    const m = crear(fila);
    vistos[m.id] = fila.fecha;
    if (m.tipo === 'transferencia') aEfectivo += m.monto;
    poner(null, m);
  }
  for (const { fila, otro } of plan.parejas) {
    if (sinPareja.has(otro)) continue;
    vistos[otro.id] = fila.fecha;
    const sale = fila.monto < 0;
    poner(otro, {
      ...otro, tipo: 'transferencia', categoriaId: null, etiquetas: [], fijo: false, contraparte: '', medio: 'transferencia', actualizado: creado,
      cuentaId: sale ? cuenta.id : otro.cuentaId, cuentaDestinoId: sale ? otro.cuentaId : cuenta.id,
    });
  }
  // Lo que retiraste en esos meses ya se gastó: el efectivo de hoy no cambia.
  if (aEfectivo && efectivo) {
    poner(null, { ...vacio(`ext-efectivo-${nuevoId()}`, creado), tipo: 'ajuste', monto: -aEfectivo, fecha: extracto.hasta > hoy ? hoy : extracto.hasta, cuentaId: efectivo.id, nota: `Efectivo que retiraste de ${cuenta.nombre} en este extracto. No hay detalle de en qué se fue.` });
  }
  for (const tipo of usadas) if (!activa(SIN_CLASIFICAR[tipo])) cambios.push({ almacen: 'categorias', antes: null, despues: categoriaNueva(tipo, creado) });

  const previo = datos.extractos.find((e) => e.id === id) ?? null;
  const guardado: ExtractoGuardado = { id, cuentaId: cuenta.id, desde: extracto.desde, hasta: extracto.hasta, inicial: extracto.inicial, final: extracto.final, vistos, creado };
  cambios.push({ almacen: 'extractos', antes: previo, despues: guardado });
  const extractos = [...datos.extractos.filter((e) => e.cuentaId === cuenta.id && e.id !== id), guardado];
  cambios.push(...tenderPuentes(cuenta, extractos, [...movimientos.values()], plan.saldoHoy, hoy, creado));
  return cambios;
}

export interface PorImportar {
  extracto: Extracto;
  cuentaId: Id | null;
  /** Posición de las filas que parecían entre tus cuentas y dijiste que no. */
  separadas: number[];
}

/** Planea varios extractos en orden: cada uno ya cuenta con lo que trajo el anterior. */
export function planearVarios(lista: PorImportar[], datos: Datos, hoy: string): { planes: Array<Plan | null>; cambios: Cambio[] } {
  const planes: Array<Plan | null> = lista.map(() => null);
  const cambios: Cambio[] = [];
  let actuales = datos;
  const orden = lista.map((_, i) => i).sort((a, b) => lista[a]!.extracto.desde.localeCompare(lista[b]!.extracto.desde) || a - b);
  for (const i of orden) {
    const { extracto, cuentaId, separadas } = lista[i]!;
    const cuenta = actuales.cuentas.find((c) => c.id === cuentaId);
    if (!cuenta) continue;
    const plan = planear(extracto, cuenta, actuales);
    planes[i] = plan;
    const aparte = new Set(plan.parejas.filter((p) => separadas.includes(extracto.filas.indexOf(p.fila))).map((p) => p.otro));
    const suyos = guardarExtracto(plan, aparte, actuales, hoy);
    cambios.push(...suyos);
    actuales = conCambios(actuales, suyos);
  }
  return { planes, cambios };
}

/** Hace que cada extracto empiece con su saldo y que hoy siga habiendo `saldoHoy`. */
function tenderPuentes(cuenta: Cuenta, extractos: ExtractoGuardado[], movimientos: Movimiento[], saldoHoy: Centavos, hoy: string, creado: string): Cambio[] {
  const cambios: Cambio[] = movimientos.filter((m) => esPuente(m) && m.cuentaId === cuenta.id).map((m) => ({ almacen: 'movimientos', antes: m, despues: null }));
  const propios = movimientos.filter((m) => !esPuente(m) && efectoEn(m, cuenta.id) !== 0);
  const hastaAntesDe = (fecha: string) => propios.reduce((s, m) => (m.fecha < fecha ? s + efectoEn(m, cuenta.id) : s), 0);
  const conSaldo = extractos.filter((e) => e.inicial !== null).sort((a, b) => a.desde.localeCompare(b.desde));
  let { saldoInicial } = cuenta;
  let puentes = 0;
  const puente = (monto: Centavos, fecha: string) => {
    if (!monto) return;
    puentes += monto;
    cambios.push({ almacen: 'movimientos', antes: null, despues: { ...vacio(`${PUENTE}${cuenta.id}-${fecha}`, creado), tipo: 'ajuste', monto, fecha, cuentaId: cuenta.id, nota: 'Diferencia entre tus extractos y el saldo de la app. Al importar los meses que faltan se recalcula.' } });
  };
  conSaldo.forEach((e, i) => {
    const antes = hastaAntesDe(e.desde);
    if (i === 0 && !propios.some((m) => m.fecha < e.desde)) saldoInicial = e.inicial!;
    else if (i === 0 || e.desde > conSaldo[i - 1]!.hasta) puente(e.inicial! - (saldoInicial + antes + puentes), sumarDias(e.desde, -1));
  });
  const ultimo = extractos.reduce((max, e) => (e.hasta > max ? e.hasta : max), '');
  const total = saldoInicial + propios.reduce((s, m) => s + efectoEn(m, cuenta.id), 0) + puentes;
  const siguiente = sumarDias(ultimo, 1);
  puente(saldoHoy - total, siguiente < hoy ? siguiente : hoy);
  if (saldoInicial !== cuenta.saldoInicial) cambios.push({ almacen: 'cuentas', antes: cuenta, despues: { ...cuenta, saldoInicial } });
  // Un puente que queda igual que antes no se toca dos veces.
  return unirCambios(cambios);
}

/** Borrar y crear el mismo registro es un solo cambio. */
function unirCambios(cambios: Cambio[]): Cambio[] {
  const lista: Cambio[] = [];
  for (const c of cambios) {
    const i = c.despues ? lista.findIndex((x) => x.almacen === c.almacen && !x.despues && x.antes?.id === c.despues!.id) : -1;
    if (i >= 0) lista[i] = { ...c, antes: lista[i]!.antes } as Cambio;
    else lista.push(c);
  }
  return lista;
}

/** Cuenta que le corresponde a un extracto: la única de ese banco. */
export function cuentaDelExtracto(e: Extracto, cuentas: Cuenta[]): Cuenta | null {
  if (!e.banco) return null;
  const suyas = cuentas.filter((c) => !c.archivada && c.tipo !== 'efectivo' && c.tipo !== 'tarjeta' && bancoDeCuenta(c.nombre) === e.banco);
  return suyas.length === 1 ? suyas[0]! : null;
}

/** Categoría habitual de cadenas y tipos de comercio conocidos. Solo es una sugerencia. */
const HABITUALES: Array<[string, RegExp]> = [
  ['mercado', /\b(exito|carulla|jumbo|olimpica|d1|ara|oxxo|makro|pricesmart|metro|surtimax|supermercado|minimercado|mercado|merka\w*|fruver|carniceria|panaderia)\b/],
  ['restaurantes', /\b(rappi|uber eats|didi food|mc ?donald\w*|kfc|starbucks|juan valdez|crepes|restaurante|cafe|cafeteria|pizza|pizzeria|burger|hamburguesas?|asadero|comidas|frisby|kokoriko|corral|subway|dominos?)\b/],
  ['transporte', /\b(uber|didi|cabify|indrive|terpel|primax|texaco|esso|mobil|eds|estacion de servicio|parqueadero|parking|peaje|transmilenio|metro de medellin|taxi|avianca|latam|wingo)\b/],
  ['suscripciones', /\b(netflix|spotify|youtube|disney|hbo ?max|max com|prime video|apple com|itunes|google|openai|chatgpt|microsoft|playstation|icloud)\b/],
  ['servicios', /\b(claro|movistar|tigo|wom|etb|codensa|enel|epm|vanti|gases|acueducto|aire|electricaribe|afinia|triple a|energia|directv)\b/],
  ['salud', /\b(farmatodo|cruz verde|drogueria|drogas|farmacia|clinica|hospital|eps|laboratorio|odonto\w*|medic\w*)\b/],
  ['hogar', /\b(homecenter|sodimac|ikea|alkosto|ktronix|dollarcity|ferreteria|jumbo hogar)\b/],
  ['ropa', /\b(shein|zara|koaj|arturo calle|decathlon|adidas|nike|h m|falabella|gef|studio f)\b/],
  ['ocio', /\b(cine|cinemark|cinepolis|procinal|bar|discoteca|teatro|steam|tuboleta|eticket)\b/],
  ['educacion', /\b(universidad|colegio|icetex|platzi|udemy|libreria|panamericana)\b/],
  ['salario', /\b(nomina|salario|sueldo)\b/],
];

export interface GrupoSinClasificar {
  clave: string;
  nombre: string;
  tipo: TipoCategoria;
  movimientos: Movimiento[];
  total: Centavos;
  sugerida: Categoria | null;
}

/** Lo que falta clasificar de los extractos, junto por comercio o persona. El que más suma va primero. */
export function gruposSinClasificar(datos: Datos): GrupoSinClasificar[] {
  return agruparPendientes(datos.movimientos).map((g) => ({ ...g, sugerida: sugerencia(g, datos) }));
}
const agruparPendientes = recordar((movimientos: Movimiento[]): Array<Omit<GrupoSinClasificar, 'sugerida'>> => {
  const grupos = new Map<string, Omit<GrupoSinClasificar, 'sugerida'>>();
  for (const m of movimientos) {
    if (!esSinClasificar(m.categoriaId) || (m.tipo !== 'gasto' && m.tipo !== 'ingreso')) continue;
    const etiqueta = m.tipo === 'gasto' ? etiquetaComercio(m.contraparte, []) : null;
    const nombre = etiqueta?.conocida ? etiqueta.nombre : m.contraparte;
    const clave = `${m.tipo}|${etiqueta?.conocida ? normalizar(nombre) : palabrasComercio(m.contraparte).slice(0, 3).join(' ') || normalizar(nombre)}`;
    const g = grupos.get(clave) ?? { clave, nombre, tipo: m.tipo, movimientos: [], total: 0 };
    g.movimientos.push(m);
    g.total += m.monto;
    grupos.set(clave, g);
  }
  return [...grupos.values()].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
});

function sugerencia(g: Omit<GrupoSinClasificar, 'sugerida'>, datos: Datos): Categoria | null {
  const antes = sugerir(datos.movimientos, datos.categorias, g.tipo, g.movimientos[0]!.contraparte);
  if (antes) return antes.categoria;
  const texto = normalizar(`${g.nombre} ${g.movimientos[0]!.contraparte} ${g.movimientos[0]!.nota}`).replace(/[^a-z0-9]+/g, ' ');
  const id = HABITUALES.find(([, patron]) => patron.test(texto))?.[0];
  return datos.categorias.find((c) => c.id === `cat-${id}` && c.tipo === g.tipo && !c.archivada) ?? null;
}

export const clasificarGrupo = (g: Pick<GrupoSinClasificar, 'movimientos'>, categoria: Categoria, actualizado = new Date().toISOString()): Cambio[] =>
  g.movimientos.map((m) => ({ almacen: 'movimientos', antes: m, despues: { ...m, categoriaId: categoria.id, actualizado } }));

/**
 * Era plata entre dos cuentas tuyas. El saldo de hoy de la otra cuenta no cambia: si no sabías de
 * ese movimiento, es que antes había distinto.
 */
export function pasarAPropias(movimientos: Movimiento[], otra: Cuenta, actualizado = new Date().toISOString()): Cambio[] {
  const cambios: Cambio[] = movimientos.map((m) => ({
    almacen: 'movimientos', antes: m,
    despues: {
      ...m, tipo: 'transferencia', categoriaId: null, etiquetas: [], fijo: false, contraparte: '', medio: 'transferencia', actualizado,
      cuentaId: m.tipo === 'gasto' ? m.cuentaId : otra.id, cuentaDestinoId: m.tipo === 'gasto' ? otra.id : m.cuentaId,
    },
  }));
  const neto = movimientos.reduce((s, m) => s + (m.tipo === 'gasto' ? m.monto : -m.monto), 0);
  if (neto) cambios.push({ almacen: 'cuentas', antes: otra, despues: { ...otra, saldoInicial: otra.saldoInicial - neto } });
  return cambios;
}
