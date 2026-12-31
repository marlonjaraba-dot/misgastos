import type { ComponentChildren } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { ArrowLeftRight, Check, ChevronRight, CircleCheck, ClipboardCopy, FileUp, TriangleAlert, X } from 'lucide-preact';
import { esBilletera, nombreBanco } from '../dominio/bancos';
import { devueltoPorGasto } from '../dominio/calculos';
import {
  clasificarGrupo, contraparteDe, cuentaDelExtracto, gruposSinClasificar, montoCorregido, pasarAPropias, planearVarios,
  type GrupoSinClasificar, type Plan, type PorImportar, type Repetida,
} from '../dominio/conciliar';
import { leerExtracto, muestraSinDatos, voltear, type FilaExtracto } from '../dominio/extractos';
import { fechaCorta, hoy, mesCorto, mesDe, nombreMes, sumarDias } from '../dominio/fechas';
import { formatearConSigno, formatearPesos } from '../dominio/montos';
import { porNombre, porOrden } from '../dominio/operaciones';
import type { Cuenta, Datos, ExtractoGuardado } from '../dominio/tipos';
import { ClavePdf, leerPdf, PdfIlegible } from '../datos/pdf';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { avisar } from '../ui/avisos';
import { CampoTexto, Encabezado, Hoja, Selector, Vacio } from '../ui/basicos';
import { FilaMovimiento } from '../ui/fila';
import { Ficha, IconoCuenta } from '../ui/iconos';
import { ir } from '../ui/ruta';
import { FormCuenta } from './Cuentas';
import { FormCategoria } from './Categorias';
import { ElegirCategoria } from './Formulario';

interface Leido extends PorImportar { archivo: string; muestra: string; /** Se importa aunque no cuadre. */ igual: boolean }
const noCuadra = (l: Leido): boolean => !!l.extracto.diferencia;
const seImporta = (l: Leido): boolean => !noCuadra(l) || l.igual;
interface Fallido { archivo: string; motivo: string; muestra: string | null }
interface Pregunta { archivo: string; incorrecta: boolean; responder: (clave: string | null) => void }

/** "Octubre de 2025" si cubre ese mes; los bancos a veces cuentan desde el último día del anterior. */
function periodo({ desde, hasta }: { desde: string; hasta: string }): string {
  const mes = hasta.slice(0, 7);
  if (hasta === mesDe(hasta).hasta && desde <= `${mes}-05` && desde >= sumarDias(`${mes}-01`, -3)) return nombreMes(hasta);
  return `${fechaCorta(desde)} – ${fechaCorta(hasta)} de ${hasta.slice(0, 4)}`;
}
const cuantos = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
const sirve = (c: Cuenta): boolean => !c.archivada && (c.tipo === 'banco' || c.tipo === 'billetera');

