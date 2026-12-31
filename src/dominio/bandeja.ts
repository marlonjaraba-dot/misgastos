import type { Cambio, Categoria, Cuenta, Datos, Detectado, Id, Medio, Movimiento, ReglaBanco, TipoMovimiento } from './tipos';
import { esDeExtracto, compararRecientes, devueltoPorGasto, efectos, normalizar, palabrasComercio, recordar, sugerirCategoria } from './calculos';
import { calcularGmf, formatearPesos } from './montos';
import { cargosDe, guardarMovimiento, porOrden, type Borrador, type Errores, type Resultado } from './operaciones';
import { bancoDeLlave, buscarMontos, leerSms, plegar, sinLlaves } from './sms';
import { diasEntre, enBogota } from './fechas';
import { etiquetasPara } from './etiquetas';
import { DIAS_CERCA } from './recurrentes';

/** Movimientos detectados que esperan clasificación, el más antiguo primero. */
export const pendientes = (datos: Datos): Detectado[] =>
  datos.detectados
    .filter((d) => d.estado === 'pendiente')
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora) || a.id.localeCompare(b.id));

export const entra = (d: Detectado): boolean | null =>
  (d.operacion === null ? null : d.operacion === 'recibo' || d.operacion === 'devolucion');

const TIPO: Record<NonNullable<Detectado['operacion']>, TipoMovimiento> = {
  compra: 'gasto', pago: 'gasto', envio: 'gasto', recibo: 'ingreso', devolucion: 'devolucion', retiro: 'transferencia', pago_tarjeta: 'transferencia',
};

/** SMS, notificación o correo: el dato viene en un texto que hay que leer. */
export const esMensaje = (d: Detectado): boolean => d.origen === 'sms' || d.origen === 'correo';

/** El atajo se ejecutó, pero no recibió nada de Cartera o no guardó el mensaje. */
export const llegoVacio = (d: Detectado): boolean =>
  d.monto === null && !d.contraparte && !d.fuente && (d.origen === 'applepay' || (esMensaje(d) && !d.dudas.includes('linea') && !/[\p{L}\d]/u.test(d.texto)));

/** El aviso se entiende, pero no trae el valor, como el de Nequi cuando la plata llega a otro Nequi. */
export const faltaMonto = (d: Detectado): boolean => d.monto === null && esMensaje(d) && d.operacion !== null && !!d.texto && !buscarMontos(plegar(d.texto)).length;

export function describirDetectado(d: Detectado): string {
  if (llegoVacio(d)) return d.origen === 'applepay' ? 'Apple Pay avisó de un pago, pero sin datos.' : 'Llegó un aviso, pero sin texto.';
  if (faltaMonto(d)) return `${describirDetectado({ ...d, texto: '' }).replace('un monto sin leer', 'dinero').slice(0, -1)}, pero el aviso no dice cuánto.`;
  const m = d.monto === null ? 'un monto sin leer' : formatearPesos(d.monto);
  const con = (palabra: string) => (d.contraparte ? ` ${palabra} ${d.contraparte}` : '');
  switch (d.operacion) {
    case 'compra': return `Pagaste ${m}${con('en')}.`;
    case 'pago': return `Pagaste ${m}${con('a')}.`;
    case 'envio': return `Transferiste ${m}${con('a')}.`;
    case 'recibo': return `Recibiste ${m}${con('de')}.`;
    case 'devolucion': return `Te devolvieron ${m}${con('de')}.`;
    case 'retiro': return `Retiraste ${m}${con('en')}.`;
    case 'pago_tarjeta': return `Pagaste ${m} a tu tarjeta de crédito.`;
    default: return d.origen === 'otro' ? 'Una línea del archivo no se entiende.' : 'No entendí este mensaje.';
  }
}

