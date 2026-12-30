import { normalizar } from './calculos';

/** Bancos y billeteras con ícono propio. Se reconocen por el nombre que le pusiste a la cuenta. */
const BANCOS = {
  nequi: /nequi/, daviplata: /davi ?plata/, davivienda: /davivienda/, bancolombia: /bancolombia/, bbva: /\bbbva\b/,
} satisfies Record<string, RegExp>;
export type Banco = keyof typeof BANCOS;

export const bancoDeCuenta = (nombre: string): Banco | null =>
  (Object.keys(BANCOS) as Banco[]).find((b) => BANCOS[b].test(normalizar(nombre))) ?? null;

const NOMBRES: Record<Banco, string> = { nequi: 'Nequi', daviplata: 'Daviplata', davivienda: 'Davivienda', bancolombia: 'Bancolombia', bbva: 'BBVA' };
export const nombreBanco = (b: Banco): string => NOMBRES[b];
export const esBilletera = (b: Banco): boolean => b === 'nequi' || b === 'daviplata';
