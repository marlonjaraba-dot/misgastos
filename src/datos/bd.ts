import type { Almacen, Cambio, Datos } from '../dominio/tipos';
import { datosIniciales } from '../dominio/semillas';

export const ALMACENES: Almacen[] = ['cuentas', 'categorias', 'movimientos', 'ajustes'];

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
      for (const nombre of ALMACENES) bd.createObjectStore(nombre, { keyPath: 'id' });
    },
    datos: (crudos) => crudos,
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
  const [cuentas, categorias, movimientos, ajustes] = await Promise.all(
    ALMACENES.map((a) => pedir(tx.objectStore(a).getAll())),
  );
  if (!ajustes!.length) {
    const datos = datosIniciales();
    await reemplazarTodo(bd, datos);
    return datos;
  }
  return { cuentas, categorias, movimientos, ajustes: ajustes![0] } as Datos;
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
