import type { Centavos, Datos } from '../dominio/tipos';
import { compararRecientes, efectos } from '../dominio/calculos';
import { montoAEscrito } from '../dominio/montos';
import { NOMBRE_CLASE_PRESTAMO, NOMBRE_MEDIO, NOMBRE_TIPO } from '../dominio/nombres';

const COLUMNAS = [
  'Fecha', 'Hora', 'Tipo', 'Monto', 'Efecto en la cuenta', 'Categoría', 'Comercio o persona', 'Medio',
  'Cuenta', 'Cuenta de destino', 'Cuotas', 'Gasto fijo', 'Etiquetas', 'Nota', 'Vinculado a', 'ID',
];

/** Un monto lleva coma decimal: es lo que Excel y Numbers en español leen como número. */
const enPesos = (monto: Centavos) => ({ monto });

function celda(valor: string | number | null | { monto: Centavos }): string {
  if (valor === null) return '';
  if (typeof valor === 'object') return `${valor.monto < 0 ? '-' : ''}${montoAEscrito(valor.monto) || '0'}`;
  if (typeof valor === 'number') return String(valor);
  // Evita que Excel ejecute como fórmula un texto que empieza por =, +, - o @.
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[;"\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** CSV con punto y coma y BOM: Excel y Numbers en español lo abren con tildes y columnas correctas. */
export function crearCsv(datos: Datos): string {
  const cuentas = new Map(datos.cuentas.map((c) => [c.id, c.nombre]));
  const categorias = new Map(datos.categorias.map((c) => [c.id, c.nombre]));
  const filas = [...datos.movimientos].sort(compararRecientes).map((m) => [
    m.fecha, m.hora,
    m.clasePrestamo ? NOMBRE_CLASE_PRESTAMO[m.clasePrestamo] : NOMBRE_TIPO[m.tipo],
    enPesos(m.monto), enPesos(efectos(m)[0]![1]),
    m.categoriaId ? (categorias.get(m.categoriaId) ?? '') : '',
    m.contraparte, m.medio ? NOMBRE_MEDIO[m.medio] : '',
    cuentas.get(m.cuentaId) ?? '', m.cuentaDestinoId ? (cuentas.get(m.cuentaDestinoId) ?? '') : '',
    m.cuotas, m.fijo ? 'Sí' : '', m.etiquetas.join(', '), m.nota, m.vinculoId, m.id,
  ]);
  return '\uFEFF' + [COLUMNAS, ...filas].map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';
}
