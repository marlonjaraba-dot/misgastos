import { useMemo, useState } from 'preact/hooks';
import { Search, SlidersHorizontal } from 'lucide-preact';
import { devueltoPorGasto, plegarCargos, resumir } from '../dominio/calculos';
import { mismaEtiqueta, resumirEtiquetas } from '../dominio/etiquetas';
import { deMisCuentas, deTarjetas } from '../dominio/tarjetas';
import { etiquetaDia } from '../dominio/fechas';
import { formatearPesos } from '../dominio/montos';
import { NOMBRE_MEDIO, NOMBRE_TIPO } from '../dominio/nombres';
import { porNombre, porOrden } from '../dominio/operaciones';
import { MEDIOS, TIPOS_MOVIMIENTO, type Movimiento } from '../dominio/tipos';
import { useDatos } from '../datos/tienda';
import { CampoMonto, CampoTexto, Encabezado, Hoja, Selector, Vacio } from '../ui/basicos';
import { FilaMovimiento } from '../ui/fila';
import { filtrar, SIN_FILTROS, SIN_TARJETAS, SOLO_TARJETAS, type Filtros } from '../ui/filtros';

/** Se conservan al abrir un movimiento y volver a la lista. */
let guardados = SIN_FILTROS;
let limiteGuardado = 60;

