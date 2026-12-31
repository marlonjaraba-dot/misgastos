import type {
  Ajustes, Cambio, Categoria, ClasePrestamo, Cuenta, Datos, Id, Medio, MotivoDevolucion,
  Movimiento, Centavos, Recurrente, TipoMovimiento,
} from './tipos';
import { devueltoPorGasto, normalizar } from './calculos';
import { limpiarEtiquetas } from './etiquetas';
import { esFechaValida, hoy, sumarDias } from './fechas';
import { esMontoValido, formatearPesos } from './montos';

export const nuevoId = (): Id => crypto.randomUUID();
const ahora = () => new Date().toISOString();

/** Lo que se edita en pantalla. Se convierte en cambios con `guardarMovimiento`. */
export interface Borrador {
  tipo: TipoMovimiento;
  monto: Centavos;
  fecha: string;
  hora: string;
  categoriaId: Id | null;
  contraparte: string;
  medio: Medio | null;
  cuentaId: Id;
  cuentaDestinoId: Id | null;
  nota: string;
  cuotas: number | null;
  vinculoId: Id | null;
  motivoDevolucion: MotivoDevolucion;
  clasePrestamo: ClasePrestamo;
  comision: Centavos;
  gmf: Centavos;
  fijo: boolean;
  etiquetas: string[];
  recurrenteId: Id | null;
}

export type CampoError =
  | 'monto' | 'fecha' | 'categoria' | 'contraparte' | 'cuenta' | 'destino' | 'cuotas' | 'vinculo' | 'cargos' | 'tipo' | 'partes';
export type Errores = Partial<Record<CampoError, string>>;
export type Resultado = { ok: true; cambios: Cambio[]; id: Id } | { ok: false; errores: Errores };

/** Las comisiones y el 4x1000 no aplican a devoluciones ni ajustes. */
export const admiteCargos = (tipo: TipoMovimiento): boolean => tipo !== 'devolucion' && tipo !== 'ajuste';

export function cargosDe(movimientos: Movimiento[], id: Id) {
  const propios = movimientos.filter((m) => m.vinculoId === id && m.cargo);
  return {
    comision: propios.find((m) => m.cargo === 'comision') ?? null,
    gmf: propios.find((m) => m.cargo === 'gmf') ?? null,
  };
}

export function guardarMovimiento(b: Borrador, datos: Datos, original: Movimiento | null = null, idNuevo: Id = nuevoId()): Resultado {
  const errores = validarBorrador(b, datos, original);
  if (Object.keys(errores).length) return { ok: false, errores };

  const momento = ahora();
  const conCategoria = b.tipo === 'gasto' || b.tipo === 'ingreso';
  const cuenta = datos.cuentas.find((c) => c.id === b.cuentaId)!;
  const movimiento: Movimiento = {
    id: original?.id ?? idNuevo,
    tipo: b.tipo,
    monto: b.monto,
    // Lo que vino de un extracto sigue sin mover el saldo aunque lo edites.
    enSaldo: original && (original.enSaldo === 0 || original.monto === b.monto) ? original.enSaldo : null,
    fecha: b.fecha,
    hora: b.hora,
    categoriaId: conCategoria ? b.categoriaId : null,
    contraparte: b.tipo === 'transferencia' || b.tipo === 'ajuste' ? '' : b.contraparte.trim().replace(/\s+/g, ' '),
    medio: conCategoria ? b.medio : null,
    cuentaId: b.cuentaId,
    cuentaDestinoId: b.tipo === 'transferencia' ? b.cuentaDestinoId : null,
    nota: b.nota.trim(),
    cuotas: b.tipo === 'gasto' && cuenta.tipo === 'tarjeta' ? b.cuotas : null,
    vinculoId: b.tipo === 'devolucion' ? b.vinculoId : null,
    cargo: null,
    motivoDevolucion: b.tipo === 'devolucion' ? b.motivoDevolucion : null,
    clasePrestamo: b.tipo === 'prestamo' ? b.clasePrestamo : null,
    fijo: b.tipo === 'gasto' && b.fijo,
    etiquetas: conCategoria ? limpiarEtiquetas(b.etiquetas) : [],
    recurrenteId: conCategoria ? b.recurrenteId : null,
    creado: original?.creado ?? momento,
    actualizado: momento,
  };

  const cambios: Cambio[] = [{ almacen: 'movimientos', antes: original, despues: movimiento }];
  const previos = original ? cargosDe(datos.movimientos, original.id) : { comision: null, gmf: null };
  for (const cargo of ['comision', 'gmf'] as const) {
    const monto = admiteCargos(b.tipo) ? b[cargo] : 0;
    const previo = previos[cargo];
    if (monto > 0) {
      cambios.push({
        almacen: 'movimientos',
        antes: previo,
        despues: {
          ...movimiento,
          // El ID sale del movimiento: dos ventanas que registran lo mismo no crean dos cargos.
          id: previo?.id ?? `${movimiento.id}-${cargo}`,
          tipo: 'gasto',
          monto,
          enSaldo: movimiento.enSaldo === 0 ? 0 : previo?.monto === monto ? previo.enSaldo : null,
          categoriaId:
            previo?.categoriaId ??
            (cargo === 'gmf' ? datos.ajustes.categoriaGmfId : datos.ajustes.categoriaComisionId),
          contraparte: cargo === 'gmf' ? '4x1000' : 'Comisión',
          medio: null,
          cuentaDestinoId: null,
          nota: '',
          cuotas: null,
          vinculoId: movimiento.id,
          cargo,
          motivoDevolucion: null,
          clasePrestamo: null,
          etiquetas: [],
          recurrenteId: null,
          creado: previo?.creado ?? momento,
        },
      });
    } else if (previo) {
      cambios.push(...eliminarMovimiento(previo, datos.movimientos));
    }
  }
  return { ok: true, cambios, id: movimiento.id };
}