export function Extractos() {
  const datos = useDatos();
  const entrada = useRef<HTMLInputElement>(null);
  const [leyendo, setLeyendo] = useState('');
  const [leidos, setLeidos] = useState<Leido[]>([]);
  const [fallidos, setFallidos] = useState<Fallido[]>([]);
  const [pregunta, setPregunta] = useState<Pregunta | null>(null);
  const [detalle, setDetalle] = useState<number | null>(null);
  const [crear, setCrear] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const { planes } = useMemo(() => planearVarios(leidos, datos), [leidos, datos]);
  const listos = leidos.filter(seImporta);
  const { planes: planesListos, cambios } = useMemo(() => planearVarios(leidos.filter(seImporta), datos), [leidos, datos]);
  const nuevos = planesListos.reduce((n, p) => n + (p ? p.nuevas.length + p.parejas.length : 0), 0);
  const sinCuenta = listos.filter((l) => !l.cuentaId).length;
  const porClasificar = useMemo(() => gruposSinClasificar(datos).reduce((n, g) => n + g.movimientos.length, 0), [datos]);
  const cambiar = (i: number, parcial: Partial<Leido>) => setLeidos((l) => l.map((x, n) => (n === i ? { ...x, ...parcial } : x)));

  const leer = async (archivos: File[]) => {
    let clave: string | undefined;
    const buenos = [...leidos];
    const malos: Fallido[] = [];
    for (const [n, f] of archivos.entries()) {
      setLeyendo(archivos.length > 1 ? `Leyendo ${n + 1} de ${archivos.length}…` : 'Leyendo…');
      try {
        let intento = clave;
        let incorrecta = false;
        for (;;) {
          try {
            const paginas = await leerPdf(f, intento);
            // La misma clave suele servir para todos los de un banco: solo dura mientras se leen.
            clave = intento;
            const extracto = leerExtracto(paginas, hoy());
            if (!extracto) {
              const conTexto = paginas.some((p) => p.length > 0);
              malos.push({ archivo: f.name, motivo: conTexto ? 'No encontré movimientos en este PDF.' : 'Este PDF es una foto. Descárgalo desde la app o la página del banco.', muestra: conTexto ? muestraSinDatos(paginas) : null });
            } else if (buenos.some((b) => b.extracto.desde === extracto.desde && b.extracto.hasta === extracto.hasta && b.extracto.banco === extracto.banco && b.extracto.final === extracto.final)) {
              malos.push({ archivo: f.name, motivo: 'Es el mismo extracto que otro de la lista.', muestra: null });
            } else {
              buenos.push({ archivo: f.name, extracto, cuentaId: cuentaDelExtracto(extracto, datosActuales().cuentas)?.id ?? null, separadas: [], muestra: muestraSinDatos(paginas), igual: false });
            }
            break;
          } catch (e) {
            if (!(e instanceof ClavePdf)) throw e;
            // Si la clave de otro archivo no sirvió, no es que la persona se equivocara con este.
            if (intento !== undefined && intento !== clave) incorrecta = true;
            const escrita = await new Promise<string | null>((responder) => setPregunta({ archivo: f.name, incorrecta, responder }));
            setPregunta(null);
            if (escrita === null) { malos.push({ archivo: f.name, motivo: 'No se abrió: tiene clave.', muestra: null }); break; }
            intento = escrita;
          }
        }
      } catch (e) {
        console.error(e);
        malos.push({ archivo: f.name, motivo: e instanceof PdfIlegible ? e.message : 'No se pudo leer este archivo.', muestra: null });
      }
    }
    setLeidos(buenos.sort((a, b) => a.extracto.desde.localeCompare(b.extracto.desde)));
    setFallidos(malos);
    setLeyendo('');
  };

  const importar = async () => {
    setOcupado(true);
    const ok = await aplicar(cambios, nuevos ? `${cuantos(nuevos, 'movimiento importado', 'movimientos importados')}.` : 'Extracto guardado.');
    setOcupado(false);
    if (!ok) return;
    // Los que no cuadran se quedan: falta decidir qué hacer con ellos.
    const pendientes = leidos.filter((l) => !seImporta(l));
    setLeidos(pendientes);
    setFallidos([]);
    if (!pendientes.length && gruposSinClasificar(datosActuales()).length) ir('extractos/clasificar');
  };

  const copiarMuestra = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      avisar('Muestra copiada. No lleva nombres, números ni montos.');
    } catch {
      avisar('No se pudo copiar.', { tono: 'error' });
    }
  };

  const elegir = (
    <button type="button" class={`boton ancho ${leidos.length ? '' : 'principal'}`} disabled={!!leyendo} onClick={() => entrada.current!.click()}>
      <FileUp size={18} /> {leyendo || (leidos.length ? 'Agregar otro PDF' : 'Elegir PDF')}
    </button>
  );
  const guardados = [...datos.extractos].sort((a, b) => b.desde.localeCompare(a.desde));

  return (
    <main class="pantalla">
      <Encabezado titulo="Extractos" atras="mas" />
      <input ref={entrada} type="file" accept=".pdf,application/pdf" multiple hidden aria-label="Extractos en PDF"
        onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (f.length) void leer(f); }} />

      {!leidos.length && (
        <>
          <p class="ayuda">Sube los extractos en PDF de tus bancos y billeteras para tener el historial de meses anteriores. Puedes elegir varios a la vez. Se leen en este iPhone y el PDF no se guarda.</p>
          {elegir}
        </>
      )}

      {fallidos.map((f) => (
        <div key={f.archivo} class="pregunta fallo">
          <p><TriangleAlert size={18} aria-hidden="true" /> <strong>{f.archivo}</strong></p>
          <p>{f.motivo}</p>
          {f.muestra && (
            <>
              <button type="button" class="boton ancho" onClick={() => copiarMuestra(f.muestra!)}><ClipboardCopy size={18} /> Copiar muestra sin datos</button>
              <p class="ayuda">{SOBRE_MUESTRA}</p>
            </>
          )}
        </div>
      ))}

      {leidos.length > 0 && (
        <>
          <section>
            <div class="seccion"><h2>Revisa antes de importar</h2></div>
            {leidos.map((l, i) => (
              <Tarjeta key={`${l.archivo}-${l.extracto.desde}`} l={l} plan={planes[i]!} datos={datos}
                onCuenta={(id) => (id === NUEVA ? setCrear(i) : cambiar(i, { cuentaId: id, separadas: [] }))}
                onDetalle={() => setDetalle(i)} onMuestra={() => copiarMuestra(l.muestra)} onIgual={(igual) => cambiar(i, { igual })} onQuitar={() => setLeidos(leidos.filter((_, n) => n !== i))} />
            ))}
          </section>
          {elegir}
          <button type="button" class="boton principal ancho" disabled={ocupado || !!leyendo || sinCuenta > 0 || !listos.length} onClick={importar}>
            {ocupado ? 'Importando…' : !listos.length ? 'Importar' : nuevos ? `Importar ${cuantos(nuevos, 'movimiento', 'movimientos')}` : 'Guardar'}
          </button>
          <p class="ayuda">{!listos.length ? 'Un extracto que no cuadra no se importa, para no llenar tu historial de datos equivocados.' : sinCuenta ? 'Elige la cuenta de cada extracto para continuar.' : 'Tus saldos no cambian, y tampoco lo que registraste en otras fechas.'}</p>
        </>
      )}

      {!leidos.length && porClasificar > 0 && (
        <a class="bandeja llena" href="#/extractos/clasificar">
          <span class="contador" aria-hidden="true">{porClasificar}</span>
          <span><strong>Sin clasificar</strong><small>Dile a la app en qué se fueron</small></span><ChevronRight size={20} aria-hidden="true" />
        </a>
      )}

      {!leidos.length && guardados.length > 0 && (
        <section>
          <div class="seccion"><h2>Ya importados</h2></div>
          <div class="grupo">{guardados.map((e) => <Importado key={e.id} e={e} cuenta={datos.cuentas.find((c) => c.id === e.cuentaId)} />)}</div>
        </section>
      )}

      {pregunta && <PedirClave key={`${pregunta.archivo}-${pregunta.incorrecta}`} p={pregunta} />}
      {detalle !== null && planes[detalle] && (
        <Detalle l={leidos[detalle]!} plan={planes[detalle]!} datos={datos} onCerrar={() => setDetalle(null)}
          onVoltear={(n) => cambiar(detalle, { extracto: voltear(leidos[detalle]!.extracto, n), separadas: [] })}
          onSeparar={(n) => { const { separadas: s } = leidos[detalle]!; cambiar(detalle, { separadas: s.includes(n) ? s.filter((x) => x !== n) : [...s, n] }); }} />
      )}
      {crear !== null && (
        <FormCuenta propuesta={cuentaPropuesta(leidos[crear]!)}
          onCreada={(c) => {
            // Los demás meses del mismo banco quedan en la misma cuenta.
            const { banco } = leidos[crear]!.extracto;
            setLeidos((l) => l.map((x, n) => (n === crear || (!x.cuentaId && banco && x.extracto.banco === banco) ? { ...x, cuentaId: c.id, separadas: [] } : x)));
          }} onCerrar={() => setCrear(null)} />
      )}
    </main>
  );
}

