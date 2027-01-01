import { useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ArrowDown, ArrowRight, ArrowUp, Bell, CalendarDays, ChevronRight, Circle, Download, Ellipsis, Gauge, Inbox, Scale, Smartphone, Wallet, WandSparkles } from 'lucide-preact';
import { pendientes } from '../dominio/bandeja';
import { calcularSaldos, compararRecientes, devueltoPorGasto, dineroEnCuentas, plegarCargos, resumir } from '../dominio/calculos';
import { etiquetaDia, fechaCorta, hoy, mesDe, nombreMes, semanaDe, sumarDias } from '../dominio/fechas';
import { atajosViejos } from '../dominio/guia';
import { faltanEnAtajos } from '../dominio/importacion';
import { ATAJO_MOVIMIENTO, ATAJO_TODO } from '../dominio/textosAtajos';
import { formatearPesos } from '../dominio/montos';
import type { Color } from '../dominio/tipos';
import { porOrden } from '../dominio/operaciones';
import { estados } from '../dominio/presupuesto';
import { porConfirmar, proximas } from '../dominio/recurrentes';
import { deMisCuentas } from '../dominio/tarjetas';
import { debeAvisarCopia, diasSinCopia } from '../datos/respaldo';
import { datosActuales, useDatos } from '../datos/tienda';
import { esIphone, instalada } from '../pwa/instalacion';
import { Hoja, Vacio } from '../ui/basicos';
import { FilaMovimiento } from '../ui/fila';
import { Burbuja, IconoCuenta } from '../ui/iconos';
import { ir } from '../ui/ruta';
import { useImportar } from './Importar';
import { recibeListas } from './Listas';
import { Grupo } from './Mas';
import { PanelPresupuesto, QuedaParaGastar } from './Presupuestos';
import { ConfirmarRecurrente, cuando, FilaRecurrente } from './Recurrentes';
import { PanelTarjeta } from './Tarjetas';

function Linea({ nombre, valor, color, lleno, clase, children }: { nombre: string; valor: string; color: Color; lleno?: boolean; clase?: string; children: ComponentChildren }) {
  return (
    <div class={`linea ${clase ?? ''}`}>
      <span class={`punto ${lleno ? 'lleno' : ''}`} style={{ '--c': `var(--c-${color})` }} aria-hidden="true">{children}</span><dt>{nombre}</dt><dd class="cifra">{valor}</dd>
    </div>
  );
}

