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
export const EJECUTAR_COPIAR = `shortcuts://run-shortcut?name=${encodeURIComponent(ATAJO_COPIAR)}`;

export type ClaseAtajo = 'gasto' | 'sms' | 'applepay' | 'copiar' | 'nequi' | 'correo';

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
  'Si el mensaje contiene "ecibi", toma la lista de la clave ingreso. Si no, la de la clave gasto.',
]);
const SOLO_GASTO = preguntar([`Lee ${ARCHIVO_CATEGORIAS} de la misma carpeta, conviértelo en diccionario y toma la lista de la clave gasto.`]);

const escribir = (titulo: string, pasos: string[], final?: string) =>
  [titulo, ...pasos.map((p, i) => `${i + 1}. ${p}`), ...(final ? [final] : [])].join('\n');
const SIN_PREGUNTA = 'No muestres nada ni pidas confirmación.';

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
      'Crea un atajo llamado "MisGastos SMS" que se ejecute cuando reciba un mensaje que contenga "recibiste", "transferiste", "pagaste", "compraste", "retiraste" o "transferencia exitosa":');
    case 'applepay': return cerrar(
      [...ID, diccionario('applepay', 'monto = la propiedad Importe de la Entrada del atajo; comercio = la propiedad Comercio de la Entrada del atajo; tarjeta = la propiedad Tarjeta o pase de la Entrada del atajo'), AGREGAR], SOLO_GASTO,
      'Crea un atajo llamado "MisGastos Apple Pay" que se ejecute cuando haga un pago con mis tarjetas de Apple Pay:');
    case 'nequi': return cerrar(
      ['Crea un texto con "Nequi: ", el título de la notificación, un punto y el mensaje de la notificación.', ocultar('ese texto'), ...ID,
        diccionario('sms', 'texto = el texto con los números reemplazados'), AGREGAR], SEGUN_MENSAJE,
      'Crea un atajo llamado "MisGastos Nequi" que se ejecute cuando reciba una notificación de la app Nequi que contenga "envío de plata", "recibiste" o "pagaste":');
    case 'correo': return cerrar(
      ['Obtén como texto el contenido del correo.', 'En ese texto, busca coincidencias con la expresión regular Detalles de la operaci[\\s\\S]{0,400}', ocultar('la primera coincidencia'), ...ID,
        diccionario('correo', 'texto = "BBVA: ", el asunto del correo, un punto, un espacio y la coincidencia con los números reemplazados'), AGREGAR], SOLO_GASTO,
      'Crea un atajo llamado "MisGastos BBVA" que se ejecute cuando reciba un correo de BBVA que tenga "Exitos" en el asunto:');
    case 'copiar': return escribir(`Crea un atajo llamado "${ATAJO_COPIAR}":`, [
      `Obtén el archivo ${ARCHIVO_MOVIMIENTOS} de la carpeta Atajos de iCloud Drive, sin mostrar el selector de archivos.`,
      'Obtén el texto de ese archivo.',
      'Copia el texto al portapapeles, solo en este iPhone.',
    ], 'No cambies ni borres el archivo, y no muestres nada.');
  }
}