/** Con `consulta` se abre ya filtrado, sin tocar los filtros que tenías en la pestaña. */
export function Movimientos({ consulta }: { consulta: URLSearchParams }) {
  const datos = useDatos();
  const dirigido = consulta.toString() !== '';
  const [filtros, setFiltros] = useState<Filtros>(() => (dirigido ? { ...SIN_FILTROS, ...Object.fromEntries(consulta) } : guardados));
  const [limite, setLimite] = useState(limiteGuardado);
  const [abierto, setAbierto] = useState(false);
  const cambiar = (parcial: Partial<Filtros>) => {
    const nuevos = { ...filtros, ...parcial };
    if (!dirigido) guardados = nuevos;
    limiteGuardado = 60;
    setFiltros(nuevos);
    setLimite(60);
  };
  const encontrados = useMemo(() => filtrar(datos, filtros), [datos, filtros]);
  const lista = useMemo(() => plegarCargos(encontrados), [encontrados]);
  const devuelto = useMemo(() => devueltoPorGasto(datos.movimientos), [datos]);
  const etiquetas = resumirEtiquetas(datos.movimientos).map((e) => e.nombre).sort((a, b) => a.localeCompare(b, 'es'));

  const dias = new Map<string, Movimiento[]>();
  for (const m of lista.slice(0, limite)) dias.set(m.fecha, [...(dias.get(m.fecha) ?? []), m]);
  const { texto, ...otros } = filtros;
  const activos = Object.values(otros).filter(Boolean).length;

  const { propios, compras } = useMemo(() => ({ propios: deMisCuentas(datos), compras: deTarjetas(datos) }), [datos]);
  const conTarjetas = datos.cuentas.some((c) => c.tipo === 'tarjeta');
  /** Igual que en Inicio: lo que salió de tus cuentas por un lado y lo comprado con tarjeta por el otro. */
  const totales = useMemo(() => {
    const ids = new Set(encontrados.map((m) => m.id));
    const sumar = (lista: Movimiento[], tipo: 'gasto' | 'ingreso') => lista
      .reduce((t, m) => (ids.has(m.id) && m.tipo === tipo ? t + m.monto - (tipo === 'gasto' ? (devuelto.get(m.id) ?? 0) : 0) : t), 0);
    const [gastos, tarjeta, ingresos] = [sumar(propios, 'gasto'), sumar(compras, 'gasto'), sumar(propios, 'ingreso')];
    return [
      (gastos !== 0 || !tarjeta) && `Gastos ${formatearPesos(gastos)}`, tarjeta > 0 && `Compras con tarjeta ${formatearPesos(tarjeta)}`,
      (ingresos > 0 || !tarjeta) && `Ingresos ${formatearPesos(ingresos)}`,
    ].filter(Boolean).join(' · ');
  }, [encontrados, devuelto, propios, compras]);

  return (
    <main class="pantalla">
      <Encabezado titulo={(dirigido && (filtros.etiqueta || filtros.comercio)) || 'Movimientos'} atras={dirigido ? 'estadisticas' : undefined} />
      <div class="busqueda">
        <label>
          <Search size={20} aria-hidden="true" />
          <input
            type="search" placeholder="Buscar" aria-label="Buscar movimientos" enterkeyhint="search"
            value={texto} onInput={(e) => cambiar({ texto: e.currentTarget.value })}
          />
        </label>
        <button type="button" class={`boton filtro ${activos ? 'activo' : ''}`} onClick={() => setAbierto(true)}>
          <SlidersHorizontal size={20} aria-hidden="true" /> Filtros{activos ? ` (${activos})` : ''}
        </button>
      </div>

      {(texto || activos > 0) && (
        <p class="conteo">
          <span>{lista.length === 1 ? '1 movimiento' : `${lista.length} movimientos`} · {totales}</span>
          <button type="button" class="enlace" onClick={() => cambiar(SIN_FILTROS)}>Quitar filtros</button>
        </p>
      )}

      {lista.length === 0 && (
        <Vacio>
          <p>{datos.movimientos.length ? 'Ningún movimiento coincide. Prueba con otra palabra o quita filtros.' : 'Aquí verás todo lo que registres.'}</p>
          {!datos.movimientos.length && <a class="boton" href="#/nuevo">Registrar el primero</a>}
        </Vacio>
      )}
      {[...dias].map(([fecha, movimientos]) => {
        const gasto = resumir(propios, { desde: fecha, hasta: fecha }).gastos;
        return (
          <section key={fecha}>
            <div class="seccion dia">
              <h2>{etiquetaDia(fecha)}</h2>
              {!texto && !activos && gasto > 0 && <span class="cifra">Gastaste {formatearPesos(gasto)}</span>}
            </div>
            <div class="grupo">
              {movimientos.map((m) => <FilaMovimiento key={m.id} m={m} datos={datos} devuelto={devuelto} />)}
            </div>
          </section>
        );
      })}
      {lista.length > limite && (
        <button type="button" class="boton ancho" onClick={() => { limiteGuardado = limite + 60; setLimite(limiteGuardado); }}>Mostrar más</button>
      )}

      {abierto && (
        <Hoja titulo="Filtros" onCerrar={() => setAbierto(false)}>
          <div class="grupo">
            <Selector etiqueta="Tipo" vacio="Todos" valor={filtros.tipo} onCambio={(tipo) => cambiar({ tipo })}
              opciones={TIPOS_MOVIMIENTO.map((t) => ({ valor: t, texto: NOMBRE_TIPO[t] }))} />
            <Selector etiqueta="Categoría" vacio="Todas" valor={filtros.categoriaId} onCambio={(categoriaId) => cambiar({ categoriaId })}
              opciones={[...datos.categorias].sort((a, b) => a.tipo.localeCompare(b.tipo) || porNombre(a, b))
                .map((c) => ({ valor: c.id, texto: c.tipo === 'ingreso' ? `${c.nombre} (ingreso)` : c.nombre }))} />
            {(etiquetas.length > 0 || filtros.etiqueta) && (
              <Selector etiqueta="Etiqueta" vacio="Todas" valor={etiquetas.find((e) => mismaEtiqueta(e, filtros.etiqueta)) ?? filtros.etiqueta} onCambio={(etiqueta) => cambiar({ etiqueta })}
                opciones={etiquetas.map((e) => ({ valor: e, texto: e }))} />
            )}
            <Selector etiqueta="Cuenta" vacio="Todas" valor={filtros.cuentaId} onCambio={(cuentaId) => cambiar({ cuentaId })}
              opciones={[
                ...(conTarjetas ? [{ valor: SIN_TARJETAS, texto: 'Mis cuentas, sin tarjetas' }, { valor: SOLO_TARJETAS, texto: 'Tarjetas de crédito' }] : []),
                ...[...datos.cuentas].sort(porOrden).map((c) => ({ valor: c.id, texto: c.nombre })),
              ]} />
            <Selector etiqueta="Medio" vacio="Todos" valor={filtros.medio} onCambio={(medio) => cambiar({ medio })}
              opciones={MEDIOS.map((m) => ({ valor: m, texto: NOMBRE_MEDIO[m] }))} />
            {filtros.comercio && <CampoTexto etiqueta="Comercio" value={filtros.comercio} onCambio={(comercio) => cambiar({ comercio })} />}
            <CampoMonto etiqueta="Monto mínimo" valor={Number(filtros.minimo)} onCambio={(v) => cambiar({ minimo: v ? String(v) : '' })} />
            <CampoMonto etiqueta="Monto máximo" valor={Number(filtros.maximo)} onCambio={(v) => cambiar({ maximo: v ? String(v) : '' })} />
            <CampoTexto etiqueta="Desde" type="date" value={filtros.desde} onCambio={(desde) => cambiar({ desde })} />
            <CampoTexto etiqueta="Hasta" type="date" value={filtros.hasta} onCambio={(hasta) => cambiar({ hasta })} />
          </div>
          <div class="acciones">
            <button type="button" class="boton principal" onClick={() => setAbierto(false)}>
              {lista.length === 1 ? 'Ver 1 movimiento' : `Ver ${lista.length} movimientos`}
            </button>
            {activos > 0 && <button type="button" class="boton" onClick={() => cambiar({ ...SIN_FILTROS, texto })}>Quitar filtros</button>}
          </div>
        </Hoja>
      )}
    </main>
  );
}
