import type { Duda, Frase, Operacion, Pesos, ReglaBanco } from './tipos';
import { diasEntre, enBogota, esFechaValida, esHoraValida, type FechaHora } from './fechas';
import { interpretarMonto } from './montos';

/**
 * Lectura de SMS, siempre en el dispositivo. Los mensajes se tratan como texto:
 * nunca se abre un enlace y los números de cuenta se ocultan antes de guardar.
 */

/** Minúsculas y sin tildes, conservando la posición de cada letra. */
export const plegar = (t: string): string =>
  t.replace(/[^\x00-\x7f]/g, (c) => c.normalize('NFD')[0] ?? c).toLowerCase();

const LARGO_MAXIMO = 1000;

/** Quita enlaces y oculta números de 7 o más dígitos que no sean un monto. */
export function limpiarSms(texto: string): string {
  return texto
    .normalize('NFC')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:ly|co|com|me|link|page|gl)\/\S+/gi, '[enlace]')
    .replace(/\d{7,}/g, (numero, i: number, todo: string) =>
      /(?:[\d$.,'’]|COP|\$ |COP )$/i.test(todo.slice(Math.max(0, i - 4), i)) ? numero : '***')
    .slice(0, LARGO_MAXIMO)
    .trim();
}

export type Motivo = 'clave' | 'rechazada' | 'publicidad';
export const NOMBRE_MOTIVO_IGNORAR: Record<Motivo, string> = {
  clave: 'Código o clave',
  rechazada: 'Transacción no realizada',
  publicidad: 'Publicidad',
};

const PALABRA_CLAVE = String.raw`(?:codigo|clave|contrasena|otp|token|pin)`;
const CLAVE = new RegExp([
  // "Tu código es 123456", "clave dinámica: 123456"
  String.raw`\b${PALABRA_CLAVE}(?: (?:de|para|unico|dinamica|temporal|seguridad|verificacion|acceso|ingreso|su|tu|la|el|compra|transaccion)\b)*(?: es|:)? *#? *(?:\d{4,8}\b|\*{3})`,
  // "123456 es tu código"
  String.raw`\b\d{4,8} es (?:tu|su|el) ${PALABRA_CLAVE}\b`,
  String.raw`\bcodigo de (?:verificacion|seguridad|activacion)\b`,
  String.raw`\bclave (?:dinamica|temporal)\b`,
].join('|'));
const RECHAZADA = /\b(?:rechazad|declinad|denegad|negad|fallid)[oa]s?\b|\bno (?:(?:fue|ha sido|es|fueron) )?(?:exitos|aprobad|autorizad|realizad|procesad|completad)[oa]s?\b|\bno (?:se pudo|se puede|pudo|pudimos|fue posible) (?:realizar|procesar|completar|hacer)|\bno se (?:realizo|completo|proceso)\b|\b(?:fondos|saldo|cupo) insuficientes?\b/;
const PUBLICIDAD = /\b(?:promocion(?:es)?|oferta|descuentos?|sorteo|participa|gana(?:te)?|aprovecha|pre-?aprobad[oa]|solicital[oa]|adquiere|inscribete|bono de|hasta (?:el )?\d+ ?%|\d+ ?% (?:de )?(?:dcto|descuento|off)|t&c|aplican (?:tyc|terminos|condiciones))/;
/** Verbos de algo que ya ocurrió: una promoción habla en futuro o en imperativo. */
const HECHOS: Array<[Operacion, RegExp]> = [
  ['pago_tarjeta', /\b(?:pago|abono) (?:de|a) (?:(?:tu|su|la) )?tarjeta de credito\b|\b(?:pagaste|pago|abono)\b[^.\n]{0,60}\b(?:a|de) (?:tu|su|la) tarjeta de credito\b/],
  ['retiro', /\b(?:retiraste|retiro)\b/],
  ['compra', /\b(?:compraste|compra)\b/],
  ['recibo', /\b(?:recibiste|recibio|te (?:envio|enviaron|transfirio|transfirieron|consigno|consignaron|abonaron|pagaron)|consignacion|abono|abonamos)\b/],
  ['envio', /\b(?:transferiste|enviaste|transferencia|envio)\b/],
  ['pago', /\b(?:pagaste|pago)\b/],
];
const REALIZADA = /\b(?:compraste|retiraste|recibiste|transferiste|enviaste|pagaste|te (?:envio|enviaron|transfirio|transfirieron|consigno|consignaron)|exitos[oa]|aprobad[oa]|realizad[oa])\b/;

/** Mensajes que no son un movimiento. Se muestran en la vista previa, no se borran en silencio. */
export function motivoIgnorar(texto: string): Motivo | null {
  const t = plegar(texto);
  if (RECHAZADA.test(t)) return 'rechazada';
  // Muchos avisos reales terminan con "no compartas tu clave".
  const ocurrio = REALIZADA.test(t) && buscarMontos(t).length > 0;
  if (CLAVE.test(t) && !ocurrio) return 'clave';
  if (PUBLICIDAD.test(t) && !ocurrio) return 'publicidad';
  return null;
}

const NUMERO = String.raw`\d[\d.,'’]*\d|\d`;
const EXTRANJERA = String.raw`usd|us\$|eur|€|dolares|euros`;
const HUECOS: Record<string, string> = {
  monto: String.raw`((?:cop|\$)?\s*(?:${NUMERO}))(?![.,'’]?\d)(?!\s*(?:${EXTRANJERA}))(?:\s*(?:cop|pesos)\b)?`,
  fecha: String.raw`(\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4})`,
  hora: String.raw`(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?\s?m\b\.?)?)`,
};
export const NOMBRES_HUECO = ['monto', 'persona', 'comercio', 'fecha', 'hora', '...'] as const;

type Campo = 'monto' | 'contraparte' | 'fecha' | 'hora';
interface Compilada { patron: RegExp; campos: Campo[]; abierta: boolean }

/** Convierte una frase con huecos en un patrón. Devuelve un texto si la frase no sirve. */
export function compilarFrase(plantilla: string): Compilada | string {
  const limpia = plantilla.normalize('NFC').replace(/\{\s*(?:…|\.{3})\s*\}|…|\.{3}/g, '{...}').trim();
  if (limpia.length > 240) return 'La frase es muy larga. Deja solo la parte que importa.';
  const piezas = limpia.split(/(\{[^{}]*\})/).filter((p) => p !== '');
  const huecos = piezas.filter((p) => p.startsWith('{')).map((p) => plegar(p.slice(1, -1)).trim());
  const raro = huecos.find((h) => !(NOMBRES_HUECO as readonly string[]).includes(h));
  if (raro !== undefined) return `No conozco el hueco {${raro}}.`;
  if (huecos.length > 12 || huecos.filter((h) => h === '...').length > 5) return 'La frase tiene demasiados huecos.';
  if (huecos.filter((h) => h === 'monto').length !== 1) return 'La frase necesita un solo {monto}.';
  if (huecos.filter((h) => h === 'persona' || h === 'comercio').length > 1) return 'Usa un solo {persona} o {comercio}.';
  if (!piezas.some((p) => !p.startsWith('{') && /[a-z]{3}/.test(plegar(p)))) return 'Agrega alguna palabra fija del mensaje.';

  const campos: Campo[] = [];
  let fuente = '';
  let abierta = false;
  piezas.forEach((pieza, i) => {
    const nombre = pieza.startsWith('{') ? plegar(pieza.slice(1, -1)).trim() : null;
    abierta = false;
    if (nombre === null) {
      const antesDeSalto = /^\{\s*\.\.\.\s*\}$/.test(piezas[i + 1] ?? '');
      const literal = plegar(antesDeSalto ? pieza.trimEnd() : pieza);
      const cuerpo = literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      fuente += (/^\w/.test(literal) ? '\\b' : '') + cuerpo + (/\w$/.test(literal) ? '\\b' : '');
    } else if (nombre === '...') {
      fuente += '[\\s\\S]*?';
    } else if (nombre === 'persona' || nombre === 'comercio') {
      campos.push('contraparte');
      abierta = i === piezas.length - 1;
      fuente += abierta ? '([^.,;\\n]{1,80})' : '([^\\n]{1,80}?)';
    } else {
      campos.push(nombre as Campo);
      fuente += HUECOS[nombre]!;
    }
  });
  return { patron: new RegExp(fuente, 'd'), campos, abierta };
}

/**
 * Frases que sirven para cualquier banco. Son aproximaciones escritas sin SMS
 * reales: las de cada banco, que se agregan en la app, tienen prioridad.
 */
export const FRASES_GENERALES: Frase[] = [
  { operacion: 'pago_tarjeta', plantilla: 'pagaste {monto} {...} a tu tarjeta de credito' },
  { operacion: 'pago_tarjeta', plantilla: 'pagaste {monto} {...} de tu tarjeta de credito' },
  { operacion: 'pago_tarjeta', plantilla: 'pago {...} por {monto} a tu tarjeta de credito' },
  { operacion: 'pago_tarjeta', plantilla: 'pago de tarjeta de credito {...} por {monto}' },
  { operacion: 'pago_tarjeta', plantilla: 'pago de tu tarjeta de credito {...} por {monto}' },
  { operacion: 'recibo', plantilla: 'recibiste {monto} de {persona}' },
  { operacion: 'recibo', plantilla: 'recibiste {...} por {monto} de {persona}' },
  { operacion: 'recibo', plantilla: 'recibiste {...} de {persona} por {monto}' },
  { operacion: 'recibo', plantilla: 'recibiste {...} por {monto}' },
  { operacion: 'recibo', plantilla: 'recibiste {monto}' },
  { operacion: 'recibo', plantilla: '{persona} te envio {monto}' },
  { operacion: 'recibo', plantilla: '{persona} te transfirio {monto}' },
  { operacion: 'recibo', plantilla: 'consignacion {...} por {monto}' },
  { operacion: 'compra', plantilla: 'compraste {monto} en {comercio}' },
  { operacion: 'compra', plantilla: 'compraste {...} en {comercio} por {monto}' },
  { operacion: 'compra', plantilla: 'compra {...} por {monto} en {comercio}' },
  { operacion: 'compra', plantilla: 'compra {...} en {comercio} por {monto}' },
  { operacion: 'retiro', plantilla: 'retiraste {monto}' },
  { operacion: 'retiro', plantilla: 'retiro {...} por {monto}' },
  { operacion: 'envio', plantilla: 'transferiste {monto} a {persona}' },
  { operacion: 'envio', plantilla: 'transferiste {monto} {...} a {persona}' },
  { operacion: 'envio', plantilla: 'enviaste {monto} a {persona}' },
  { operacion: 'envio', plantilla: 'transferencia exitosa {...} por {monto} a {persona}' },
  { operacion: 'envio', plantilla: 'transferencia {...} por {monto} {...} a {persona}' },
  { operacion: 'envio', plantilla: 'transferencia exitosa a {persona} por {monto}' },
  { operacion: 'pago', plantilla: 'pagaste {monto} a {persona}' },
  { operacion: 'pago', plantilla: 'pagaste {monto} en {comercio}' },
  { operacion: 'pago', plantilla: 'pago {...} por {monto} a {persona}' },
  { operacion: 'pago', plantilla: 'pago {...} a {persona} por {monto}' },
];

const compiladas = new Map<string, Compilada | string>();
function obtener(plantilla: string): Compilada | string {
  let c = compiladas.get(plantilla);
  if (!c) compiladas.set(plantilla, (c = compilarFrase(plantilla)));
  return c;
}

/** Recorta lo que sigue al nombre: "ANA el 12/05/2026 desde tu cuenta" → "ANA". */
function limpiarContraparte(texto: string, abierta: boolean): string {
  let t = texto.replace(/\s+/g, ' ').trim();
  // "Mi Banco: Ana" al comienzo del mensaje.
  t = t.slice(t.lastIndexOf(': ') + 1).trim();
  if (abierta) {
    const corte = plegar(t).search(/\s(?:el \d{1,4}[/.-]|\d{1,2}[/-]\d{1,2}[/-]|desde (?:tu|su|la|el)\b|con (?:tu|su|t\.|tarjeta|cargo)|en (?:tu|su) (?:cuenta|tarjeta|deposito|producto)|a (?:tu|su) (?:cuenta|deposito)|a las \d|hoy\b|ref\b|por \$)/);
    if (corte > 0) t = t.slice(0, corte);
  }
  return t.replace(/^[\s\-–:"“]+|[\s\-–:"”]+$/g, '').slice(0, 80);
}

/** Montos con signo o nombre de moneda; si no hay, números agrupados en miles. */
function buscarMontos(plegado: string): Array<{ texto: string; extranjera: boolean }> {
  const sinFechas = plegado.replace(/\d{1,4}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}:\d{2}/g, ' ');
  const hallados: Array<{ texto: string; extranjera: boolean }> = [];
  const patron = new RegExp(String.raw`(${EXTRANJERA}|cop|\$)?\s*(${NUMERO})(?:\s*(${EXTRANJERA}|cop|pesos)\b)?`, 'g');
  for (const [, antes = '', numero, despues = ''] of sinFechas.matchAll(patron)) {
    if (!antes && !despues && !/^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?$/.test(numero!)) continue;
    const extranjera = [antes, despues].some((x) => new RegExp(`^(?:${EXTRANJERA})$`).test(x));
    if (!hallados.some((h) => h.texto === numero)) hallados.push({ texto: numero!, extranjera });
  }
  return hallados;
}

/** Bancos y billeteras frecuentes en Colombia: solo para mostrar el nombre sin configurar nada. */
const BANCOS = [
  'Bancolombia', 'Nequi', 'Daviplata', 'Davivienda', 'BBVA', 'Banco de Bogotá', 'Banco de Occidente', 'Banco Popular',
  'AV Villas', 'Colpatria', 'Banco Caja Social', 'Itaú', 'Banco Falabella', 'Nubank', 'Lulo', 'RappiCard', 'RappiPay',
  'Movii', 'dale!', 'Banco Agrario', 'Bancoomeva', 'Pichincha', 'Serfinanza', 'GNB Sudameris', 'Ualá', 'Global66',
];

const palabras = (plegado: string): string => ` ${plegado.replace(/[^a-z0-9!]+/g, ' ').trim()} `;
/** Posición de una palabra o nombre completo dentro del mensaje, o -1. */
const posicion = (plegado: string, nombre: string): number =>
  (plegar(nombre).trim() ? palabras(plegado).indexOf(palabras(plegar(nombre))) : -1);

const primero = <T,>(lista: T[], donde: (x: T) => number): T | null =>
  lista.map((x) => ({ x, i: donde(x) })).filter((p) => p.i >= 0).sort((a, b) => a.i - b.i)[0]?.x ?? null;

/** Regla del banco que se nombra primero: el comercio suele ir después. */
export const reglaPara = (texto: string, reglas: ReglaBanco[]): ReglaBanco | null => {
  const t = plegar(texto);
  return primero(reglas, (r) => {
    const halladas = r.palabras.map((p) => posicion(t, p)).filter((i) => i >= 0);
    return halladas.length ? Math.min(...halladas) : -1;
  });
};

function interpretarFecha(texto: string, recibido: FechaHora): string | null {
  const [a, b, c] = texto.split(/[/.-]/) as [string, string, string];
  const crear = (anio: string, mes: string, dia: string) =>
    `${anio.length === 2 ? `20${anio}` : anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
  const posibles = (a.length === 4 ? [crear(a, b, c)] : [crear(c, b, a), crear(c, a, b)])
    .filter((f) => esFechaValida(f) && f <= recibido.fecha);
  // En Colombia va primero el día. Solo se cambia si la otra lectura cae junto a la fecha de recibo.
  return posibles.find((f) => diasEntre(f, recibido.fecha) <= 2) ?? posibles[0] ?? null;
}

function interpretarHora(texto: string): string | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?/.exec(texto);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3] === 'p' && h < 12) h += 12;
  if (m[3] === 'a' && h === 12) h = 0;
  const hora = `${String(h).padStart(2, '0')}:${m[2]}`;
  return esHoraValida(hora) ? hora : null;
}

export interface Lectura {
  texto: string;
  ignorar: Motivo | null;
  operacion: Operacion | null;
  monto: Pesos | null;
  contraparte: string;
  banco: string;
  fuente: string;
  fecha: string;
  hora: string;
  dudas: Duda[];
  /** Frase que coincidió, para mostrarla en el probador. */
  frase: Frase | null;
}

/** Sin `recibido` se lee un mensaje de cualquier día. `soloFrase` prueba una frase sin usar las demás. */
export function leerSms(original: string, reglas: ReglaBanco[], llegada?: FechaHora, soloFrase?: Frase): Lectura {
  const recibido = llegada ?? enBogota();
  const texto = limpiarSms(original);
  const plegado = plegar(texto);
  const regla = reglaPara(texto, reglas);
  const dudas = new Set<Duda>();
  const lectura: Lectura = {
    texto, ignorar: motivoIgnorar(texto), operacion: null, monto: null, contraparte: '',
    banco: regla?.nombre ?? primero(BANCOS, (b) => posicion(plegado, b)) ?? '', fuente: '', ...recibido, dudas: [], frase: null,
  };
  const propia = /\b(?:tu|su)\b[^.\n]{0,40}?\*+\s?(\d{4})\b/.exec(plegado) ?? /\*+\s?(\d{4})\b/.exec(plegado);
  lectura.fuente = [lectura.banco, propia && `*${propia[1]}`].filter(Boolean).join(' ');

  let montoTexto: string | null = null;
  let fechaTexto = /(?<!\d)\d{1,4}[/-]\d{1,2}[/-]\d{2,4}(?!\d)/.exec(plegado)?.[0] ?? null;
  let horaTexto = new RegExp(HUECOS.hora!).exec(plegado)?.[1] ?? null;
  for (const frase of soloFrase ? [soloFrase] : [...(regla?.frases ?? []), ...FRASES_GENERALES]) {
    const c = obtener(frase.plantilla);
    if (typeof c === 'string') continue;
    const m = c.patron.exec(plegado) as (RegExpExecArray & { indices?: Array<[number, number]> }) | null;
    if (!m?.indices) continue;
    lectura.operacion = frase.operacion;
    lectura.frase = frase;
    c.campos.forEach((campo, i) => {
      const [desde, hasta] = m.indices![i + 1]!;
      const valor = texto.slice(desde, hasta);
      if (campo === 'monto') montoTexto = valor;
      else if (campo === 'contraparte') lectura.contraparte = limpiarContraparte(valor, c.abierta);
      else if (campo === 'fecha') fechaTexto = valor;
      else horaTexto = plegar(valor);
    });
    break;
  }

  if (montoTexto === null) {
    dudas.add('interpretacion');
    lectura.operacion = HECHOS.find(([, p]) => p.test(plegado))?.[0] ?? null;
    const montos = buscarMontos(plegado);
    if (montos.length === 1 && !montos[0]!.extranjera) montoTexto = montos[0]!.texto;
    else dudas.add(montos.some((m) => m.extranjera) ? 'moneda' : 'monto');
  }
  if (montoTexto !== null) {
    const m = interpretarMonto(montoTexto);
    lectura.monto = m.valor;
    if (m.estado !== 'seguro') dudas.add('monto');
  }
  if (fechaTexto) {
    const fecha = interpretarFecha(fechaTexto, recibido);
    if (fecha) {
      lectura.fecha = fecha;
      lectura.hora = (horaTexto && interpretarHora(horaTexto)) ?? recibido.hora;
      if (llegada && diasEntre(fecha, recibido.fecha) > 3) dudas.add('fecha');
    } else {
      dudas.add('fecha');
    }
  }
  lectura.dudas = [...dudas];
  return lectura;
}

/** Propone una frase a partir de un SMS: cambia los datos por huecos y deja las palabras fijas. */
export function proponerFrase(lectura: Lectura): Frase {
  const { texto } = lectura;
  const plegado = plegar(texto);
  const marcas: Array<{ desde: number; hasta: number; hueco: string }> = [];
  const marcar = (desde: number, largo: number, hueco: string) => {
    const hasta = desde + largo;
    if (desde >= 0 && largo > 0 && !marcas.some((m) => desde < m.hasta && hasta > m.desde)) marcas.push({ desde, hasta, hueco });
  };
  if (lectura.contraparte) marcar(plegado.indexOf(plegar(lectura.contraparte)), lectura.contraparte.length, lectura.operacion === 'compra' ? '{comercio}' : '{persona}');
  const fecha = /(?<!\d)\d{1,4}[/-]\d{1,2}[/-]\d{2,4}(?!\d)/.exec(plegado);
  if (fecha) marcar(fecha.index, fecha[0].length, '{fecha}');
  const hora = new RegExp(HUECOS.hora!).exec(plegado);
  if (hora) marcar(hora.index, hora[0].trimEnd().length, '{hora}');
  for (const m of plegado.matchAll(/\*+\s?\d*/g)) marcar(m.index, m[0].length, '{...}');
  const monto = [...plegado.matchAll(new RegExp(String.raw`(?:cop|\$)\s*(?:${NUMERO})|\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?`, 'g'))]
    .find((m) => interpretarMonto(m[0]).valor === lectura.monto);
  if (monto) marcar(monto.index, monto[0].length, '{monto}');
  marcas.sort((a, b) => a.desde - b.desde);

  const verbo = HECHOS.map(([, p]) => p.exec(plegado)?.index ?? -1).filter((i) => i >= 0);
  const inicio = Math.min(...verbo, marcas.find((m) => m.hueco !== '{...}')?.desde ?? texto.length, texto.length);
  const utiles = marcas.filter((m) => m.desde >= inicio);
  const fin = [...utiles].reverse().find((m) => m.hueco !== '{...}')?.hasta ?? texto.length;
  let plantilla = '';
  let i = inicio;
  for (const m of utiles) {
    if (m.desde >= fin) break;
    plantilla += texto.slice(i, m.desde) + m.hueco;
    i = m.hasta;
  }
  return { operacion: lectura.operacion ?? 'compra', plantilla: (plantilla + texto.slice(i, fin)).replace(/\s+/g, ' ').trim() };
}

/** Inventados: ningún banco se llama así ni envía estos mensajes. */
export const EJEMPLOS_FICTICIOS = [
  'Banco Ficticio: Compraste $45.900 en TIENDA EJEMPLO con tu T.Deb *0000, el 05/01/2026 a las 14:32.',
  'Banco Ficticio: Transferiste $50,000.00 desde tu cuenta *0000 a PERSONA PRUEBA el 05/01/2026 a las 9:15 a.m.',
  'Banco Ficticio: Recibiste una transferencia por COP 200.000,00 de PERSONA PRUEBA en tu cuenta *0000.',
  'Banco Ficticio: Retiraste $100.000 en CAJERO EJEMPLO el 05/01/2026.',
  'Banco Ficticio: tu compra por $80.000 en TIENDA EJEMPLO fue rechazada.',
  'Banco Ficticio: 123456 es tu código de verificación. No lo compartas.',
];
