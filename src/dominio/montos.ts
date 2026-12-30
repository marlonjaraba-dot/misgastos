import type { Pesos } from './tipos';

/** Tope de seguridad: 999.999.999.999 pesos, muy por debajo del límite de enteros exactos. */
export const MONTO_MAXIMO = 999_999_999_999;

const miles = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0, useGrouping: true });

/** "$50.000", y "−$50.000" si es negativo. */
export function formatearPesos(monto: Pesos): string {
  const texto = `$${miles.format(Math.abs(monto))}`;
  return monto < 0 ? `−${texto}` : texto;
}

export function formatearConSigno(monto: Pesos): string {
  return monto > 0 ? `+${formatearPesos(monto)}` : formatearPesos(monto);
}

export function esMontoValido(monto: unknown): monto is Pesos {
  return typeof monto === 'number' && Number.isSafeInteger(monto) && Math.abs(monto) <= MONTO_MAXIMO;
}

/** Para campos donde se escriben dígitos uno a uno: ignora todo lo demás. */
export function digitosAMonto(texto: string): Pesos {
  const digitos = texto.replace(/\D/g, '').slice(0, 12);
  return digitos ? Number(digitos) : 0;
}

export interface MontoInterpretado {
  estado: 'seguro' | 'dudoso' | 'invalido';
  valor: Pesos | null;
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
    const valor = hayCentavos ? Math.round(Number(`${base}.${decimales}`)) : base;
    if (!esMontoValido(valor) || valor === 0) return INVALIDO;
    // "50.00" puede ser 50 pesos o un "50.000" incompleto.
    const muyPequeno = decimales !== '' && base < 1000;
    // "$41.565,60" es claro: se redondea al peso.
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

/** Gravamen a los movimientos financieros: 4 pesos por cada 1.000. */
export function calcularGmf(monto: Pesos): Pesos {
  return Math.round((monto * 4) / 1000);
}
