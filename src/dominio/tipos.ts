/** Todos los montos son pesos colombianos guardados en centavos enteros: $183,60 es 18360. */
export type Centavos = number;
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
  saldoInicial: Centavos;
  color: Color;
  /** No se le cobra el 4x1000 hasta el tope del mes: solo si tú la marcas. */
  exentaGmf: boolean;
  /** Solo en una tarjeta de crédito, si lo escribiste: lo máximo que puedes deber. */
  cupo?: Centavos | null;
  /** Depósito de bajo monto: su tope exento es de 65 UVT, no de 350. */
  bajoMonto?: boolean;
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
  monto: Centavos;
  /**
   * Lo que cuenta en el saldo de la cuenta, si no es el monto. Un extracto trae el pasado: lo que
   * agrega vale 0 aquí, y al corregir centavos se conserva lo que ya contaba.
   */
  enSaldo: Centavos | null;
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
  /** Gasto fijo: suma al total, pero no descuenta del presupuesto. */
  fijo: boolean;
  /** Para filtrar por comercio, viaje o lo que quieras. No cambian los totales. */
  etiquetas: string[];
  /** Recurrente que lo originó, aunque después se haya eliminado. */
  recurrenteId: Id | null;
  creado: string;
  actualizado: string;
}

/** Lo que un pago de Apple Pay o un SMS dice que pasó. */
export const OPERACIONES = ['compra', 'pago', 'envio', 'recibo', 'devolucion', 'retiro', 'pago_tarjeta'] as const;
export type Operacion = (typeof OPERACIONES)[number];

/** manual: lo escribiste en el atajo «Nuevo movimiento», desde el Centro de control. */
export const ORIGENES = ['applepay', 'sms', 'correo', 'manual', 'otro'] as const;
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
  monto: Centavos | null;
  fecha: string;
  hora: string;
  /** Comercio o persona. */
  contraparte: string;
  banco: string;
  /** Tarjeta de Cartera, banco y últimos dígitos o el nombre de la cuenta: sirve para recordarla. */
  fuente: string;
  /** En el pago de una tarjeta de crédito, la que se pagó: recibe el dinero, no lo pone. */
  tarjeta?: string;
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

export const FRECUENCIAS = ['semanal', 'catorcenal', 'quincenal', 'mensual', 'bimestral', 'trimestral', 'semestral', 'anual'] as const;
export type Frecuencia = (typeof FRECUENCIAS)[number];

/** Gasto o ingreso que se repite, como el arriendo o el salario. */
export interface Recurrente {
  id: Id;
  tipo: TipoCategoria;
  monto: Centavos;
  categoriaId: Id;
  contraparte: string;
  medio: Medio | null;
  cuentaId: Id;
  frecuencia: Frecuencia;
  /** Próxima fecha sin resolver. Avanza al registrar u omitir: por eso no se repite. */
  proxima: string;
  /** Día del mes elegido. Si es 31, en los meses cortos cae el último día. */
  dia: number;
  /** Se registra solo al llegar la fecha. Si no, la app pregunta. */
  automatico: boolean;
  /** No descuenta del presupuesto. */
  fijo: boolean;
  pausado: boolean;
  creado: string;
}

export const PERIODOS = ['mensual', 'semanal'] as const;
export type Periodo = (typeof PERIODOS)[number];

/** Uno general y, si se quiere, uno por categoría. */
export interface Presupuesto {
  /** "general" o el ID de la categoría: así no puede haber dos iguales. */
  id: Id;
  categoriaId: Id | null;
  monto: Centavos;
  periodo: Periodo;
  creado: string;
}

/** Extracto importado. Sus saldos solo sirven para comprobar que se leyó completo. */
export interface ExtractoGuardado {
  id: Id;
  cuentaId: Id;
  desde: string;
  hasta: string;
  /** null si el PDF no traía saldos. */
  inicial: Centavos | null;
  final: Centavos | null;
  /** Movimientos que ya aparecieron en él, con la fecha del banco: así ninguno cuenta dos veces. */
  vistos: Record<Id, string>;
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
  /** Día en que empieza el mes del presupuesto, de 1 a 31. */
  diaInicioMes: number;
  /** Puesta en marcha: por dónde va y qué atajos ya se agregaron. No existe si nunca se abrió. */
  guia?: { paso: 'avisos' | 'rapido' | 'final' | 'lista'; atajos: string[] };
  /** Cómo trae los movimientos el botón «Importar movimientos». No existe hasta que se elige la primera vez. */
  importar?: 'archivo' | 'atajo';
}

export interface Datos {
  cuentas: Cuenta[];
  categorias: Categoria[];
  movimientos: Movimiento[];
  detectados: Detectado[];
  reglas: ReglaBanco[];
  recurrentes: Recurrente[];
  presupuestos: Presupuesto[];
  extractos: ExtractoGuardado[];
  ajustes: Ajustes;
}

export type Almacen = 'cuentas' | 'categorias' | 'movimientos' | 'detectados' | 'reglas' | 'recurrentes' | 'presupuestos' | 'extractos' | 'ajustes';

/** Cambio reversible: `antes` es null al crear y `despues` es null al eliminar. */
export type Cambio =
  | { almacen: 'cuentas'; antes: Cuenta | null; despues: Cuenta | null }
  | { almacen: 'categorias'; antes: Categoria | null; despues: Categoria | null }
  | { almacen: 'movimientos'; antes: Movimiento | null; despues: Movimiento | null }
  | { almacen: 'detectados'; antes: Detectado | null; despues: Detectado | null }
  | { almacen: 'reglas'; antes: ReglaBanco | null; despues: ReglaBanco | null }
  | { almacen: 'recurrentes'; antes: Recurrente | null; despues: Recurrente | null }
  | { almacen: 'presupuestos'; antes: Presupuesto | null; despues: Presupuesto | null }
  | { almacen: 'extractos'; antes: ExtractoGuardado | null; despues: ExtractoGuardado | null }
  | { almacen: 'ajustes'; antes: Ajustes | null; despues: Ajustes | null };
