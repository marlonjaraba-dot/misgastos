/**
 * Descripciones para crear los atajos con Apple Intelligence (iOS 27). Una página no puede
 * instalar automatizaciones: la app copia el texto y abre Atajos para pegarlo.
 * La guía (docs/atajos.md) trae los mismos textos; una prueba revisa que coincidan.
 */
export const ARCHIVO_MOVIMIENTOS = 'misgastos-movimientos.txt';
/** Lo escribe el propio atajo. Es .txt, como el de movimientos: Atajos puede agregarle esa terminación a un texto. */
export const ARCHIVO_CATEGORIAS = 'misgastos-listas.txt';
export const ATAJO_COPIAR = 'Copiar movimientos';

/** Hasta la 2.10 se llamaba «Nuevo gasto» y solo anotaba gastos. */
export const ATAJO_MOVIMIENTO = 'Nuevo movimiento';

export const CREAR_ATAJO = 'shortcuts://create-shortcut';
/** El atajo que hace todo: guarda cada aviso y, si se ejecuta sin nada, copia lo guardado. */
export const ATAJO_TODO = 'MisGastos';
export const ejecutarAtajo = (nombre: string): string => `shortcuts://run-shortcut?name=${encodeURIComponent(nombre)}`;

export const ABRIR_ATAJOS = 'shortcuts://';

/**
 * Marca de la versión actual de cada atajo. iOS no deja cambiarlos desde la app: al corregir los pasos de uno,
 * ponle aquí una marca nueva y quien tenga el anterior verá en Inicio cómo reemplazarlo, sin que nadie le explique.
 * Es una molestia para esa persona: si el cambio puede ir en la app, va en la app.
 */
export const MARCA = { gasto: 'listas', todo: 'todo-2' } as const;

/** Lo ejecuta y le entrega un texto: es su «Entrada del atajo». */
export const pasarAlAtajo = (nombre: string, texto: string): string => `${ejecutarAtajo(nombre)}&input=text&text=${encodeURIComponent(texto)}`;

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
/**
 * La línea se arma con una sola acción Texto. Al pedir un diccionario, Apple Intelligence a veces usaba
 * «Configurar valor del diccionario» sobre un texto y el atajo fallaba sin guardar nada. Las comillas y
 * los saltos que traiga el aviso los resuelve la app al leer (`recuperar`), por eso `texto` va de último.
 */
const linea = (tipo: string, campos: Record<string, string>) => {
  const todos = Object.entries({ id: 'el texto ID', ...(tipo === 'respuesta' ? {} : { fecha: 'fecha actual en formato ISO 8601 con hora' }), ...campos });
  return `Con una sola acción Texto, y sin usar acciones de diccionario, escribe tal cual esta línea y cambia cada parte entre corchetes por su valor: {"v":"1","tipo":"${tipo}",${todos.map(([k, v]) => `"${k}":"[${v}]"`).join(',')}}`;
};
const AGREGAR = `Agrega esa línea como línea nueva al final de ${ARCHIVO_MOVIMIENTOS}, en la carpeta Atajos de iCloud Drive, sin borrar lo que ya tenga.`;
/** Va después de escribir en el archivo: si el aviso no sale, no se guardó. */
const CONFIRMAR = 'Muestra la notificación "Guardado en MisGastos".';
/** Oculta cuentas y tarjetas. Deja los montos y el celular de la otra persona, que dice a quién le pagaste. */
const ocultar = (donde: string) => `En ${donde}, reemplaza con expresión regular (?<![\\d$.,P]|COP |\\$ )(?!(57)?3\\d{9}\\b)\\d{7,} por ***`;

const preguntar = (lista: string[]) => [
  ...lista,
  'Pídeme elegir un elemento de esa lista con la pregunta "¿A qué corresponde?".',
  linea('respuesta', { categoria: 'lo que elegí' }),
  `Agrega esa línea como otra línea nueva al final de ${ARCHIVO_MOVIMIENTOS}.`,
];
const SEGUN_MENSAJE = preguntar([
  `Lee ${ARCHIVO_CATEGORIAS} de la misma carpeta y conviértelo en diccionario.`,
  'Si el mensaje contiene "ecibiste", toma la lista de la clave ingreso. Si no, la de la clave gasto.',
]);
const SOLO_GASTO = preguntar([`Lee ${ARCHIVO_CATEGORIAS} de la misma carpeta, conviértelo en diccionario y toma la lista de la clave gasto.`]);

/** Una notificación se guarda como si fuera un SMS que empieza por el nombre del banco. */
const avisoDe = (app: string) => [
  `Crea un texto con "${app}: ", el título de la notificación, un punto, un espacio y el mensaje de la notificación.`, ocultar('ese texto'), ...ID,
  linea('sms', { texto: 'el texto con los números reemplazados' }), AGREGAR, CONFIRMAR,
];

