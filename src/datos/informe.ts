import type { Categoria, Centavos, Cuenta, Datos, Id, Movimiento, Origen } from '../dominio/tipos';
import { calcularSaldos, devueltoPorGasto, efectos, esDeExtracto, normalizar } from '../dominio/calculos';
import { pendientes } from '../dominio/bandeja';
import { diasEntre, fechaLarga, nombreMes, SIN_HORA, type Rango } from '../dominio/fechas';
import { describirTransferencia, NOMBRE_CLASE_PRESTAMO, NOMBRE_CUENTA, NOMBRE_MEDIO, NOMBRE_MOTIVO, NOMBRE_TIPO } from '../dominio/nombres';
import { porOrden } from '../dominio/operaciones';
import { deMisCuentas, deTarjetas, esPagoDeTarjeta, PAGO_TARJETA } from '../dominio/tarjetas';
import { columna, crearXlsx, type Celda, type CeldaExcel, type Estilo, type HojaExcel } from './xlsx';

const enRango = (x: { fecha: string }, r: Rango) => x.fecha >= r.desde && x.fecha <= r.hasta;
const pesos = (centavos: Centavos, estilo: Estilo = 'dinero'): Celda => ({ valor: centavos / 100, estilo });
const texto = (valor: string): Celda => (valor ? { valor, estilo: 'texto' } : null);
const fechaExcel = (fecha: string): Celda => ({ valor: diasEntre('1899-12-30', fecha), estilo: 'fecha' });

const ORIGEN: Record<Origen, string> = { applepay: 'Apple Pay', sms: 'SMS o aviso del banco', correo: 'Correo del banco', manual: 'Atajo «Nuevo movimiento»', otro: 'Archivo de Atajos' };

/** Lo que un movimiento hizo en una cuenta. Una transferencia propia tiene dos: sale de una y entra a otra. */
export interface Linea { m: Movimiento; cuentaId: Id; efecto: Centavos; saldo: Centavos }
export interface CuentaDelPeriodo { cuenta: Cuenta; anterior: Centavos; entradas: Centavos; salidas: Centavos; final: Centavos; lineas: number }

/**
 * Como el extracto de un banco, de una cuenta o de todas. Los saldos se calculan hacia atrás desde el de hoy,
 * con todo lo anotado: así el saldo anterior más las entradas menos las salidas siempre da el final.
 */
export function extractoDelPeriodo(datos: Datos, rango: Rango, cuentaId: Id | null = null) {
  const saldos = calcularSaldos(datos.cuentas, datos.movimientos);
  const desde = datos.movimientos.filter((m) => m.fecha >= rango.desde)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora) || a.creado.localeCompare(b.creado) || (a.cargo ? 1 : 0) - (b.cargo ? 1 : 0))
    .flatMap((m) => efectos(m).map(([id, efecto]) => ({ m, cuentaId: id, efecto })))
    .filter((l) => !cuentaId || l.cuentaId === cuentaId);
  for (const l of desde) saldos.set(l.cuentaId, (saldos.get(l.cuentaId) ?? 0) - l.efecto);

  const porCuenta = new Map([...datos.cuentas].sort(porOrden).map((cuenta): [Id, CuentaDelPeriodo] => {
    const anterior = saldos.get(cuenta.id) ?? 0;
    return [cuenta.id, { cuenta, anterior, entradas: 0, salidas: 0, final: anterior, lineas: 0 }];
  }));
  const lineas = desde.filter((l) => enRango(l.m, rango)).map((l): Linea => {
    const c = porCuenta.get(l.cuentaId)!;
    if (l.efecto > 0) c.entradas += l.efecto; else c.salidas -= l.efecto;
    c.final += l.efecto;
    c.lineas++;
    return { ...l, saldo: c.final };
  });

  const devuelto = devueltoPorGasto(datos.movimientos);
  const esTarjeta = datos.cuentas.some((c) => c.id === cuentaId && c.tipo === 'tarjeta');
  const delRango = (lista: Movimiento[]) => lista.filter((m) => enRango(m, rango) && (!cuentaId || m.cuentaId === cuentaId));
  const compras = delRango(deTarjetas(datos)).filter((m) => m.tipo === 'gasto');
  /** Igual que en Inicio: la tarjeta cuenta como gasto cuando se paga, y sus compras van aparte. */
  const propios = esTarjeta ? compras : delRango(deMisCuentas(datos));
  /** Una devolución reduce su gasto original. */
  const neto = (m: Movimiento) => m.monto - (m.tipo === 'gasto' ? (devuelto.get(m.id) ?? 0) : 0);
  const de = (tipo: Categoria['tipo']) => propios.filter((m) => m.tipo === tipo);
  const sumar = (lista: Movimiento[]) => lista.reduce((t, m) => t + neto(m), 0);
  const [ingresos, gastos] = [de('ingreso'), de('gasto')];
  return {
    lineas, neto, sumar, ingresos, gastos, compras, esTarjeta, totalIngresos: sumar(ingresos), totalGastos: sumar(gastos), totalCompras: sumar(compras),
    cuentas: [...porCuenta.values()].filter((c) => (cuentaId ? c.cuenta.id === cuentaId : !c.cuenta.archivada || c.lineas > 0)),
    /** La comisión y el 4x1000 no son otro movimiento: van con el que los originó. */
    cantidad: new Set(lineas.map(({ m }) => (m.cargo && m.vinculoId) || m.id)).size,
    porClasificar: pendientes(datos).filter((d) => enRango(d, rango)).length,
  };
}

