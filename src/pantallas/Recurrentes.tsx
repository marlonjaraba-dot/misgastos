import { useMemo, useState } from 'preact/hooks';
import { CalendarClock, Plus } from 'lucide-preact';
import { diasEntre, fechaCorta, hoy } from '../dominio/fechas';
import { formatearConSigno, formatearPesos } from '../dominio/montos';
import { NOMBRE_FRECUENCIA, NOMBRE_MEDIO } from '../dominio/nombres';
import { porNombre, porOrden } from '../dominio/operaciones';
import {
  enlazar, guardarRecurrente, nuevoRecurrente, omitir, pausar, porConfirmar, registrar, resumirRecurrentes, siguienteFecha, validarRecurrente,
  vincular, type ErroresRecurrente, type PorConfirmar,
} from '../dominio/recurrentes';
import { FRECUENCIAS, MEDIOS, type Datos, type Medio, type Movimiento, type Recurrente } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { CampoMonto, CampoTexto, Encabezado, Hoja, Segmentado, Selector, Vacio } from '../ui/basicos';
import { describir } from '../ui/fila';
import { Ficha } from '../ui/iconos';
import { ir, volver } from '../ui/ruta';
import { SelectorCategoria } from './Categorias';

/** "hoy", "mañana", "en 5 días" o la fecha. */
export function cuando(fecha: string, dia: string): string {
  const dias = diasEntre(dia, fecha);
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  return dias > 1 && dias <= 7 ? `en ${dias} días` : fechaCorta(fecha);
}

export function FilaRecurrente({ r, detalle, datos, onClick }: { r: Recurrente; detalle: string; datos: Datos; onClick?: () => void }) {
  const c = datos.categorias.find((x) => x.id === r.categoriaId);
  const contenido = (
    <>
      <Ficha icono={c?.icono ?? 'puntos'} color={c?.color ?? 'gris'} />
      <span class="fila-texto"><strong>{r.contraparte}</strong><small>{detalle}</small></span>
      <span class={`fila-monto cifra ${r.tipo === 'ingreso' ? 'entra' : ''}`}>{formatearConSigno(r.tipo === 'ingreso' ? r.monto : -r.monto)}</span>
    </>
  );
  return onClick ? <button type="button" class="fila" onClick={onClick}>{contenido}</button> : <a class="fila" href="#/recurrentes">{contenido}</a>;
}

/** Llegó la fecha: se registra, se enlaza con el que ya estaba o se omite. */
export function ConfirmarRecurrente({ p: { recurrente: r, parecido }, datos }: { p: PorConfirmar; datos: Datos }) {
  const dia = hoy();
  const verbo = r.tipo === 'ingreso' ? 'Recibiste' : 'Pagaste';
  const vence = diasEntre(r.proxima, dia);
  return (
    <section class="parecido" aria-label={`Recurrente por confirmar: ${r.contraparte}`}>
      <p><CalendarClock size={20} aria-hidden="true" /> <strong>{parecido ? `¿Ya registraste ${r.contraparte}?` : `¿${verbo} ${r.contraparte}?`}</strong></p>
      <p>{formatearPesos(r.monto)}, {vence === 0 ? 'toca hoy' : `tocaba el ${fechaCorta(r.proxima)}`}.</p>
      {parecido && <p>Tienes «{describir(parecido, datos).titulo}» por {formatearPesos(parecido.monto)} del {fechaCorta(parecido.fecha)}. Puede ser el mismo.</p>}
      <div class="botonera">
        {parecido ? (
          <>
            <button type="button" class="boton" onClick={() => aplicar(vincular(r, parecido, datos.movimientos), 'Quedó como tu recurrente.')}>Sí, es ese</button>
            <button type="button" class="boton" onClick={() => aplicar(registrar(r, datos), 'Registrado aparte.')}>No, es otro</button>
          </>
        ) : (
          <>
            <button type="button" class="boton" onClick={() => aplicar(registrar(r, datos), `${r.contraparte}: registrado.`)}>Sí, registrar</button>
            <button type="button" class="boton" onClick={() => ir(`nuevo?recurrente=${r.id}`)}>Otro monto</button>
          </>
        )}
        <button type="button" class="boton" onClick={() => aplicar(omitir(r), 'Esta vez no se registró.')}>Esta vez no</button>
      </div>
    </section>
  );
}

