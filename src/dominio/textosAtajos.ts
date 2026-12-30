/**
 * Descripciones para crear los atajos con Apple Intelligence (iOS 27). Una página no puede
 * instalar automatizaciones: la app copia el texto y abre Atajos para pegarlo.
 * La guía (docs/atajos.md) trae los mismos textos; una prueba revisa que coincidan.
 */
export const ARCHIVO_MOVIMIENTOS = 'misgastos-movimientos.txt';
export const ARCHIVO_CATEGORIAS = 'misgastos-categorias.json';
export const ATAJO_COPIAR = 'Copiar movimientos';

export const ATAJO_GASTO = 'Nuevo gasto';

export const CREAR_ATAJO = 'shortcuts://create-shortcut';
/** El atajo que hace todo: guarda cada aviso y, si se ejecuta sin nada, copia lo guardado. */
export const ATAJO_TODO = 'MisGastos';
export const ejecutarAtajo = (nombre: string): string => `shortcuts://run-shortcut?name=${encodeURIComponent(nombre)}`;

export type ClaseAtajo = 'gasto' | 'sms' | 'applepay' | 'copiar' | 'nequi' | 'bbva';

/**
 * Atajos ya hechos, compartidos desde un iPhone con «Copiar enlace de iCloud». En iOS 27 llevan su
 * automatización, apagada: quien lo agrega solo la enciende. El que falte se crea con el texto.
 * Deben ser los que no preguntan la categoría y no tener datos personales: cualquiera puede verlos.
 */
export const ENLACES: Partial<Record<ClaseAtajo | 'todo', string>> = {};

const ID = [
  'Genera un número aleatorio entre 100000 y 999999.',
  'Crea un texto ID con la fecha actual en formato yyyyMMddHHmmssSSS, un guion y el número aleatorio.',
];
const diccionario = (tipo: string, campos: string) =>
  `Con la acción Diccionario, sin escribir el JSON a mano, crea estos textos: v = 1; tipo = ${tipo}; id = el texto ID; fecha = fecha actual en ISO 8601 con hora; ${campos}.`;
const AGREGAR = `Agrega el diccionario como línea nueva al final de ${ARCHIVO_MOVIMIENTOS}, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga.`;
const ocultar = (donde: string) => `En ${donde}, reemplaza con expresión regular (?<![\\d$.,P]|COP |\\$ )\\d{7,} por ***`;

const preguntar = (lista: string[]) => [
  ...lista,
  'Pídeme elegir un elemento de esa lista con la pregunta "¿A qué corresponde?".',
  'Crea otro diccionario de textos: v = 1; tipo = respuesta; id = el mismo texto ID; categoria = lo que elegí.',
  `Agrega ese diccionario como otra línea nueva al final de ${ARCHIVO_MOVIMIENTOS}.`,
];
const SEGUN_MENSAJE = preguntar([
  `Lee ${ARCHIVO_CATEGORIAS} de la misma carpeta y conviértelo en diccionario.`,
  'Si el mensaje contiene "ecibiste", toma la lista de la clave ingreso. Si no, la de la clave gasto.',
]);
const SOLO_GASTO = preguntar([`Lee ${ARCHIVO_CATEGORIAS} de la misma carpeta, conviértelo en diccionario y toma la lista de la clave gasto.`]);

/** Una notificación se guarda como si fuera un SMS que empieza por el nombre del banco. */
const avisoDe = (app: string) => [
  `Crea un texto con "${app}: ", el título de la notificación, un punto, un espacio y el mensaje de la notificación.`, ocultar('ese texto'), ...ID,
  diccionario('sms', 'texto = el texto con los números reemplazados'), AGREGAR,
];

const escribir = (titulo: string, pasos: string[], final?: string) =>
  [titulo, ...pasos.map((p, i) => `${i + 1}. ${p}`), ...(final ? [final] : [])].join('\n');
const SIN_PREGUNTA = 'No muestres nada ni pidas confirmación.';

/** Cuándo se ejecuta cada automatización. */
const CUANDO = {
  sms: 'reciba un mensaje que contenga "recibiste", "transferiste", "pagaste", "compraste", "retiraste" o "transferencia exitosa"',
  nequi: 'reciba una notificación de la app Nequi que contenga "envío de plata", "recibiste" o "pagaste"',
  // Sus avisos se titulan «Compra Exitosa» o «Tu envío con llave fue exitoso».
  bbva: 'reciba una notificación de la app BBVA que tenga "exitosa" o "exitoso" en el título, o "recibiste" en el mensaje',
  applepay: 'haga un pago con mis tarjetas de Apple Pay',
};
export type Aviso = keyof typeof CUANDO;
/** Atajos suele añadir un filtro «Subtítulo» vacío, y con él la automatización no se activa. */
const SIN_VACIOS = 'En las automatizaciones de notificación, crea una por cada texto y deja solo ese filtro: sin Subtítulo ni otros filtros vacíos.';
const PAGO = 'monto = la propiedad Importe de la Entrada del atajo; comercio = la propiedad Comercio de la Entrada del atajo; tarjeta = la propiedad Tarjeta o pase de la Entrada del atajo';
const obtener = `el texto del archivo ${ARCHIVO_MOVIMIENTOS} de la carpeta Atajos de iCloud Drive, sin mostrar el selector de archivos`;

