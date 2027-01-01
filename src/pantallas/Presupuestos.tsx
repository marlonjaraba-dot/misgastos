import { useId, useMemo, useState } from 'preact/hooks';
import { CalendarClock, ChevronDown, ChevronRight, CircleAlert, CircleCheck, Gauge, Plus, TriangleAlert } from 'lucide-preact';
import { pendientes } from '../dominio/bandeja';
import { fechaCorta, hoy } from '../dominio/fechas';
import { esMontoValido, formatearPesos } from '../dominio/montos';
import { porNombre } from '../dominio/operaciones';
import {
  estados, gastoFijo, ID_GENERAL, promedioVariable, rangoPeriodo, resumirPresupuesto, type EstadoPresupuesto,
} from '../dominio/presupuesto';
import { resumirRecurrentes } from '../dominio/recurrentes';
import type { Periodo, Presupuesto } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { CampoMonto, Encabezado, Hoja, Segmentado, Selector, Vacio } from '../ui/basicos';
import { Burbuja, Ficha } from '../ui/iconos';
import { SelectorCategoria } from './Categorias';

function Barra({ porcentaje, gastado, nivel }: { porcentaje: number; gastado: number; nivel: string | number }) {
  return (
    <span class={`medidor nivel-${nivel}`} role="img" aria-label={`${porcentaje} % usado`}>
      <i style={{ width: `${Math.min(100, Math.max(porcentaje, gastado > 0 ? 2 : 0))}%` }} />
    </span>
  );
}

/** Gastar justo lo de una categoría, como el arriendo, es haberlo cumplido, no una alarma. */
const ejecutado = (e: EstadoPresupuesto): boolean => e.queda === 0 && e.presupuesto.categoriaId !== null;

export const Medidor = ({ e }: { e: EstadoPresupuesto }) => <Barra porcentaje={e.porcentaje} gastado={e.gastado} nivel={ejecutado(e) ? 'listo' : e.nivel} />;

const NIVEL = { 0: '', 50: 'Pasaste la mitad', 80: 'Queda poco', 100: 'Se acabó' } as const;

export function AvisoNivel({ e }: { e: EstadoPresupuesto }) {
  if (!e.nivel) return null;
  if (ejecutado(e)) return <span class="aviso-nivel nivel-listo"><CircleCheck size={16} aria-hidden="true" />Completo</span>;
  const Dibujo = e.nivel === 100 ? CircleAlert : TriangleAlert;
  return (
    <span class={`aviso-nivel nivel-${e.nivel}`}>
      {e.nivel > 50 && <Dibujo size={16} aria-hidden="true" />}{e.queda < 0 ? 'Te pasaste' : NIVEL[e.nivel]}
    </span>
  );
}

/** Lo que queda para gastar. Se usa igual en Inicio y en Presupuesto. */
export function QuedaParaGastar({ e }: { e: EstadoPresupuesto }) {
  return (
    <>
      <span class="queda-titulo">{e.queda < 0 ? 'Te pasaste por' : 'Te queda para gastar'} <AvisoNivel e={e} /></span>
      <span class={`queda cifra ${e.queda < 0 ? 'pasado' : ''}`}>{formatearPesos(Math.abs(e.queda))}</span>
      <Medidor e={e} />
      <span class="queda-detalle">
        <span>Gastaste {formatearPesos(e.gastado)} de {formatearPesos(e.presupuesto.monto)}</span><span class="cifra">{e.porcentaje}&nbsp;%</span>
      </span>
      <small>{e.porDia > 0 ? `${formatearPesos(e.porDia)} por día hasta el ${fechaCorta(e.rango.hasta)}` : `Hasta el ${fechaCorta(e.rango.hasta)}`}</small>
    </>
  );
}

