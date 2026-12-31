import type { Duda, Frase, Operacion, Centavos, ReglaBanco } from './tipos';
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

const NO_MONTO = String.raw`(?<![\d$.,/-]|\$ |COP )`;
const NO_SIGUE = String.raw`(?![\d-]|[.,/:]\d)`;
/** Tarjetas y cuentas escritas con espacios o guiones. */
const AGRUPADOS = [
  // 4111 1111 1111 1111 y 3711 111111 11111
  new RegExp(String.raw`${NO_MONTO}\d{4}[ -](?:\d{4}[ -]\d{4}[ -]\d{1,7}|\d{6}[ -]\d{4,5})${NO_SIGUE}`, 'g'),
  // 123-456789-01
  new RegExp(String.raw`${NO_MONTO}\d{2,}(?:-\d{2,}){1,4}${NO_SIGUE}`, 'g'),
  // Con espacios podría ser cualquier cosa: solo si antes dice qué es.
  new RegExp(String.raw`(?<=\b(?:cuenta|cta|ahorros|corriente|tarjeta|producto)(?: no)?[.:#]{0,2} {0,2})\d{2,}(?: \d{2,}){2,5}${NO_SIGUE}`, 'gi'),
];
const ES_FECHA = /^(?:\d{4}-\d{2}-\d{2}|\d{2}-\d{2}-\d{2,4})(?!\d)/;
const ES_CELULAR = /^(?:57[ -]?)?3\d{2}[ -]?\d{3}[ -]?\d{4}$/;
/** "En tu cuenta 3001234567": en Nequi el celular es el número de la cuenta. */
const TRAS_CUENTA = /\b(?:cuenta|cta|tarjeta|producto)(?: no)?[.:#* ]{0,3}$/i;
const ocultarAgrupados = (texto: string): string => AGRUPADOS.reduce((t, patron) =>
  t.replace(patron, (n) => (n.replace(/\D/g, '').length < 9 || ES_FECHA.test(n) || ES_CELULAR.test(n) ? n : '***')), texto);

/**
 * Quita enlaces y oculta números de cuenta y de tarjeta. Los montos no se tocan, ni el correo o el
 * celular de la otra persona: sin ellos no se sabe a quién le pagaste.
 */
export function limpiarSms(texto: string): string {
  const sinEnlaces = texto
    // Lo que sobra no se guarda: recortarlo antes evita trabajar con un texto enorme.
    .slice(0, LARGO_MAXIMO * 4)
    .normalize('NFC')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[enlace]')
    // APPLE.COM/BILL y otros comercios se escriben así, siempre en mayúsculas.
    .replace(/\b[a-z0-9-]+\.(?:ly|co|com|me|link|page|gl)\/\S+/gi, (t) => (t === t.toUpperCase() ? t : '[enlace]'));
  return ocultarAgrupados(sinEnlaces)
    .replace(/\d{7,}/g, (numero, i: number, todo: string) => {
      const antes = todo.slice(Math.max(0, i - 16), i);
      return /(?:[\d$.,'’]|COP|\$ |COP )$/i.test(antes) || (ES_CELULAR.test(numero) && !TRAS_CUENTA.test(antes)) ? numero : '***';
    })
    .slice(0, LARGO_MAXIMO)
    // Un SMS no trae app, título ni notificación: el atajo deja solo sus separadores, como ": . . ".
    .replace(/^[\s:.]+/, '')
    .trim();
}

export type Motivo = 'clave' | 'rechazada' | 'publicidad';
export const NOMBRE_MOTIVO_IGNORAR: Record<Motivo, string> = {
  clave: 'Código o aprobación',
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
/** Pide un código o una aprobación: la compra que menciona todavía no ha ocurrido. */
const PIDE_APROBAR = /\brecibiste (?:un |el |tu )?codigo\b|\busa (?:el |tu )?(?:codigo )?\d{4,8}\b|\bpara (?:aprobar|autorizar|confirmar|validar) (?:tu|su|la|una|esta) (?:compra|transaccion|transferencia|pago|operacion)\b/;
const HECHO_PROPIO = /\b(?:compraste|retiraste|transferiste|enviaste|pagaste)\b/;
/** Los bancos no mandan enlaces ni piden aceptar un dinero que ya llegó. */
const SOSPECHOSO = /\[enlace\]|\b(?:confirmal|aceptarl|reclamal)[oa]s?\b|\bretornad[oa]s?\b|\bingres(?:a|e|ando) (?:aqui|al enlace)\b|\bcli(?:c|ck) (?:aqui|en)\b/;
const DEVUELTO = /\b(?:reversamos|reversad[oa]|reverso|anulad[oa]|reembols(?:o|amos|ado)|reintegr(?:o|amos|ado)|devolucion|te devolvi(?:mos|eron|o))\b/;
const RECHAZADA = /\b(?:rechazad|declinad|denegad|negad|fallid)[oa]s?\b|\bno (?:(?:fue|ha sido|es|fueron) )?(?:exitos|aprobad|autorizad|realizad|procesad|completad)[oa]s?\b|\bno (?:se pudo|se puede|pudo|pudimos|fue posible) (?:realizar|procesar|completar|hacer)|\bno se (?:realizo|completo|proceso)\b|\b(?:fondos|saldo|cupo) insuficientes?\b/;
const PUBLICIDAD = /\b(?:promocion(?:es)?|oferta|descuentos?|sorteo|participa|gana(?:te)?|aprovecha|pre-?aprobad[oa]|solicital[oa]|adquiere|inscribete|bono de|hasta (?:el )?\d+ ?%|\d+ ?% (?:de )?(?:dcto|descuento|off)|t&c|aplican (?:tyc|terminos|condiciones))/;
/** Verbos de algo que ya ocurrió: una promoción habla en futuro o en imperativo. */
const HECHOS: Array<[Operacion, RegExp]> = [
  ['pago_tarjeta', /\b(?:pago|abono) (?:de|a) (?:(?:tu|su|la) )?tarjeta de credito\b|\b(?:pagaste|pago|abono)\b[^.\n]{0,60}\b(?:a|de|en) (?:tu|su|la) tarjeta de credito\b/],
  ['retiro', /\b(?:retiraste|retiro|acabas de sacar)\b/],
  ['compra', /\b(?:compraste|compra)\b/],
  ['recibo', /\b(?:recibiste|recibio|te (?:envio|enviaron|transfirio|transfirieron|consigno|consignaron|abonaron|pagaron)|consignacion|abono|abonamos)\b/],
  ['envio', /\b(?:transferiste|enviaste|pasaste|transferencia|envio)\b/],
  ['pago', /\b(?:pagaste|pago)\b/],
];
const REALIZADA = /\b(?:compraste|retiraste|recibiste|transferiste|enviaste|pagaste|te (?:envio|enviaron|transfirio|transfirieron|consigno|consignaron)|exitos[oa]|aprobad[oa]|realizad[oa])\b/;

/** Mensajes que no son un movimiento. Se muestran en la vista previa, no se borran en silencio. */
export function motivoIgnorar(texto: string): Motivo | null {
  const t = plegar(texto);
  if (RECHAZADA.test(t)) return 'rechazada';
  if (PIDE_APROBAR.test(t) && !HECHO_PROPIO.test(t)) return 'clave';
  // Muchos avisos reales terminan con "no compartas tu clave".
  const ocurrio = REALIZADA.test(t) && buscarMontos(t).length > 0;
  if (CLAVE.test(t) && !ocurrio) return 'clave';
  if (PUBLICIDAD.test(t) && !ocurrio) return 'publicidad';
  return null;
}

const NUMERO = String.raw`\d[\d.,'’]*\d|\d`;
const EXTRANJERA = String.raw`usd|us\$|eur|€|dolares|euros`;
/** "Recibiste 50 puntos" no es un monto. */
const NO_ES_DINERO = String.raw`puntos|millas|cuotas|%`;
const HUECOS: Record<string, string> = {
  monto: String.raw`((?:cop|\$)?\s*(?:${NUMERO}))(?![.,'’]?\d)(?!\s*(?:${EXTRANJERA}|${NO_ES_DINERO}))(?:\s*(?:cop|pesos)\b)?`,
  fecha: String.raw`(\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4})`,
  hora: String.raw`(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?\s?m\b\.?)?)`,
};
export const NOMBRES_HUECO = ['monto', 'persona', 'comercio', 'fecha', 'hora', '...'] as const;

/** Un nombre al final de la frase llega hasta el punto, salvo en "APPLE.COM", "S.A.S" o un correo. */
const CORREO = String.raw`[\w.+-]{1,64}@[\w-]{1,60}(?:\.[\w-]{1,20}){1,3}`;
const FINAL_NOMBRE = String.raw`(?:${CORREO}|[^.,;\n]|\.(?=(?:com|co|net|org)\b|[a-z]\b)){1,80}`;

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
      // "a las 16:41" es una hora, no una persona.
      fuente += `((?!las? \\d)${abierta ? FINAL_NOMBRE : '[^\\n]{1,80}?'})`;
    } else {
      campos.push(nombre as Campo);
      fuente += HUECOS[nombre]!;
    }
  });
  return { patron: new RegExp(fuente, 'd'), campos, abierta };
}