export function pregunta(d: Detectado): string {
  switch (d.operacion) {
    case 'recibo': return '¿A qué ingreso corresponde?';
    case 'devolucion': return '¿De qué gasto es la devolución?';
    case 'retiro': return '¿A qué cuenta pasó el efectivo?';
    case 'pago_tarjeta': return '¿De qué cuenta salió?';
    case null: return '¿Qué movimiento es?';
    default: return '¿A qué gasto corresponde?';
  }
}

const movimientosPorId = recordar((lista: Movimiento[]) => new Map(lista.map((m) => [m.id, m])));
const agrupar = <T,>(lista: T[], clave: (x: T) => string | number | null): Map<string | number, T[]> => {
  const mapa = new Map<string | number, T[]>();
  for (const x of lista) {
    const k = clave(x);
    if (k !== null) mapa.set(k, [...(mapa.get(k) ?? []), x]);
  }
  return mapa;
};
const movimientosPorMonto = recordar((lista: Movimiento[]) => agrupar(lista, (m) => m.monto));
const deRecurrentes = recordar((lista: Movimiento[]) => lista.filter((m) => m.recurrenteId));
const deteccion = recordar((lista: Detectado[]) => ({
  porMonto: agrupar(lista, (d) => d.monto),
  clasificadosPorFuente: agrupar(lista, (d) => (d.estado === 'clasificado' && d.fuente ? normalizar(d.fuente) : null)),
  clasificadosPorTarjeta: agrupar(lista, (d) => (d.estado === 'clasificado' && d.tarjeta ? normalizar(d.tarjeta) : null)),
  clasificadosPorNombre: agrupar(lista, (d) => (d.estado === 'clasificado' && d.contraparte ? normalizar(d.contraparte) : null)),
  movimientos: new Set(lista.flatMap((d) => d.movimientoIds)),
}));

export interface CuentaProbable {
  cuenta: Cuenta;
  /** La elegiste antes. Si solo se parece el nombre, hay que confirmarla. */
  segura: boolean;
}

/** Cuentas que elegiste antes en avisos con ese banco y esos últimos números, de la más reciente a la más vieja. */
function cuentasRecordadas(fuente: string, datos: Datos): Id[] {
  const clave = normalizar(fuente);
  const { clasificadosPorFuente, clasificadosPorTarjeta } = deteccion(datos.detectados);
  const porId = movimientosPorId(datos.movimientos);
  const con = (lista: Detectado[] | undefined, cual: (x: Detectado, m: Movimiento) => Id | null) => (lista ?? []).flatMap((x) => {
    const m = porId.get(x.movimientoIds[0] ?? '');
    const id = m && cual(x, m);
    return m && id ? [{ m, id }] : [];
  });
  return [
    // En un ingreso detectado que se guardó como transferencia, la cuenta propia es la de destino.
    // Antes, en el pago de una tarjeta, estos números podían ser los de la tarjeta: no dicen de dónde salió.
    ...con(clasificadosPorFuente.get(clave), (x, m) => (x.operacion === 'pago_tarjeta' && x.tarjeta === undefined ? null
      : entra(x) && m.cuentaDestinoId ? m.cuentaDestinoId : m.cuentaId)),
    ...con(clasificadosPorTarjeta.get(clave), (_, m) => m.cuentaDestinoId),
  ].sort((a, b) => compararRecientes(a.m, b.m)).map((a) => a.id);
}

/** La tarjeta de crédito que recibió el pago: la que ya conoces por sus números, la de ese banco o la única. */
function tarjetaPagada(d: Detectado, datos: Datos): Id | null {
  const tarjetas = datos.cuentas.filter((c) => !c.archivada && c.tipo === 'tarjeta');
  const recordada = d.tarjeta ? cuentasRecordadas(d.tarjeta, datos).find((id) => tarjetas.some((c) => c.id === id)) : undefined;
  if (recordada) return recordada;
  const delBanco = d.banco ? tarjetas.filter((c) => normalizar(c.nombre).includes(normalizar(d.banco))) : [];
  return delBanco.length === 1 ? delBanco[0]!.id : tarjetas.length === 1 ? tarjetas[0]!.id : null;
}

