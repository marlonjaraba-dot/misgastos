import {
  CLASES_PRESTAMO, COLORES, DUDAS, ESTADOS_DETECTADO, FRECUENCIAS, MEDIOS, MOTIVOS_DEVOLUCION, OPERACIONES, ORIGENES, PERIODOS, TIPOS_CUENTA,
  TIPOS_MOVIMIENTO, type Ajustes, type Datos, type Movimiento,
} from '../dominio/tipos';
import { devueltoPorGasto } from '../dominio/calculos';
import { limpiarEtiquetas } from '../dominio/etiquetas';
import { esFechaValida, esHoraValida } from '../dominio/fechas';
import { esMontoValido } from '../dominio/montos';
import { ID_GENERAL } from '../dominio/presupuesto';
import { ALMACENES, MIGRACIONES, VERSION_ESQUEMA, type Crudos, type Migracion } from './bd';
import type { Sobre } from './cifrado';

export interface Respaldo {
  app: 'MisGastos';
  esquema: number;
  exportado: string;
  datos: Datos;
}

export class RespaldoInvalido extends Error {}

export function crearRespaldo(datos: Datos, exportado: string = new Date().toISOString()): Respaldo {
  return { app: 'MisGastos', esquema: VERSION_ESQUEMA, exportado, datos };
}

/** Versión en la que apareció cada almacén que no estaba en la primera. */
const DESDE: Partial<Record<string, number>> = { detectados: 2, reglas: 2, recurrentes: 3, presupuestos: 3, extractos: 5 };

type Objeto = Record<string, unknown>;
const esObjeto = (x: unknown): x is Objeto => typeof x === 'object' && x !== null && !Array.isArray(x);

export type Contenido = { tipo: 'plano'; respaldo: Respaldo } | { tipo: 'cifrado'; sobre: Sobre };

export function leerRespaldo(texto: string, migraciones: Migracion[] = MIGRACIONES): Contenido {
  let json: unknown;
  try {
    json = JSON.parse(texto.replace(/^\uFEFF/, ''));
  } catch {
    throw new RespaldoInvalido('El archivo no es una copia de MisGastos: no se pudo leer.');
  }
  if (!esObjeto(json) || json.app !== 'MisGastos') {
    throw new RespaldoInvalido('El archivo no es una copia de MisGastos.');
  }
  if (json.cifrado === true) {
    const { sal, iv, contenido, iteraciones } = json;
    const completo = [sal, iv, contenido].every((x) => typeof x === 'string') &&
      Number.isInteger(iteraciones) && (iteraciones as number) > 0 && (iteraciones as number) <= 10_000_000;
    if (!completo || json.formato !== 1) throw new RespaldoInvalido('La copia cifrada está incompleta.');
    return { tipo: 'cifrado', sobre: json as unknown as Sobre };
  }
  const version = json.esquema;
  if (!Number.isInteger(version) || (version as number) < 1) {
    throw new RespaldoInvalido('La copia no indica su versión.');
  }
  if ((version as number) > migraciones.length) {
    throw new RespaldoInvalido('La copia es de una versión más nueva de MisGastos. Actualiza la app primero.');
  }
  if (!esObjeto(json.datos)) throw new RespaldoInvalido('La copia no contiene datos.');

  const origen = json.datos;
  let crudos: Crudos = {};
  for (const nombre of ALMACENES) {
    if ((version as number) < (DESDE[nombre] ?? 1)) continue;
    const valor = nombre === 'ajustes' ? [origen.ajustes] : origen[nombre];
    if (!Array.isArray(valor) || !valor.every(esObjeto)) {
      throw new RespaldoInvalido(`La copia está incompleta: faltan ${nombre}.`);
    }
    crudos[nombre] = valor;
  }
  crudos = migraciones.slice(version as number).reduce((c, m) => m.datos(c), crudos);

  return {
    tipo: 'plano',
    respaldo: {
      app: 'MisGastos',
      esquema: migraciones.length,
      exportado: typeof json.exportado === 'string' && !Number.isNaN(Date.parse(json.exportado)) ? json.exportado : '',
      datos: validar(crudos),
    },
  };
}