/**
 * Frases que sirven para cualquier banco. Siguen formatos de Bancolombia, Nequi,
 * Nu y DaviPlata publicados por otros proyectos, no SMS del usuario. Si varias
 * empiezan en el mismo punto del mensaje, gana la primera de la lista. Las de
 * cada banco, que se agregan en la app, tienen prioridad.
 */
export const FRASES_GENERALES: Frase[] = [
  { operacion: 'pago_tarjeta', plantilla: 'pagaste {monto} {...} a tu tarjeta de credito' },
  { operacion: 'pago_tarjeta', plantilla: 'pagaste {monto} {...} de tu tarjeta de credito' },
  { operacion: 'pago_tarjeta', plantilla: 'pagaste {monto} en la tarjeta de credito' },
  { operacion: 'pago_tarjeta', plantilla: 'pagaste {monto} a la tarjeta de credito' },
  { operacion: 'pago_tarjeta', plantilla: 'pagaste {monto} a tu tarjeta' },
  { operacion: 'pago_tarjeta', plantilla: 'pago {...} por {monto} a tu tarjeta de credito' },
  { operacion: 'pago_tarjeta', plantilla: 'realizaste con exito el pago de tu tarjeta de credito {...} por valor de {monto}' },
  { operacion: 'pago_tarjeta', plantilla: 'pago de tarjeta de credito {...} por {monto}' },
  { operacion: 'pago_tarjeta', plantilla: 'pago de tu tarjeta de credito {...} por {monto}' },
  { operacion: 'devolucion', plantilla: 'reversamos {monto} de tu compra en {comercio}' },
  // BBVA avisa el envío desde el lado de quien lo recibe: "ANA recibió el valor de $1 que enviaste a su llave".
  { operacion: 'envio', plantilla: '{fecha} {hora} {persona} recibio el valor de {monto} que enviaste' },
  { operacion: 'envio', plantilla: 'recibio el valor de {monto} que enviaste' },
  { operacion: 'recibo', plantilla: 'recibiste {monto} de {persona}' },
  { operacion: 'recibo', plantilla: 'recibiste {monto} por bre-b de {persona}' },
  { operacion: 'recibo', plantilla: 'recibiste {monto} {...} te llego dinero de {persona}' },
  { operacion: 'recibo', plantilla: 'recibiste {...} por {monto} de {persona}' },
  { operacion: 'recibo', plantilla: 'recibiste {...} de {persona} por {monto}' },
  { operacion: 'recibo', plantilla: 'recibiste {...} por {monto}' },
  { operacion: 'recibo', plantilla: 'recibiste {monto}' },
  { operacion: 'recibo', plantilla: 'te enviaron {monto}' },
  { operacion: 'recibo', plantilla: 'te transfirieron {monto}' },
  { operacion: 'recibo', plantilla: 'te consignaron {monto}' },
  { operacion: 'recibo', plantilla: '{persona} te envio {monto}' },
  { operacion: 'recibo', plantilla: '{persona} te transfirio {monto}' },
  { operacion: 'recibo', plantilla: 'consignacion {...} por {monto}' },
  { operacion: 'compra', plantilla: 'compraste {monto} en {comercio}' },
  { operacion: 'compra', plantilla: 'compraste {...} en {comercio} por {monto}' },
  { operacion: 'compra', plantilla: 'compra {...} por {monto} en {comercio}' },
  { operacion: 'compra', plantilla: 'compra {...} en {comercio} por {monto}' },
  { operacion: 'compra', plantilla: 'compraste {monto}' },
  { operacion: 'retiro', plantilla: 'retiraste {monto}' },
  { operacion: 'retiro', plantilla: 'retiro {...} por {monto}' },
  { operacion: 'retiro', plantilla: 'acabas de sacar {monto}' },
  { operacion: 'envio', plantilla: 'transferiste {monto} a la llave {...} a {persona}' },
  { operacion: 'envio', plantilla: 'transferiste {monto} a {persona}' },
  { operacion: 'envio', plantilla: 'transferiste {monto} {...} a {persona}' },
  { operacion: 'envio', plantilla: 'transferiste {monto}' },
  { operacion: 'envio', plantilla: 'enviaste {monto} a {persona}' },
  { operacion: 'envio', plantilla: 'enviaste {monto}' },
  { operacion: 'envio', plantilla: 'pasaste {monto} a {persona}' },
  { operacion: 'envio', plantilla: 'envio de plata por {monto}' },
  { operacion: 'envio', plantilla: 'transferencia exitosa {...} por {monto} a {persona}' },
  { operacion: 'envio', plantilla: 'transferencia {...} por {monto} {...} a {persona}' },
  { operacion: 'envio', plantilla: 'transferencia exitosa a {persona} por {monto}' },
  { operacion: 'pago', plantilla: 'pagaste {monto} a {persona}' },
  { operacion: 'pago', plantilla: 'pagaste {monto} en {comercio}' },
  { operacion: 'pago', plantilla: 'pagaste {monto} por pse a {persona}' },
  { operacion: 'pago', plantilla: 'pagaste {monto} con codigo qr en {comercio}' },
  { operacion: 'pago', plantilla: 'pagaste tu factura de {comercio} por {monto}' },
  { operacion: 'pago', plantilla: 'pagaste {monto}' },
  { operacion: 'pago', plantilla: 'pago aprobado por {monto} {...} pagaste en {comercio}' },
  { operacion: 'pago', plantilla: 'pago {...} por {monto} a {persona}' },
  { operacion: 'pago', plantilla: 'pago {...} a {persona} por {monto}' },
  { operacion: 'pago', plantilla: 'pago exitoso por {monto}' },
];