/** Cuenta más probable: la de la regla, la usada antes con esa tarjeta, o la que se llama igual. */
export function cuentaPara(d: Detectado, datos: Datos): CuentaProbable | null {
  // Una tarjeta de crédito no se paga a sí misma: el dinero salió de otra cuenta.
  const activas = datos.cuentas.filter((c) => !c.archivada && (d.operacion !== 'pago_tarjeta' || c.tipo !== 'tarjeta'));
  const activa = (id: Id | null | undefined) => activas.find((c) => c.id === id) ?? null;
  if (d.origen === 'manual') {
    // Elegiste la cuenta de tu propia lista: solo vale la que se llama igual.
    const elegida = activas.find((c) => normalizar(c.nombre) === normalizar(d.fuente));
    return elegida ? { cuenta: elegida, segura: true } : null;
  }
  const regla = esMensaje(d) ? datos.reglas.find((r) => r.nombre === d.banco) : undefined;
  const deRegla = activa(regla?.cuentaId);
  if (deRegla) return { cuenta: deRegla, segura: true };
  const usada = cuentasRecordadas(d.fuente, datos).map(activa).find(Boolean);
  if (usada) return { cuenta: usada, segura: true };
  // Cuentas que se llaman como el banco o la tarjeta, o que el mensaje nombra.
  const limpio = (t: string) => ` ${normalizar(t).replace(/[^a-z0-9]+/g, ' ').trim()} `;
  // Una transferencia o un retiro no sale de la tarjeta de crédito: es de la cuenta de ese banco.
  const conCredito = d.operacion === null || nombraComercio(d) || d.operacion === 'devolucion';
  const candidatas = activas.filter((c) => c.tipo !== 'efectivo' && (conCredito || c.tipo !== 'tarjeta') && limpio(c.nombre).length > 3);
  const banco = limpio(d.banco || d.fuente);
  const porNombre = candidatas.filter((c) => limpio(d.fuente).includes(limpio(c.nombre)) || (banco.trim() && limpio(c.nombre).includes(banco)));
  const iguales = porNombre.length ? porNombre : candidatas.filter((c) => limpio(c.nombre).length > 4 && limpio(sinLlaves(d.texto)).includes(limpio(c.nombre)));
  return iguales.length === 1 ? { cuenta: iguales[0]!, segura: false } : null;
}

const BILLETERAS = ['nequi', 'daviplata', 'dale!', 'movii', 'rappipay', 'uala', 'global66'];

/** El banco del aviso, si todavía no es una de tus cuentas: queda listo para crearla. */
export const cuentaPorCrear = (d: Detectado, datos: Datos): CuentaPropuesta | null =>
  (cuentaPara(d, datos) ? null : proponerCuenta(d.banco, datos));

/** El banco al que apunta la llave ("@bbva***"), si pasaste dinero a una cuenta tuya que falta. */
export const destinoPorCrear = (d: Detectado, datos: Datos): CuentaPropuesta | null =>
  (entra(d) ? null : proponerCuenta(bancoDeLlave(d.texto), datos));

export type CuentaPropuesta = Pick<Cuenta, 'nombre' | 'tipo'>;
function proponerCuenta(banco: string, datos: Datos): CuentaPropuesta | null {
  const clave = normalizar(banco);
  if (!clave || datos.cuentas.some((c) => normalizar(c.nombre).includes(clave))) return null;
  return { nombre: banco.slice(0, 30), tipo: BILLETERAS.includes(clave) ? 'billetera' : 'banco' };
}

const esTraslado = (d: Detectado): boolean => d.operacion === 'recibo' || d.operacion === 'envio' || d.operacion === 'pago';