const NUEVA = 'nueva';
const SOBRE_MUESTRA = 'Con esa muestra se le puede enseñar a la app a leerlo. Reemplaza letras por x y números por 0.';

function Tarjeta({ l, plan, datos, onCuenta, onDetalle, onMuestra, onIgual, onQuitar }: {
  l: Leido; plan: Plan | null; datos: Datos; onCuenta: (id: string) => void; onDetalle: () => void;
  onMuestra: () => void; onIgual: (igual: boolean) => void; onQuitar: () => void;
}) {
  const { extracto: e } = l;
  const cuenta = datos.cuentas.find((c) => c.id === l.cuentaId);
  const dudas = e.filas.filter((f) => f.duda).length;
  const yaImportado = plan && datos.extractos.some((x) => x.cuentaId === plan.cuenta.id && x.desde === e.desde && x.hasta === e.hasta);
  return (
    <div class="extracto">
      <div class="extracto-cabeza">
        {cuenta ? <IconoCuenta cuenta={cuenta} ficha /> : <Ficha icono="banco" color="gris" />}
        <span class="fila-texto"><strong>{periodo(e)}</strong><small>{l.archivo}</small></span>
        <button type="button" class="icono" aria-label={`Quitar ${l.archivo}`} onClick={onQuitar}><X size={20} /></button>
      </div>
      <div class="grupo">
        <Selector etiqueta="Cuenta" valor={l.cuentaId} onCambio={onCuenta}
          opciones={[...datos.cuentas.filter(sirve).sort(porOrden).map((c) => ({ valor: c.id, texto: c.nombre })), { valor: NUEVA, texto: 'Crear cuenta…' }]} />
      </div>
      {e.diferencia === 0 ? <p class="nota bien"><CircleCheck size={18} aria-hidden="true" /> Cuadra: terminó en {formatearPesos(e.final!)}</p>
        : e.diferencia === null ? <p class="nota alerta"><TriangleAlert size={18} aria-hidden="true" /> No trae saldos, así que no se puede comprobar.</p>
          : <p class="nota alerta"><TriangleAlert size={18} aria-hidden="true" /> No cuadra por {formatearPesos(Math.abs(e.diferencia))}: la app no entendió todo.</p>}
      {dudas > 0 && <p class="nota alerta"><TriangleAlert size={18} aria-hidden="true" /> {cuantos(dudas, 'renglón con dudas', 'renglones con dudas')}</p>}
      {e.sinAnio && <p class="nota alerta"><TriangleAlert size={18} aria-hidden="true" /> El PDF no dice el año. Revisa que las fechas estén bien.</p>}
      {plan && (
        <button type="button" class="fila detalle" onClick={onDetalle}>
          <span class="fila-texto"><strong>Ver movimientos</strong><small>
            {yaImportado && !plan.nuevas.length && !plan.parejas.length ? 'Ya lo habías importado' : [
              cuantos(plan.nuevas.length, 'nuevo', 'nuevos'),
              plan.repetidas.length > 0 && cuantos(plan.repetidas.length, 'ya estaba', 'ya estaban'),
              plan.parejas.length > 0 && `${plan.parejas.length} entre tus cuentas`,
            ].filter(Boolean).join(' · ')}
          </small></span><ChevronRight size={20} aria-hidden="true" />
        </button>
      )}
      {e.diferencia !== 0 && <button type="button" class="boton ancho" onClick={onMuestra}><ClipboardCopy size={18} /> Copiar muestra sin datos</button>}
      {noCuadra(l) && (
        <>
          <p class="ayuda">{SOBRE_MUESTRA}</p>
          <label class="fila detalle interruptor">
            <span class="fila-texto"><strong>Importar aunque no cuadre</strong><small>Solo lo que la app sí entendió</small></span>
            <input type="checkbox" role="switch" checked={l.igual} onChange={(ev) => onIgual(ev.currentTarget.checked)} />
          </label>
        </>
      )}
    </div>
  );
}

