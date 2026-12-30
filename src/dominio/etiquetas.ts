import { devueltoPorGasto, GENERICAS, normalizar, palabrasComercio, recordar, sinPasarela, usadosPor } from './calculos';
import type { Cambio, Movimiento, Centavos } from './tipos';

export const LARGO_ETIQUETA = 30;
export const MAXIMO_ETIQUETAS = 8;

/** Cadenas que los bancos escriben de muchas formas. Se comparan sin tildes, en minúscula y sin signos. */
const MARCAS: Array<[RegExp, string]> = [
  [/\b(amazon|amzn|prime video)\b/, 'Amazon'], [/\bmercado ?li(bre)?\b|^meli\b/, 'Mercado Libre'], [/\brappi/, 'Rappi'],
  [/\buber ?eats\b/, 'Uber Eats'], [/\b(uber|ubr)\b/, 'Uber'], [/^didi\b/, 'DiDi'], [/^cabify\b/, 'Cabify'],
  [/\bnetflix\b/, 'Netflix'], [/\bspotify\b/, 'Spotify'], [/\byoutube\b/, 'YouTube'], [/\bdisney ?(plus)?\b/, 'Disney'], [/^(hbo ?max|max com)\b/, 'HBO Max'],
  [/^(apple com|itunes|apple)\b/, 'Apple'], [/^google\b/, 'Google'], [/^(openai|chatgpt)\b/, 'ChatGPT'], [/^microsoft\b/, 'Microsoft'],
  [/^(steam|steampowered)\b/, 'Steam'], [/^playstation\b/, 'PlayStation'], [/^nintendo\b/, 'Nintendo'],
  [/^(almacenes? )?exito\b/, 'Éxito'], [/^carulla\b/, 'Carulla'], [/^(tiendas? )?jumbo\b/, 'Jumbo'], [/^(supertiendas? |drogueria )?olimpica\b/, 'Olímpica'],
  [/^(tiendas? )?d1\b/, 'D1'], [/^(tiendas? )?ara\b/, 'Ara'], [/^(tiendas? )?oxxo\b/, 'Oxxo'], [/^makro\b/, 'Makro'], [/^pricesmart\b/, 'PriceSmart'],
  [/^(sodimac )?homecenter\b/, 'Homecenter'], [/^falabella\b/, 'Falabella'], [/^alkosto\b/, 'Alkosto'], [/^ktronix\b/, 'Ktronix'],
  [/\bshein\b/, 'Shein'], [/^temu\b/, 'Temu'], [/\baliexpress\b/, 'AliExpress'], [/^decathlon\b/, 'Decathlon'], [/^ikea\b/, 'IKEA'], [/^dollarcity\b/, 'Dollarcity'],
  [/^mc ?donald/, "McDonald's"], [/^kfc\b/, 'KFC'], [/^starbucks\b/, 'Starbucks'], [/\bjuan valdez\b/, 'Juan Valdez'], [/\bcrepes y waffles\b/, 'Crepes & Waffles'],
  [/^(farmatodo)\b/, 'Farmatodo'], [/^(droguerias? )?cruz verde\b/, 'Cruz Verde'], [/^(eds )?terpel\b/, 'Terpel'], [/^(eds )?primax\b/, 'Primax'],
  [/^(claro|comcel)\b/, 'Claro'], [/^movistar\b/, 'Movistar'], [/^tigo\b/, 'Tigo'],
  [/^airbnb\b/, 'Airbnb'], [/^booking\b/, 'Booking'], [/^avianca\b/, 'Avianca'], [/^latam\b/, 'LATAM'], [/^wingo\b/, 'Wingo'],
  [/^cine ?colombia\b/, 'Cine Colombia'], [/^cinemark\b/, 'Cinemark'], [/^cinepolis\b/, 'Cinépolis'],
];