/** Una categoría con su barra. Se usa igual en Inicio y en Presupuesto. */
function ItemPresupuesto({ e }: { e: EstadoPresupuesto }) {
  const c = datosActuales().categorias.find((x) => x.id === e.presupuesto.categoriaId)!;
  const total = formatearPesos(e.presupuesto.monto);
  return (
    <>
      <Ficha icono={c.icono} color={c.color} />
      <span class="fila-texto">
        <span class="fila-doble"><strong>{c.nombre}</strong><AvisoNivel e={e} /></span>
        <Medidor e={e} />
        <small>
          {e.queda < 0 ? `${formatearPesos(-e.queda)} de más, de ${total}` : e.queda === 0 ? `Gastaste los ${total}` : `Quedan ${formatearPesos(e.queda)} de ${total}`}
          {e.presupuesto.periodo === 'semanal' ? ' esta semana' : ''}
        </small>
      </span>
    </>
  );
}

let panelAbierto = false;

/** En Inicio: una sola barra y cuántas categorías ya se completaron. Al tocarla se abre el detalle. */
export function PanelPresupuesto({ lista }: { lista: EstadoPresupuesto[] }) {
  const [abierto, setAbierto] = useState(panelAbierto);
  const id = useId();
  const r = resumirPresupuesto(lista);
  const n = r.items.length;
  const nivel = r.queda < 0 ? 100 : r.general ? r.general.nivel : r.ejecutados === n ? 'listo' : 0;
  return (
    <section class="panel-presupuesto" aria-label="Presupuesto">
      <button type="button" aria-expanded={abierto} aria-controls={id} onClick={() => { panelAbierto = !abierto; setAbierto(!abierto); }}>
        <span class="panel-nombre">
          <Burbuja tono="coral"><Gauge size={19} /></Burbuja><strong>Presupuesto</strong><b class="cifra">{r.porcentaje}&nbsp;%</b><ChevronDown size={20} aria-hidden="true" />
        </span>
        <Barra porcentaje={r.porcentaje} gastado={r.gastado} nivel={nivel} />
        <span class="panel-pie">
          <span>{r.ejecutados} de {n} {n === 1 ? 'ítem ejecutado' : 'ítems ejecutados'}{r.pasados > 0 && <b> · {r.pasados} {r.pasados === 1 ? 'se pasó' : 'se pasaron'}</b>}</span>
          <span class="cifra">{r.queda < 0 ? 'Te pasaste' : 'Quedan'} {formatearPesos(Math.abs(r.queda))}</span>
        </span>
      </button>
      <div id={id} hidden={!abierto}>
        {abierto && (
          <>
            <p>
              Gastaste {formatearPesos(r.gastado)} de {formatearPesos(r.monto)}.
              {r.general && r.general.porDia > 0 && ` Puedes gastar ${formatearPesos(r.general.porDia)} por día hasta el ${fechaCorta(r.general.rango.hasta)}.`}
            </p>
            {r.items.map((e) => (
              <a key={e.presupuesto.id} class="fila alta" href={`#/movimientos?${new URLSearchParams({ tipo: 'gasto', categoriaId: e.presupuesto.categoriaId!, desde: e.rango.desde, hasta: e.rango.hasta })}`}>
                <ItemPresupuesto e={e} />
              </a>
            ))}
            <a class="fila menu" href="#/presupuesto"><span class="fila-texto"><strong>Cambiar presupuesto</strong></span><ChevronRight size={20} aria-hidden="true" /></a>
          </>
        )}
      </div>
    </section>
  );
}