export function validarBorrador(b: Borrador, datos: Datos, original: Movimiento | null = null): Errores {
  const e: Errores = {};
  if (!esMontoValido(b.monto) || b.monto === 0 || (b.monto < 0 && b.tipo !== 'ajuste')) {
    e.monto = 'Escribe un monto mayor que cero.';
  }
  if (!esFechaValida(b.fecha)) e.fecha = 'Elige una fecha.';
  else if (b.fecha > hoy()) e.fecha = 'La fecha no puede ser futura.';
  if (!datos.cuentas.some((c) => c.id === b.cuentaId)) e.cuenta = 'Elige una cuenta.';

  if (b.tipo === 'gasto' || b.tipo === 'ingreso') {
    const categoria = datos.categorias.find((c) => c.id === b.categoriaId);
    if (!categoria || categoria.tipo !== b.tipo) e.categoria = 'Elige una categoría.';
  }
  if (b.tipo === 'transferencia') {
    if (!datos.cuentas.some((c) => c.id === b.cuentaDestinoId)) e.destino = 'Elige la cuenta de destino.';
    else if (b.cuentaDestinoId === b.cuentaId) e.destino = 'Elige dos cuentas distintas.';
  }
  if (b.tipo === 'prestamo' && !b.contraparte.trim()) e.contraparte = 'Escribe con quién es el préstamo.';
  if (b.cuotas !== null && !(Number.isInteger(b.cuotas) && b.cuotas >= 1 && b.cuotas <= 99)) {
    e.cuotas = 'Las cuotas van de 1 a 99.';
  }

  const devuelto = devueltoPorGasto(datos.movimientos);
  if (b.tipo === 'devolucion') {
    const gasto = datos.movimientos.find((m) => m.id === b.vinculoId && m.tipo === 'gasto');
    if (!gasto) {
      e.vinculo = 'Elige el gasto original.';
    } else {
      const propia = original?.tipo === 'devolucion' && original.vinculoId === gasto.id ? original.monto : 0;
      const disponible = gasto.monto - (devuelto.get(gasto.id) ?? 0) + propia;
      if (b.monto > disponible) e.monto = `De ese gasto quedan ${formatearPesos(disponible)} por devolver.`;
      if (!e.fecha && b.fecha < gasto.fecha) e.fecha = 'No puede ser anterior al gasto original.';
    }
  }

  if (original?.tipo === 'gasto') {
    const yaDevuelto = devuelto.get(original.id) ?? 0;
    if (yaDevuelto > 0 && b.tipo !== 'gasto') {
      e.tipo = 'Este gasto tiene devoluciones. Elimínalas antes de cambiar el tipo.';
    } else if (yaDevuelto > b.monto) {
      e.monto = `Ya te devolvieron ${formatearPesos(yaDevuelto)}; el monto no puede ser menor.`;
    }
  }

  if (admiteCargos(b.tipo)) {
    const previos = original ? cargosDe(datos.movimientos, original.id) : { comision: null, gmf: null };
    for (const cargo of ['comision', 'gmf'] as const) {
      if (!esMontoValido(b[cargo]) || b[cargo] < 0) e.cargos = 'Revisa la comisión y el 4x1000.';
      const previo = previos[cargo];
      const yaDevuelto = previo ? (devuelto.get(previo.id) ?? 0) : 0;
      if (b[cargo] > 0 && yaDevuelto > b[cargo]) {
        e.cargos = `De ese cargo ya te devolvieron ${formatearPesos(yaDevuelto)}.`;
      }
    }
  }
  return e;
}

