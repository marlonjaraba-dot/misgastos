import { useMemo } from 'preact/hooks';
import { Bell, ChevronRight, Download, Gauge, Inbox, Smartphone } from 'lucide-preact';
import { pendientes } from '../dominio/bandeja';
import { calcularSaldos, compararRecientes, devueltoPorGasto, dineroEnCuentas, resumir } from '../dominio/calculos';
import { etiquetaDia, fechaCorta, hoy, mesDe, nombreMes, semanaDe, sumarDias } from '../dominio/fechas';
import { formatearPesos } from '../dominio/montos';
import { porOrden } from '../dominio/operaciones';
import { describirNivel, estados } from '../dominio/presupuesto';
import { porConfirmar, proximas } from '../dominio/recurrentes';
import { debeAvisarCopia, diasSinCopia } from '../datos/respaldo';
import { datosActuales, useDatos } from '../datos/tienda';
import { esIphone, instalada } from '../pwa/instalacion';
import { Vacio } from '../ui/basicos';
import { FilaMovimiento } from '../ui/fila';
import { ICONO_CUENTA, Icono } from '../ui/iconos';
import { ir } from '../ui/ruta';
import { useImportar } from './Importar';
import { AvisoNivel, QuedaParaGastar } from './Presupuestos';
import { ConfirmarRecurrente, cuando, FilaRecurrente } from './Recurrentes';

function Linea({ nombre, valor, clase }: { nombre: string; valor: string; clase?: string }) {
  return <div class={`linea ${clase ?? ''}`}><dt>{nombre}</dt><i aria-hidden="true" /><dd class="cifra">{valor}</dd></div>;
}

export function Inicio() {
  const datos = useDatos();
  const dia = hoy();
  const { mes, deHoy, semana, saldos, ultimos, devuelto, presupuestos, porResponder, proximos } = useMemo(() => ({
    mes: resumir(datos.movimientos, mesDe(dia)),
    deHoy: resumir(datos.movimientos, { desde: dia, hasta: dia }),
    semana: resumir(datos.movimientos, semanaDe(dia)),
    saldos: calcularSaldos(datos.cuentas, datos.movimientos),
    ultimos: [...datos.movimientos].sort(compararRecientes).slice(0, 6),
    devuelto: devueltoPorGasto(datos.movimientos),
    presupuestos: estados(datos, dia),
    porResponder: porConfirmar(datos, dia),
    proximos: proximas(datos.recurrentes, sumarDias(dia, 7)).filter((o) => o.fecha > dia),
  }), [datos, dia]);
  const porClasificar = pendientes(datos);
  // Si pasan días sin avisos nuevos, puede que falte importar o que Atajos se haya apagado.
  const ultimoAviso = datos.detectados.reduce((max, d) => (d.origen !== 'otro' && d.fecha > max ? d.fecha : max), '');
  const { importar, vista } = useImportar(() => { if (pendientes(datosActuales()).length) ir('pendientes'); });
  const general = presupuestos.find((e) => e.presupuesto.categoriaId === null);
  const apretados = presupuestos.filter((e) => e !== general && e.nivel >= 80);
  const cuentas = datos.cuentas.filter((c) => !c.archivada).sort(porOrden);
  const dinero = dineroEnCuentas(datos.cuentas, saldos);
  const nueva = datos.movimientos.length === 0;

  return (
    <main class="pantalla">
      <header class="encabezado marca"><h1>MisGastos</h1></header>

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

      <section class="tiquete" aria-label={`Resumen de ${nombreMes(dia)}`}>
        <p class="tiquete-titulo">{nombreMes(dia)}</p>
        <p class="tiquete-total"><small>Llevas gastado</small><span class="cifra">{formatearPesos(mes.gastos)}</span></p>
        <dl>
          <Linea nombre="Hoy" valor={formatearPesos(deHoy.gastos)} />
          <Linea nombre="Esta semana" valor={formatearPesos(semana.gastos)} />
        </dl>
        <dl class="tiquete-cierre">
          <Linea nombre="Ingresos" valor={formatearPesos(mes.ingresos)} />
          <Linea nombre="Gastos" valor={formatearPesos(-mes.gastos)} />
          <Linea nombre="Balance del mes" valor={formatearPesos(mes.balance)} />
        </dl>
        <dl class="tiquete-cierre">
          <Linea nombre="En tus cuentas" valor={formatearPesos(dinero.disponible)} clase="fuerte" />
          {dinero.tieneTarjetas && <Linea nombre="Tarjetas de crédito" valor={formatearPesos(dinero.tarjetas)} />}
        </dl>
        {!nueva && <a class="tiquete-enlace" href="#/estadisticas">Ver en qué se fue</a>}
      </section>

      {general ? (
        <a class="tarjeta-queda" href="#/presupuesto"><QuedaParaGastar e={general} /></a>
      ) : !nueva && (
        <a class="bandeja" href="#/presupuesto">
          <Gauge size={22} aria-hidden="true" />
          <span><strong>Presupuesto</strong><small>{presupuestos.length ? 'Por categoría' : 'Pon un límite y mira cuánto te queda'}</small></span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
      )}
      {apretados.length > 0 && (
        <div class="grupo">
          {apretados.map((e) => (
            <a key={e.presupuesto.id} class="fila apretado" href="#/presupuesto"><span class="fila-texto libre"><strong><AvisoNivel e={e} /></strong><small>{describirNivel(e, datos)}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
          ))}
        </div>
      )}

      {porResponder.slice(0, 2).map((p) => <ConfirmarRecurrente key={`${p.recurrente.id}${p.recurrente.proxima}`} p={p} datos={datos} />)}
      {porResponder.length > 2 && <a class="boton ancho" href="#/recurrentes">Ver los {porResponder.length} por confirmar</a>}

      <a class={`bandeja ${porClasificar.length ? 'llena' : ''}`} href="#/pendientes">
        <Inbox size={22} aria-hidden="true" />
        <span>
          <strong>Por clasificar</strong>
          <small>{porClasificar.length ? 'Sin contar en tus totales' : ultimoAviso ? `Último aviso importado: ${/^\D+$/.test(etiquetaDia(ultimoAviso)) ? etiquetaDia(ultimoAviso).toLowerCase() : fechaCorta(ultimoAviso)}` : 'Importar pagos y SMS de Atajos'}</small>
        </span>
        {porClasificar.length > 0 && <b class="contador cifra" aria-label={`${porClasificar.length} pendientes`}>{porClasificar.length}</b>}
        <ChevronRight size={20} aria-hidden="true" />
      </a>
      {datos.detectados.length > 0 && <button type="button" class="boton ancho" onClick={importar}><Download size={18} /> Importar movimientos</button>}

      <section>
        <div class="seccion"><h2>Cuentas</h2><a href="#/cuentas">Ver todas</a></div>
        <div class="carril">
          {cuentas.map((c) => (
            <a key={c.id} class="cuenta-mini" href={`#/cuenta/${c.id}`} style={{ '--c': `var(--c-${c.color})` }}>
              <Icono nombre={ICONO_CUENTA[c.tipo]} tam={18} />
              <span>{c.nombre}</span>
              <strong class="cifra">{formatearPesos(saldos.get(c.id) ?? 0)}</strong>
            </a>
          ))}
          {cuentas.length < 2 && <a class="cuenta-mini nueva" href="#/cuentas/nueva">Agregar banco, billetera o tarjeta</a>}
        </div>
      </section>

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
    </main>
  );
}
