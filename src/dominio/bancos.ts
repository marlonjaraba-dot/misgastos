import { normalizar } from './calculos';

/** Bancos y billeteras con ícono propio. Se reconocen por el nombre que le pusiste a la cuenta. */
const BANCOS = {
  nequi: /nequi/, daviplata: /davi ?plata/, davivienda: /davivienda/, bancolombia: /bancolombia/, bbva: /\bbbva\b/,
} satisfies Record<string, RegExp>;
export type Banco = keyof typeof BANCOS;

export const bancoDeCuenta = (nombre: string): Banco | null =>
  (Object.keys(BANCOS) as Banco[]).find((b) => BANCOS[b].test(normalizar(nombre))) ?? null;