/** Sin espacios de más, comas ni #, sin repetir y con un largo razonable. */
export function limpiarEtiquetas(lista: string[]): string[] {
  const vistas = new Map<string, string>();
  for (const e of lista) {
    const limpia = e.replace(/[,;#]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LARGO_ETIQUETA).trim();
    const clave = normalizar(limpia);
    if (clave && !vistas.has(clave)) vistas.set(clave, limpia);
  }
  return [...vistas.values()].slice(0, MAXIMO_ETIQUETAS);
}

export const mismaEtiqueta = (a: string, b: string): boolean => normalizar(a) === normalizar(b);
export const tieneEtiqueta = (lista: string[], etiqueta: string): boolean => lista.some((e) => mismaEtiqueta(e, etiqueta));

const porId = recordar((lista: Movimiento[]) => new Map(lista.map((m) => [m.id, m])));
/** Una devolución, una comisión o un 4x1000 llevan las etiquetas de su movimiento. */
export const etiquetasDe = (m: Movimiento, movimientos: Movimiento[]): string[] =>
  (m.vinculoId ? porId(movimientos).get(m.vinculoId) ?? m : m).etiquetas;

export interface ResumenEtiqueta {
  nombre: string;
  /** Gasto neto: sin lo devuelto y con sus comisiones. */
  gastos: Centavos;
  ingresos: Centavos;
  cantidad: number;
}

/** Todas las etiquetas en uso, de la que más suma a la que menos. */
export const resumirEtiquetas = recordar((movimientos: Movimiento[]): ResumenEtiqueta[] => {
  const devuelto = devueltoPorGasto(movimientos);
  const mapa = new Map<string, ResumenEtiqueta>();
  for (const m of movimientos) {
    for (const nombre of etiquetasDe(m, movimientos)) {
      const clave = normalizar(nombre);
      const r = mapa.get(clave) ?? { nombre, gastos: 0, ingresos: 0, cantidad: 0 };
      if (m.tipo === 'gasto') r.gastos += m.monto - (devuelto.get(m.id) ?? 0);
      if (m.tipo === 'ingreso') r.ingresos += m.monto;
      if (!m.vinculoId) r.cantidad++;
      mapa.set(clave, r);
    }
  }
  return [...mapa.values()].sort((a, b) => b.gastos - a.gastos || b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, 'es'));
});

const enTitulo = (p: string): string =>
  (p !== p.toUpperCase() && p !== p.toLowerCase() ? p
    : p.length <= 3 && !/[aeiouáéíóú]/i.test(p) ? p.toUpperCase()
      : p[0]!.toUpperCase() + p.slice(1).toLowerCase());

/** Etiqueta que le corresponde a un comercio: "AMZN Mktp US*1A2B" → Amazon. */
export function etiquetaComercio(contraparte: string, movimientos: Movimiento[]): { nombre: string; conocida: boolean } | null {
  const usadas = resumirEtiquetas(movimientos);
  const escrita = (nombre: string) => usadas.find((u) => mismaEtiqueta(u.nombre, nombre))?.nombre;
  const plano = normalizar(sinPasarela(contraparte)).replace(/[^a-z0-9ñ]+/g, ' ').trim().replace(/^www /, '');
  const marca = MARCAS.find(([patron]) => patron.test(plano))?.[1];
  if (marca) return { nombre: escrita(marca) ?? marca, conocida: true };

  const palabras = palabrasComercio(contraparte).slice(0, 3);
  const primera = palabras[0];
  if (!primera || !palabras.some((p) => /[a-zñ]{2}/.test(p)) || (palabras.length === 1 && GENERICAS.has(primera))) return null;
  // Una etiqueta tuya que ya nombra a esa cadena, como "Panadería Sol" para "PANADERIA SOL CALLE 80".
  const propia = usadas.find(({ nombre }) => {
    const suyas = palabrasComercio(nombre);
    return suyas.length > 0 && !(suyas.length === 1 && GENERICAS.has(suyas[0]!)) && suyas.every((p, i) => p === palabras[i]);
  });
  if (propia) return { nombre: propia.nombre, conocida: true };
  const originales = new Map(sinPasarela(contraparte).split(/[^\p{L}\p{N}]+/u).map((p) => [normalizar(p), p]));
  const [nombre] = limpiarEtiquetas([palabras.map((p) => enTitulo(originales.get(p) ?? p)).join(' ')]);
  return nombre ? { nombre, conocida: false } : null;
}

/**
 * Etiquetas para un gasto nuevo. Si el nombre viene de un pago o de un SMS se crea la
 * del comercio (`crear`). Al escribirlo a mano solo se ponen las conocidas, para que un
 * gasto como "Almuerzo" no llene la lista.
 */
export function etiquetasPara(movimientos: Movimiento[], contraparte: string, crear: boolean): string[] {
  if (!contraparte.trim()) return [];
  const auto = etiquetaComercio(contraparte, movimientos);
  // Si le cambiaste la etiqueta a todos los de ese comercio, se respeta la tuya.
  const previos = usadosPor(movimientos).get(`gasto|${normalizar(contraparte)}`)?.movimientos.slice(0, 5) ?? [];
  const comunes = (previos[0]?.etiquetas ?? []).filter((e) => previos.every((m) => tieneEtiqueta(m.etiquetas, e)));
  if (comunes.length && !(auto && tieneEtiqueta(comunes, auto.nombre))) return comunes;
  return auto && (crear || auto.conocida || comunes.length) ? [auto.nombre] : [];
}

/** Cambia el nombre en todos los movimientos. Si el nuevo ya existe, quedan unidas; con `null` se quita. */
export function renombrarEtiqueta(movimientos: Movimiento[], vieja: string, nueva: string | null): Cambio[] {
  const [limpia] = limpiarEtiquetas([nueva ?? '']);
  return movimientos.flatMap((m): Cambio[] => {
    if (!tieneEtiqueta(m.etiquetas, vieja)) return [];
    const etiquetas = limpiarEtiquetas(m.etiquetas.flatMap((e) => (!mismaEtiqueta(e, vieja) ? [e] : limpia ? [limpia] : [])));
    return JSON.stringify(etiquetas) === JSON.stringify(m.etiquetas) ? [] : [{ almacen: 'movimientos', antes: m, despues: { ...m, etiquetas } }];
  });
}