/** La última vez que clasificaste un aviso de esa misma persona, en la misma dirección. */
function anteriorCon(d: Detectado, datos: Datos): Movimiento | null {
  if (!d.contraparte) return null;
  const porId = movimientosPorId(datos.movimientos);
  return (deteccion(datos.detectados).clasificadosPorNombre.get(normalizar(d.contraparte)) ?? [])
    .filter((x) => x.id !== d.id && entra(x) === entra(d))
    .flatMap((x) => porId.get(x.movimientoIds[0] ?? '') ?? [])
    .sort(compararRecientes)[0] ?? null;
}

/**
 * Señales de que el dinero solo cambió de cuenta: la vez anterior con ese nombre fue así,
 * o el banco saluda a alguien que se llama igual ("ANA, recibiste… de ANA PRUEBA").
 */
export function parecePropia(d: Detectado, datos: Datos): 'antes' | 'nombre' | null {
  if (!esTraslado(d) || !d.contraparte || d.respuesta || parejaPropia(d, datos)) return null;
  const anterior = anteriorCon(d, datos);
  if (anterior) return anterior.tipo === 'transferencia' ? 'antes' : null;
  const titular = /(?:^|:)\s*([\p{L}]{3,})[\p{L} ]{0,60}?,?\s(?:recibiste|pagaste|transferiste|enviaste)\b/iu.exec(d.texto)?.[1];
  return titular && normalizar(titular) === normalizar(d.contraparte).split(' ')[0] ? 'nombre' : null;
}

/** De dónde a dónde pasó el dinero. Lo que no se puede saber queda por elegir. */
export function cuentasPropias(d: Detectado, datos: Datos, elegida = ''): Pick<Borrador, 'cuentaId' | 'cuentaDestinoId'> {
  const activas = datos.cuentas.filter((c) => !c.archivada);
  const activa = (id: Id | null | undefined) => activas.find((c) => c.id === id)?.id ?? '';
  const anterior = anteriorCon(d, datos);
  const previa = anterior?.tipo === 'transferencia' ? anterior : null;
  const propia = activa(elegida) || (cuentaPara(d, datos)?.cuenta.id ?? '');
  const sirve = (c: Cuenta) => (d.operacion === 'retiro' ? c.tipo === 'efectivo'
    : c.tipo === 'banco' || c.tipo === 'billetera');
  const posibles = activas.filter((c) => c.id !== propia && sirve(c));
  if (d.operacion === 'pago_tarjeta') return { cuentaId: propia, cuentaDestinoId: tarjetaPagada(d, datos) };
  const recordada = activa(entra(d) ? previa?.cuentaId : previa?.cuentaDestinoId);
  // La llave dice el banco de destino: vale más que lo que elegiste la vez anterior.
  const banco = entra(d) ? '' : normalizar(bancoDeLlave(d.texto));
  if (banco) {
    const destinos = posibles.filter((c) => normalizar(c.nombre).includes(banco));
    return { cuentaId: propia, cuentaDestinoId: destinos.length === 1 ? destinos[0]!.id : null };
  }
  // Sin saber cuál es la propia, la otra tampoco se puede adivinar.
  const otra = (recordada !== propia && recordada) || (propia && posibles.length === 1 ? posibles[0]!.id : '');
  return entra(d) ? { cuentaId: otra, cuentaDestinoId: propia || null } : { cuentaId: propia, cuentaDestinoId: otra || null };
}

/** El medio con el que se suele pagar desde cada tipo de cuenta. */
export const MEDIO_HABITUAL: Record<Cuenta['tipo'], Medio> = {
  efectivo: 'efectivo', banco: 'transferencia', billetera: 'nequi', tarjeta: 'tarjeta',
};

function medioDe(d: Detectado, cuenta?: Cuenta): Medio | null {
  if (d.origen === 'manual') return cuenta ? MEDIO_HABITUAL[cuenta.tipo] : null;
  if (d.origen === 'applepay' || d.operacion === 'compra') return 'tarjeta';
  if (/\bpse\b/.test(plegar(d.texto))) return 'pse';
  if (normalizar(d.banco) === 'nequi') return 'nequi';
  return 'transferencia';
}

