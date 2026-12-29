import type { ClasePrestamo, Medio, MotivoDevolucion, TipoCuenta, TipoMovimiento } from './tipos';

export const NOMBRE_TIPO: Record<TipoMovimiento, string> = {
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  transferencia: 'Transferencia propia',
  devolucion: 'Devolución',
  prestamo: 'Préstamo',
  ajuste: 'Ajuste de saldo',
};

export const NOMBRE_MEDIO: Record<Medio, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
  pse: 'PSE',
  nequi: 'Nequi',
  otro: 'Otro',
};

export const NOMBRE_CUENTA: Record<TipoCuenta, string> = {
  efectivo: 'Efectivo',
  banco: 'Banco',
  billetera: 'Billetera',
  tarjeta: 'Tarjeta de crédito',
};

export const NOMBRE_CLASE_PRESTAMO: Record<ClasePrestamo, string> = {
  preste: 'Presté dinero',
  me_pagaron: 'Me pagaron un préstamo',
  me_prestaron: 'Me prestaron',
  pague: 'Pagué un préstamo',
};

export const NOMBRE_MOTIVO: Record<MotivoDevolucion, string> = {
  comercio: 'Devolución del comercio',
  compartido: 'Me pagaron su parte',
};