const COLUMNAS: Array<[titulo: string, ancho: number]> = [
  ['Fecha', 12], ['Hora', 8], ['Descripción', 32], ['Categoría', 24], ['Cuenta', 20], ['Entrada', 17], ['Salida', 17], ['Saldo', 17],
  ['Tipo', 20], ['Medio de pago', 15], ['Etiquetas', 20], ['Cuotas', 9], ['Gasto fijo', 11], ['Nota', 36], ['Registrado con', 23],
];
const CIFRAS = ['Fecha', 'Hora', 'Entrada', 'Salida', 'Saldo', 'Cuotas', 'Total', 'Parte', 'Cantidad', 'Saldo anterior', 'Entradas', 'Salidas', 'Saldo final', 'Ingresos', 'Gastos', 'Balance', 'Compras'];
const encabezado = (...t: string[]): Celda[] => t.map((valor, i) => ({ valor, estilo: CIFRAS.includes(valor) && (i > 0 || valor === 'Fecha') ? 'encabezadoCifra' : 'encabezado' }));

export function hojasExtracto(datos: Datos, rango: Rango, cuentaId: Id | null = null): HojaExcel[] {
  const { lineas, cuentas: delPeriodo, neto, sumar, ingresos, gastos, compras, esTarjeta, totalIngresos, totalGastos, totalCompras, cantidad, porClasificar } = extractoDelPeriodo(datos, rango, cuentaId);
  const cuentas = new Map(datos.cuentas.map((c) => [c.id, c]));
  const categorias = new Map(datos.categorias.map((c) => [c.id, c.nombre]));
  const porId = new Map(datos.movimientos.map((m) => [m.id, m]));
  const origenes = new Map<Id, Origen>(datos.detectados.flatMap((d) => d.movimientoIds.map((id) => [id, d.origen] as const)));
  const nombre = (id: Id | null) => cuentas.get(id ?? '')?.nombre ?? '';
  const titulo = `${cuentaId ? nombre(cuentaId) : 'Todas las cuentas'} · Del ${fechaLarga(rango.desde)} al ${fechaLarga(rango.hasta)}`;

  const registradoCon = (m: Movimiento) => (esDeExtracto(m) ? 'Extracto del banco'
    : origenes.has(m.id) ? ORIGEN[origenes.get(m.id)!] : m.recurrenteId ? 'Recurrente' : m.cargo ? 'Automático' : 'A mano');
  const nota = (m: Movimiento) => {
    const de = m.cargo && porId.get(m.vinculoId!);
    if (!de) return m.nota;
    const destino = de.cuentaDestinoId ? nombre(de.cuentaDestinoId) : de.contraparte;
    return `Por: ${NOMBRE_TIPO[de.tipo].toLowerCase()}${destino ? ` a ${destino}` : ''}`;
  };
  /** Descripción y categoría: con quién fue y a qué corresponde. */
  const corresponde = ({ m, efecto }: Linea): [string, string] => {
    switch (m.tipo) {
      case 'transferencia': return [
        esPagoDeTarjeta(m, datos.cuentas) ? (efecto < 0 ? `Pago de ${nombre(m.cuentaDestinoId)}` : `Pago desde ${nombre(m.cuentaId)}`)
          : efecto < 0 ? (m.cuentaDestinoId ? `Transferencia a ${nombre(m.cuentaDestinoId)}` : NOMBRE_TIPO.transferencia) : `Transferencia desde ${nombre(m.cuentaId)}`,
        describirTransferencia(cuentas.get(m.cuentaId), cuentas.get(m.cuentaDestinoId ?? '')),
      ];
      case 'devolucion': return [m.contraparte || porId.get(m.vinculoId ?? '')?.contraparte || NOMBRE_TIPO.devolucion, NOMBRE_MOTIVO[m.motivoDevolucion ?? 'comercio']];
      case 'prestamo': return [m.contraparte, NOMBRE_CLASE_PRESTAMO[m.clasePrestamo ?? 'preste']];
      case 'ajuste': return [NOMBRE_TIPO.ajuste, NOMBRE_TIPO.ajuste];
      default: {
        const categoria = categorias.get(m.categoriaId ?? '') ?? 'Sin categoría';
        return [m.contraparte || categoria, categoria];
      }
    }
  };

  const conMovimientos = delPeriodo.filter((c) => c.lineas > 0);
  const detalle = [
    ...conMovimientos.map((c): Celda[] => [
      fechaExcel(rango.desde), null, { valor: 'Saldo anterior', estilo: 'textoFuerte' }, null, texto(c.cuenta.nombre), null, null, pesos(c.anterior, 'dineroFuerte'),
    ]),
    ...lineas.map((l): Celda[] => {
      const { m, efecto, saldo } = l;
      const [horas, minutos] = m.hora.split(':').map(Number) as [number, number];
      return [
        fechaExcel(m.fecha), m.hora === SIN_HORA ? null : { valor: (horas * 60 + minutos) / 1440, estilo: 'hora' }, ...corresponde(l).map(texto), texto(nombre(l.cuentaId)),
        efecto > 0 ? pesos(efecto, 'dineroEntra') : null, efecto < 0 ? pesos(-efecto) : null, pesos(saldo),
        ...[NOMBRE_TIPO[m.tipo], m.medio ? NOMBRE_MEDIO[m.medio] : '', m.etiquetas.join(', ')].map(texto), m.cuotas, ...[m.fijo ? 'Sí' : '', nota(m), registradoCon(m)].map(texto),
      ];
    }),
  ];

  const ENCABEZADO = 4;
  const ultimaFila = ENCABEZADO + detalle.length;
  /** SUBTOTAL suma solo lo que se vea al filtrar en Excel. */
  const suma = (i: number, total: Centavos): Celda => ({
    valor: total / 100, estilo: 'dineroFuerte', formula: `SUBTOTAL(109,${columna(i)}${ENCABEZADO + 1}:${columna(i)}${Math.max(ENCABEZADO + 1, ultimaFila)})`,
  });
  const [entradas, salidas] = [conMovimientos.reduce((t, c) => t + c.entradas, 0), conMovimientos.reduce((t, c) => t + c.salidas, 0)];
  const pie: Celda[] = [
    null, null, { valor: conMovimientos.length === 1 ? 'Totales y saldo final' : 'Totales', estilo: 'textoFuerte' }, null, null,
    suma(5, entradas), suma(6, salidas), conMovimientos.length === 1 ? pesos(conMovimientos[0]!.final, 'dineroFuerte') : null,
  ];

  const agrupar = (lista: Movimiento[], clave: (m: Movimiento) => string) => {
    const grupos = new Map<string, Movimiento[]>();
    for (const m of lista) grupos.set(clave(m), [...(grupos.get(clave(m)) ?? []), m]);
    return grupos;
  };
  const porCategoria = (nombreTabla: string, lista: Movimiento[], total: Centavos): Celda[][] => (lista.length ? [
    [], encabezado(nombreTabla, 'Total', 'Parte', 'Cantidad'),
    ...[...agrupar(lista, (m) => (m.categoriaId === PAGO_TARJETA ? m.contraparte : categorias.get(m.categoriaId ?? '') ?? 'Sin categoría'))]
      .map(([n, ms]) => ({ n, suma: sumar(ms), cantidad: ms.length })).sort((a, b) => b.suma - a.suma)
      .map(({ n, suma: s, cantidad: c }): Celda[] => [n, pesos(s), { valor: total ? s / total : 0, estilo: 'porcentaje' }, c]),
  ] : []);
  const meses = [...agrupar([...ingresos, ...gastos], (m) => m.fecha.slice(0, 7))].sort(([a], [b]) => a.localeCompare(b)).map(([mes, ms]): Celda[] => {
    const [entra, sale] = (['ingreso', 'gasto'] as const).map((t) => ms.filter((m) => m.tipo === t).reduce((s, m) => s + neto(m), 0)) as [number, number];
    return esTarjeta ? [nombreMes(`${mes}-01`), pesos(sale)] : [nombreMes(`${mes}-01`), pesos(entra), pesos(sale), pesos(entra - sale)];
  });
  const sinTarjetas = delPeriodo.filter((c) => c.cuenta.tipo !== 'tarjeta');
  const saldosDe = (rotulo: Celda, lista: CuentaDelPeriodo[], estilo?: Estilo): Celda[] =>
    [rotulo, ...(['anterior', 'entradas', 'salidas', 'final'] as const).map((k) => pesos(lista.reduce((t, c) => t + c[k], 0), estilo))];

  return [
    {
      nombre: 'Extracto', anchos: COLUMNAS.map(([, ancho]) => ancho), tabla: { encabezado: ENCABEZADO, ultimaFila },
      filas: [
        [{ valor: 'Extracto de MisGastos', estilo: 'titulo' }], [titulo], ['Con lo anotado en la app. No es un documento del banco.'],
        encabezado(...COLUMNAS.map(([t]) => t)).map((c) => ((c as CeldaExcel).estilo === 'encabezado' ? { ...(c as CeldaExcel), estilo: 'encabezadoTexto' } : c)), ...detalle, pie,
      ],
    },
    {
      nombre: 'Resumen', anchos: [34, 18, 18, 18, 18],
      filas: [
        [{ valor: 'Resumen', estilo: 'titulo' }], [titulo], [],
        ...(esTarjeta ? [
          ['Compras', pesos(totalCompras)],
          ['Pagos y devoluciones', pesos(delPeriodo.reduce((t, c) => t + c.entradas, 0), 'dineroEntra')],
        ] as Celda[][] : [
          ['Ingresos', pesos(totalIngresos, 'dineroEntra')],
          ['Gastos', pesos(totalGastos)],
          [{ valor: 'Balance', estilo: 'fuerte' }, pesos(totalIngresos - totalGastos, 'dineroFuerte')],
          ...(compras.length ? [['Compras con tarjeta de crédito', pesos(totalCompras), 'Aparte: cuentan en Gastos cuando pagas la tarjeta.']] : []),
        ] as Celda[][]),
        ['Cantidad de movimientos', cantidad],
        ...(porClasificar ? [['Sin incluir: movimientos por clasificar', porClasificar]] : []),
        [], encabezado('Cuenta', 'Saldo anterior', 'Entradas', 'Salidas', 'Saldo final'),
        ...delPeriodo.map((c) => saldosDe(c.cuenta.tipo === 'tarjeta' ? `${c.cuenta.nombre} (${NOMBRE_CUENTA.tarjeta.toLowerCase()})` : c.cuenta.nombre, [c])),
        ...(sinTarjetas.length > 1 ? [saldosDe({ valor: sinTarjetas.length < delPeriodo.length ? 'Total sin tarjetas de crédito' : 'Total', estilo: 'fuerte' }, sinTarjetas, 'dineroFuerte')] : []),
        ['Entradas y salidas incluyen transferencias entre tus cuentas, préstamos, devoluciones y ajustes de saldo.'],
        ['Los saldos se calculan desde el de hoy con lo anotado. Si falta algo por anotar, pueden no coincidir con el banco.'],
        ...(esTarjeta ? [] : porCategoria('Gastos por categoría', gastos, totalGastos)),
        ...porCategoria('Compras con tarjeta por categoría', compras, totalCompras),
        ...porCategoria('Ingresos por categoría', ingresos, totalIngresos),
        ...(meses.length > 1 ? [[], esTarjeta ? encabezado('Mes', 'Compras') : encabezado('Mes', 'Ingresos', 'Gastos', 'Balance'), ...meses] : []),
      ],
    },
  ];
}

export async function excelExtracto(datos: Datos, rango: Rango, cuentaId: Id | null = null): Promise<File> {
  const cuenta = datos.cuentas.find((c) => c.id === cuentaId);
  const nombre = cuenta ? `${normalizar(cuenta.nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cuenta'}-` : '';
  return new File([await crearXlsx(hojasExtracto(datos, rango, cuentaId))], `extracto-${nombre}${rango.desde}-a-${rango.hasta}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