/** En una compra el nombre es de un comercio; en una transferencia suele ser de una persona. */
export const nombraComercio = (d: Detectado): boolean => d.operacion === 'compra' || d.operacion === 'pago';

export function borradorDetectado(d: Detectado, datos: Datos): Borrador {
  const probable = cuentaPara(d, datos)?.cuenta;
  const propia = probable?.id ?? '';
  const activas = datos.cuentas.filter((c) => !c.archivada).sort(porOrden);
  const unica = (tipo: Cuenta['tipo']) => {
    const lista = activas.filter((c) => c.tipo === tipo && c.id !== propia);
    return lista.length === 1 ? lista[0]!.id : null;
  };
  const categoria = categoriaRespondida(d, datos);
  const tipo = categoria?.tipo ?? (d.operacion ? TIPO[d.operacion] : 'gasto');
  // El gasto más reciente en ese comercio que todavía admita la devolución. Se puede cambiar.
  const comercio = palabrasComercio(d.contraparte).join(' ');
  const devuelto = tipo === 'devolucion' && comercio ? devueltoPorGasto(datos.movimientos) : null;
  const gasto = devuelto && datos.movimientos
    .filter((m) => m.tipo === 'gasto' && !m.cargo && m.fecha <= d.fecha && m.monto - (devuelto.get(m.id) ?? 0) >= (d.monto ?? 0)
      && palabrasComercio(m.contraparte).join(' ') === comercio)
    .sort(compararRecientes)[0];
  return {
    tipo, monto: d.monto ?? 0, fecha: d.fecha, hora: d.hora, categoriaId: categoria?.id ?? null,
    contraparte: d.contraparte, medio: medioDe(d, probable), cuentaId: propia,
    cuentaDestinoId: d.operacion === 'retiro' ? unica('efectivo') : d.operacion === 'pago_tarjeta' ? tarjetaPagada(d, datos) : null,
    nota: '', cuotas: null, vinculoId: gasto?.id ?? null, motivoDevolucion: d.operacion === 'recibo' ? 'compartido' : 'comercio',
    clasePrestamo: d.operacion === 'recibo' ? 'me_pagaron' : 'preste', comision: 0, gmf: 0, recurrenteId: null,
    etiquetas: tipo === 'gasto' ? etiquetasPara(datos.movimientos, d.contraparte, nombraComercio(d)) : [],
    fijo: !!d.contraparte && datos.recurrentes.some((r) => r.fijo && normalizar(r.contraparte) === normalizar(d.contraparte)),
  };
}

/** Categoría elegida en Atajos, si todavía existe. */
export function categoriaRespondida(d: Detectado, datos: Datos): Categoria | null {
  const tipo = d.operacion ? TIPO[d.operacion] : null;
  // Un retiro o el pago de la tarjeta es una transferencia propia, y una devolución usa la de su gasto.
  if (!d.respuesta || tipo === 'transferencia' || tipo === 'devolucion') return null;
  const clave = normalizar(d.respuesta);
  const iguales = datos.categorias.filter((c) => !c.archivada && normalizar(c.nombre) === clave);
  return iguales.find((c) => c.tipo === tipo) ?? (tipo === null && iguales.length === 1 ? iguales[0]! : null);
}

/** Categoría para confirmar con un toque: la elegida en Atajos o la última usada con ese comercio. */
export function categoriaSugerida(d: Detectado, datos: Datos): Categoria | null {
  const respondida = categoriaRespondida(d, datos);
  if (respondida) return respondida;
  const tipo = d.operacion ? TIPO[d.operacion] : null;
  return tipo === 'gasto' || tipo === 'ingreso' ? sugerirCategoria(datos.movimientos, datos.categorias, tipo, d.contraparte) : null;
}

/** Se puede guardar con un toque: no hay dudas, ni parecidos, y la cuenta ya la elegiste antes. */
export const estaCompleto = (d: Detectado, datos: Datos): boolean =>
  !d.dudas.length && d.monto !== null && !!cuentaPara(d, datos)?.segura && !parecidos(d, datos).length && !parejaPropia(d, datos) && !parecePropia(d, datos);