/** Incluye los cargos y las devoluciones que dependen del movimiento. */
export function dependientes(id: Id, movimientos: Movimiento[]): Movimiento[] {
  const directos = movimientos.filter((m) => m.vinculoId === id);
  return directos.flatMap((m) => [m, ...dependientes(m.id, movimientos)]);
}

export function eliminarMovimiento(m: Movimiento, movimientos: Movimiento[]): Cambio[] {
  return [m, ...dependientes(m.id, movimientos)].map((x) => ({
    almacen: 'movimientos' as const,
    antes: x,
    despues: null,
  }));
}

/** Cómo quedarían los datos. No guarda nada. */
export function conCambios(datos: Datos, cambios: Cambio[]): Datos {
  const nuevo: Datos = { ...datos };
  for (const almacen of ['cuentas', 'categorias', 'movimientos', 'detectados', 'reglas', 'recurrentes', 'presupuestos', 'extractos'] as const) {
    const propios = cambios.filter((c) => c.almacen === almacen);
    if (!propios.length) continue;
    const mapa = new Map<string, unknown>(datos[almacen].map((x) => [x.id, x]));
    for (const c of propios) {
      if (c.despues) mapa.set(c.despues.id, c.despues);
      else if (c.antes) mapa.delete(c.antes.id);
    }
    Object.assign(nuevo, { [almacen]: [...mapa.values()] });
  }
  for (const c of cambios) if (c.almacen === 'ajustes' && c.despues) nuevo.ajustes = c.despues;
  return nuevo;
}

export const invertir = (cambios: Cambio[]): Cambio[] =>
  cambios.map((c) => ({ ...c, antes: c.despues, despues: c.antes }) as Cambio).reverse();

/** Lleva la cuenta al saldo real sin crear un gasto ni un ingreso. */
export function ajustarSaldo(cuenta: Cuenta, actual: Centavos, real: Centavos, cuando: { fecha: string; hora: string }): Cambio | null {
  if (real === actual) return null;
  const momento = ahora();
  return {
    almacen: 'movimientos',
    antes: null,
    despues: {
      id: nuevoId(), tipo: 'ajuste', monto: real - actual, enSaldo: null, ...cuando,
      categoriaId: null, contraparte: '', medio: null, cuentaId: cuenta.id, cuentaDestinoId: null,
      nota: '', cuotas: null, vinculoId: null, cargo: null, motivoDevolucion: null, clasePrestamo: null,
      fijo: false, etiquetas: [], recurrenteId: null, creado: momento, actualizado: momento,
    },
  };
}

export const usaCuenta = (id: Id, datos: Datos): boolean =>
  datos.movimientos.some((m) => m.cuentaId === id || m.cuentaDestinoId === id) || datos.recurrentes.some((r) => r.cuentaId === id);

export interface UsoCategoria {
  movimientos: Movimiento[];
  recurrentes: Recurrente[];
  /** La app la usa para guardar comisiones o el 4x1000. */
  reservada: boolean;
}

