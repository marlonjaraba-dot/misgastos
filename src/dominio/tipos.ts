/** Todos los montos son pesos colombianos enteros. */
export type Pesos = number;
export type Id = string;

export const TIPOS_MOVIMIENTO = ['gasto', 'ingreso', 'transferencia', 'devolucion', 'prestamo', 'ajuste'] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export const MEDIOS = ['efectivo', 'transferencia', 'tarjeta', 'pse', 'nequi', 'otro'] as const;
export type Medio = (typeof MEDIOS)[number];

export const TIPOS_CUENTA = ['efectivo', 'banco', 'billetera', 'tarjeta'] as const;
export type TipoCuenta = (typeof TIPOS_CUENTA)[number];

export const CLASES_PRESTAMO = ['preste', 'me_pagaron', 'me_prestaron', 'pague'] as const;
export type ClasePrestamo = (typeof CLASES_PRESTAMO)[number];

/** comercio: el comercio devolvió el dinero. compartido: alguien pagó su parte del gasto. */
export const MOTIVOS_DEVOLUCION = ['comercio', 'compartido'] as const;
export type MotivoDevolucion = (typeof MOTIVOS_DEVOLUCION)[number];

export type TipoCategoria = 'gasto' | 'ingreso';

export const COLORES = [
  'azul', 'cielo', 'verde', 'oliva', 'mostaza', 'naranja',
  'rojo', 'rosa', 'violeta', 'cafe', 'petroleo', 'gris',
] as const;
export type Color = (typeof COLORES)[number];

export interface Cuenta {
  id: Id;
  nombre: string;
  tipo: TipoCuenta;
  /** Con signo: en una tarjeta de crédito la deuda es negativa. */
  saldoInicial: Pesos;
  color: Color;
  orden: number;
  archivada: boolean;
  creado: string;
}

export interface Categoria {
  id: Id;
  tipo: TipoCategoria;
  nombre: string;
  icono: string;
  color: Color;
  orden: number;
  archivada: boolean;
  creado: string;
}

export interface Movimiento {
  id: Id;
  tipo: TipoMovimiento;
  /** Entero positivo. Solo el ajuste de saldo puede ser negativo. */
  monto: Pesos;
  /** Fecha en Bogotá, AAAA-MM-DD. */
  fecha: string;
  /** Hora en Bogotá, HH:MM. */
  hora: string;
  categoriaId: Id | null;
  /** Comercio o persona. */
  contraparte: string;
  medio: Medio | null;
  cuentaId: Id;
  /** Solo en transferencias entre cuentas propias. */
  cuentaDestinoId: Id | null;
  nota: string;
  /** Dato informativo: la compra cuenta completa en su fecha. */
  cuotas: number | null;
  /** Gasto original de una devolución, o movimiento que originó un cargo. */
  vinculoId: Id | null;
  /** Marca los gastos creados como comisión o 4x1000 de otro movimiento. */
  cargo: 'comision' | 'gmf' | null;
  motivoDevolucion: MotivoDevolucion | null;
  clasePrestamo: ClasePrestamo | null;
  creado: string;
  actualizado: string;
}

/** Lo que un pago de Apple Pay o un SMS dice que pasó. */
export const OPERACIONES = ['compra', 'pago', 'envio', 'recibo', 'devolucion', 'retiro', 'pago_tarjeta'] as const;
export type Operacion = (typeof OPERACIONES)[number];

export const ORIGENES = ['applepay', 'sms', 'otro'] as const;
export type Origen = (typeof ORIGENES)[number];

export const ESTADOS_DETECTADO = ['pendiente', 'clasificado', 'descartado', 'ignorado'] as const;
export type EstadoDetectado = (typeof ESTADOS_DETECTADO)[number];

/** Por qué conviene revisar un movimiento detectado antes de guardarlo. */
export const DUDAS = ['sospechoso', 'linea', 'interpretacion', 'monto', 'moneda', 'fecha'] as const;
export type Duda = (typeof DUDAS)[number];

/**
 * Movimiento leído del archivo de Atajos. Al resolverlo se conserva sin el texto:
 * su ID es lo que evita importarlo dos veces.
 */
export interface Detectado {
  /** El que puso Atajos, o uno calculado con el contenido si la línea no lo traía. */
  id: Id;
  origen: Origen;
  estado: EstadoDetectado;
  operacion: Operacion | null;
  monto: Pesos | null;
  fecha: string;
  hora: string;
  /** Comercio o persona. */
  contraparte: string;
  banco: string;
  /** Tarjeta de Cartera, o banco y últimos dígitos: sirve para recordar la cuenta. */
  fuente: string;
  /** SMS sin números de cuenta ni enlaces, o la línea original si no se entendió. */
  texto: string;
  dudas: Duda[];
  /** Categoría elegida en Atajos. */
  respuesta: string | null;
  /** Movimientos parecidos que ya confirmaste como distintos. */
  distintoDe: Id[];
  duplicadoDe: Id | null;
  movimientoIds: Id[];
  recibido: string;
}

/** Frase con huecos: "Compraste {monto} en {comercio}". */
export interface Frase {
  operacion: Operacion;
  plantilla: string;
}

export interface ReglaBanco {
  id: Id;
  nombre: string;
  /** Palabras que aparecen en los SMS de ese banco. */
  palabras: string[];
  cuentaId: Id | null;
  frases: Frase[];
  creado: string;
}

export interface Ajustes {
  id: 'general';
  instaladoEn: string;
  ultimaCopia: string | null;
  categoriaComisionId: Id;
  categoriaGmfId: Id;
  /** Última lista de categorías entregada a Atajos, para avisar cuando cambie. */
  categoriasEnAtajos: string | null;
}

export interface Datos {
  cuentas: Cuenta[];
  categorias: Categoria[];
  movimientos: Movimiento[];
  detectados: Detectado[];
  reglas: ReglaBanco[];
  ajustes: Ajustes;
}

export type Almacen = 'cuentas' | 'categorias' | 'movimientos' | 'detectados' | 'reglas' | 'ajustes';

/** Cambio reversible: `antes` es null al crear y `despues` es null al eliminar. */
export type Cambio =
  | { almacen: 'cuentas'; antes: Cuenta | null; despues: Cuenta | null }
  | { almacen: 'categorias'; antes: Categoria | null; despues: Categoria | null }
  | { almacen: 'movimientos'; antes: Movimiento | null; despues: Movimiento | null }
  | { almacen: 'detectados'; antes: Detectado | null; despues: Detectado | null }
  | { almacen: 'reglas'; antes: ReglaBanco | null; despues: ReglaBanco | null }
  | { almacen: 'ajustes'; antes: Ajustes | null; despues: Ajustes | null };