/** Un solo atajo con todas las automatizaciones que esa persona necesita: iOS 27 permite varias en el mismo. */
export function textoTodo(avisos: Aviso[]): string {
  const sms = avisos.includes('sms');
  const app = avisos.includes('nequi') || avisos.includes('bbva');
  const pago = avisos.includes('applepay');
  const deMensaje = 'crea un texto AVISO con el contenido del mensaje';
  const deApp = 'crea un texto AVISO con el nombre de la app, dos puntos, el título de la notificación, un punto, un espacio y el mensaje de la notificación';
  return [
    `Crea un solo atajo llamado "${ATAJO_TODO}" con ${avisos.length === 1 ? 'esta automatización' : 'estas automatizaciones, todas en el mismo atajo'}:`,
    ...avisos.map((a) => `- Cuando ${CUANDO[a]}.`),
    ...(app ? [SIN_VACIOS] : []),
    escribir('El atajo hace esto:', [
      `Si la Entrada del atajo no tiene ningún valor, obtén ${obtener}, cópialo al portapapeles solo en este iPhone y detén el atajo.`,
      ...ID,
      ...(pago ? [`Si la Entrada del atajo es un pago de Apple Pay: ${diccionario('applepay', PAGO).replace(/^C/, 'c')} ${AGREGAR} Después detén el atajo.`] : []),
      ...(sms || app ? [
        ...(sms && app ? [`Si la Entrada del atajo es un mensaje, ${deMensaje}. Si es una notificación, ${deApp}.`]
          : [`Con la Entrada del atajo, ${sms ? deMensaje : deApp}.`]),
        ocultar('el texto AVISO'), diccionario('sms', 'texto = el texto AVISO con los números reemplazados'), AGREGAR,
      ] : []),
    ], SIN_PREGUNTA),
  ].join('\n');
}

export function textoAtajo(clase: ClaseAtajo, conPregunta = false): string {
  const cerrar = (pasos: string[], pregunta: string[], titulo: string) =>
    escribir(titulo, conPregunta ? [...pasos, ...pregunta] : pasos, conPregunta ? undefined : SIN_PREGUNTA);
  switch (clase) {
    case 'gasto': return escribir(`Crea un atajo llamado "${ATAJO_GASTO}", sin automatización, para el Centro de control:`, [
      'Pídeme un número, con decimales permitidos, con la pregunta "¿Cuánto gastaste?".',
      `Lee ${ARCHIVO_CATEGORIAS} de la carpeta Atajos de iCloud Drive, sin mostrar el selector de archivos, y conviértelo en diccionario.`,
      'Pídeme elegir un elemento de la lista de la clave gasto con la pregunta "¿A qué categoría corresponde?".',
      'Pídeme elegir un elemento de la lista de la clave cuentas con la pregunta "¿De dónde salió la plata?".',
      'Pídeme un texto con la pregunta "¿Dónde o a quién? Puedes dejarlo vacío".',
      ...ID,
      diccionario('manual', 'monto = el número que escribí; categoria = la categoría que elegí; cuenta = la cuenta que elegí; comercio = el texto que escribí'),
      AGREGAR, 'Muestra la notificación "Gasto guardado".',
    ], 'No abras ninguna app.');
    case 'sms': return cerrar(
      [ocultar('el texto del mensaje'), ...ID, diccionario('sms', 'texto = el mensaje con los números reemplazados'), AGREGAR], SEGUN_MENSAJE,
      `Crea un atajo llamado "MisGastos SMS" que se ejecute cuando ${CUANDO.sms}:`);
    case 'applepay': return cerrar(
      [...ID, diccionario('applepay', PAGO), AGREGAR], SOLO_GASTO,
      `Crea un atajo llamado "MisGastos Apple Pay" que se ejecute cuando ${CUANDO.applepay}:`);
    case 'nequi': return cerrar(avisoDe('Nequi'), SEGUN_MENSAJE,
      `Crea un atajo llamado "MisGastos Nequi" que se ejecute cuando ${CUANDO.nequi}. ${SIN_VACIOS} Pasos:`);
    case 'bbva': return cerrar(avisoDe('BBVA'), SEGUN_MENSAJE,
      `Crea un atajo llamado "MisGastos BBVA" que se ejecute cuando ${CUANDO.bbva}. ${SIN_VACIOS} Pasos:`);
    case 'copiar': return escribir(`Crea un atajo llamado "${ATAJO_COPIAR}":`, [
      `Obtén el archivo ${ARCHIVO_MOVIMIENTOS} de la carpeta Atajos de iCloud Drive, sin mostrar el selector de archivos.`,
      'Obtén el texto de ese archivo.',
      'Copia el texto al portapapeles, solo en este iPhone.',
    ], 'No cambies ni borres el archivo, y no muestres nada.');
  }
}
