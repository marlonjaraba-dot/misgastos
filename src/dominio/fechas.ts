const MS_DIA = 86_400_000;
/** Bogotá está siempre en UTC−5: Colombia no usa horario de verano. */
const DESFASE_BOGOTA = 5 * 3_600_000;

export interface FechaHora {
  fecha: string;
  hora: string;
}

/** Fecha y hora de Bogotá, sin importar la zona del teléfono. */
export function enBogota(instante: Date = new Date()): FechaHora {
  const iso = new Date(instante.getTime() - DESFASE_BOGOTA).toISOString();
  return { fecha: iso.slice(0, 10), hora: iso.slice(11, 16) };
}

export const hoy = (): string => enBogota().fecha;

function aUtc(fecha: string): number {
  return Date.parse(`${fecha}T00:00:00Z`);
}

export function esFechaValida(fecha: unknown): fecha is string {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const ms = aUtc(fecha);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === fecha;
}

/** Un recurrente se registra sin hora: se guarda como 00:00 y no se muestra. */
export const SIN_HORA = '00:00';
/** "21:05" → "9:05 p. m.", como se escribe en Colombia. */
export function horaCorta(hora: string): string {
  const [h, m] = hora.split(':') as [string, string];
  return `${Number(h) % 12 || 12}:${m}\u00a0${Number(h) < 12 ? 'a.' : 'p.'}\u00a0m.`;
}

export const esHoraValida = (hora: unknown): hora is string =>
  typeof hora === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(hora);

export function sumarDias(fecha: string, dias: number): string {
  return new Date(aUtc(fecha) + dias * MS_DIA).toISOString().slice(0, 10);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUtc(hasta) - aUtc(desde)) / MS_DIA);
}

export interface Rango {
  desde: string;
  hasta: string;
}

/** Semana de lunes a domingo que contiene la fecha. */
export function semanaDe(fecha: string): Rango {
  const dia = (new Date(aUtc(fecha)).getUTCDay() + 6) % 7;
  const desde = sumarDias(fecha, -dia);
  return { desde, hasta: sumarDias(desde, 6) };
}

/** Mes calendario que contiene la fecha. */
export function mesDe(fecha: string): Rango {
  const [a, m] = fecha.split('-').map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  return { desde: `${fecha.slice(0, 7)}-01`, hasta: ultimo };
}

/** Esa fecha con otro día del mes. Si el mes es más corto, el último día. */
export function conDia(fecha: string, dia: number): string {
  const ultimo = Number(mesDe(fecha).hasta.slice(8));
  return `${fecha.slice(0, 8)}${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

/** Avanza o retrocede meses. `dia` evita que del 31 de enero se quede en 28 para siempre. */
export function sumarMeses(fecha: string, meses: number, dia: number = Number(fecha.slice(8))): string {
  const [a, m] = fecha.split('-').map(Number) as [number, number];
  return conDia(new Date(Date.UTC(a, m - 1 + meses, 1)).toISOString().slice(0, 10), dia);
}

/** Mes del presupuesto que contiene la fecha, cuando empieza en el día elegido. */
export function mesDesde(fecha: string, dia: number): Rango {
  const inicio = conDia(fecha, dia);
  const desde = fecha >= inicio ? inicio : sumarMeses(fecha, -1, dia);
  return { desde, hasta: sumarDias(sumarMeses(desde, 1, dia), -1) };
}

const crearFormato = (opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-CO', { ...opciones, timeZone: 'UTC' });
const formatoDia = crearFormato({ weekday: 'long', day: 'numeric', month: 'long' });
const formatoDiaAnio = crearFormato({ day: 'numeric', month: 'long', year: 'numeric' });
const formatoCorto = crearFormato({ day: 'numeric', month: 'short' });
const formatoSoloMes = crearFormato({ month: 'long' });
const formatoMesCorto = crearFormato({ month: 'short' });
const formatoMes = crearFormato({ month: 'long', year: 'numeric' });

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const nombreMes = (fecha: string): string => mayuscula(formatoMes.format(aUtc(fecha)));
/** "noviembre", sin año. */
export const soloMes = (fecha: string): string => formatoSoloMes.format(aUtc(fecha));
export const mesCorto = (fecha: string): string => formatoMesCorto.format(aUtc(fecha)).replace('.', '');
export const fechaCorta = (fecha: string): string => formatoCorto.format(aUtc(fecha));
export const fechaLarga = (fecha: string): string => formatoDiaAnio.format(aUtc(fecha));

export function etiquetaDia(fecha: string, actual: string = hoy()): string {
  const dias = diasEntre(fecha, actual);
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  return fecha.slice(0, 4) === actual.slice(0, 4)
    ? mayuscula(formatoDia.format(aUtc(fecha)))
    : fechaLarga(fecha);
}
