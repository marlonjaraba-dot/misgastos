import { cargosPorMovimiento, devueltoPorGasto, efectos } from '../dominio/calculos';
import { describirTransferencia, NOMBRE_CLASE_PRESTAMO, NOMBRE_MOTIVO, NOMBRE_TIPO } from '../dominio/nombres';
import { etiquetaDia, fechaCorta, horaCorta, SIN_HORA } from '../dominio/fechas';
import { formatearConSigno, formatearPesos } from '../dominio/montos';
import { esPagoDeTarjeta } from '../dominio/tarjetas';
import type { Color, Datos, Movimiento } from '../dominio/tipos';
import { Ficha } from './iconos';

export interface Descripcion {
  titulo: string;
  icono: string;
  color: Color;
  categoria: string;
}

export function describir(m: Movimiento, datos: Datos): Descripcion {
  const cuenta = (id: string | null) => datos.cuentas.find((c) => c.id === id);
  if (m.tipo === 'gasto' || m.tipo === 'ingreso') {
    const c = datos.categorias.find((x) => x.id === m.categoriaId);
    const categoria = c?.nombre ?? NOMBRE_TIPO[m.tipo];
    return { titulo: m.contraparte || categoria, icono: c?.icono ?? 'puntos', color: c?.color ?? 'gris', categoria };
  }
  if (m.tipo === 'transferencia') {
    const [origen, destino] = [cuenta(m.cuentaId), cuenta(m.cuentaDestinoId)];
    const categoria = describirTransferencia(origen, destino);
    // Dice cuál tarjeta: con varias, «Pago de tarjeta» no alcanza.
    if (destino?.tipo === 'tarjeta') return { titulo: `Pago de ${destino.nombre}`, icono: 'tarjeta', color: destino.color, categoria };
    return { titulo: categoria, icono: categoria === 'Retiro de efectivo' ? 'billete' : 'repetir', color: 'petroleo', categoria };
  }
  if (m.tipo === 'devolucion') {
    const gasto = datos.movimientos.find((x) => x.id === m.vinculoId);
    const categoria = NOMBRE_MOTIVO[m.motivoDevolucion ?? 'comercio'];
    return { titulo: m.contraparte || (gasto && describir(gasto, datos).titulo) || categoria, icono: 'recibo', color: 'verde', categoria };
  }
  if (m.tipo === 'prestamo') {
    return { titulo: m.contraparte, icono: 'familia', color: 'mostaza', categoria: NOMBRE_CLASE_PRESTAMO[m.clasePrestamo ?? 'preste'] };
  }
  return { titulo: NOMBRE_TIPO.ajuste, icono: 'herramienta', color: 'gris', categoria: NOMBRE_TIPO.ajuste };
}

/** `verDesde`: muestra el signo según esa cuenta, útil en el detalle de una cuenta. */
export function FilaMovimiento({ m, datos, devuelto, conFecha, verDesde }: {
  m: Movimiento; datos: Datos; devuelto: ReturnType<typeof devueltoPorGasto>; conFecha?: boolean; verDesde?: string;
}) {
  const d = describir(m, datos);
  const efecto = efectos(m).find(([id]) => id === verDesde)?.[1];
  // El pago de una tarjeta sale de tu cuenta y es un gasto: no es solo mover dinero.
  const pago = esPagoDeTarjeta(m, datos.cuentas);
  const nombre = (id: string | null) => datos.cuentas.find((c) => c.id === id)?.nombre;
  const detalle = [
    conFecha && (['Hoy', 'Ayer'].includes(etiquetaDia(m.fecha)) ? etiquetaDia(m.fecha) : fechaCorta(m.fecha)),
    !pago && d.categoria !== d.titulo && d.categoria,
    m.tipo !== 'transferencia' ? !verDesde && nombre(m.cuentaId)
      : pago ? (verDesde ? 'Pago de tarjeta' : `Desde ${nombre(m.cuentaId)}`)
      : !verDesde ? `${nombre(m.cuentaId)} → ${nombre(m.cuentaDestinoId)}`
        : m.cuentaId === verDesde ? `Hacia ${nombre(m.cuentaDestinoId)}` : `Desde ${nombre(m.cuentaId)}`,
    m.cuotas && m.cuotas > 1 && `${m.cuotas} cuotas`,
    m.fijo && !m.cargo && 'Fijo',
  ].filter(Boolean).join(' · ');
  const neutro = m.tipo === 'transferencia' && efecto === undefined && !pago;
  const valor = efecto ?? efectos(m)[0]![1];
  const reembolso = devuelto.get(m.id) ?? 0;
  const cargos = (cargosPorMovimiento(datos.movimientos).get(m.id) ?? []).filter((c) => !verDesde || c.cuentaId === verDesde);
  return (
    <a class="fila" href={`#/movimiento/${m.cargo ? m.vinculoId : m.id}`}>
      <Ficha icono={d.icono} color={d.color} />
      <span class={`fila-texto ${pago ? 'completo' : ''}`}>
        <strong>{pago && verDesde === m.cuentaDestinoId ? `Pago desde ${nombre(m.cuentaId)}` : d.titulo}</strong>
        <small>{detalle}</small>
      </span>
      <span class={`fila-monto cifra ${!neutro && valor > 0 ? 'entra' : ''}`}>
        {neutro ? formatearPesos(m.monto) : formatearConSigno(valor)}
        {reembolso > 0 && <small>Neto {formatearPesos(m.monto - reembolso)}</small>}
        {cargos.map((c) => <small key={c.id}>{c.cargo === 'gmf' ? '4x1000' : 'Comisión'} {formatearPesos(c.monto)}</small>)}
        {!conFecha && m.hora !== SIN_HORA && <small>{horaCorta(m.hora)}</small>}
      </span>
    </a>
  );
}
