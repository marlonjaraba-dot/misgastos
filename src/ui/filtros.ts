import { compararRecientes, normalizar } from '../dominio/calculos';
import { montoAEscrito } from '../dominio/montos';
import { etiquetasDe, tieneEtiqueta } from '../dominio/etiquetas';
import type { Datos, Medio, Movimiento, TipoMovimiento } from '../dominio/tipos';
import { describir } from './fila';

export interface Filtros {
  texto: string;
  tipo: TipoMovimiento | '';
  categoriaId: string;
  cuentaId: string;
  medio: Medio | '';
  desde: string;
  hasta: string;
  /** Nombre exacto: lo usan las estadísticas, porque buscar el texto traería otros parecidos. */
  comercio: string;
  etiqueta: string;
  /** En centavos. Vacío si no hay límite. */
  minimo: string;
  maximo: string;
}

/** Valores especiales del filtro de cuenta. */
export const SIN_TARJETAS = '*cuentas';
export const SOLO_TARJETAS = '*tarjetas';

export const SIN_FILTROS: Filtros = { comercio: '', etiqueta: '', minimo: '', maximo: '', texto: '', tipo: '', categoriaId: '', cuentaId: '', medio: '', desde: '', hasta: '' };

export function filtrar(datos: Datos, f: Filtros): Movimiento[] {
  const texto = normalizar(f.texto);
  const cifras = f.texto.replace(/[$.\s]/g, '');
  const cuentas = new Map(datos.cuentas.map((c) => [c.id, c.nombre]));
  const esTarjeta = new Set(datos.cuentas.filter((c) => c.tipo === 'tarjeta').map((c) => c.id));
  const enCuenta = (m: Movimiento) => (f.cuentaId === SIN_TARJETAS ? !esTarjeta.has(m.cuentaId)
    : f.cuentaId === SOLO_TARJETAS ? esTarjeta.has(m.cuentaId) || esTarjeta.has(m.cuentaDestinoId ?? '')
      : m.cuentaId === f.cuentaId || m.cuentaDestinoId === f.cuentaId);
  return datos.movimientos.filter((m) => {
    if (f.tipo && m.tipo !== f.tipo) return false;
    if (f.categoriaId && m.categoriaId !== f.categoriaId) return false;
    if (f.cuentaId && !enCuenta(m)) return false;
    if (f.medio && m.medio !== f.medio) return false;
    if (f.comercio && normalizar(m.contraparte) !== normalizar(f.comercio)) return false;
    if (f.etiqueta && !tieneEtiqueta(etiquetasDe(m, datos.movimientos), f.etiqueta)) return false;
    if (f.minimo && Math.abs(m.monto) < Number(f.minimo)) return false;
    if (f.maximo && Math.abs(m.monto) > Number(f.maximo)) return false;
    if (f.desde && m.fecha < f.desde) return false;
    if (f.hasta && m.fecha > f.hasta) return false;
    if (!texto) return true;
    if (/^\d+(?:,\d{0,2})?$/.test(cifras) && montoAEscrito(m.monto).includes(cifras)) return true;
    const d = describir(m, datos);
    return normalizar([d.titulo, d.categoria, m.nota, ...m.etiquetas, cuentas.get(m.cuentaId), cuentas.get(m.cuentaDestinoId ?? '')].join(' ')).includes(texto);
  }).sort(compararRecientes);
}