export function usoCategoria(id: Id, datos: Datos): UsoCategoria {
  return {
    movimientos: datos.movimientos.filter((m) => m.categoriaId === id),
    recurrentes: datos.recurrentes.filter((r) => r.categoriaId === id),
    reservada: datos.ajustes.categoriaComisionId === id || datos.ajustes.categoriaGmfId === id,
  };
}

/** Elimina la categoría con su presupuesto, y pasa todo lo que la usaba a `destino`. */
export function eliminarCategoria(categoria: Categoria, destino: Categoria | null, datos: Datos): Cambio[] {
  const uso = usoCategoria(categoria.id, datos);
  if (uso.movimientos.length || uso.recurrentes.length || uso.reservada) {
    if (!destino || destino.id === categoria.id || destino.tipo !== categoria.tipo) {
      throw new Error('Hace falta otra categoría del mismo tipo para mover los movimientos.');
    }
  }
  const momento = ahora();
  const cambios: Cambio[] = uso.movimientos.map((m) => ({
    almacen: 'movimientos',
    antes: m,
    despues: { ...m, categoriaId: destino!.id, actualizado: momento },
  }));
  cambios.push(...uso.recurrentes.map((r): Cambio => ({ almacen: 'recurrentes', antes: r, despues: { ...r, categoriaId: destino!.id } })));
  const presupuesto = datos.presupuestos.find((p) => p.categoriaId === categoria.id);
  if (presupuesto) cambios.push({ almacen: 'presupuestos', antes: presupuesto, despues: null });
  if (uso.reservada) {
    const a = datos.ajustes;
    const despues: Ajustes = {
      ...a,
      categoriaComisionId: a.categoriaComisionId === categoria.id ? destino!.id : a.categoriaComisionId,
      categoriaGmfId: a.categoriaGmfId === categoria.id ? destino!.id : a.categoriaGmfId,
    };
    cambios.push({ almacen: 'ajustes', antes: a, despues });
  }
  cambios.push({ almacen: 'categorias', antes: categoria, despues: null });
  return cambios;
}

type Ordenable = Cuenta | Categoria;
export const porOrden = (a: Ordenable, b: Ordenable): number =>
  a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es');

const alfabeto = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
/** Categorías de la A a la Z. Las que empiezan por número, como «4x1000», van al final, igual que en Contactos. */
export const porNombre = (a: { nombre: string }, b: { nombre: string }): number =>
  Number(/^\d/.test(a.nombre)) - Number(/^\d/.test(b.nombre)) || alfabeto.compare(a.nombre, b.nombre);

/** Las que más has usado en los últimos 90 días, de la A a la Z. Lo que la app anota sola no cuenta. */
export function masUsadas(categorias: Categoria[], datos: Datos, hoy: string, cuantas: number): Categoria[] {
  const desde = sumarDias(hoy, -90);
  const { categoriaGmfId, categoriaComisionId } = datos.ajustes;
  const usos = new Map<Id, number>();
  for (const m of datos.movimientos) {
    if (m.fecha >= desde && m.categoriaId && m.categoriaId !== categoriaGmfId && m.categoriaId !== categoriaComisionId) usos.set(m.categoriaId, (usos.get(m.categoriaId) ?? 0) + 1);
  }
  return [...categorias].sort((a, b) => (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0) || porOrden(a, b)).slice(0, cuantas).sort(porNombre);
}

/** Sube o baja un elemento dentro de su lista. Devuelve los que cambiaron de orden. */
export function mover<T extends Ordenable>(lista: T[], id: Id, paso: -1 | 1): Array<{ antes: T; despues: T }> {
  const orden = [...lista].sort(porOrden);
  const i = orden.findIndex((x) => x.id === id);
  const j = i + paso;
  if (i < 0 || j < 0 || j >= orden.length) return [];
  [orden[i], orden[j]] = [orden[j]!, orden[i]!];
  return orden.flatMap((x, k) => (x.orden === k ? [] : [{ antes: x, despues: { ...x, orden: k } }]));
}

export function nombreRepetido(lista: Array<{ id: Id; nombre: string }>, nombre: string, exceptoId?: Id): boolean {
  const clave = normalizar(nombre);
  return lista.some((x) => x.id !== exceptoId && normalizar(x.nombre) === clave);
}