const escribir = (titulo: string, pasos: string[], final?: string) =>
  [titulo, ...pasos.map((p, i) => `${i + 1}. ${p}`), ...(final ? [final] : [])].join('\n');
const SIN_PREGUNTA = 'No muestres nada más ni pidas confirmación.';

/** Una automatización por filtro: si queda uno vacío, como «Título» o «Subtítulo», Atajos no la activa. */
const notificacion = (app: string, campo: 'Título' | 'Mensaje', palabra: string) =>
  `Cuando reciba una notificación de la app ${app}, con un solo filtro: ${campo} contiene "${palabra}".`;
/** Cuándo se ejecuta cada automatización. */
const CUANDO = {
  sms: ['Cuando reciba un mensaje que contenga "recibiste", "transferiste", "pagaste", "compraste", "retiraste" o "transferencia exitosa".'],
  // «Envío exitoso, la plata ya está en el Nequi destino» no trae el valor: la app lo pregunta.
  // Cuando te llega plata de otro Nequi dice «ANA te envió 100», sin la palabra «recibiste».
  nequi: ['envío de plata', 'Envío exitoso', 'te envió', 'recibiste', 'pagaste'].map((p) => notificacion('Nequi', 'Mensaje', p)),
  // Sus avisos se titulan «Compra Exitosa», «Tu envío con llave fue exitoso» o «¡Gracias por tu pago!», el de la tarjeta de crédito.
  bbva: [notificacion('BBVA', 'Título', 'exitosa'), notificacion('BBVA', 'Título', 'exitoso'), notificacion('BBVA', 'Título', 'Gracias por tu pago'), notificacion('BBVA', 'Mensaje', 'recibiste')],
  applepay: ['Cuando haga un pago con mis tarjetas de Apple Pay.'],
};
export type Aviso = keyof typeof CUANDO;
const SIN_VACIOS = 'Cada automatización de notificación lleva solo el filtro que digo. Elimina los demás: no dejes Título, Subtítulo ni Mensaje vacíos.';
const automatizaciones = (nombre: string, avisos: Aviso[]): string => {
  const lista = avisos.flatMap((a) => CUANDO[a]);
  return [
    `Crea un solo atajo llamado "${nombre}" con ${lista.length === 1 ? 'esta automatización' : 'estas automatizaciones, todas en el mismo atajo'}:`,
    ...lista.map((l) => `- ${l}`),
    ...(avisos.some((a) => a === 'nequi' || a === 'bbva') ? [SIN_VACIOS] : []),
    'El atajo hace esto:',
  ].join('\n');
};
const PAGO = {
  monto: 'la propiedad Importe de la Entrada del atajo', comercio: 'la propiedad Comercio de la Entrada del atajo', tarjeta: 'la propiedad Tarjeta o pase de la Entrada del atajo',
};
/** El archivo nace con el primer aviso: sin esa opción apagada, quien estrena el atajo ve «El archivo no existe». */
const SIN_ERROR = 'sin mostrar el selector de archivos y con la opción de mostrar un error si no se encuentra desactivada';
const obtener = `el texto del archivo ${ARCHIVO_MOVIMIENTOS} de la carpeta Atajos de iCloud Drive, ${SIN_ERROR}`;

/** Un solo atajo con todas las automatizaciones que esa persona necesita: iOS 27 permite varias en el mismo. */
export function textoTodo(avisos: Aviso[]): string {
  const sms = avisos.includes('sms');
  const app = avisos.includes('nequi') || avisos.includes('bbva');
  const pago = avisos.includes('applepay');
  const deMensaje = 'crea un texto AVISO con el contenido del mensaje';
  const deApp = 'crea un texto AVISO con el nombre de la app, dos puntos, el título de la notificación, un punto, un espacio y el mensaje de la notificación';
  // Sin «Si»: al preguntar de qué tipo era, un SMS terminaba tratado como notificación y llegaba vacío.
  const deAmbos = 'Sin usar la acción Si, crea un texto AVISO en una sola acción Texto con esta forma, aunque alguna parte quede vacía: [nombre de la app de la notificación]: [título de la notificación]. [mensaje de la notificación]. [la Entrada del atajo completa, sin elegir una propiedad].';
  return escribir(automatizaciones(ATAJO_TODO, avisos), [
    `Si la Entrada del atajo no tiene ningún valor, obtén ${obtener}, cópialo al portapapeles solo en este iPhone y detén el atajo.`,
    ...ID,
    ...(pago ? [`Si la Entrada del atajo es un pago de Apple Pay: ${linea('applepay', PAGO).replace(/^C/, 'c')} ${AGREGAR} ${CONFIRMAR} Después detén el atajo.`] : []),
    ...(sms || app ? [
      ...(sms && app ? [deAmbos]
        : [`Con la Entrada del atajo, ${sms ? deMensaje : deApp}.`]),
      ocultar('el texto AVISO'), linea('sms', { texto: 'el texto AVISO con los números reemplazados' }), AGREGAR, CONFIRMAR,
    ] : []),
  ], SIN_PREGUNTA);
}