const resolver = (d: Detectado, parcial: Partial<Detectado>): Cambio => ({
  almacen: 'detectados',
  antes: d,
  // El texto ya no hace falta: solo se conserva lo necesario para no repetirlo.
  despues: { ...d, texto: '', ...parcial },
});

export const descartar = (d: Detectado): Cambio[] => [resolver(d, { estado: 'descartado' })];

/**
 * Marca el detectado como resuelto con los movimientos que se acaban de crear.
 * `pareja` es el aviso del otro banco cuando la transferencia fue entre cuentas propias.
 */
export function clasificar(d: Detectado, resultado: Resultado, pareja: Detectado | null = null): Resultado {
  if (!resultado.ok) return resultado;
  const movimientoIds = resultado.cambios.flatMap((c) =>
    (c.almacen === 'movimientos' && c.despues && !c.despues.cargo ? [c.despues.id] : []));
  return { ...resultado, cambios: [...resultado.cambios, ...[d, ...(pareja ? [pareja] : [])].map((x) => resolver(x, { estado: 'clasificado', movimientoIds }))] };
}

export interface Parte {
  categoriaId: Id | null;
  monto: number;
}

/** Reparte un gasto o ingreso en varias categorías: un movimiento por parte, con el mismo total. */
export function guardarDividido(b: Borrador, partes: Parte[], datos: Datos): Resultado {
  const errores: Errores = {};
  const suma = partes.reduce((t, p) => t + p.monto, 0);
  if (b.tipo !== 'gasto' && b.tipo !== 'ingreso') errores.tipo = 'Solo se dividen gastos e ingresos.';
  if (partes.length < 2) errores.partes = 'Divide en al menos dos partes.';
  else if (partes.some((p) => p.monto <= 0)) errores.partes = 'Cada parte debe ser mayor que cero.';
  else if (suma !== b.monto) errores.partes = `Las partes suman ${formatearPesos(suma)} y el total es ${formatearPesos(b.monto)}.`;
  else if (partes.some((p) => !p.categoriaId)) errores.partes = 'Elige la categoría de cada parte.';
  const cambios: Cambio[] = [];
  let id = '';
  partes.forEach((p, i) => {
    // La comisión y el 4x1000 son de toda la operación: quedan ligados a la primera parte.
    const r = guardarMovimiento({ ...b, ...p, ...(i ? { comision: 0, gmf: 0 } : {}) }, datos);
    if (r.ok) {
      cambios.push(...r.cambios);
      id ||= r.id;
    } else {
      const { monto, categoria, ...resto } = r.errores;
      Object.assign(errores, resto);
      if (!errores.partes && (monto || categoria)) errores.partes = categoria ? 'Elige la categoría de cada parte.' : monto;
    }
  });
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, cambios, id };
}

/* Posibles duplicados */

const MINUTOS_DETECTADOS = 30;
/** Un movimiento escrito a mano guarda la hora del registro, no la de la compra. */
const MINUTOS_MANUAL = 180;
/** El extracto trae el día en que el banco lo registró, sin hora. */
const DIAS_EXTRACTO = 2;

const minutos = (x: { fecha: string; hora: string }): number => Date.parse(`${x.fecha}T${x.hora}:00Z`) / 60_000;

export type Parecido = { tipo: 'detectado'; otro: Detectado } | { tipo: 'movimiento'; otro: Movimiento };

/**
 * Movimientos con el mismo monto y hora cercana que podrían ser el mismo. Solo
 * sirve para preguntar: nada se borra sin tu respuesta.
 */
