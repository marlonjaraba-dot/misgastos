import { etiquetasPara } from '../dominio/etiquetas';
import { efectos } from '../dominio/calculos';
import type { Almacen, Cambio, Datos, Movimiento } from '../dominio/tipos';
import { datosIniciales } from '../dominio/semillas';

export const ALMACENES: Almacen[] = ['cuentas', 'categorias', 'movimientos', 'detectados', 'reglas', 'recurrentes', 'presupuestos', 'extractos', 'ajustes'];

export type Crudos = Record<string, Array<Record<string, unknown>>>;

/**
 * Cada versión del esquema es una migración. `esquema` crea almacenes y `datos`
 * transforma lo guardado. `datos` se usa igual al actualizar la app y al
 * restaurar una copia antigua, así que nunca se edita una migración publicada:
 * se agrega otra al final.
 */
export interface Migracion {
  esquema(bd: IDBDatabase, tx: IDBTransaction): void;
  datos(crudos: Crudos): Crudos;
}

export const MIGRACIONES: Migracion[] = [
  {
    esquema(bd) {
      for (const nombre of ['cuentas', 'categorias', 'movimientos', 'ajustes']) bd.createObjectStore(nombre, { keyPath: 'id' });
    },
    datos: (crudos) => crudos,
  },
  // 2: movimientos detectados por Atajos y reglas por banco.
  {
    esquema(bd) {
      for (const nombre of ['detectados', 'reglas']) bd.createObjectStore(nombre, { keyPath: 'id' });
    },
    datos: (crudos) => ({
      ...crudos,
      detectados: [],
      reglas: [],
      ajustes: (crudos.ajustes ?? []).map((a) => ({ ...a, categoriasEnAtajos: null })),
    }),
  },
  // 3: gastos fijos, recurrentes, presupuestos y etiquetas.
  {
    esquema(bd) {
      for (const nombre of ['recurrentes', 'presupuestos']) bd.createObjectStore(nombre, { keyPath: 'id' });
    },
    datos: (crudos) => {
      // Lo que ya habías registrado también queda con la etiqueta de su comercio.
      const compras = new Set((crudos.detectados ?? []).flatMap((d) => (d.operacion === 'compra' || d.operacion === 'pago' ? d.movimientoIds as string[] : [])));
      const etiquetar = (m: Record<string, unknown>) =>
        (m.tipo === 'gasto' && !m.cargo ? etiquetasPara([], String(m.contraparte ?? ''), compras.has(String(m.id))) : []);
      return {
        ...crudos,
        recurrentes: [],
        presupuestos: [],
        movimientos: (crudos.movimientos ?? []).map((m) => ({ ...m, fijo: false, etiquetas: etiquetar(m), recurrenteId: null })),
        ajustes: (crudos.ajustes ?? []).map((a) => ({ ...a, diaInicioMes: 1 })),
      };
    },
  },
  // 4: montos en centavos y cuentas exentas del 4x1000.
  {
    esquema: () => {},
    datos: (crudos) => {
      const enCentavos = (nombre: string, campo: string) =>
        (crudos[nombre] ?? []).map((r) => (Number.isInteger(r[campo]) ? { ...r, [campo]: (r[campo] as number) * 100 } : r));
      return {
        ...crudos,
        cuentas: enCentavos('cuentas', 'saldoInicial').map((c) => ({ ...c, exentaGmf: false })),
        ...Object.fromEntries(['movimientos', 'detectados', 'recurrentes', 'presupuestos'].map((nombre) => [nombre, enCentavos(nombre, 'monto')])),
      };
    },
  },
  // 5: extractos importados.
  {
    esquema(bd) { bd.createObjectStore('extractos', { keyPath: 'id' }); },
    datos: (crudos) => ({ ...crudos, extractos: [] }),
  },
  // 6: lo que viene de un extracto deja de contar en los saldos, y sobran los ajustes que lo compensaban.
  {
    esquema: () => {},
    datos: (crudos) => {
      const deExtracto = (m: Record<string, unknown>) => String(m.id).startsWith('ext-');
      const sumar = (lista: Array<Record<string, unknown>>) => {
        const total = new Map<unknown, number>();
        for (const m of lista) for (const [id, v] of efectos(m as unknown as Movimiento) ?? []) total.set(id, (total.get(id) ?? 0) + v);
        return total;
      };
      const antes = crudos.movimientos ?? [];
      const movimientos = antes.filter((m) => !/^ext-(puente|efectivo)-/.test(String(m.id))).map((m) => ({ ...m, enSaldo: deExtracto(m) ? 0 : null }));
      // El saldo de cada cuenta queda igual que antes.
      const fuera = sumar(antes.filter(deExtracto));
      return {
        ...crudos,
        movimientos,
        cuentas: (crudos.cuentas ?? []).map((c) => (fuera.get(c.id) ? { ...c, saldoInicial: (c.saldoInicial as number) + fuera.get(c.id)! } : c)),
      };
    },
  },
];