export function textoAtajo(clase: ClaseAtajo, conPregunta = false): string {
  const cerrar = (pasos: string[], pregunta: string[], titulo: string) =>
    escribir(titulo, conPregunta ? [...pasos, ...pregunta] : pasos, conPregunta ? undefined : SIN_PREGUNTA);
  switch (clase) {
    case 'gasto': return escribir(`Crea un atajo llamado "${ATAJO_MOVIMIENTO}", sin automatización, para el Centro de control:`, [
      // La app le pasa aquí sus categorías y cuentas: nadie tiene que guardar ese archivo a mano.
      `Si la Entrada del atajo tiene algún valor, guárdala como texto en el archivo ${ARCHIVO_CATEGORIAS} de la carpeta Atajos de iCloud Drive, sin preguntar dónde guardar y reemplazando el archivo si ya existe; después muestra la notificación "Categorías al día" y detén el atajo. Termina ahí ese Si.`,
      // Sin menú: con uno, Atajos repite todos los pasos en cada rama y es más fácil que alguno falle.
      'Crea una lista con dos elementos, Gasto e Ingreso, con mayúscula inicial. Con la acción Seleccionar de la lista, y no con un menú, pídeme elegir uno con la pregunta "¿Gasto o ingreso?". Esa palabra es el texto CLASE.',
      'Pídeme un número, con decimales permitidos, con la pregunta "¿Cuánto fue?".',
      `Obtén el texto del archivo ${ARCHIVO_CATEGORIAS} de la carpeta Atajos de iCloud Drive, sin mostrar el selector de archivos. Ese texto es LISTAS. Después conviértelo en diccionario.`,
      'Sin usar la acción Si, obtén del diccionario el valor de la clave que se llama igual que el texto CLASE. Es una lista: pídeme elegir un elemento con la pregunta "¿A qué categoría corresponde?".',
      'Si la categoría que elegí contiene "Crear categoría", pídeme un texto con la pregunta "¿Cómo se llama la categoría nueva?". Ese texto es NUEVA. Termina ahí ese Si: los pasos que siguen van por fuera.',
      'Pídeme elegir un elemento de la lista de la clave cuentas con la pregunta "¿En efectivo o en qué cuenta?".',
      'Pídeme un texto con la pregunta "¿Dónde o con quién? Puedes dejarlo vacío".',
      ...ID,
      linea('manual', { operacion: 'el texto CLASE', monto: 'el número que escribí', categoria: 'la categoría que elegí', nueva: 'el texto NUEVA, o nada si no lo pediste', cuenta: 'la cuenta que elegí', comercio: 'el texto que escribí' }),
      AGREGAR, CONFIRMAR,
      // Va de último: si esto fallara, el movimiento ya quedó guardado.
      `Por último, si la categoría que elegí contiene "Crear categoría": en el texto LISTAS reemplaza, sin expresión regular, la categoría que elegí por este texto, con sus comillas y su coma, cambiando cada parte entre corchetes por su valor: [la categoría que elegí]","[el texto NUEVA]. Guarda el resultado en el mismo archivo ${ARCHIVO_CATEGORIAS}, sin preguntar dónde y reemplazándolo.`,
    ], 'No abras ninguna app.');
    case 'sms': return cerrar(
      [ocultar('el texto del mensaje'), ...ID, linea('sms', { texto: 'el mensaje con los números reemplazados' }), AGREGAR, CONFIRMAR], SEGUN_MENSAJE,
      automatizaciones('MisGastos SMS', ['sms']));
    case 'applepay': return cerrar(
      [...ID, linea('applepay', PAGO), AGREGAR, CONFIRMAR], SOLO_GASTO,
      automatizaciones('MisGastos Apple Pay', ['applepay']));
    case 'nequi': return cerrar(avisoDe('Nequi'), SEGUN_MENSAJE,
      automatizaciones('MisGastos Nequi', ['nequi']));
    case 'bbva': return cerrar(avisoDe('BBVA'), SEGUN_MENSAJE,
      automatizaciones('MisGastos BBVA', ['bbva']));
    case 'copiar': return escribir(`Crea un atajo llamado "${ATAJO_COPIAR}":`, [
      `Obtén el archivo ${ARCHIVO_MOVIMIENTOS} de la carpeta Atajos de iCloud Drive, ${SIN_ERROR}.`,
      'Obtén el texto de ese archivo.',
      'Copia el texto al portapapeles, solo en este iPhone.',
    ], 'No cambies ni borres el archivo, y no muestres nada.');
  }
}
