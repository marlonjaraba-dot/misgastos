import { ChevronRight } from 'lucide-preact';
import { hoy, mesDe } from '../dominio/fechas';
import { formatearPesos } from '../dominio/montos';
import { disponibleEnTarjeta, flujo } from '../dominio/tarjetas';
import type { Cuenta } from '../dominio/tipos';
import { useDatos } from '../datos/tienda';
import { IconoCuenta } from '../ui/iconos';

/** Cuánto del cupo está usado y cuánto queda. Sin cupo escrito, no hay nada que mostrar. */
export function Cupo({ cuenta, saldo }: { cuenta: Cuenta; saldo: number }) {
  const queda = disponibleEnTarjeta(cuenta, saldo);
  if (queda === null) return null;
  const usado = Math.max(0, Math.round((-saldo * 100) / cuenta.cupo!));
  return (
    <span class="cupo">
      <span class={`medidor nivel-${usado >= 100 ? 100 : usado >= 80 ? 80 : 0}`} role="img" aria-label={`${usado} % del cupo usado`}><i style={{ width: `${Math.min(100, usado)}%` }} /></span>
      <small>{queda >= 0
        ? <>Cupo disponible <b class="cifra">{formatearPesos(queda)}</b> de {formatearPesos(cuenta.cupo!)}</>
        : <>Pasaste el cupo por <b class="cifra">{formatearPesos(-queda)}</b></>}</small>
    </span>
  );
}

/** Dos cifras del mes, una al lado de la otra. */
export function FlujoDelMes({ cuentas, nombres }: { cuentas: Cuenta[]; nombres: [sale: string, entra: string] }) {
  const datos = useDatos();
  const { entra, sale } = flujo(cuentas, datos.movimientos, mesDe(hoy()));
  return (
    <span class="flujo">
      <span><small>{nombres[0]}</small><b class="cifra">{formatearPesos(sale)}</b></span>
      <span><small>{nombres[1]}</small><b class={`cifra ${entra ? 'entra' : ''}`}>{formatearPesos(entra)}</b></span>
    </span>
  );
}

/** Una tarjeta de crédito como la muestra el banco: lo que debes, el cupo y lo del mes. */
export function PanelTarjeta({ cuenta, saldo }: { cuenta: Cuenta; saldo: number }) {
  return (
    <a class="panel-tarjeta" href={`#/cuenta/${cuenta.id}`}>
      <span class="panel-nombre"><IconoCuenta cuenta={cuenta} /><strong>{cuenta.nombre}</strong><ChevronRight size={20} aria-hidden="true" /></span>
      <span class="panel-deuda"><small>{saldo > 0 ? 'A tu favor' : 'Debes'}</small><b class="cifra">{formatearPesos(Math.abs(saldo))}</b></span>
      <Cupo cuenta={cuenta} saldo={saldo} />
      <FlujoDelMes cuentas={[cuenta]} nombres={['Compras del mes', 'Pagos del mes']} />
    </a>
  );
}