function Importado({ e, cuenta }: { e: ExtractoGuardado; cuenta: Cuenta | undefined }) {
  const consulta = new URLSearchParams({ cuentaId: e.cuentaId, desde: e.desde, hasta: e.hasta });
  return (
    <a class="fila" href={`#/movimientos?${consulta}`}>
      {cuenta ? <IconoCuenta cuenta={cuenta} ficha /> : <Ficha icono="banco" color="gris" />}
      <span class="fila-texto"><strong>{periodo(e)}</strong><small>{cuenta?.nombre ?? 'Cuenta eliminada'} · {cuantos(Object.keys(e.vistos).length, 'movimiento', 'movimientos')}</small></span>
      <ChevronRight size={18} aria-hidden="true" />
    </a>
  );
}

/** Lo que se propone al crear la cuenta de un extracto. */
function cuentaPropuesta({ extracto: { banco } }: Leido): { nombre: string; tipo: 'banco' | 'billetera' } {
  return { nombre: banco ? nombreBanco(banco) : '', tipo: banco && esBilletera(banco) ? 'billetera' : 'banco' };
}

function PedirClave({ p }: { p: Pregunta }) {
  const [clave, setClave] = useState('');
  return (
    <Hoja titulo="El PDF tiene clave" onCerrar={() => p.responder(null)}>
      <form onSubmit={(e) => { e.preventDefault(); if (clave) p.responder(clave); }}>
        <p class="ayuda">{p.archivo}</p>
        <div class="grupo"><CampoTexto etiqueta="Clave" type="password" autocomplete="off" value={clave} error={p.incorrecta ? 'Esa clave no abre el PDF.' : undefined} onCambio={setClave} /></div>
        <p class="ayuda">Casi siempre es tu número de documento. Solo se usa para abrir el PDF: no se guarda.</p>
        <div class="acciones">
          <button type="submit" class="boton principal" disabled={!clave}>Abrir</button>
          <button type="button" class="boton" onClick={() => p.responder(null)}>Omitir este PDF</button>
        </div>
      </form>
    </Hoja>
  );
}