export function Presupuestos() {
  const datos = useDatos();
  const dia = hoy();
  const [editar, setEditar] = useState<Presupuesto | 'general' | 'categoria' | null>(null);
  const lista = useMemo(() => estados(datos, dia), [datos, dia]);
  const general = lista.find((e) => e.presupuesto.categoriaId === null);
  const categorias = lista.filter((e) => e !== general);
  const mes = rangoPeriodo('mensual', dia, datos.ajustes.diaInicioMes);
  const rango = general?.rango ?? mes;
  const fijos = gastoFijo(datos.movimientos, rango);
  const porClasificar = pendientes(datos).length;
  const recurrentes = datos.recurrentes.filter((r) => !r.pausado).length;
  const suma = categorias.reduce((t, e) => t + (e.presupuesto.periodo === general?.presupuesto.periodo ? e.presupuesto.monto : 0), 0);

  return (
    <main class="pantalla">
      <Encabezado titulo="Presupuesto" atras="" />
      {general ? (
        <button type="button" class="tarjeta-queda" onClick={() => setEditar(general.presupuesto)} aria-label="Cambiar el presupuesto general"><QuedaParaGastar e={general} /></button>
      ) : (
        <Vacio>
          <p>Pon cuánto quieres gastar y verás cuánto te queda cada día. Los gastos fijos, como el arriendo, no descuentan.</p>
          <button type="button" class="boton principal" onClick={() => setEditar('general')}>Poner presupuesto general</button>
        </Vacio>
      )}
      {general && (
        <p class="ayuda">
          {fijos > 0 ? `Aparte van ${formatearPesos(fijos)} en gastos fijos, que no descuentan.` : 'Marca un gasto como fijo para que no descuente de aquí.'}
          {datos.cuentas.some((c) => c.tipo === 'tarjeta' && !c.archivada) && ' Lo que compras con tarjeta descuenta el mismo día, para avisarte a tiempo. El pago no descuenta otra vez.'}
          {porClasificar > 0 && <> Falta contar {porClasificar === 1 ? '1 movimiento' : `${porClasificar} movimientos`} <a href="#/pendientes">por clasificar</a>.</>}
        </p>
      )}

      <section>
        <div class="seccion"><h2>Por categoría</h2></div>
        {categorias.length > 0 && (
          <div class="grupo">
            {categorias.map((e) => (
              <button key={e.presupuesto.id} type="button" class="fila alta" onClick={() => setEditar(e.presupuesto)}><ItemPresupuesto e={e} /></button>
            ))}
          </div>
        )}
        {general && suma > general.presupuesto.monto && <p class="ayuda">Tus categorías suman {formatearPesos(suma)}, más que el presupuesto general.</p>}
        <button type="button" class="boton ancho" onClick={() => setEditar('categoria')}><Plus size={18} /> Agregar categoría</button>
      </section>

      <section>
        <div class="seccion"><h2>Lo que se repite</h2></div>
        <div class="grupo">
          <a class="fila menu" href="#/recurrentes">
            <Burbuja tono="violeta"><CalendarClock size={19} /></Burbuja>
            <span class="fila-texto">
              <strong>Recurrentes</strong>
              <small>{recurrentes ? `${recurrentes === 1 ? '1 activo' : `${recurrentes} activos`} · ${formatearPesos(resumirRecurrentes(datos.recurrentes, dia).alMes)} al mes` : 'Gastos fijos, suscripciones y salario'}</small>
            </span>
            <ChevronRight size={20} aria-hidden="true" />
          </a>
        </div>
      </section>

      <section>
        <div class="seccion"><h2>Mi mes</h2></div>
        <div class="grupo">
          <Selector
            etiqueta="Empieza el" valor={String(datos.ajustes.diaInicioMes)}
            opciones={Array.from({ length: 31 }, (_, i) => ({ valor: String(i + 1), texto: i === 30 ? 'Último día del mes' : `Día ${i + 1}` }))}
            onCambio={(v) => aplicar([{ almacen: 'ajustes', antes: datos.ajustes, despues: { ...datos.ajustes, diaInicioMes: Number(v) } }], 'Cambió el inicio de tu mes.')}
          />
        </div>
        <p class="ayuda">Elige el día en que te pagan. Este va del {fechaCorta(mes.desde)} al {fechaCorta(mes.hasta)}. La semana siempre va de lunes a domingo.</p>
      </section>

      {editar && <FormPresupuesto inicial={editar} onCerrar={() => setEditar(null)} />}
    </main>
  );
}

