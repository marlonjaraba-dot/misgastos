import type { Datos, Id, Movimiento, Origen } from '../dominio/tipos';
import { devueltoPorGasto, esDeExtracto, plegarCargos } from '../dominio/calculos';
import { pendientes } from '../dominio/bandeja';
import { diasEntre, fechaLarga, nombreMes, SIN_HORA, type Rango } from '../dominio/fechas';
import { NOMBRE_CUENTA, NOMBRE_MEDIO, NOMBRE_TIPO } from '../dominio/nombres';
import { cargosDe } from '../dominio/operaciones';
import { columna, crearXlsx, type Celda, type Estilo, type HojaExcel } from './xlsx';

const enRango = (x: { fecha: string }, r: Rango) => x.fecha >= r.desde && x.fecha <= r.hasta;
const pesos = (centavos: number, estilo: Estilo = 'dinero'): Celda => ({ valor: centavos / 100, estilo });
/** Cero no aporta: la celda queda vacía. */
const siHay = (centavos: number): Celda => (centavos ? pesos(centavos) : null);

const ORIGEN: Record<Origen, string> = { applepay: 'Apple Pay', sms: 'SMS o aviso del banco', correo: 'Correo del banco', manual: 'Atajo «Nuevo gasto»', otro: 'Archivo de Atajos' };

/** Los gastos del período, del más viejo al más nuevo, con su comisión y su 4x1000 aparte. */
export function gastosDelPeriodo(datos: Datos, rango: Rango) {
  const gastos = datos.movimientos.filter((m) => m.tipo === 'gasto' && enRango(m, rango));
  const devuelto = devueltoPorGasto(datos.movimientos);
  const neto = (m: Movimiento) => m.monto - (devuelto.get(m.id) ?? 0);
  return {
    gastos, neto, devuelto,
    /** Los cargos de un gasto van en su misma fila; los de una transferencia o un préstamo, en la suya. */
    filas: plegarCargos(gastos).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora) || a.creado.localeCompare(b.creado)),
    total: gastos.reduce((t, m) => t + neto(m), 0),
    porClasificar: pendientes(datos).filter((d) => enRango(d, rango)).length,
  };
}

const COLUMNAS: Array<[titulo: string, ancho: number]> = [
  ['Fecha', 12], ['Hora', 8], ['Valor', 16], ['Categoría', 20], ['Comercio o persona', 30], ['Cuenta', 20], ['Tipo de cuenta', 18], ['Medio de pago', 15],
  ['4x1000', 13], ['Comisión', 13], ['Devuelto', 14], ['Total', 16], ['Etiquetas', 20], ['Cuotas', 9], ['Gasto fijo', 11], ['Nota', 36], ['Registrado con', 23],
];