function Renglon({ f, nota, children }: { f: FilaExtracto; nota?: string; children?: ComponentChildren }) {
  return (
    <div class="fila renglon">
      <span class="fila-texto"><strong>{contraparteDe(f.descripcion)}</strong><small>{fechaCorta(f.fecha)} · {nota ?? f.descripcion}</small></span>
      <span class={`fila-monto cifra ${f.monto > 0 ? 'entra' : ''}`}>{formatearConSigno(f.monto)}</span>
      {children}
    </div>
  );
}

/** Qué pasa con algo que ya habías anotado. */
function notaRepetida(r: Repetida, devuelto: Map<string, number>): string | undefined {
  if (montoCorregido(r, devuelto) !== null) return `se corrigen los centavos: tenías ${formatearPesos(r.movimiento.monto)}`;
  return r.movimiento.fecha === r.fila.fecha ? undefined : `lo anotaste el ${fechaCorta(r.movimiento.fecha)}`;
}

function Detalle({ l, plan, datos, onVoltear, onSeparar, onCerrar }: {
  l: Leido; plan: Plan; datos: Datos; onVoltear: (fila: number) => void; onSeparar: (fila: number) => void; onCerrar: () => void;
}) {
  const { filas } = l.extracto;
  const nombre = (id: string) => datos.cuentas.find((c) => c.id === id)?.nombre ?? 'otra cuenta';
  const dudas = filas.flatMap((f, i) => (f.duda ? [{ f, i }] : []));
  const nuevas = plan.nuevas.filter((f) => !f.duda);
  const devuelto = devueltoPorGasto(datos.movimientos);
  return (
    <Hoja titulo={periodo(l.extracto)} onCerrar={onCerrar}>
      {dudas.length > 0 && (
        <section>
          <h3>Revisa estos</h3>
          <p class="ayuda">No es seguro si entraron o salieron. Toca el botón para cambiarlo.</p>
          <div class="grupo">{dudas.map(({ f, i }) => <Renglon key={i} f={f}><button type="button" class="boton chico" onClick={() => onVoltear(i)}>{f.monto > 0 ? 'Entró' : 'Salió'}</button></Renglon>)}</div>
        </section>
      )}
      {plan.parejas.length > 0 && (
        <section>
          <h3>Entre tus cuentas</h3>
          <p class="ayuda">El mismo valor salió de una cuenta y entró a otra. No cuentan como gasto ni ingreso.</p>
          <div class="grupo">
            {plan.parejas.map(({ fila, otro }) => {
              const i = filas.indexOf(fila);
              const aparte = l.separadas.includes(i);
              return (
                <Renglon key={i} f={fila} nota={aparte ? 'Se importa aparte' : fila.monto > 0 ? `Viene de ${nombre(otro.cuentaId)}` : `Va para ${nombre(otro.cuentaId)}`}>
                  <button type="button" class="boton chico" aria-pressed={aparte} onClick={() => onSeparar(i)}>{aparte ? 'Unir' : 'Separar'}</button>
                </Renglon>
              );
            })}
          </div>
        </section>
      )}
      {nuevas.length > 0 && <section><h3>Nuevos</h3><div class="grupo">{nuevas.map((f, i) => <Renglon key={i} f={f} />)}</div></section>}
      {plan.repetidas.length > 0 && <section><h3>Ya estaban en la app</h3><div class="grupo">{plan.repetidas.map((r, i) => <Renglon key={i} f={r.fila} nota={notaRepetida(r, devuelto)} />)}</div></section>}
      {plan.soloEnApp.length > 0 && (
        <section>
          <h3>Están en la app, pero no en el extracto</h3>
          <p class="ayuda">Se quedan como están. Revisa que sean de esta cuenta.</p>
          <div class="grupo">{plan.soloEnApp.map((m) => <FilaMovimiento key={m.id} m={m} datos={datos} devuelto={devuelto} conFecha />)}</div>
        </section>
      )}
      {plan.sinGmf && <p class="ayuda">En este extracto el banco no cobró 4x1000. Si la cuenta está exenta, márcala en Cuentas.</p>}
    </Hoja>
  );
}