export const VERSION_ESQUEMA = MIGRACIONES.length;

const pedir = <T>(s: IDBRequest<T>): Promise<T> =>
  new Promise((ok, mal) => {
    s.onsuccess = () => ok(s.result);
    s.onerror = () => mal(s.error);
  });

const terminar = (tx: IDBTransaction): Promise<void> =>
  new Promise((ok, mal) => {
    tx.oncomplete = () => ok();
    tx.onabort = tx.onerror = () => mal(tx.error ?? new Error('No se pudo guardar.'));
  });

export function abrirBD(nombre = 'misgastos', migraciones: Migracion[] = MIGRACIONES): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const s = indexedDB.open(nombre, migraciones.length);
    s.onupgradeneeded = (ev) => {
      const tx = s.transaction!;
      migrar(s.result, tx, migraciones, ev.oldVersion).catch(() => {
        // Si algo falla se cancela todo y los datos quedan como estaban.
        try { tx.abort(); } catch { /* ya estaba cancelada */ }
      });
    };
    s.onsuccess = () => ok(s.result);
    s.onerror = () => mal(s.error);
    s.onblocked = () => mal(new Error('Cierra las otras ventanas de MisGastos y vuelve a abrir.'));
  });
}

async function migrar(bd: IDBDatabase, tx: IDBTransaction, migraciones: Migracion[], desde: number): Promise<void> {
  const pendientes = migraciones.slice(desde);
  for (const m of pendientes) m.esquema(bd, tx);
  if (desde === 0) return;
  let crudos: Crudos = {};
  for (const nombre of bd.objectStoreNames) crudos[nombre] = await pedir(tx.objectStore(nombre).getAll());
  crudos = pendientes.reduce((c, m) => m.datos(c), crudos);
  for (const nombre of bd.objectStoreNames) {
    const almacen = tx.objectStore(nombre);
    almacen.clear();
    for (const registro of crudos[nombre] ?? []) almacen.put(registro);
  }
}

export async function leerTodo(bd: IDBDatabase): Promise<Datos> {
  const tx = bd.transaction(ALMACENES, 'readonly');
  const listas = await Promise.all(ALMACENES.map(async (a) => [a, await pedir(tx.objectStore(a).getAll())] as const));
  const { ajustes, ...resto } = Object.fromEntries(listas) as unknown as Omit<Datos, 'ajustes'> & { ajustes: Datos['ajustes'][] };
  if (!ajustes.length) {
    const datos = datosIniciales();
    await reemplazarTodo(bd, datos);
    return datos;
  }
  return { ...resto, ajustes: ajustes[0]! };
}

/** Guarda todos los cambios o ninguno. */
export async function escribirCambios(bd: IDBDatabase, cambios: Cambio[]): Promise<void> {
  const tx = bd.transaction([...new Set(cambios.map((c) => c.almacen))], 'readwrite');
  const fin = terminar(tx);
  for (const c of cambios) {
    const almacen = tx.objectStore(c.almacen);
    if (c.despues) almacen.put(c.despues);
    else if (c.antes) almacen.delete(c.antes.id);
  }
  await fin;
}

export async function reemplazarTodo(bd: IDBDatabase, datos: Datos): Promise<void> {
  const tx = bd.transaction(ALMACENES, 'readwrite');
  const fin = terminar(tx);
  for (const nombre of ALMACENES) {
    const almacen = tx.objectStore(nombre);
    almacen.clear();
    const registros = nombre === 'ajustes' ? [datos.ajustes] : datos[nombre];
    for (const r of registros) almacen.put(r);
  }
  await fin;
}