export function parecidos(d: Detectado, datos: Datos): Parecido[] {
  const lado = entra(d);
  const cuando = minutos(d);
  if (d.monto === null) {
    // El mismo banco puede mandar otro aviso que sí diga cuánto fue.
    return !faltaMonto(d) ? [] : datos.detectados
      .filter((o) => o.monto !== null && (o.estado === 'pendiente' || o.estado === 'clasificado') && normalizar(o.fuente) === normalizar(d.fuente)
        && entra(o) === lado && Math.abs(minutos(o) - cuando) <= MINUTOS_DETECTADOS && !d.distintoDe.includes(o.id) && !o.distintoDe.includes(d.id))
      .map((otro) => ({ tipo: 'detectado', otro }));
  }
  const distintos = (id: Id) => d.distintoDe.includes(id);
  const indice = deteccion(datos.detectados);
  const deDetectados = (indice.porMonto.get(d.monto) ?? []).filter((o) => {
    if (o.id === d.id || distintos(o.id) || o.distintoDe.includes(d.id)) return false;
    if (o.estado !== 'pendiente' && o.estado !== 'clasificado') return false;
    const otroLado = entra(o);
    if (lado !== null && otroLado !== null && lado !== otroLado) return false;
    const diferencia = Math.abs(minutos(o) - cuando);
    // Dos compras iguales seguidas son normales; dos avisos idénticos del mismo SMS, no.
    return o.origen === d.origen
      ? diferencia <= 2 && normalizar(o.contraparte) === normalizar(d.contraparte)
      : diferencia <= MINUTOS_DETECTADOS;
  });
  const libre = (m: Movimiento) => {
    if (m.cargo || m.tipo === 'ajuste' || indice.movimientos.has(m.id) || distintos(m.id)) return false;
    return m.tipo === 'transferencia' || lado === null || efectos(m)[0]![1] > 0 === lado;
  };
  const aMano = (movimientosPorMonto(datos.movimientos).get(d.monto) ?? [])
    .filter((m) => libre(m) && !m.recurrenteId && (esDeExtracto(m) ? Math.abs(diasEntre(m.fecha, d.fecha)) <= DIAS_EXTRACTO : Math.abs(minutos(m) - cuando) <= MINUTOS_MANUAL));
  // Un recurrente se registra con el monto y la fecha previstos; el banco avisa con los reales.
  const persona = normalizar(d.contraparte);
  const previstos = deRecurrentes(datos.movimientos).filter((m) =>
    libre(m) && Math.abs(diasEntre(m.fecha, d.fecha)) <= DIAS_CERCA
    && (m.monto === d.monto || (persona !== '' && normalizar(m.contraparte) === persona)));
  return [
    ...deDetectados.map((otro): Parecido => ({ tipo: 'detectado', otro })),
    ...[...previstos, ...aMano].map((otro): Parecido => ({ tipo: 'movimiento', otro })),
  ];
}

const MINUTOS_PAREJA = 15;
/**
 * Al pasar dinero de un banco propio a otro llegan dos avisos: salió de uno y
 * entró al otro. Por separado contarían como un gasto y un ingreso que no existen.
 */
export function parejaPropia(d: Detectado, datos: Datos): Detectado | null {
  const sale = (x: Detectado) => x.operacion === 'envio' || x.operacion === 'pago';
  if (d.monto === null || !(sale(d) || d.operacion === 'recibo')) return null;
  const lejos = (o: Detectado) => Math.abs(minutos(o) - minutos(d));
  return (deteccion(datos.detectados).porMonto.get(d.monto) ?? [])
    .filter((o) => o.estado === 'pendiente' && (sale(d) ? o.operacion === 'recibo' : sale(o)) && lejos(o) <= MINUTOS_PAREJA
      && !(d.fuente && normalizar(d.fuente) === normalizar(o.fuente)) && !d.distintoDe.includes(o.id) && !o.distintoDe.includes(d.id))
    .sort((a, b) => lejos(a) - lejos(b))[0] ?? null;
}