const compiladas = new Map<string, Compilada | string>();
function obtener(plantilla: string): Compilada | string {
  let c = compiladas.get(plantilla);
  if (!c) compiladas.set(plantilla, (c = compilarFrase(plantilla)));
  return c;
}

/**
 * Los correos traen cada dato con su nombre: "Establecimiento: X", "Valor: $1".
 * Se leen por el nombre, sin importar el orden, las viñetas ni los saltos de línea.
 */
const OTRO_DATO = String.raw`(?=[\s•*\-]*(?:(?:establecimiento|comercio|valor|monto|hora|fecha|tarjeta|cuenta|ciudad|cuotas|numero|referencia)\b[^:\n]{0,30}:|gracias por\b)|\s*(?:\n|$))`;
const FICHA_COMERCIO = new RegExp(String.raw`\b(?:establecimiento|comercio)\s*:[\s*]*([^\s][^\n]{0,79}?)${OTRO_DATO}`, 'd');
const FICHA_MONTO = new RegExp(String.raw`\b(?:valor|monto)\b[^:\n]{0,20}:[\s*]*${HUECOS.monto}`, 'd');
function leerFicha(texto: string, plegado: string): { monto: string; contraparte: string } | null {
  const [comercio, monto] = [FICHA_COMERCIO, FICHA_MONTO].map((p) => (p.exec(plegado) as Coincidencia | null)?.indices[1]);
  return comercio && monto ? { monto: texto.slice(...monto), contraparte: limpiarContraparte(texto.slice(...comercio), false) } : null;
}

