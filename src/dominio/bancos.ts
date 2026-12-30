import { normalizar } from './calculos';

/**
 * Bancos y billeteras de Colombia con ícono propio (src/bancos/<clave>.webp). Se reconocen por el
 * nombre que le pusiste a la cuenta. Una marca que también es palabra común pide el nombre completo.
 */
const BANCOS = {
  nequi: ['Nequi', /nequi/],
  daviplata: ['Daviplata', /davi ?plata/],
  davibank: ['DAVIbank', /davi ?bank|colpatria/],
  davivienda: ['Davivienda', /davivienda/],
  bancolombia: ['Bancolombia', /bancolombia/],
  bbva: ['BBVA', /\bbbva\b/],
  bogota: ['Banco de Bogotá', /\b(banco|bco) (de )?bogota\b|^bogota$/],
  occidente: ['Banco de Occidente', /\b(banco|bco) (de )?occidente\b|^occidente$/],
  popular: ['Banco Popular', /\b(banco|bco) popular\b|^popular$/],
  avvillas: ['AV Villas', /\bav ?villas\b/],
  cajasocial: ['Banco Caja Social', /\bcaja social\b/],
  agrario: ['Banco Agrario', /\b(banco|bco) agrario\b|^agrario$/],
  falabella: ['Banco Falabella', /\bfalabella\b/],
  itau: ['Itaú', /\bitau\b/],
  nu: ['Nu', /\bnu\b|\bnu ?bank\b/],
  lulo: ['Lulo Bank', /\blulo\b/],
  uala: ['Ualá', /\buala\b/],
  movii: ['MOVii', /\bmovii\b/],
  global66: ['Global66', /\bglobal ?66\b/],
  pibank: ['Pibank', /\bpibank\b/],
  serfinanza: ['Serfinanza', /\bserfinanza\b/],
  finandina: ['Finandina', /\bfinandina\b/],
  bancoomeva: ['Bancoomeva', /\b(ban)?coomeva\b/],
  sudameris: ['GNB Sudameris', /\bsudameris\b|\bgnb\b/],
  mundomujer: ['Banco Mundo Mujer', /\bmundo mujer\b/],
  bancow: ['Banco W', /\b(banco|bco) w\b/],
} satisfies Record<string, [nombre: string, patron: RegExp]>;
export type Banco = keyof typeof BANCOS;
export const CLAVES_BANCO = Object.keys(BANCOS) as Banco[];

export function bancoDeCuenta(nombre: string): Banco | null {
  const n = normalizar(nombre);
  return CLAVES_BANCO.find((b) => BANCOS[b][1].test(n)) ?? null;
}

export const nombreBanco = (b: Banco): string => BANCOS[b][0];
const BILLETERAS: Banco[] = ['nequi', 'daviplata', 'movii', 'uala', 'global66'];
export const esBilletera = (b: Banco): boolean => BILLETERAS.includes(b);
