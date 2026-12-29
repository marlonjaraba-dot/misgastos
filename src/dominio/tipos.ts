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

export interface Ajustes {
  id: 'general';
  instaladoEn: string;
  ultimaCopia: string | null;
  categoriaComisionId: Id;
  categoriaGmfId: Id;
}

export interface Datos {
  cuentas: Cuenta[];
  categorias: Categoria[];
  movimientos: Movimiento[];
  ajustes: Ajustes;
}

export type Almacen = 'cuentas' | 'categorias' | 'movimientos' | 'ajustes';

/** Cambio reversible: `antes` es null al crear y `despues` es null al eliminar. */
export type Cambio =
  | { almacen: 'cuentas'; antes: Cuenta | null; despues: Cuenta | null }
  | { almacen: 'categorias'; antes: Categoria | null; despues: Categoria | null }
  | { almacen: 'movimientos'; antes: Movimiento | null; despues: Movimiento | null }
  | { almacen: 'ajustes'; antes: Ajustes | null; despues: Ajustes | null };