export function Inicio() {
  const datos = useDatos();
  const dia = hoy();
  // Lo que sale de tus cuentas. Las compras con tarjeta van en su apartado y aquí cuentan al pagarlas.
  const propios = useMemo(() => deMisCuentas(datos), [datos]);
  const { mes, deHoy, semana, saldos, ultimos, devuelto, presupuestos, porResponder, proximos } = useMemo(() => ({
    mes: resumir(propios, mesDe(dia)),
    deHoy: resumir(propios, { desde: dia, hasta: dia }),
    semana: resumir(propios, semanaDe(dia)),
    saldos: calcularSaldos(datos.cuentas, datos.movimientos),
    ultimos: plegarCargos(datos.movimientos).sort(compararRecientes).slice(0, 6),
    devuelto: devueltoPorGasto(datos.movimientos),
    presupuestos: estados(datos, dia),
    porResponder: porConfirmar(datos, dia),
    proximos: proximas(datos.recurrentes, sumarDias(dia, 7)).filter((o) => o.fecha > dia),
  }), [datos, dia]);
  const porClasificar = pendientes(datos);
  const [viejo] = atajosViejos(datos);
  const [verMas, setVerMas] = useState(false);
  // Si pasan días sin avisos nuevos, puede que falte importar o que Atajos se haya apagado.
  const ultimoAviso = datos.detectados.reduce((max, d) => (d.origen !== 'otro' && d.fecha > max ? d.fecha : max), '');
  const { importar, vista } = useImportar(() => {
    const ahora = datosActuales();
    // Ahí se clasifica, y se pone al día el atajo si le falta una categoría o una cuenta.
    if (pendientes(ahora).length || (recibeListas(ahora) && faltanEnAtajos(ahora).length)) ir('pendientes');
  });
  const general = presupuestos.find((e) => e.presupuesto.categoriaId === null);
  const activas = datos.cuentas.filter((c) => !c.archivada).sort(porOrden);
  const cuentas = activas.filter((c) => c.tipo !== 'tarjeta');
  const tarjetas = activas.filter((c) => c.tipo === 'tarjeta');
  const dinero = dineroEnCuentas(datos.cuentas, saldos);
  const nueva = datos.movimientos.length === 0;

  return (
    <main class="pantalla">
      <header class="encabezado portada"><h1>MisGastos</h1></header>

      {!instalada() && (
        <a class="franja" href="#/instalar">
          <Smartphone size={22} aria-hidden="true" />
          <span>
            <strong>{esIphone() ? 'Instala la app antes de registrar' : 'Estás usando MisGastos en el navegador'}</strong>
            <small>Lo que guardes aquí puede no pasar a la app instalada.</small>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
      )}
      {debeAvisarCopia(datos) && (
        <a class="franja alerta" href="#/copias">
          <Bell size={22} aria-hidden="true" />
          <span>
            <strong>Haz una copia de seguridad</strong>
            <small>{datos.ajustes.ultimaCopia ? `La última fue hace ${diasSinCopia(datos.ajustes)} días.` : 'Todavía no tienes ninguna.'}</small>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
      )}

      {viejo && (
        <a class="franja" href={viejo === 'gasto' ? '#/rapido' : '#/automatico'}>
          <WandSparkles size={22} aria-hidden="true" />
          <span>
            <strong>Cambia el atajo «{viejo === 'gasto' ? ATAJO_MOVIMIENTO : ATAJO_TODO}»</strong>
            <small>Hay uno mejor. Toca aquí y sigue los pasos: es una sola vez.</small>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
      )}

      <section class="resumen" aria-label={`Resumen de ${nombreMes(dia)}`}>
        <p class="resumen-mes"><CalendarDays size={16} aria-hidden="true" />{nombreMes(dia)}</p>
        <button type="button" class="icono resumen-mas" aria-label="Más opciones" aria-haspopup="dialog" onClick={() => setVerMas(true)}><Ellipsis size={24} /></button>
        <p class="resumen-total"><small>Llevas gastado</small><span class="cifra">{formatearPesos(mes.gastos)}</span></p>
        <dl>
          <Linea nombre="Hoy" valor={formatearPesos(deHoy.gastos)} color="azul"><Circle size={13} strokeWidth={3} /></Linea>
          <Linea nombre="Esta semana" valor={formatearPesos(semana.gastos)} color="violeta"><Circle size={13} strokeWidth={3} /></Linea>
        </dl>
        <dl>
          <Linea nombre="Ingresos" valor={formatearPesos(mes.ingresos)} color="verde" lleno clase="entra"><ArrowUp size={15} strokeWidth={2.75} /></Linea>
          <Linea nombre="Gastos" valor={formatearPesos(-mes.gastos)} color="rojo" lleno clase="sale"><ArrowDown size={15} strokeWidth={2.75} /></Linea>
          <Linea nombre="Balance del mes" valor={formatearPesos(mes.balance)} color="cielo" lleno><Scale size={14} strokeWidth={2.5} /></Linea>
        </dl>
        <dl class="en-cuentas">
          <div class="linea fuerte"><dt>En tus cuentas</dt><Wallet size={20} aria-hidden="true" /><dd class="cifra">{formatearPesos(dinero.disponible)}</dd></div>
        </dl>
        {!nueva && <a class="resumen-enlace" href="#/estadisticas">Ver en qué se fue <ArrowRight size={18} aria-hidden="true" /></a>}
      </section>

      {presupuestos.some((e) => e !== general) ? <PanelPresupuesto lista={presupuestos} /> : general ? (
        <a class="tarjeta-queda" href="#/presupuesto"><QuedaParaGastar e={general} /></a>
      ) : (
        <a class="bandeja" href="#/presupuesto">
          <Burbuja tono="coral"><Gauge size={19} /></Burbuja>
          <span><strong>Presupuesto</strong><small>Pon un límite y tus gastos fijos</small></span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
      )}

      {porResponder.slice(0, 2).map((p) => <ConfirmarRecurrente key={`${p.recurrente.id}${p.recurrente.proxima}`} p={p} datos={datos} />)}
      {porResponder.length > 2 && <a class="boton ancho" href="#/recurrentes">Ver los {porResponder.length} por confirmar</a>}

      <a class={`bandeja ${porClasificar.length ? 'llena' : ''}`} href="#/pendientes">
        <Burbuja tono="azul"><Inbox size={19} /></Burbuja>
        <span>
          <strong>Por clasificar</strong>
          <small>{porClasificar.length ? 'Sin contar en tus totales' : ultimoAviso ? `Último aviso importado: ${/^\D+$/.test(etiquetaDia(ultimoAviso)) ? etiquetaDia(ultimoAviso).toLowerCase() : fechaCorta(ultimoAviso)}` : 'Importar pagos y SMS de Atajos'}</small>
        </span>
        {porClasificar.length > 0 && <b class="contador cifra" aria-label={`${porClasificar.length} pendientes`}>{porClasificar.length}</b>}
        <ChevronRight size={20} aria-hidden="true" />
      </a>
      {(datos.detectados.length > 0 || !!datos.ajustes.guia?.atajos.length) && <button type="button" class="boton ancho" onClick={importar}><Download size={18} /> Importar movimientos</button>}

      <section>
        <div class="seccion"><h2>Cuentas</h2><a href="#/cuentas">Ver todas</a></div>
        <div class="carril">
          {cuentas.map((c) => (
            <a key={c.id} class="cuenta-mini" href={`#/cuenta/${c.id}`} style={{ '--c': `var(--c-${c.color})` }}>
              <IconoCuenta cuenta={c} />
              <span>{c.nombre}</span>
              <strong class="cifra">{formatearPesos(saldos.get(c.id) ?? 0)}</strong>
            </a>
          ))}
          {activas.length < 2 && <a class="cuenta-mini nueva" href="#/cuentas/nueva">Agregar banco, billetera o tarjeta</a>}
        </div>
      </section>

      {tarjetas.length > 0 && (
        <section>
          <div class="seccion"><h2>{tarjetas.length === 1 ? 'Tarjeta de crédito' : 'Tarjetas de crédito'}</h2>{tarjetas.length > 1 && <a href="#/tarjetas">Ver todas</a>}</div>
          {tarjetas.map((c) => <PanelTarjeta key={c.id} cuenta={c} saldo={saldos.get(c.id) ?? 0} />)}
        </section>
      )}

      {proximos.length > 0 && (
        <section>
          <div class="seccion"><h2>Próximos 7 días</h2><a href="#/recurrentes">Recurrentes</a></div>
          <div class="grupo">
            {proximos.slice(0, 3).map(({ recurrente: r, fecha }) => <FilaRecurrente key={`${r.id}${fecha}`} r={r} datos={datos} detalle={`Toca ${cuando(fecha, dia)}`} />)}
          </div>
        </section>
      )}

      <section>
        <div class="seccion"><h2>Últimos movimientos</h2>{!nueva && <a href="#/movimientos">Ver todos</a>}</div>
        {nueva ? (
          <Vacio>
            <p>Aún no hay movimientos. Pon primero el saldo de tus cuentas y luego registra con el botón amarillo.</p>
            <a class="boton" href="#/cuentas">Poner mis saldos</a>
          </Vacio>
        ) : (
          <div class="grupo">
            {ultimos.map((m) => <FilaMovimiento key={m.id} m={m} datos={datos} devuelto={devuelto} conFecha />)}
          </div>
        )}
      </section>
      {vista}
      {verMas && <Hoja titulo="Más de tus gastos" onCerrar={() => setVerMas(false)}><Grupo de="resumen" etiqueta="Más de tus gastos" datos={datos} /></Hoja>}
    </main>
  );
}