/** La transferencia que explican los dos avisos. Las cuentas que no se conocen quedan por elegir. */
export function borradorPareja(d: Detectado, otro: Detectado, datos: Datos): Partial<Borrador> {
  const [sale, llega] = d.operacion === 'recibo' ? [otro, d] : [d, otro];
  const cuenta = (x: Detectado) => cuentaPara(x, datos)?.cuenta.id ?? null;
  const cuentaId = cuenta(sale) ?? '';
  const destino = cuenta(llega);
  return { tipo: 'transferencia', categoriaId: null, cuentaId, cuentaDestinoId: destino === cuentaId ? null : destino };
}

export const sonDistintos = (d: Detectado, otro: Id): Cambio[] => [
  { almacen: 'detectados', antes: d, despues: { ...d, distintoDe: [...d.distintoDe, otro] } },
];

/** Deja uno solo. Entre dos pendientes se queda el de Apple Pay, que trae mejor el comercio, o el que diga cuánto fue. */
export function sonElMismo(d: Detectado, p: Parecido, datos: Datos): { cambios: Cambio[]; queda: Id } {
  if (p.tipo === 'movimiento' || p.otro.estado !== 'pendiente') {
    const cambios = [resolver(d, { estado: 'descartado', duplicadoDe: p.otro.id })];
    // El recurrente tenía un monto previsto: se corrige con el que dice el banco.
    if (p.tipo === 'movimiento' && p.otro.recurrenteId && d.monto !== null && d.monto !== p.otro.monto
      && d.monto >= (devueltoPorGasto(datos.movimientos).get(p.otro.id) ?? 0)) {
      cambios.unshift({ almacen: 'movimientos', antes: p.otro, despues: { ...p.otro, monto: d.monto, fecha: d.fecha, hora: d.hora } });
      const { gmf } = cargosDe(datos.movimientos, p.otro.id);
      if (gmf?.monto === calcularGmf(p.otro.monto)) {
        cambios.unshift({ almacen: 'movimientos', antes: gmf, despues: { ...gmf, monto: calcularGmf(d.monto), fecha: d.fecha, hora: d.hora } });
      }
    }
    return { cambios, queda: p.otro.id };
  }
  const [queda, sobra] = d.monto === null || (p.otro.origen === 'applepay' && d.origen !== 'applepay') ? [p.otro, d] : [d, p.otro];
  const completo: Detectado = {
    ...queda,
    contraparte: queda.contraparte || sobra.contraparte,
    respuesta: queda.respuesta ?? sobra.respuesta,
    banco: queda.banco || sobra.banco,
    fuente: queda.fuente || sobra.fuente,
  };
  return {
    queda: queda.id,
    cambios: [
      { almacen: 'detectados', antes: queda, despues: completo },
      resolver(sobra, { estado: 'descartado', duplicadoDe: queda.id }),
    ],
  };
}

/** Lo que se lee de un SMS, listo para guardarse en un detectado. */
export function datosDeSms(texto: string, reglas: ReglaBanco[], recibido: string) {
  const { ignorar, frase: _, ...lectura } = leerSms(texto, reglas, enBogota(new Date(recibido)));
  return { ignorar, lectura };
}

/** Al cambiar las reglas se vuelven a leer los SMS que siguen pendientes. */
export function releerPendientes(datos: Datos, reglas: ReglaBanco[]): Cambio[] {
  return datos.detectados.flatMap((d): Cambio[] => {
    if (d.estado !== 'pendiente' || !esMensaje(d) || !d.texto) return [];
    const { lectura } = datosDeSms(d.texto, reglas, d.recibido);
    // Lo que ya se entendía no se pierde por una regla nueva que no aplica a este mensaje.
    if (lectura.monto === null && d.monto !== null) return [];
    const nuevo: Detectado = { ...d, ...lectura, dudas: d.dudas.includes('linea') ? ['linea', ...lectura.dudas] : lectura.dudas };
    return JSON.stringify(nuevo) === JSON.stringify(d) ? [] : [{ almacen: 'detectados', antes: d, despues: nuevo }];
  });
}

