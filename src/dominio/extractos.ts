import { bancoDeCuenta, type Banco } from './bancos';
import { normalizar } from './calculos';
import { esFechaValida, mesDe, SIN_HORA } from './fechas';
import type { Centavos } from './tipos';

/**
 * Lee el texto de un extracto en PDF. No depende del banco: busca renglones con fecha y valor, y
 * comprueba cada uno contra el saldo corrido o contra los totales del extracto.
 */

/** Pedazo de texto con su lugar en la página. `y` crece hacia abajo. */
export interface Trozo { texto: string; x: number; y: number; ancho: number; alto: number }
export type Pagina = Trozo[];

export interface FilaExtracto {
  fecha: string;
  hora: string;
  descripcion: string;
  /** Con signo: negativo es lo que salió. */
  monto: Centavos;
  /** No se pudo comprobar si entró o salió, o no encaja con el saldo. */
  duda: boolean;
}

export interface Extracto {
  banco: Banco | null;
  desde: string;
  hasta: string;
  inicial: Centavos | null;
  final: Centavos | null;
  filas: FilaExtracto[];
  /** Lo que falta para llegar al saldo final. Cero si todo cuadra; null si el PDF no trae saldos. */
  diferencia: Centavos | null;
  /** El PDF no dice el año y se dedujo. */
  sinAnio: boolean;
}

interface Palabra { texto: string; x: number; fin: number }
interface Linea { palabras: Palabra[]; y: number; alto: number; pagina: number }

