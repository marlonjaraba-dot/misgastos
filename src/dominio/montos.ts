import type { Centavos } from './tipos';

/** Tope de seguridad: 999.999.999.999 pesos, muy por debajo del límite de enteros exactos. */
export const MONTO_MAXIMO = 999_999_999_999_00;
const CIFRAS_MAXIMAS = 12;

const miles = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0, useGrouping: true });
const dosCifras = (centavos: number): string => String(centavos).padStart(2, '0');

/** "$50.000", "$183,60" si tiene centavos, y "−$50.000" si es negativo. */
export function formatearPesos(monto: Centavos): string {
  const valor = Math.abs(monto);
  const texto = `$${miles.format(Math.floor(valor / 100))}${valor % 100 ? `,${dosCifras(valor % 100)}` : ''}`;
  return monto < 0 ? `−${texto}` : texto;
}

export function formatearConSigno(monto: Centavos): string {
  return monto > 0 ? `+${formatearPesos(monto)}` : formatearPesos(monto);
}

export function esMontoValido(monto: unknown): monto is Centavos {
  return typeof monto === 'number' && Number.isSafeInteger(monto) && Math.abs(monto) <= MONTO_MAXIMO;
}

/** Sin centavos: para promedios y cálculos por día, donde estorban. */
export const alPeso = (monto: number): Centavos => Math.round(monto / 100) * 100;

/*
 * Lo que se va escribiendo se guarda como texto ("1234,5"): así se puede dejar la coma
 * recién puesta o un cero al final sin que el campo los borre.
 */

/** Deja las cifras y, si acaso, una coma con dos decimales. Los puntos son de miles. */
export function limpiarEscrito(texto: string): string {
  // Un punto al final es una coma: así la escriben los teclados en inglés.
  const [entero = '', ...resto] = texto.replace(/\.$/, ',').split(',');
  const cifras = entero.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, CIFRAS_MAXIMAS);
  return resto.length ? `${cifras || '0'},${resto.join('').replace(/\D/g, '').slice(0, 2)}` : cifras;
}

/** Agrega una tecla. Si ya no cabe, no cambia nada. */
export function agregarTecla(escrito: string, tecla: string): string {
  const cabe = `${escrito}${tecla}`.split(',')[0]!.replace(/^0+/, '').length <= CIFRAS_MAXIMAS;
  return cabe ? limpiarEscrito(`${escrito}${tecla}`) : escrito;
}

export function escritoAMonto(escrito: string): Centavos {
  const [entero = '', decimales = ''] = limpiarEscrito(escrito).split(',');
  return Number(entero) * 100 + Number(decimales.padEnd(2, '0'));
}

/** Sin signo ni puntos: "45900" o "183,60". Vacío si es cero. */
export function montoAEscrito(monto: Centavos): string {
  const valor = Math.abs(monto);
  return valor ? `${Math.floor(valor / 100)}${valor % 100 ? `,${dosCifras(valor % 100)}` : ''}` : '';
}

/** "$1.234,5" mientras se escribe. */
export function mostrarEscrito(escrito: string): string {
  const [entero = '', decimales] = escrito.split(',');
  return `$${miles.format(Number(entero))}${decimales === undefined ? '' : `,${decimales}`}`;
}

export interface MontoInterpretado {
  estado: 'seguro' | 'dudoso' | 'invalido';
  valor: Centavos | null;
}

const INVALIDO: MontoInterpretado = { estado: 'invalido', valor: null };

/**
 * Interpreta un monto escrito por una persona o un banco:
 * "$50.000", "$50,000.00", "COP 50.000,00", "$1'500.000" o "50000".
 * Si hay más de una lectura razonable devuelve "dudoso" para pedir confirmación.
 */
export function interpretarMonto(texto: string): MontoInterpretado {
  const limpio = texto
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(/^(?:COP|\$)+/i, '')
    .replace(/(?:COP|\$)+$/i, '')
    // En Colombia se usa el apóstrofo para los millones: 1'500.000
    .replace(/(\d)['’´](?=\d{3})/g, '$1.');
  if (!/^\d[\d.,]*$/.test(limpio) || /[.,]$/.test(limpio)) return INVALIDO;

  const crear = (entero: string, decimales = ''): MontoInterpretado => {
    const base = Number(entero.replace(/\D/g, ''));
    const hayCentavos = /[1-9]/.test(decimales);
    const valor = base * 100 + Number(decimales.padEnd(2, '0'));
    if (!esMontoValido(valor) || valor === 0) return INVALIDO;
    // "50.00" puede ser 50 pesos o un "50.000" incompleto.
    const muyPequeno = decimales !== '' && base < 1000;
    // "$41.565,60" es claro; "$50.000,5" puede estar cortado.
    const incompleto = hayCentavos && decimales.length !== 2;
    return { estado: incompleto || muyPequeno ? 'dudoso' : 'seguro', valor };
  };

  const separadores = limpio.match(/[.,]/g) ?? [];
  if (separadores.length === 0) return crear(limpio);

  const agrupado = (s: string, sep: string) =>
    new RegExp(`^\\d{1,3}(?:\\${sep}\\d{3})+$`).test(s);
  const distintos = new Set(separadores);

  if (distintos.size === 2) {
    const ultimo = separadores[separadores.length - 1]!;
    const otro = ultimo === '.' ? ',' : '.';
    const corte = limpio.lastIndexOf(ultimo);
    const entero = limpio.slice(0, corte);
    const decimales = limpio.slice(corte + 1);
    if (!agrupado(entero, otro)) {
      // Mezcla rara, como "1.500,000": si todo va de a tres, son miles con duda.
      const unificado = limpio.replace(/,/g, '.');
      return agrupado(unificado, '.') ? { ...crear(unificado), estado: 'dudoso' } : INVALIDO;
    }
    if (decimales.length === 1 || decimales.length === 2) return crear(entero, decimales);
    if (decimales.length === 3) return { ...crear(limpio), estado: 'dudoso' };
    return INVALIDO;
  }

  const sep = separadores[0]!;
  if (agrupado(limpio, sep)) {
    // "0.500" no es una forma normal de escribir quinientos pesos.
    return limpio.startsWith('0') ? { ...crear(limpio), estado: 'dudoso' } : crear(limpio);
  }
  const partes = limpio.split(sep);
  if (partes.length === 2 && partes[1]!.length <= 2) return crear(partes[0]!, partes[1]);
  return INVALIDO;
}

/** Gravamen a los movimientos financieros: 4 pesos por cada 1.000, al centavo. */
export function calcularGmf(monto: Centavos): Centavos {
  return Math.round((monto * 4) / 1000);
}
