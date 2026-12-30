import { datosIniciales } from '../src/dominio/semillas';
import type { Cambio, Cuenta, Datos, Movimiento, Periodo, Presupuesto, Recurrente } from '../src/dominio/tipos';
import { guardarMovimiento, type Borrador } from '../src/dominio/operaciones';

const MOMENTO = '2026-01-01T12:00:00.000Z';

export function cuenta(id: string, tipo: Cuenta['tipo'], saldoInicial = 0): Cuenta {
  return { id, nombre: id, tipo, saldoInicial, color: 'azul', exentaGmf: false, orden: 1, archivada: false, creado: MOMENTO };
}

/** Efectivo, banco, billetera y tarjeta de crédito, todo ficticio. */
export function datosPrueba(): Datos {
  const datos = datosIniciales(MOMENTO);
  datos.cuentas.push(cuenta('banco', 'banco', 1_000_000_00), cuenta('nequi', 'billetera'), cuenta('visa', 'tarjeta', -200_000_00));
  return datos;
}

export function borrador(cambios: Partial<Borrador> = {}): Borrador {
  return {
    tipo: 'gasto', monto: 50_000_00, fecha: '2026-03-10', hora: '10:00', categoriaId: 'cat-mercado',
    contraparte: 'Tienda Ficticia', medio: 'tarjeta', cuentaId: 'banco', cuentaDestinoId: null, nota: '',
    cuotas: null, vinculoId: null, motivoDevolucion: 'comercio', clasePrestamo: 'preste', comision: 0, gmf: 0, fijo: false, etiquetas: [], recurrenteId: null,
    ...cambios,
  };
}

export const recurrente = (cambios: Partial<Recurrente> = {}): Recurrente => ({
  id: 'r1', tipo: 'gasto', monto: 1_100_000_00, categoriaId: 'cat-vivienda', contraparte: 'Arriendo Ficticio', medio: 'pse', cuentaId: 'banco',
  frecuencia: 'mensual', proxima: '2026-03-05', dia: 5, automatico: true, fijo: true, pausado: false, creado: MOMENTO, ...cambios,
});

export const presupuesto = (monto: number, categoriaId: string | null = null, periodo: Periodo = 'mensual'): Presupuesto => ({
  id: categoriaId ?? 'general', categoriaId, monto, periodo, creado: MOMENTO,
});

export function aplicar(datos: Datos, cambios: Cambio[]): Datos {
  const copia: Datos = { ...datos, cuentas: [...datos.cuentas], categorias: [...datos.categorias], movimientos: [...datos.movimientos] };
  for (const c of cambios) {
    if (c.almacen === 'ajustes') { copia.ajustes = c.despues!; continue; }
    const id = (c.despues ?? c.antes)!.id;
    const lista = copia[c.almacen] as Array<{ id: string }>;
    const resto = lista.filter((x) => x.id !== id);
    (copia as unknown as Record<string, unknown>)[c.almacen] = c.despues ? [...resto, c.despues] : resto;
  }
  return copia;
}

/** Guarda un borrador y falla si no es válido. */
export function registrar(datos: Datos, parcial: Partial<Borrador>, original: Movimiento | null = null) {
  const r = guardarMovimiento(borrador(parcial), datos, original);
  if (!r.ok) throw new Error(JSON.stringify(r.errores));
  const nuevos = aplicar(datos, r.cambios);
  return { datos: nuevos, movimiento: nuevos.movimientos.find((m) => m.id === r.id)!, cambios: r.cambios };
}
