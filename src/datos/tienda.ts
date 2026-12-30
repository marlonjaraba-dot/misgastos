import { useEffect, useState } from 'preact/hooks';
import type { Cambio, Datos } from '../dominio/tipos';
import { releerPendientes } from '../dominio/bandeja';
import { hoy } from '../dominio/fechas';
import { formatearPesos } from '../dominio/montos';
import { invertir } from '../dominio/operaciones';
import { avisoAlCruzar } from '../dominio/presupuesto';
import { registrarVencidos } from '../dominio/recurrentes';
import { abrirBD, escribirCambios, leerTodo, reemplazarTodo } from './bd';
import { avisar } from '../ui/avisos';

let bd: IDBDatabase;
let estado: Datos;
const oyentes = new Set<() => void>();
const canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('misgastos') : null;

function publicar(nuevo: Datos): void {
  estado = nuevo;
  oyentes.forEach((f) => f());
}

export async function iniciar(): Promise<void> {
  bd = await abrirBD();
  // Otra ventana necesita actualizar el esquema: se cede el paso.
  bd.onversionchange = () => { bd.close(); location.reload(); };
  estado = await leerTodo(bd);
  // Una versión nueva puede entender mensajes que antes quedaron con dudas.
  try {
    const mejores = releerPendientes(estado, estado.reglas);
    if (mejores.length) {
      await escribirCambios(bd, mejores);
      estado = conCambios(estado, mejores);
    }
  } catch (error) {
    console.error(error);
  }
  if (canal) canal.onmessage = async () => publicar(await leerTodo(bd));
  await ponerAlDia();
}

/**
 * Registra los recurrentes que ya llegaron a su fecha. Se llama al abrir la app y al
 * volver a ella; como cada uno avanza de fecha al registrarse, repetirlo no duplica nada.
 */
export async function ponerAlDia(): Promise<void> {
  try {
    const cambios = registrarVencidos(estado, hoy());
    if (!cambios.length || !(await aplicar(cambios))) return;
    const nuevos = cambios.flatMap((c) => (c.almacen === 'movimientos' && c.despues ? [c.despues] : []));
    if (nuevos.length === 1) avisar(`Se registró ${nuevos[0]!.contraparte}: ${formatearPesos(nuevos[0]!.monto)}.`);
    else if (nuevos.length) avisar(`Se registraron ${nuevos.length} movimientos recurrentes.`);
  } catch (error) {
    // Nunca debe impedir que la app abra.
    console.error(error);
  }
}

export const datosActuales = (): Datos => estado;

export function useDatos(): Datos {
  const [datos, setDatos] = useState(estado);
  useEffect(() => {
    const f = () => setDatos(estado);
    oyentes.add(f);
    f();
    return () => { oyentes.delete(f); };
  }, []);
  return datos;
}

function conCambios(datos: Datos, cambios: Cambio[]): Datos {
  const nuevo: Datos = { ...datos };
  for (const almacen of ['cuentas', 'categorias', 'movimientos', 'detectados', 'reglas', 'recurrentes', 'presupuestos'] as const) {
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

/** Guarda en el iPhone y solo después actualiza la pantalla. Con `mensaje` ofrece deshacer. */
export async function aplicar(cambios: Cambio[], mensaje?: string): Promise<boolean> {
  if (!cambios.length) return true;
  try {
    await escribirCambios(bd, cambios);
  } catch (error) {
    console.error(error);
    avisar('No se pudo guardar. Revisa si el iPhone tiene espacio libre.', { tono: 'error' });
    return false;
  }
  const previo = estado;
  publicar(conCambios(estado, cambios));
  canal?.postMessage('cambio');
  if (mensaje) avisar([mensaje, avisoAlCruzar(previo, estado, hoy())].filter(Boolean).join(' '), { deshacer: () => aplicar(invertir(cambios)).then((ok) => { if (ok) avisar('Listo, quedó como estaba.'); }) });
  void navigator.storage?.persist?.().catch(() => false);
  return true;
}

export async function restaurar(datos: Datos): Promise<void> {
  const previo = estado;
  await reemplazarTodo(bd, datos);
  publicar(datos);
  canal?.postMessage('cambio');
  avisar('Copia restaurada.', {
    deshacer: async () => {
      await reemplazarTodo(bd, previo);
      publicar(previo);
      canal?.postMessage('cambio');
      avisar('Volvieron los datos anteriores.');
    },
  });
}

export const marcarCopia = (): Promise<boolean> =>
  aplicar([{ almacen: 'ajustes', antes: estado.ajustes, despues: { ...estado.ajustes, ultimaCopia: new Date().toISOString() } }]);