export function Recurrentes({ desde }: { desde: string | null }) {
  const datos = useDatos();
  const dia = hoy();
  const base = datos.movimientos.find((m) => m.id === desde && (m.tipo === 'gasto' || m.tipo === 'ingreso')) ?? null;
  const [editar, setEditar] = useState<Recurrente | 'nuevo' | null>(base ? 'nuevo' : null);
  const porResponder = useMemo(() => porConfirmar(datos, dia), [datos, dia]);
  const resumen = useMemo(() => resumirRecurrentes(datos.recurrentes, dia), [datos, dia]);
  const orden = [...datos.recurrentes].sort((a, b) => a.proxima.localeCompare(b.proxima) || a.contraparte.localeCompare(b.contraparte, 'es'));
  const activos = orden.filter((r) => !r.pausado);
  const enPausa = orden.filter((r) => r.pausado);
  const fila = (r: Recurrente) => (
    <FilaRecurrente key={r.id} r={r} datos={datos} onClick={() => setEditar(r)}
      detalle={r.pausado ? NOMBRE_FRECUENCIA[r.frecuencia] : `${NOMBRE_FRECUENCIA[r.frecuencia]} · ${r.proxima <= dia ? 'por confirmar' : cuando(r.proxima, dia)}`} />
  );
  return (
    <main class="pantalla">
      <Encabezado titulo="Recurrentes" atras="presupuesto" />
      {porResponder.map((p) => <ConfirmarRecurrente key={`${p.recurrente.id}${p.recurrente.proxima}`} p={p} datos={datos} />)}
      {activos.length > 0 && (
        <dl class="totales">
          <div><dt>Por pagar este mes</dt><dd class="cifra">{formatearPesos(resumen.porPagar)}</dd></div>
          {resumen.porRecibir > 0 && <div><dt>Por recibir este mes</dt><dd class="cifra">{formatearPesos(resumen.porRecibir)}</dd></div>}
          <div><dt>Gastos en un mes promedio</dt><dd class="cifra">{formatearPesos(resumen.alMes)}</dd></div>
        </dl>
      )}
      {orden.length === 0 && (
        <Vacio><p>Agrega lo que se repite, como arriendo, internet, suscripciones o salario. La app lo registra en su fecha, una sola vez.</p></Vacio>
      )}
      {activos.length > 0 && <div class="grupo">{activos.map(fila)}</div>}
      <button type="button" class={`boton ancho ${orden.length ? '' : 'principal'}`} onClick={() => setEditar('nuevo')}><Plus size={18} /> Agregar recurrente</button>
      {enPausa.length > 0 && (
        <section>
          <div class="seccion"><h2>En pausa</h2></div>
          <div class="grupo atenuado">{enPausa.map(fila)}</div>
        </section>
      )}
      {editar && (
        <FormRecurrente
          previo={editar === 'nuevo' ? null : editar} base={editar === 'nuevo' ? base : null}
          onCerrar={() => (base ? volver('recurrentes') : setEditar(null))} onListo={() => (base ? ir('recurrentes') : setEditar(null))}
        />
      )}
    </main>
  );
}