export function hojasGastos(datos: Datos, rango: Rango): HojaExcel[] {
  const { gastos, filas, neto, devuelto, total, porClasificar } = gastosDelPeriodo(datos, rango);
  const cuentas = new Map(datos.cuentas.map((c) => [c.id, c]));
  const categorias = new Map(datos.categorias.map((c) => [c.id, c.nombre]));
  const porId = new Map(datos.movimientos.map((m) => [m.id, m]));
  const origenes = new Map<Id, Origen>(datos.detectados.flatMap((d) => d.movimientoIds.map((id) => [id, d.origen] as const)));
  const dentro = new Set(gastos.map((m) => m.id));
  const conFila = new Set(filas.map((m) => m.id));

  const registradoCon = (m: Movimiento) => (esDeExtracto(m) ? 'Extracto del banco'
    : origenes.has(m.id) ? ORIGEN[origenes.get(m.id)!] : m.recurrenteId ? 'Recurrente' : m.cargo ? 'Automático' : 'A mano');
  const nota = (m: Movimiento) => {
    const de = m.cargo && porId.get(m.vinculoId!);
    if (!de) return m.nota;
    const destino = de.cuentaDestinoId ? cuentas.get(de.cuentaDestinoId)?.nombre : de.contraparte;
    return `Por: ${NOMBRE_TIPO[de.tipo].toLowerCase()}${destino ? ` a ${destino}` : ''}`;
  };

  const detalle = filas.map((m): Celda[] => {
    const cuenta = cuentas.get(m.cuentaId);
    const cargos = cargosDe(datos.movimientos, m.id);
    const cargo = (c: Movimiento | null) => (c && dentro.has(c.id) ? c : null);
    const [comision, gmf] = [cargo(cargos.comision), cargo(cargos.gmf)];
    const suma = [m, comision, gmf].reduce((t, x) => t + (x ? neto(x) : 0), 0);
    const reembolso = [m, comision, gmf].reduce((t, x) => t + (x ? (devuelto.get(x.id) ?? 0) : 0), 0);
    const [horas, minutos] = m.hora.split(':').map(Number) as [number, number];
    return [
      { valor: diasEntre('1899-12-30', m.fecha), estilo: 'fecha' }, m.hora === SIN_HORA ? null : { valor: (horas * 60 + minutos) / 1440, estilo: 'hora' },
      pesos(m.monto), categorias.get(m.categoriaId ?? '') ?? '', m.contraparte, cuenta?.nombre ?? '', cuenta ? NOMBRE_CUENTA[cuenta.tipo] : '', m.medio ? NOMBRE_MEDIO[m.medio] : '',
      siHay(gmf?.monto ?? 0), siHay(comision?.monto ?? 0), siHay(reembolso), pesos(suma), m.etiquetas.join(', '), m.cuotas, m.fijo ? 'Sí' : '', nota(m), registradoCon(m),
    ];
  });

  const ultimaFila = detalle.length + 1;
  /** SUBTOTAL suma solo lo que se vea al filtrar en Excel. */
  const pie = COLUMNAS.map(([titulo], i): Celda => {
    if (i === 0) return { valor: 'Total', estilo: 'fuerte' };
    if (!['Valor', '4x1000', 'Comisión', 'Devuelto', 'Total'].includes(titulo)) return null;
    const suma = detalle.reduce((t, f) => t + Math.round(((f[i] as { valor: number } | null)?.valor ?? 0) * 100), 0);
    return { valor: suma / 100, estilo: 'dineroFuerte', formula: `SUBTOTAL(109,${columna(i)}2:${columna(i)}${Math.max(2, ultimaFila)})` };
  });

  const agrupar = (clave: (m: Movimiento) => string) => {
    const grupos = new Map<string, { total: number; cantidad: number }>();
    for (const m of gastos) {
      const g = grupos.get(clave(m)) ?? { total: 0, cantidad: 0 };
      grupos.set(clave(m), { total: g.total + neto(m), cantidad: g.cantidad + (conFila.has(m.id) ? 1 : 0) });
    }
    return [...grupos];
  };
  const CIFRAS = ['Fecha', 'Hora', 'Valor', '4x1000', 'Comisión', 'Devuelto', 'Total', 'Cuotas', 'Parte', 'Gastos'];
  const encabezado = (...t: string[]): Celda[] => t.map((valor) => ({ valor, estilo: CIFRAS.includes(valor) ? 'encabezadoCifra' : 'encabezado' }));
  const tabla = (titulo: string, grupos: ReturnType<typeof agrupar>): Celda[][] => [
    [], encabezado(titulo, 'Total', 'Parte', 'Gastos'),
    ...grupos.map(([nombre, g]): Celda[] => [nombre, pesos(g.total), { valor: total ? g.total / total : 0, estilo: 'porcentaje' }, g.cantidad || null]),
  ];
  const deMayorAMenor = (g: ReturnType<typeof agrupar>) => g.sort((a, b) => b[1].total - a[1].total);
  const meses = agrupar((m) => m.fecha.slice(0, 7)).sort(([a], [b]) => a.localeCompare(b)).map(([mes, g]): [string, typeof g] => [nombreMes(`${mes}-01`), g]);

  return [
    {
      nombre: 'Gastos', anchos: COLUMNAS.map(([, ancho]) => ancho), tabla: { encabezado: 1, ultimaFila },
      filas: [encabezado(...COLUMNAS.map(([titulo]) => titulo)), ...detalle, pie],
    },
    {
      nombre: 'Resumen', anchos: [34, 18, 10, 10],
      filas: [
        [{ valor: 'Resumen de gastos', estilo: 'titulo' }],
        [`Del ${fechaLarga(rango.desde)} al ${fechaLarga(rango.hasta)}`],
        [],
        [{ valor: 'Total gastado', estilo: 'fuerte' }, pesos(total, 'dineroFuerte')],
        ['Cantidad de gastos', filas.length],
        ...(porClasificar ? [['Sin incluir: movimientos por clasificar', porClasificar]] : []),
        ...tabla('Categoría', deMayorAMenor(agrupar((m) => categorias.get(m.categoriaId ?? '') ?? 'Sin categoría'))),
        ...tabla('Cuenta', deMayorAMenor(agrupar((m) => cuentas.get(m.cuentaId)?.nombre ?? 'Sin cuenta'))),
        ...(meses.length > 1 ? tabla('Mes', meses) : []),
      ],
    },
  ];
}

export const excelGastos = async (datos: Datos, rango: Rango): Promise<File> =>
  new File([await crearXlsx(hojasGastos(datos, rango))], `gastos-${rango.desde}-a-${rango.hasta}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