/** Lo que llegó de los extractos, junto por comercio, para clasificarlo de una vez. */
export function ClasificarExtractos() {
  const datos = useDatos();
  const grupos = useMemo(() => gruposSinClasificar(datos), [datos]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [todos, setTodos] = useState(false);
  const sugeridos = grupos.filter((g) => g.sugerida);
  const total = grupos.reduce((n, g) => n + g.movimientos.length, 0);
  const actual = grupos.find((g) => g.clave === abierto);
  const lista = todos ? grupos : grupos.slice(0, 40);
  const aceptar = (varios: GrupoSinClasificar[]) => {
    const n = varios.reduce((s, g) => s + g.movimientos.length, 0);
    return aplicar(varios.flatMap((g) => clasificarGrupo(g, g.sugerida!)), `${cuantos(n, 'movimiento clasificado', 'movimientos clasificados')}${varios.length === 1 ? ` en ${varios[0]!.sugerida!.nombre}` : ''}.`);
  };
  return (
    <main class="pantalla">
      <Encabezado titulo="Sin clasificar" atras="extractos" />
      {!grupos.length ? (
        <Vacio><p>Todo lo de tus extractos quedó clasificado.</p><a class="boton" href="#/estadisticas">Ver en qué se fue</a></Vacio>
      ) : (
        <>
          <p class="ayuda">{cuantos(total, 'movimiento', 'movimientos')} de tus extractos, juntos por comercio o persona. Los de arriba son los que más suman.</p>
          {sugeridos.length > 1 && <button type="button" class="boton principal ancho" onClick={() => aceptar(sugeridos)}><Check size={18} /> Aceptar las {sugeridos.length} sugerencias</button>}
          <div class="grupo">
            {lista.map((g) => (
              <div key={g.clave} class="fila-editable renglon">
                <button type="button" class="fila" onClick={() => setAbierto(g.clave)}>
                  <Ficha icono={g.sugerida?.icono ?? 'puntos'} color={g.sugerida?.color ?? 'gris'} />
                  <span class="fila-texto"><strong>{g.nombre}</strong><small>{g.sugerida ? `¿${g.sugerida.nombre}?` : 'Elige la categoría'}</small></span>
                  <span class={`fila-monto cifra ${g.tipo === 'ingreso' ? 'entra' : ''}`}>{formatearConSigno(g.tipo === 'ingreso' ? g.total : -g.total)}{g.movimientos.length > 1 && <small>{g.movimientos.length} veces</small>}</span>
                </button>
                {g.sugerida
                  ? <button type="button" class="icono aceptar" aria-label={`Clasificar ${g.nombre} en ${g.sugerida.nombre}`} onClick={() => aceptar([g])}><Check size={20} /></button>
                  : <button type="button" class="icono" aria-label={`Elegir categoría de ${g.nombre}`} onClick={() => setAbierto(g.clave)}><ChevronRight size={20} /></button>}
              </div>
            ))}
          </div>
          {lista.length < grupos.length && <button type="button" class="boton ancho" onClick={() => setTodos(true)}>Ver los {grupos.length}</button>}
        </>
      )}
      {actual && <ElegirPara g={actual} datos={datos} onCerrar={() => setAbierto(null)} />}
    </main>
  );
}

const EJEMPLOS = 5;
const SIN_DEVOLVER = new Map<string, number>();

function ElegirPara({ g, datos, onCerrar }: { g: GrupoSinClasificar; datos: Datos; onCerrar: () => void }) {
  const [nueva, setNueva] = useState(false);
  const [propias, setPropias] = useState(false);
  const [todos, setTodos] = useState(false);
  const cuentas = new Set(g.movimientos.map((m) => m.cuentaId));
  const otras = datos.cuentas.filter((c) => !c.archivada && !cuentas.has(c.id)).sort(porOrden);
  const categorias = datos.categorias.filter((c) => c.tipo === g.tipo && !c.archivada).sort(porNombre);
  const recientes = [...g.movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const fechas = recientes.map((m) => m.fecha).reverse();
  const elegir = async (id: string) => {
    const c = datosActuales().categorias.find((x) => x.id === id)!;
    if (await aplicar(clasificarGrupo(g, c), `${cuantos(g.movimientos.length, 'movimiento clasificado', 'movimientos clasificados')} en ${c.nombre}.`)) onCerrar();
  };
  const pasar = async (otra: Cuenta) => {
    if (await aplicar(pasarAPropias(g.movimientos, otra), `${cuantos(g.movimientos.length, 'movimiento quedó', 'movimientos quedaron')} entre tus cuentas.`)) onCerrar();
  };
  if (nueva) return <FormCategoria tipo={g.tipo} onCerrar={() => setNueva(false)} onGuardada={(c) => elegir(c.id)} />;
  return (
    <Hoja titulo={g.nombre} onCerrar={onCerrar}>
      <p class="ayuda">{cuantos(g.movimientos.length, 'movimiento', 'movimientos')} · {formatearPesos(g.total)} · {mesCorto(fechas[0]!)} {fechas[0]!.slice(0, 4)}{fechas[0]!.slice(0, 7) !== fechas.at(-1)!.slice(0, 7) && ` a ${mesCorto(fechas.at(-1)!)} ${fechas.at(-1)!.slice(0, 4)}`}</p>
      {propias ? (
        <>
          <p class="ayuda">{g.tipo === 'gasto' ? '¿A qué cuenta tuya llegó?' : '¿De qué cuenta tuya salió?'}</p>
          <div class="grupo">{otras.map((c) => <button key={c.id} type="button" class="fila" onClick={() => pasar(c)}><IconoCuenta cuenta={c} ficha /><span class="fila-texto"><strong>{c.nombre}</strong></span></button>)}</div>
          <button type="button" class="boton ancho" onClick={() => setPropias(false)}>Volver a las categorías</button>
        </>
      ) : (
        <>
          <ElegirCategoria categorias={categorias} elegida={g.sugerida?.id ?? null} completa onElegir={elegir} onNueva={() => setNueva(true)} />
          {otras.length > 0 && <button type="button" class="boton ancho" onClick={() => setPropias(true)}><ArrowLeftRight size={18} /> Es entre mis cuentas</button>}
          <h3>{g.movimientos.length > EJEMPLOS && !todos ? `Los últimos ${EJEMPLOS}` : 'Cuáles son'}</h3>
          <p class="ayuda">{/^bre-?b\b/i.test(g.nombre) ? 'El banco no dice a quién fueron. ' : ''}Toca uno si va en otra categoría.</p>
          <div class="grupo">{recientes.slice(0, todos ? undefined : EJEMPLOS).map((m) => <FilaMovimiento key={m.id} m={m} datos={datos} devuelto={SIN_DEVOLVER} conFecha />)}</div>
          {!todos && g.movimientos.length > EJEMPLOS && <button type="button" class="boton ancho" onClick={() => setTodos(true)}>Ver los {g.movimientos.length}</button>}
        </>
      )}
    </Hoja>
  );
}
