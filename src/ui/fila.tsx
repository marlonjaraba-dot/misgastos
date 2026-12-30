import { cargosPorMovimiento, devueltoPorGasto, efectos } from '../dominio/calculos';
import { NOMBRE_CLASE_PRESTAMO, NOMBRE_MOTIVO, NOMBRE_TIPO } from '../dominio/nombres';
import { etiquetaDia, fechaCorta, horaCorta, SIN_HORA } from '../dominio/fechas';
import { formatearConSigno, formatearPesos } from '../dominio/montos';
import type { Color, Cuenta, Datos, Movimiento } from '../dominio/tipos';
import { Ficha } from './iconos';

export interface Descripcion {
  titulo: string;
  icono: string;
  color: Color;
  categoria: string;
}

export function describirTransferencia(origen?: Cuenta, destino?: Cuenta): string {
  if (destino?.tipo === 'tarjeta') return 'Pago de tarjeta';
  if (destino?.tipo === 'efectivo' && origen?.tipo !== 'efectivo') return 'Retiro de efectivo';
  return 'Transferencia propia';
}

export function describir(m: Movimiento, datos: Datos): Descripcion {
  const cuenta = (id: string | null) => datos.cuentas.find((c) => c.id === id);
  if (m.tipo === 'gasto' || m.tipo === 'ingreso') {
    const c = datos.categorias.find((x) => x.id === m.categoriaId);
    const categoria = c?.nombre ?? NOMBRE_TIPO[m.tipo];
    return { titulo: m.contraparte || categoria, icono: c?.icono ?? 'puntos', color: c?.color ?? 'gris', categoria };
  }
  if (m.tipo === 'transferencia') {
    const categoria = describirTransferencia(cuenta(m.cuentaId), cuenta(m.cuentaDestinoId));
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
  const nombre = (id: string | null) => datos.cuentas.find((c) => c.id === id)?.nombre;
  const detalle = [
    conFecha && (['Hoy', 'Ayer'].includes(etiquetaDia(m.fecha)) ? etiquetaDia(m.fecha) : fechaCorta(m.fecha)),
    d.categoria !== d.titulo && d.categoria,
    m.tipo !== 'transferencia' ? !verDesde && nombre(m.cuentaId)
      : !verDesde ? `${nombre(m.cuentaId)} → ${nombre(m.cuentaDestinoId)}`
        : m.cuentaId === verDesde ? `Hacia ${nombre(m.cuentaDestinoId)}` : `Desde ${nombre(m.cuentaId)}`,
    m.cuotas && m.cuotas > 1 && `${m.cuotas} cuotas`,
    m.fijo && !m.cargo && 'Fijo',
  ].filter(Boolean).join(' · ');
  const efecto = efectos(m).find(([id]) => id === verDesde)?.[1];
  const neutro = m.tipo === 'transferencia' && efecto === undefined;
  const valor = efecto ?? efectos(m)[0]![1];
  const reembolso = devuelto.get(m.id) ?? 0;
  const cargos = (cargosPorMovimiento(datos.movimientos).get(m.id) ?? []).filter((c) => !verDesde || c.cuentaId === verDesde);
  return (
    <a class="fila" href={`#/movimiento/${m.cargo ? m.vinculoId : m.id}`}>
      <Ficha icono={d.icono} color={d.color} />
      <span class="fila-texto">
        <strong>{d.titulo}</strong>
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