function FormPresupuesto({ inicial, onCerrar }: { inicial: Presupuesto | 'general' | 'categoria'; onCerrar: () => void }) {
  const datos = datosActuales();
  const previo = typeof inicial === 'string' ? null : inicial;
  const general = inicial === 'general' || previo?.categoriaId === null;
  const [categoriaId, setCategoriaId] = useState<string | null>(previo?.categoriaId ?? null);
  const [monto, setMonto] = useState(previo?.monto ?? 0);
  const [periodo, setPeriodo] = useState<Periodo>(previo?.periodo ?? 'mensual');
  const [errores, setErrores] = useState<{ monto?: string; categoria?: string }>({});
  const categoria = datos.categorias.find((c) => c.id === categoriaId);
  const libres = datos.categorias.filter((c) => c.tipo === 'gasto' && !c.archivada && !datos.presupuestos.some((p) => p.categoriaId === c.id)).sort(porNombre);
  const promedio = useMemo(() => (general || categoriaId ? promedioVariable(datos, periodo, categoriaId, hoy()) : null), [periodo, categoriaId]);
  const propuesto = promedio && Math.ceil(promedio.monto / 1000_00) * 1000_00;

  const guardar = async () => {
    const e = {
      ...(!general && !categoriaId && { categoria: 'Elige una categoría.' }),
      ...(!(esMontoValido(monto) && monto > 0) && { monto: 'Escribe un monto mayor que cero.' }),
    };
    if (Object.keys(e).length) return setErrores(e);
    const id = general ? ID_GENERAL : categoriaId!;
    const despues: Presupuesto = { id, categoriaId: general ? null : categoriaId, monto, periodo, creado: previo?.creado ?? new Date().toISOString() };
    if (await aplicar([{ almacen: 'presupuestos', antes: previo, despues }], 'Presupuesto guardado.')) onCerrar();
  };
  const quitar = async () => {
    if (previo && await aplicar([{ almacen: 'presupuestos', antes: previo, despues: null }], 'Presupuesto eliminado.')) onCerrar();
  };
  return (
    <Hoja titulo={general ? 'Presupuesto general' : previo ? `Presupuesto de ${categoria?.nombre}` : 'Presupuesto por categoría'} onCerrar={onCerrar}>
      <Segmentado etiqueta="Cada cuánto" valor={periodo} onCambio={setPeriodo} opciones={[{ valor: 'mensual', texto: 'Cada mes' }, { valor: 'semanal', texto: 'Cada semana' }]} />
      <div class="grupo">
        {!general && !previo && (
          <SelectorCategoria tipo="gasto" valor={categoriaId} categorias={libres} error={errores.categoria} onCambio={(v) => { setCategoriaId(v); setErrores({}); }} />
        )}
        <CampoMonto etiqueta="Quiero gastar" valor={monto} error={errores.monto} onCambio={(v) => { setMonto(v); setErrores({}); }} />
      </div>
      {promedio && propuesto && (
        <div class="ayuda con-boton">
          <span>
            Sin contar fijos, gastaste {formatearPesos(promedio.monto)} {promedio.periodos === 1
              ? (periodo === 'mensual' ? 'el mes pasado' : 'la semana pasada')
              : `en promedio, en ${periodo === 'mensual' ? `los últimos ${promedio.periodos} meses` : `las últimas ${promedio.periodos} semanas`}`}.
          </span>
          {monto !== propuesto && <button type="button" class="boton" onClick={() => { setMonto(propuesto); setErrores({}); }}>Usar {formatearPesos(propuesto)}</button>}
        </div>
      )}
      <div class="acciones">
        <button type="button" class="boton principal" onClick={guardar}>Guardar presupuesto</button>
        {previo && <button type="button" class="boton peligro" onClick={quitar}>Quitar presupuesto</button>}
      </div>
    </Hoja>
  );
}