/** Une los pedazos en renglones y palabras. El PDF puede traer frases enteras o letras sueltas. */
export function lineasDe(paginas: Pagina[]): Linea[] {
  return paginas.flatMap((trozos, pagina) => {
    const lineas: Array<{ y: number; alto: number; trozos: Trozo[] }> = [];
    for (const t of [...trozos].filter((x) => x.texto.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) {
      const igual = lineas.slice(-6).find((l) => Math.abs(l.y - t.y) <= Math.max(2, Math.min(l.alto, t.alto) * 0.45));
      if (igual) igual.trozos.push(t);
      else lineas.push({ y: t.y, alto: t.alto || 8, trozos: [t] });
    }
    return lineas.map(({ y, alto, trozos: suyos }): Linea => {
      const palabras: Palabra[] = [];
      let pegada = false;
      let fin = -Infinity;
      for (const t of suyos.sort((a, b) => a.x - b.x)) {
        const porLetra = t.ancho / Math.max(1, t.texto.length);
        if (t.x - fin > (t.alto || 8) * 0.18) pegada = false;
        for (const { 0: texto, index } of t.texto.matchAll(/\S+/g)) {
          const x = t.x + index * porLetra;
          const hasta = x + texto.length * porLetra;
          const ultima = palabras[palabras.length - 1];
          if (pegada && index === 0 && ultima) { ultima.texto += texto; ultima.fin = hasta; } else palabras.push({ texto, x, fin: hasta });
          pegada = true;
        }
        pegada = !/\s$/.test(t.texto);
        fin = t.x + t.ancho;
      }
      return { palabras, y, alto, pagina };
    }).filter((l) => l.palabras.length);
  });
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const INGLES: Record<string, string> = { jan: 'ene', apr: 'abr', aug: 'ago', dec: 'dic', set: 'sep' };
const numeroMes = (texto: string): number => { const m = normalizar(texto).slice(0, 3); return MESES.indexOf(INGLES[m] ?? m) + 1; };
const NOMBRE_MES = '(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t(?:iembre)?)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?|jan|apr|aug|dec)\\.?';

interface FechaLeida { a: number; b: number; anio: number | null; conNombre: boolean }
const anioDe = (t: string | undefined): number | null => (!t ? null : t.length === 2 ? 2000 + Number(t) : Number(t));
/** `a` es el día y `b` el mes, salvo que el extracto entero demuestre lo contrario. */
const FORMATOS: Array<[RegExp, (m: RegExpExecArray) => FechaLeida]> = [
  [/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/, (m) => ({ a: Number(m[3]), b: Number(m[2]), anio: Number(m[1]), conNombre: true })],
  [/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/, (m) => ({ a: Number(m[1]), b: Number(m[2]), anio: anioDe(m[3]), conNombre: false })],
  [new RegExp(`^(\\d{1,2})[-/. ]*(?:de )?${NOMBRE_MES}(?:[-/. ]*(?:de |del )?(\\d{4}|\\d{2}))?$`), (m) => ({ a: Number(m[1]), b: numeroMes(m[2]!), anio: anioDe(m[3]), conNombre: true })],
  [new RegExp(`^${NOMBRE_MES}[-/. ]*(\\d{1,2})(?:,? (\\d{4}))?$`), (m) => ({ a: Number(m[2]), b: numeroMes(m[1]!), anio: anioDe(m[3]), conNombre: true })],
  [/^(\d{1,2})[-/](\d{1,2})$/, (m) => ({ a: Number(m[1]), b: Number(m[2]), anio: null, conNombre: false })],
];
const posible = (f: FechaLeida): boolean => f.a >= 1 && f.a <= 31 && f.b >= 1 && f.b <= 31 && (f.b <= 12 || f.a <= 12) && (f.anio === null || (f.anio >= 2000 && f.anio <= 2100));

/** La fecha más larga que empieza en la palabra `i`. */
function fechaEn(palabras: Palabra[], i: number, sueltas = false): { fecha: FechaLeida; usadas: number } | null {
  for (let n = 4; n >= 1; n--) {
    if (i + n > palabras.length) continue;
    const texto = palabras.slice(i, i + n).map((p) => normalizar(p.texto)).join(' ').replace(/,$/, '');
    for (const [patron, leer] of FORMATOS) {
      const m = patron.exec(texto);
      if (m && posible(leer(m))) return { fecha: leer(m), usadas: n };
    }
    // Columnas "Día Mes" separadas, como "02 12".
    const par = sueltas && n === 2 && /^(\d{2}) (\d{2})$/.exec(texto);
    if (par) {
      const fecha: FechaLeida = { a: Number(par[1]), b: Number(par[2]), anio: null, conNombre: false };
      if (posible(fecha)) return { fecha, usadas: 2 };
    }
  }
  return null;
}

interface Numero { valor: Centavos; signo: -1 | 0 | 1; x: number; fin: number; desde: number; hasta: number; pesos: boolean; decimales: boolean }
const CIFRA = /^([+\-−–(])?(\$|COP)?([+\-−–])?(\d{1,3}(?:([.,'])\d{3})+(?:[.,]\d{1,2})?|\d+[.,]\d{1,2}|[.,]\d{2}|\d+)([+\-−–)])?$/i;
const signoDe = (t: string | undefined): -1 | 0 | 1 => (!t ? 0 : t === '+' ? 1 : t === ')' ? 0 : -1);

/** Separador decimal que usa todo el extracto: el banco no mezcla "50,000.00" con "50.000,00". */
function decimalDe(lineas: Linea[]): ',' | '.' {
  let coma = 0;
  let punto = 0;
  for (const l of lineas) {
    for (const { texto } of l.palabras) {
      const t = texto.replace(/[^\d.,]/g, '');
      if (/^\d{1,3}(\.\d{3})+$/.test(t) || /\d,\d{2}$/.test(t)) coma++;
      if (/^\d{1,3}(,\d{3})+$/.test(t) || /\d\.\d{2}$/.test(t)) punto++;
    }
  }
  return punto > coma ? '.' : ',';
}

/** Valores en pesos de un renglón, con el signo escrito antes o después. */
function numerosDe(palabras: Palabra[], inicio: number, decimal: ',' | '.'): Numero[] {
  const lista: Numero[] = [];
  for (let i = inicio; i < palabras.length; i++) {
    const m = CIFRA.exec(palabras[i]!.texto);
    if (!m) continue;
    let desde = i;
    let pesos = !!m[2];
    let signo = signoDe(m[1]) || signoDe(m[3]) || signoDe(m[6]);
    // "$" o "-" en una palabra aparte.
    while (desde > inicio && /^([+\-−–]?\$?[+\-−–]?|COP)$/i.test(palabras[desde - 1]!.texto)) {
      const t = palabras[--desde]!.texto;
      if (/\$|COP/i.test(t)) pesos = true;
      signo ||= signoDe(/[+\-−–]/.exec(t)?.[0]);
    }
    let hasta = i;
    if (!signo && /^[+\-−–]$/.test(palabras[i + 1]?.texto ?? '') && palabras[i + 1]!.x - palabras[i]!.fin < 6) signo = signoDe(palabras[hasta = i + 1]!.texto);
    const cifra = m[4]!.replace(/'/g, '');
    const corte = new RegExp(`\\${decimal}(\\d{1,2})$`).exec(cifra);
    const entero = (corte ? cifra.slice(0, corte.index) : cifra).replace(/\D/g, '');
    if (entero.length > 12) continue;
    const separado = /[.,']/.test(m[4]!);
    if (!separado && !pesos) continue;
    lista.push({ valor: Number(entero || 0) * 100 + Number((corte?.[1] ?? '').padEnd(2, '0')), signo, x: palabras[desde]!.x, fin: palabras[i]!.fin, desde, hasta, pesos, decimales: !!corte });
  }
  return lista;
}

const RESUMEN = {
  inicial: /\bsaldo (?:(?:al )?(?:cierre |final )?(?:del? )?(?:mes |periodo )?anterior|inicial)\b/,
  final: /\b(?:nuevo saldo|saldo (?:actual|final|total|al corte|a la fecha))\b(?! (?:del? )?(?:mes |periodo )?anterior)/,
  entradas: /\b(?:abonos|creditos|depositos|entradas|consignaciones|ingresos)\b/, salidas: /\b(?:cargos|debitos|retiros|salidas|egresos)\b/,
} as const;
type Dato = keyof typeof RESUMEN;

/** Totales del encabezado o del final. El valor puede estar al lado del título o debajo. */
function resumenDe(lineas: Linea[], decimal: ',' | '.'): Partial<Record<Dato, Centavos>> {
  const datos: Partial<Record<Dato, Centavos>> = {};
  lineas.forEach((l, n) => {
    if (fechaEn(l.palabras, 0, true)) return;
    const inicios: number[] = [];
    let texto = '';
    for (const p of l.palabras) { inicios.push(texto.length); texto += `${normalizar(p.texto)} `; }
    const titulos = (Object.keys(RESUMEN) as Dato[]).flatMap((dato) => {
      const m = RESUMEN[dato].exec(texto);
      if (!m) return [];
      const primera = inicios.filter((i) => i <= m.index).length - 1;
      const ultima = inicios.filter((i) => i < m.index + m[0].length).length - 1;
      return [{ dato, primera, ultima, x: l.palabras[primera]!.x, fin: l.palabras[ultima]!.fin }];
    }).sort((a, b) => a.primera - b.primera);
    const suyos = numerosDe(l.palabras, 0, decimal);
    titulos.forEach((t, i) => {
      if (datos[t.dato] !== undefined) return;
      const siguiente = titulos[i + 1]?.primera ?? Infinity;
      let numero = suyos.find((x) => x.desde > t.ultima && x.desde < siguiente);
      if (!numero && !suyos.length) {
        for (const abajo of lineas.slice(n + 1, n + 3)) {
          if (abajo.pagina !== l.pagina || abajo.y - l.y > l.alto * 4 || fechaEn(abajo.palabras, 0, true)) break;
          const lejos = (x: Numero) => Math.max(0, x.x - t.fin, t.x - x.fin);
          numero = numerosDe(abajo.palabras, 0, decimal).sort((a, b) => lejos(a) - lejos(b))[0];
          if (numero && lejos(numero) > 40) numero = undefined;
          if (numero) break;
        }
      }
      if (numero) datos[t.dato] = numero.signo < 0 && (t.dato === 'inicial' || t.dato === 'final') ? -numero.valor : numero.valor;
    });
  });
  return datos;
}

const ENTRA = /\b(abono|consignaci|deposito|recib|nomina|interes|rendimiento|reintegro|devoluci|reverso|reversi|recarga|ingreso|te envi|desde)/;
const iso = (anio: number, mes: number, dia: number): string => `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;

const FIN_EXTRACTO = /^\W*fin (de |del )?(estado|extracto)\b/;
const FECHA_COMPLETA = /^(\d{4}[-/.]\d{2}[-/.]\d{2}|\d{2}[-/.]\d{2}[-/.]\d{4})$/;
const codigosAntes = (l: Linea, n: number): boolean => l.palabras.length > n && l.palabras.slice(0, n).every((p) => /^#?\d[\d-]{0,13}$/.test(p.texto));

/**
 * Algunos bancos ponen antes de la fecha el número del movimiento o de la oficina. Cuántas columnas
 * son se decide con todo el extracto: un solo renglón así puede ser del encabezado.
 */
function columnasAntesDeFecha(lineas: Linea[], decimal: ',' | '.'): number {
  const veces = [0, 0, 0, 0];
  for (const l of lineas) {
    const n = [0, 1, 2, 3].find((k) => (k === 0 || codigosAntes(l, k)) && fechaEn(l.palabras, k));
    if (n !== undefined && numerosDe(l.palabras, n + 1, decimal).length) veces[n]!++;
  }
  const mayor = veces.indexOf(Math.max(...veces));
  return mayor > 0 && veces[mayor]! >= 2 ? mayor : 0;
}

interface Cruda { fecha: FechaLeida | null; hora: string; descripcion: string; numeros: Numero[]; linea: Linea; xDescripcion: number }

function filasCrudas(lineas: Linea[], decimal: ',' | '.'): Cruda[] {
  const sueltas = lineas.some((l) => /\bdia mes\b/.test(l.palabras.map((p) => normalizar(p.texto)).join(' ')));
  const salto = columnasAntesDeFecha(lineas, decimal);
  const leer = (l: Linea): Cruda | null => {
    const corrida = salto > 0 && !fechaEn(l.palabras, 0) && codigosAntes(l, salto) ? fechaEn(l.palabras, salto) : null;
    const primera = corrida ?? fechaEn(l.palabras, 0, sueltas);
    let i = (corrida ? salto : 0) + (primera?.usadas ?? 0);
    const segunda = primera && fechaEn(l.palabras, i);
    if (segunda && segunda.usadas < 3) i += segunda.usadas;
    let hora = SIN_HORA;
    const h = primera && /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(l.palabras[i]?.texto ?? '');
    if (h) {
      const media = /^([ap])\.?m?\.?$/i.exec(l.palabras[i + 1]?.texto ?? '')?.[1]?.toLowerCase();
      const horas = media ? (Number(h[1]) % 12) + (media === 'p' ? 12 : 0) : Number(h[1]);
      if (horas < 24 && Number(h[2]) < 60) hora = `${String(horas).padStart(2, '0')}:${h[2]}`;
      i += media ? 2 : 1;
    }
    const numeros = numerosDe(l.palabras, i, decimal);
    const usadas = new Set(numeros.flatMap((n) => Array.from({ length: n.hasta - n.desde + 1 }, (_, k) => n.desde + k)));
    // La fecha en que se hizo efectivo puede venir después del valor.
    const libres = l.palabras.filter((p, k) => k >= i && !usadas.has(k) && !(primera && FECHA_COMPLETA.test(p.texto)));
    return { fecha: primera?.fecha ?? null, hora, descripcion: libres.map((p) => p.texto).join(' '), numeros, linea: l, xDescripcion: libres[0]?.x ?? 0 };
  };
  const filas: Cruda[] = [];
  for (const l of lineas) {
    if (FIN_EXTRACTO.test(l.palabras.map((p) => normalizar(p.texto)).join(' '))) continue;
    const f = leer(l)!;
    const previa = filas[filas.length - 1];
    if (f.numeros.length && (f.fecha || previa)) filas.push(f);
    // La descripción puede seguir en el renglón de abajo.
    else if (!f.fecha && !f.numeros.length && previa && previa.linea.pagina === l.pagina && l.y - previa.linea.y <= l.alto * 1.8
      && Math.abs(f.xDescripcion - previa.xDescripcion) < 12 && previa.descripcion.length < 90) previa.descripcion += ` ${f.descripcion}`;
  }
  // Si el banco escribe los centavos, un NIT como 900.123.456 no es un valor.
  const conFecha = filas.filter((f) => f.fecha);
  const todos = conFecha.flatMap((f) => f.numeros);
  if (todos.filter((n) => n.decimales).length > todos.length * 0.6) for (const f of filas) f.numeros = f.numeros.filter((n) => n.decimales || n.pesos);
  return filas.filter((f) => f.numeros.length && !/^\W*saldo\b/.test(normalizar(f.descripcion)));
}

/** ¿El último número de cada renglón es el saldo corrido? Devuelve cuántos encajan. */
function encajan(filas: Cruda[]): number {
  let bien = 0;
  for (let i = 1; i < filas.length; i++) {
    const [a, b] = [filas[i - 1]!.numeros, filas[i]!.numeros];
    if (a.length < 2 || b.length < 2) continue;
    const cambio = Math.abs(conSigno(b[b.length - 1]!) - conSigno(a[a.length - 1]!));
    if (cambio && b.slice(0, -1).some((n) => n.valor === cambio)) bien++;
  }
  return bien;
}
const conSigno = (n: Numero): Centavos => (n.signo < 0 ? -n.valor : n.valor);

/** Columnas de débito y crédito según sus títulos. */
function columnas(lineas: Linea[]): Array<{ x: number; signo: -1 | 0 | 1 }> {
  for (const l of lineas) {
    if (numerosDe(l.palabras, 0, ',').length) continue;
    const de = l.palabras.flatMap((p): Array<{ x: number; signo: -1 | 0 | 1 }> => {
      const t = normalizar(p.texto).replace(/[^a-z]/g, '');
      const signo = /^(debitos?|cargos?|retiros?|salidas?|egresos?)$/.test(t) ? -1 : /^(creditos?|abonos?|depositos?|entradas?|ingresos?|consignaciones)$/.test(t) ? 1 : /^saldos?$/.test(t) ? 0 : null;
      return signo === null ? [] : [{ x: (p.x + p.fin) / 2, signo }];
    });
    if (de.some((c) => c.signo < 0) && de.some((c) => c.signo > 0)) return de;
  }
  return [];
}

/** La persona corrige si un renglón entró o salió. */
export const voltear = (e: Extracto, i: number): Extracto => ({
  ...e,
  filas: e.filas.map((f, n) => (n === i ? { ...f, monto: -f.monto } : f)),
  diferencia: e.diferencia === null ? null : e.diferencia + 2 * e.filas[i]!.monto,
});

export function leerExtracto(paginas: Pagina[], hoy: string): Extracto | null {
  const lineas = lineasDe(paginas);
  const decimal = decimalDe(lineas);
  const resumen = resumenDe(lineas, decimal);
  let filas = filasCrudas(lineas, decimal);
  const fechadas = filas.filter((f) => f.fecha);
  if (!fechadas.length) return null;

  // Más reciente primero: se voltea para leerlo en orden.
  const alReves = encajan([...fechadas].reverse()) > encajan(fechadas);
  if (alReves) filas = [...fechadas].reverse();
  const conSaldo = encajan(alReves ? filas : fechadas) >= Math.max(1, (fechadas.filter((f) => f.numeros.length > 1).length - 1) * 0.5);
  const titulos = columnas(lineas);
  const signoColumna = (n: Numero): -1 | 0 | 1 => {
    const cercana = titulos.map((c) => ({ ...c, d: Math.min(Math.abs(c.x - n.fin), Math.abs(c.x - (n.x + n.fin) / 2)) })).sort((a, b) => a.d - b.d)[0];
    return cercana?.signo ?? 0;
  };

  // Fechas: el orden día/mes y el año se deciden con todo el extracto.
  const mesPrimero = fechadas.some((f) => !f.fecha!.conNombre && f.fecha!.b > 12);
  const partes = (f: FechaLeida) => (mesPrimero && !f.conNombre ? { dia: f.b, mes: f.a } : { dia: f.a, mes: f.b });
  const periodo = periodoDe(lineas, mesPrimero);
  const ultima = periodo?.hasta ?? hoy;
  const sinAnio = !periodo && fechadas.every((f) => f.fecha!.anio === null);
  const resolver = (f: FechaLeida): string | null => {
    const { dia, mes } = partes(f);
    const tope = Number(ultima.slice(0, 4));
    // Un movimiento de diciembre en un extracto que llega hasta enero es del año anterior.
    const anio = f.anio ?? (iso(tope, mes, dia) > ultima && mes > Number(ultima.slice(5, 7)) ? tope - 1 : tope);
    const fecha = iso(anio, mes, dia);
    return esFechaValida(fecha) ? fecha : null;
  };

  const listas: FilaExtracto[] = [];
  let saldo: Centavos | null = resumen.inicial ?? null;
  let inicial = saldo;
  let fecha: string | null = null;
  let abiertas: FilaExtracto[] = [];
  const probable = (f: Cruda, n: Numero): { monto: Centavos; segura: boolean } => {
    const signo = n.signo || signoColumna(n);
    return signo ? { monto: signo * n.valor, segura: true } : { monto: (ENTRA.test(normalizar(f.descripcion)) ? 1 : -1) * n.valor, segura: false };
  };
  for (const f of filas) {
    const propia: string | null = f.fecha ? resolver(f.fecha) : null;
    const traeSaldo = conSaldo && f.numeros.length > 1;
    const candidatos = (traeSaldo ? f.numeros.slice(0, -1) : f.numeros).filter((n) => n.valor > 0);
    const nuevo = traeSaldo ? conSigno(f.numeros[f.numeros.length - 1]!) : null;
    const cambio: Centavos | null = nuevo !== null && saldo !== null ? nuevo - saldo : null;
    // Sin fecha propia solo cuenta si el saldo demuestra que es un movimiento más del mismo día.
    if (!propia && (!fecha || cambio === null || !cambio || !candidatos.some((n) => n.valor === Math.abs(cambio)))) continue;
    fecha = propia ?? fecha;
    const elegido = candidatos[0];
    if (!elegido) { if (nuevo !== null) saldo = nuevo; continue; }
    const fila: FilaExtracto = { fecha: fecha!, hora: f.hora, descripcion: f.descripcion.trim(), monto: 0, duda: false };
    if (cambio !== null && !abiertas.length && candidatos.some((n) => n.valor === Math.abs(cambio))) fila.monto = cambio;
    else {
      const p = probable(f, elegido);
      fila.monto = p.monto;
      fila.duda = !p.segura;
      if (nuevo !== null && saldo === null) inicial = nuevo - fila.monto;
    }
    listas.push(fila);
    abiertas.push(fila);
    if (nuevo !== null) {
      if (saldo !== null) cuadrarSignos(abiertas, nuevo - saldo);
      saldo = nuevo;
      abiertas = [];
    }
  }
  if (!listas.length) return null;
  const final = resumen.final ?? (conSaldo ? saldo : null);
  // Sin saldo corrido, los totales del extracto dicen si los signos quedaron bien.
  if (!conSaldo && inicial !== null && final !== null) cuadrarSignos(listas, final - inicial);
  const total = listas.reduce((s, f) => s + f.monto, 0);
  const deTotales = inicial === null && final !== null && resumen.entradas !== undefined && resumen.salidas !== undefined ? final - resumen.entradas + resumen.salidas : null;
  inicial ??= deTotales;
  const fechas = listas.map((f) => f.fecha).sort();
  const minima = fechas[0]!;
  const maxima = fechas[fechas.length - 1]!;
  return {
    banco: bancoDe(lineas),
    desde: periodo && periodo.desde < minima ? periodo.desde : minima,
    hasta: periodo && periodo.hasta > maxima ? periodo.hasta : maxima,
    inicial, final, filas: listas, sinAnio,
    diferencia: inicial === null || final === null ? null : final - inicial - total,
  };
}

/** Si los renglones no suman lo que cambió el saldo, busca la única combinación de signos que sí. */
function cuadrarSignos(filas: FilaExtracto[], cambio: Centavos): void {
  if (filas.reduce((s, f) => s + f.monto, 0) === cambio) { for (const f of filas) f.duda = false; return; }
  const dudosas = filas.filter((f) => f.duda);
  if (!dudosas.length || dudosas.length > 14) { for (const f of filas) f.duda = true; return; }
  const firme = filas.reduce((s, f) => s + (f.duda ? 0 : f.monto), 0);
  let unica: number | null = null;
  for (let c = 0; c < 2 ** dudosas.length; c++) {
    if (firme + dudosas.reduce((s, f, i) => s + (c & (1 << i) ? Math.abs(f.monto) : -Math.abs(f.monto)), 0) !== cambio) continue;
    if (unica !== null) return;
    unica = c;
  }
  if (unica !== null) dudosas.forEach((f, i) => { f.monto = unica! & (1 << i) ? Math.abs(f.monto) : -Math.abs(f.monto); f.duda = false; });
}

/** "Desde 2025/12/01 hasta 2025/12/31", "01/12/2025 - 31/12/2025" o "Diciembre de 2025". */
function periodoDe(lineas: Linea[], mesPrimero: boolean): { desde: string; hasta: string } | null {
  let mes: string | null = null;
  for (const l of lineas) {
    const fechas: string[] = [];
    for (let i = 0; i < l.palabras.length; i++) {
      const limpia = l.palabras.map((p) => ({ ...p, texto: p.texto.replace(/^[^\d\p{L}]+|[^\d\p{L}]+$/gu, '') }));
      const f = fechaEn(limpia, i);
      if (!f || f.fecha.anio === null) continue;
      const { a, b, anio, conNombre } = f.fecha;
      const fecha = mesPrimero && !conNombre ? iso(anio, a, b) : iso(anio, b, a);
      if (esFechaValida(fecha)) fechas.push(fecha);
      i += f.usadas - 1;
    }
    const [x, y] = fechas;
    if (x && y && x < y && Date.parse(y) - Date.parse(x) < 400 * 864e5 && !numerosDe(l.palabras, 0, ',').length) return { desde: x, hasta: y };
    const texto = l.palabras.map((p) => normalizar(p.texto)).join(' ');
    const m = new RegExp(`\\b${NOMBRE_MES}(?: de| del)?[ /-]*(20\\d{2})\\b`).exec(texto);
    if (m && !mes && !fechaEn(l.palabras, 0)) mes = iso(Number(m[2]), numeroMes(m[1]!), 1);
    if (fechas.length === 1 && !mes && /\b(corte|hasta|periodo)\b/.test(texto)) mes = `${fechas[0]!.slice(0, 7)}-01`;
  }
  return mes ? mesDe(mes) : null;
}

/** BBVA solo pone su nombre como imagen, pero sus cuentas completas empiezan por 0013, su código. */
const CUENTA_BBVA = /^0013\d{14,16}$/;
/** El banco dueño del extracto es el que más se nombra fuera de los movimientos. */
function bancoDe(lineas: Linea[]): Banco | null {
  const votos = new Map<Banco, number>();
  for (const l of lineas) {
    if (fechaEn(l.palabras, 0, true)) continue;
    const b = bancoDeCuenta(l.palabras.map((p) => p.texto).join(' ')) ?? (l.palabras.some((p) => CUENTA_BBVA.test(p.texto.replace(/-/g, ''))) ? 'bbva' : null);
    if (b) votos.set(b, (votos.get(b) ?? 0) + 1);
  }
  return [...votos].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Títulos útiles para entender un formato. Todo lo demás se tapa. */
const VISIBLES = new Set(('fecha dia mes ano hora descripcion detalle concepto movimiento movimientos transaccion sucursal oficina dcto documento doc referencia valor valores saldo saldos ' +
  'anterior inicial final actual total totales abonos cargos debito debitos credito creditos retiros depositos entradas salidas periodo desde hasta corte extracto cuenta ahorros corriente ' +
  'oper operacion op vr tr cod codigo trans nro no num numero cargo consignacion consignaciones disponible canje gravamen movimientos financieros resumen detallado informacion pagina iva rendimientos ' +
  'de del la el a en y al por promedio intereses compra pago transferencia abono retiro cajero 4x1000 gmf comision cuota manejo bancolombia nequi bbva davivienda daviplata banco').split(' '));

const ES_MES = new RegExp(`^${NOMBRE_MES}$`);
/** El formato del extracto sin tus datos: las cifras quedan en 0, los meses en MES y las palabras desconocidas en x. */
export function muestraSinDatos(paginas: Pagina[], maximo = 120): string {
  return lineasDe(paginas).slice(0, maximo).map((l) => l.palabras.map((p) => {
    const plano = normalizar(p.texto).replace(/[^a-z0-9]/g, '');
    // Un mes también puede ser el nombre de alguien, como Julio: se tapa igual, pero se sabe que era un mes.
    const texto = VISIBLES.has(plano) ? p.texto : ES_MES.test(plano) ? (plano.length > 4 ? 'MESLARGO' : 'MES') : p.texto.replace(/\d/g, '0').replace(/\p{L}/gu, 'x');
    return `${Math.round(p.x)}:${texto}`;
  }).join(' ')).join('\n');
}