/** Comprueba cada registro y sus vínculos. Ante cualquier problema no restaura nada. */
function validar(crudos: Crudos): Datos {
  const problemas: string[] = [];
  const revisar = (condicion: boolean, detalle: string) => { if (!condicion) problemas.push(detalle); };
  const texto = (x: unknown): x is string => typeof x === 'string';
  const en = (lista: readonly string[], x: unknown) => texto(x) && lista.includes(x);
  const nuloO = (x: unknown, f: (y: unknown) => boolean) => x === null || f(x);

  const unicos = (nombre: string): Set<string> => {
    const ids = new Set<string>();
    for (const r of crudos[nombre]!) {
      revisar(texto(r.id) && r.id !== '' && !ids.has(r.id), `${nombre}: identificador vacío o repetido`);
      ids.add(String(r.id));
    }
    return ids;
  };
  const idsCuenta = unicos('cuentas');
  unicos('categorias');
  const tipoCategoria = new Map(crudos.categorias!.map((c) => [c.id, c.tipo]));
  unicos('movimientos');
  const porId = new Map(crudos.movimientos!.map((m) => [m.id, m]));

  crudos.cuentas!.forEach((c, i) => revisar(
    texto(c.nombre) && en(TIPOS_CUENTA, c.tipo) && esMontoValido(c.saldoInicial) && en(COLORES, c.color) &&
      Number.isFinite(c.orden) && typeof c.archivada === 'boolean' && typeof c.exentaGmf === 'boolean' && ['undefined', 'boolean'].includes(typeof c.bajoMonto) &&
      (c.cupo === undefined || nuloO(c.cupo, (x) => esMontoValido(x) && (x as number) > 0)) && texto(c.creado),
    `cuenta ${i + 1}`));
  crudos.categorias!.forEach((c, i) => revisar(
    texto(c.nombre) && en(['gasto', 'ingreso'], c.tipo) && texto(c.icono) && en(COLORES, c.color) &&
      Number.isFinite(c.orden) && typeof c.archivada === 'boolean' && texto(c.creado),
    `categoría ${i + 1}`));
  crudos.movimientos!.forEach((m, i) => {
    const conCategoria = m.tipo === 'gasto' || m.tipo === 'ingreso';
    const vinculado = m.vinculoId === null ? null : porId.get(m.vinculoId);
    revisar(
      en(TIPOS_MOVIMIENTO, m.tipo) &&
        esMontoValido(m.monto) && m.monto !== 0 && (m.monto > 0 || m.tipo === 'ajuste') &&
        nuloO(m.enSaldo, esMontoValido) && esFechaValida(m.fecha) && esHoraValida(m.hora) &&
        (conCategoria ? tipoCategoria.get(m.categoriaId) === m.tipo : m.categoriaId === null) &&
        texto(m.contraparte) && texto(m.nota) && nuloO(m.medio, (x) => en(MEDIOS, x)) &&
        idsCuenta.has(String(m.cuentaId)) &&
        (m.tipo === 'transferencia'
          ? idsCuenta.has(String(m.cuentaDestinoId)) && m.cuentaDestinoId !== m.cuentaId
          : m.cuentaDestinoId === null) &&
        nuloO(m.cuotas, (x) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 99) &&
        nuloO(m.cargo, (x) => m.tipo === 'gasto' && (x === 'comision' || x === 'gmf')) &&
        (m.tipo === 'devolucion'
          ? vinculado?.tipo === 'gasto' && en(MOTIVOS_DEVOLUCION, m.motivoDevolucion)
          : m.motivoDevolucion === null && (m.cargo ? !!vinculado && !vinculado.cargo : m.vinculoId === null)) &&
        (m.tipo === 'prestamo' ? en(CLASES_PRESTAMO, m.clasePrestamo) : m.clasePrestamo === null) &&
        typeof m.fijo === 'boolean' && (!m.fijo || m.tipo === 'gasto') && nuloO(m.recurrenteId, texto) &&
        Array.isArray(m.etiquetas) && m.etiquetas.every(texto) && JSON.stringify(limpiarEtiquetas(m.etiquetas)) === JSON.stringify(m.etiquetas) &&
        (conCategoria && !m.cargo ? true : m.etiquetas.length === 0) &&
        texto(m.creado) && texto(m.actualizado),
      `movimiento ${i + 1}`);
  });
  unicos('detectados');
  unicos('reglas');
  const lista = (x: unknown, f: (y: unknown) => boolean) => Array.isArray(x) && x.every(f);
  crudos.detectados!.forEach((d, i) => revisar(
    en(ORIGENES, d.origen) && en(ESTADOS_DETECTADO, d.estado) && nuloO(d.operacion, (x) => en(OPERACIONES, x)) &&
      nuloO(d.monto, (x) => esMontoValido(x) && x > 0) && esFechaValida(d.fecha) && esHoraValida(d.hora) &&
      [d.contraparte, d.banco, d.fuente, d.tarjeta ?? '', d.texto, d.recibido].every(texto) && lista(d.dudas, (x) => en(DUDAS, x)) &&
      nuloO(d.respuesta, texto) && nuloO(d.duplicadoDe, texto) && lista(d.distintoDe, texto) && lista(d.movimientoIds, texto),
    `detectado ${i + 1}`));
  crudos.reglas!.forEach((r, i) => revisar(
    texto(r.nombre) && lista(r.palabras, texto) && nuloO(r.cuentaId, texto) && texto(r.creado) &&
      lista(r.frases, (f) => esObjeto(f) && en(OPERACIONES, f.operacion) && texto(f.plantilla)),
    `regla ${i + 1}`));
  unicos('recurrentes');
  unicos('presupuestos');
  const esDia = (x: unknown) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 31;
  crudos.recurrentes!.forEach((r, i) => revisar(
    en(['gasto', 'ingreso'], r.tipo) && esMontoValido(r.monto) && r.monto > 0 && tipoCategoria.get(r.categoriaId) === r.tipo &&
      texto(r.contraparte) && nuloO(r.medio, (x) => en(MEDIOS, x)) && idsCuenta.has(String(r.cuentaId)) && en(FRECUENCIAS, r.frecuencia) &&
      esFechaValida(r.proxima) && esDia(r.dia) && [r.automatico, r.fijo, r.pausado].every((x) => typeof x === 'boolean') && texto(r.creado),
    `recurrente ${i + 1}`));
  crudos.presupuestos!.forEach((p, i) => revisar(
    (p.categoriaId === null ? p.id === ID_GENERAL : p.id === p.categoriaId && tipoCategoria.get(p.categoriaId) === 'gasto') &&
      esMontoValido(p.monto) && p.monto > 0 && en(PERIODOS, p.periodo) && texto(p.creado),
    `presupuesto ${i + 1}`));
  unicos('extractos');
  crudos.extractos!.forEach((e, i) => revisar(
    texto(e.cuentaId) && esFechaValida(e.desde) && esFechaValida(e.hasta) && e.desde <= e.hasta && nuloO(e.inicial, esMontoValido) &&
      nuloO(e.final, esMontoValido) && !!e.vistos && typeof e.vistos === 'object' && Object.values(e.vistos).every(esFechaValida) && texto(e.creado),
    `extracto ${i + 1}`));
  const ajustes = crudos.ajustes![0]!;
  const esGuia = (g: unknown) => g === undefined || (esObjeto(g) && en(['avisos', 'rapido', 'final', 'lista'], g.paso) && lista(g.atajos, texto));
  revisar(
    ajustes.id === 'general' && texto(ajustes.instaladoEn) && nuloO(ajustes.ultimaCopia, texto) &&
      nuloO(ajustes.categoriasEnAtajos, texto) && esDia(ajustes.diaInicioMes) && esGuia(ajustes.guia) &&
      (ajustes.importar === undefined || en(['archivo', 'atajo'], ajustes.importar)) &&
      tipoCategoria.get(ajustes.categoriaComisionId) === 'gasto' && tipoCategoria.get(ajustes.categoriaGmfId) === 'gasto',
    'ajustes');

  if (!problemas.length) {
    for (const [id, total] of devueltoPorGasto(crudos.movimientos as unknown as Movimiento[])) {
      revisar(total <= Number(porId.get(id)!.monto), 'una devolución supera su gasto');
    }
  }
  if (problemas.length) {
    const resto = problemas.length > 3 ? ` y ${problemas.length - 3} más` : '';
    throw new RespaldoInvalido(`La copia tiene datos dañados (${problemas.slice(0, 3).join(', ')}${resto}). No se cambió nada.`);
  }
  const { ajustes: _, ...listas } = crudos;
  return { ...listas, ajustes: ajustes as unknown as Ajustes } as unknown as Datos;
}

/** Días desde la última copia, o desde que se instaló la app si no hay ninguna. */
export function diasSinCopia(ajustes: Ajustes, ahora: Date = new Date()): number {
  return Math.floor((ahora.getTime() - Date.parse(ajustes.ultimaCopia ?? ajustes.instaladoEn)) / 86_400_000);
}

export const DIAS_AVISO_COPIA = 14;
export const debeAvisarCopia = (datos: Datos, ahora: Date = new Date()): boolean =>
  datos.movimientos.length > 0 && diasSinCopia(datos.ajustes, ahora) > DIAS_AVISO_COPIA;