type Coincidencia = RegExpExecArray & { indices: Array<[number, number]> };
const coincidir = (frases: Frase[], plegado: string) => frases.flatMap((frase) => {
  const c = obtener(frase.plantilla);
  const m = typeof c === 'string' ? null : (c.patron.exec(plegado) as Coincidencia | null);
  return m ? [{ frase, c: c as Compilada, m }] : [];
});

/** Recorta lo que sigue al nombre: "ANA el 12/05/2026 desde tu cuenta" → "ANA". */
function limpiarContraparte(texto: string, abierta: boolean): string {
  let t = texto.replace(/\s+/g, ' ').trim();
  // "Mi Banco: Ana" al comienzo del mensaje.
  t = t.slice(t.lastIndexOf(': ') + 1).trim();
  if (abierta) {
    const corte = plegar(t).search(/\s(?:el \d{1,4}[/.-]|\d{1,2}[/-]\d{1,2}[/-]|\d{1,2}:\d{2}\b|desde (?:tu|su|la|el|cta)\b|con (?:tu|su|t\.|tarjeta|cargo|\d)|usando\b|en (?:tu|su) (?:cuenta|tarjeta|deposito|producto)|a (?:tu|su) (?:cuenta|deposito|tarjeta)|a las \d|hoy\b|ref\b|por \$)/);
    if (corte > 0) t = t.slice(0, corte);
  }
  return t.replace(/^[\s\-–:"“]+|[\s\-–:"”]+$/g, '')
    // "Envío" es el título del aviso, y "Nomina de" el motivo: no son parte del nombre.
    .replace(/^(?:env[ií]o[\s.:-]+|n[oó]mina de )/i, '')
    // Una llave o cuenta oculta es igual para todos: no sirve para reconocer a nadie.
    .replace(/^la (?:llave|cuenta) \*{3,}$/i, '').replace(/^la llave /i, '').replace(/^la cuenta \*?(?=\d)/i, 'Cuenta *')
    .slice(0, 80);
}