function FormRecurrente({ previo, base, onCerrar, onListo }: { previo: Recurrente | null; base: Movimiento | null; onCerrar: () => void; onListo: () => void }) {
  const datos = datosActuales();
  const dia = hoy();
  const [r, setR] = useState<Recurrente>(() => previo ?? nuevoRecurrente(datos, dia, base));
  const [errores, setErrores] = useState<ErroresRecurrente>({});
  const cambiar = (parcial: Partial<Recurrente>) => { setR((x) => ({ ...x, ...parcial })); setErrores({}); };
  const siguientes = useMemo(() => {
    if (!r.proxima) return [];
    const uno = siguienteFecha(r.proxima, r.frecuencia, r.dia);
    return [uno, siguienteFecha(uno, r.frecuencia, r.dia)];
  }, [r.proxima, r.frecuencia, r.dia]);

  const guardar = async () => {
    const e = validarRecurrente(r, previo, datosActuales(), dia);
    if (Object.keys(e).length) return setErrores(e);
    const cambios = guardarRecurrente(r, previo, datosActuales(), dia);
    if (base) cambios.push(...enlazar(r, base, datosActuales().movimientos));
    if (await aplicar(cambios, previo ? 'Cambios guardados.' : 'Recurrente guardado.')) onListo();
  };
  const alternar = async () => {
    if (await aplicar([{ almacen: 'recurrentes', antes: previo, despues: pausar(previo!, !previo!.pausado, dia) }], previo!.pausado ? 'Recurrente reanudado.' : 'Recurrente en pausa.')) onListo();
  };
  const eliminar = async () => {
    if (await aplicar([{ almacen: 'recurrentes', antes: previo, despues: null }], 'Recurrente eliminado. Lo ya registrado se conserva.')) onListo();
  };
  const opciones = <T extends { id: string; nombre: string; orden: number; archivada: boolean }>(lista: T[], elegida: string) =>
    lista.filter((x) => !x.archivada || x.id === elegida).sort((a, b) => porOrden(a as never, b as never)).map((x) => ({ valor: x.id, texto: x.nombre }));
  return (
    <Hoja titulo={previo ? 'Editar recurrente' : 'Nuevo recurrente'} onCerrar={onCerrar}>
      <Segmentado etiqueta="Tipo" valor={r.tipo} onCambio={(tipo) => cambiar({ tipo, ...(tipo !== r.tipo && { categoriaId: '' }) })}
        opciones={[{ valor: 'gasto', texto: 'Gasto' }, { valor: 'ingreso', texto: 'Ingreso' }]} />
      <div class="grupo">
        <CampoTexto etiqueta="Nombre" placeholder={r.tipo === 'gasto' ? 'Arriendo, internet…' : 'Salario, arriendo…'} maxLength={80} value={r.contraparte} error={errores.contraparte} onCambio={(contraparte) => cambiar({ contraparte })} />
        <CampoMonto etiqueta="Monto" valor={r.monto} error={errores.monto} onCambio={(monto) => cambiar({ monto })} />
        <SelectorCategoria tipo={r.tipo} valor={r.categoriaId || null} error={errores.categoria} onCambio={(categoriaId) => cambiar({ categoriaId })}
          categorias={datos.categorias.filter((c) => c.tipo === r.tipo && (!c.archivada || c.id === r.categoriaId)).sort(porNombre)} />
        <Selector etiqueta="Cuenta" valor={r.cuentaId || null} error={errores.cuenta} onCambio={(cuentaId) => cambiar({ cuentaId })} opciones={opciones(datos.cuentas, r.cuentaId)} />
        <Selector etiqueta="Medio" vacio="Sin definir" valor={r.medio} onCambio={(medio) => cambiar({ medio: (medio as string) ? medio as Medio : null })}
          opciones={MEDIOS.map((m) => ({ valor: m, texto: NOMBRE_MEDIO[m] }))} />
      </div>
      <div class="grupo">
        <Selector etiqueta="Se repite" valor={r.frecuencia} onCambio={(frecuencia) => cambiar({ frecuencia })} opciones={FRECUENCIAS.map((f) => ({ valor: f, texto: NOMBRE_FRECUENCIA[f] }))} />
        <CampoTexto etiqueta="Próxima fecha" type="date" value={r.proxima} error={errores.proxima} onCambio={(proxima) => cambiar({ proxima, dia: Number(proxima.slice(8)) || r.dia })} />
      </div>
      {siguientes.length > 0 && <p class="ayuda">Después, el {fechaCorta(siguientes[0]!)} y el {fechaCorta(siguientes[1]!)}.</p>}
      <div class="grupo">
        <label class="interruptor">
          <span><strong>Registrarlo solo</strong><small>{r.automatico ? 'Al abrir la app en esa fecha' : 'La app te pregunta en esa fecha'}</small></span>
          <input type="checkbox" role="switch" checked={r.automatico} onChange={(e) => cambiar({ automatico: e.currentTarget.checked })} />
        </label>
        {r.tipo === 'gasto' && (
          <label class="interruptor">
            <span><strong>Gasto fijo</strong><small>Suma al total, pero no descuenta del presupuesto</small></span>
            <input type="checkbox" role="switch" checked={r.fijo} onChange={(e) => cambiar({ fijo: e.currentTarget.checked })} />
          </label>
        )}
      </div>
      <div class="acciones">
        <button type="button" class="boton principal" onClick={guardar}>{previo ? 'Guardar cambios' : 'Guardar recurrente'}</button>
        {previo && (
          <div class="par">
            <button type="button" class="boton" onClick={alternar}>{previo.pausado ? 'Reanudar' : 'Pausar'}</button>
            <button type="button" class="boton peligro" onClick={eliminar}>Eliminar</button>
          </div>
        )}
      </div>
    </Hoja>
  );
}
