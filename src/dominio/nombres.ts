import type { ClasePrestamo, Cuenta, Duda, Frecuencia, Medio, MotivoDevolucion, Operacion, TipoCuenta, TipoMovimiento } from './tipos';

export const NOMBRE_TIPO: Record<TipoMovimiento, string> = {
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  transferencia: 'Transferencia propia',
  devolucion: 'Devolución',
  prestamo: 'Préstamo',
  ajuste: 'Ajuste de saldo',
};

export function describirTransferencia(origen?: Cuenta, destino?: Cuenta): string {
  if (destino?.tipo === 'tarjeta') return origen?.tipo === 'tarjeta' ? 'Entre tarjetas' : 'Pago de tarjeta';
  if (destino?.tipo === 'efectivo' && origen?.tipo !== 'efectivo') return 'Retiro de efectivo';
  return 'Transferencia propia';
}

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

export const NOMBRE_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: 'Cada semana',
  catorcenal: 'Cada 2 semanas',
  quincenal: 'Cada quincena',
  mensual: 'Cada mes',
  bimestral: 'Cada 2 meses',
  trimestral: 'Cada 3 meses',
  semestral: 'Cada 6 meses',
  anual: 'Cada año',
};

export const NOMBRE_OPERACION: Record<Operacion, string> = {
  compra: 'Compra',
  pago: 'Pago',
  envio: 'Transferencia enviada',
  recibo: 'Dinero recibido',
  devolucion: 'Devolución de una compra',
  retiro: 'Retiro de efectivo',
  pago_tarjeta: 'Pago de tarjeta de crédito',
};

export const NOMBRE_DUDA: Record<Duda, string> = {
  sospechoso: 'Trae un enlace o te pide confirmar algo. Puede ser una estafa: revisa en la app de tu banco.',
  linea: 'La línea del archivo está incompleta o dañada.',
  interpretacion: 'Ninguna frase conocida coincide del todo. Compara con el mensaje.',
  monto: 'El monto no es claro.',
  moneda: 'Parece estar en otra moneda. Escribe el valor en pesos.',
  fecha: 'La fecha no es clara.',
};