/** Montos con signo o nombre de moneda; si no hay, números agrupados en miles. */
export function buscarMontos(plegado: string): Array<{ texto: string; extranjera: boolean }> {
  const sinFechas = plegado.replace(/\d{1,4}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}:\d{2}/g, ' ');
  const hallados: Array<{ texto: string; extranjera: boolean }> = [];
  const patron = new RegExp(String.raw`(${EXTRANJERA}|cop|\$)?\s*(${NUMERO})(?:\s*(${EXTRANJERA}|cop|pesos|${NO_ES_DINERO})(?!\w))?`, 'g');
  for (const [, antes = '', numero, despues = ''] of sinFechas.matchAll(patron)) {
    if (new RegExp(`^(?:${NO_ES_DINERO})$`).test(despues)) continue;
    if (!antes && !despues && !/^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?$/.test(numero!)) continue;
    const extranjera = [antes, despues].some((x) => new RegExp(`^(?:${EXTRANJERA})$`).test(x));
    if (!hallados.some((h) => h.texto === numero)) hallados.push({ texto: numero!, extranjera });
  }
  return hallados;
}

/** Bancos y billeteras frecuentes en Colombia: solo para mostrar el nombre sin configurar nada. */
const BANCOS = [
  'Bancolombia', 'Nequi', 'Daviplata', 'Davivienda', 'BBVA', 'Banco de Bogotá', 'Banco de Occidente', 'Banco Popular',
  'AV Villas', 'Colpatria', 'Banco Caja Social', 'Itaú', 'Banco Falabella', 'Nubank', 'Nu', 'Lulo', 'RappiCard', 'RappiPay',
  'Movii', 'dale!', 'Banco Agrario', 'Bancoomeva', 'Pichincha', 'Serfinanza', 'GNB Sudameris', 'Ualá', 'Global66',
];

const palabras = (plegado: string): string => ` ${plegado.replace(/[^a-z0-9!]+/g, ' ').trim()} `;
/** Posición de una palabra o nombre completo dentro del mensaje, o -1. */
const posicion = (plegado: string, nombre: string): number =>
  (plegar(nombre).trim() ? palabras(plegado).indexOf(palabras(plegar(nombre))) : -1);

const primero = <T,>(lista: T[], donde: (x: T) => number): T | null =>
  lista.map((x) => ({ x, i: donde(x) })).filter((p) => p.i >= 0).sort((a, b) => a.i - b.i)[0]?.x ?? null;

/** "A la llave @bbva***" nombra el banco de quien recibe, no el que manda el aviso. */
export const sinLlaves = (texto: string): string => texto.replace(/@\w+/g, (t) => ' '.repeat(t.length));
export function bancoDeLlave(texto: string): string {
  const plegado = plegar(texto);
  // "A su llave ***1234 registrada en Bancolombia" lo dice con todas las letras.
  const registrada = /\bllave\b[^.\n]{0,40}? registrada en ([^.,;\n]{2,40})/.exec(plegado)?.[1];
  if (registrada) return primero(BANCOS, (b) => posicion(registrada, b)) ?? '';
  const alias = /\bllave @([a-z]{2,})/.exec(plegado)?.[1];
  return BANCOS.find((b) => palabras(plegar(b)).replace(/ /g, '') === alias) ?? '';
}

/** Regla del banco que se nombra primero: el comercio suele ir después. */
export const reglaPara = (texto: string, reglas: ReglaBanco[]): ReglaBanco | null => {
  const t = plegar(sinLlaves(texto));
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
  monto: Centavos | null;
  contraparte: string;
  banco: string;
  fuente: string;
  tarjeta?: string;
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
    banco: regla?.nombre ?? primero(BANCOS, (b) => posicion(sinLlaves(plegado), b)) ?? '', fuente: '', ...recibido, dudas: [], frase: null,
  };
  // "A su llave *****1234" es de quien recibe.
  const sinLlave = plegado.replace(/\bllave \*+\s?\d{4}\b/g, (t) => ' '.repeat(t.length));
  const desde = /\bdesde (?:la |tu |su )?(?:cuenta|cta|producto) \*{0,2}\s?(\d{4})\b/.exec(sinLlave);
  const propia = desde ?? /\b(?:tu|su)\b[^.\n]{0,40}?\*+\s?(\d{4})\b/.exec(sinLlave) ?? /\*+\s?(\d{4})\b/.exec(sinLlave);
  lectura.fuente = [lectura.banco, propia && `*${propia[1]}`].filter(Boolean).join(' ');

  let montoTexto: string | null = null;
  let fechaTexto = /(?<!\d)\d{1,4}[/-]\d{1,2}[/-]\d{2,4}(?!\d)/.exec(plegado)?.[0] ?? null;
  let horaTexto = new RegExp(HUECOS.hora!).exec(plegado)?.[1] ?? null;
  const propias = soloFrase ? [soloFrase] : (regla?.frases ?? []);
  // De las frases del usuario vale el orden. De las generales, la que aparece antes:
  // en "Pagaste $20.000 en X. Recibiste $500 de regalo" el movimiento es el pago.
  const propiaHallada = coincidir(propias, plegado)[0];
  const ficha = propiaHallada || soloFrase ? null : leerFicha(texto, plegado);
  const hallada = propiaHallada
    ?? (soloFrase || ficha ? undefined : coincidir(FRASES_GENERALES, plegado).sort((a, b) => a.m.index - b.m.index)[0]);
  if (hallada) {
    const { frase, c, m } = hallada;
    lectura.operacion = frase.operacion;
    lectura.frase = frase;
    c.campos.forEach((campo, i) => {
      const [desde, hasta] = m.indices[i + 1]!;
      const valor = texto.slice(desde, hasta);
      if (campo === 'monto') montoTexto = valor;
      else if (campo === 'contraparte') lectura.contraparte = limpiarContraparte(valor, c.abierta);
      else if (campo === 'fecha') fechaTexto = valor;
      else horaTexto = plegar(valor);
    });
  }

  if (ficha) {
    lectura.operacion = HECHOS.find(([, p]) => p.test(plegado))?.[0] ?? 'compra';
    lectura.contraparte = ficha.contraparte;
    montoTexto = ficha.monto;
  }
  if (montoTexto === null) {
    dudas.add('interpretacion');
    lectura.operacion = HECHOS.find(([, p]) => p.test(plegado))?.[0] ?? null;
    const montos = buscarMontos(plegado);
    // "Envío exitoso, la plata ya está en el Nequi destino": se entiende, pero no dice cuánto.
    if (lectura.operacion && !montos.length) dudas.delete('interpretacion');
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
  if (DEVUELTO.test(plegado) && !propias.includes(lectura.frase!) && (lectura.operacion === null || ['compra', 'pago', 'recibo'].includes(lectura.operacion))) {
    lectura.operacion = 'devolucion';
  }
  if (lectura.operacion === 'pago_tarjeta') {
    // "El pago de tu tarjeta de crédito *1111": esa tarjeta recibe el dinero. De dónde salió lo dice «desde», si está.
    const pagada = /\btarjeta de credito\b[^.\n*]{0,30}\*+\s?(\d{4})\b/.exec(sinLlave);
    lectura.tarjeta = pagada ? [lectura.banco, `*${pagada[1]}`].filter(Boolean).join(' ') : '';
    if (!desde) lectura.fuente = lectura.banco;
  }
  if (SOSPECHOSO.test(plegado)) dudas.add('sospechoso');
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
