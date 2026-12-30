import { useMemo, useState } from 'preact/hooks';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-preact';
import { pendientes } from '../dominio/bandeja';
import { esSinClasificar } from '../dominio/conciliar';
import { resumir } from '../dominio/calculos';
import { agrupar, compararMes, primerMes, resumirMeses, type Agrupacion, type Grupo } from '../dominio/estadisticas';
import { hoy, mesCorto, mesDe, nombreMes, soloMes, sumarMeses } from '../dominio/fechas';
import { formatearConSigno, formatearPesos } from '../dominio/montos';
import { gastoFijo } from '../dominio/presupuesto';
import type { TipoCategoria } from '../dominio/tipos';
import { useDatos } from '../datos/tienda';
import { Encabezado, Segmentado, Vacio } from '../ui/basicos';
import { Ficha } from '../ui/iconos';
import { AvisoHallazgos } from './Hallazgos';

type Vista = Agrupacion | 'mes';
/** Se conservan al abrir un detalle y volver. El mes solo durante la sesión. */
let guardado: { mes: string | null; tipo: TipoCategoria; vista: Vista } = { mes: null, tipo: 'gasto', vista: 'categoria' };

const MESES = 6;
const VISIBLES = 8;

export function Estadisticas() {
  const datos = useDatos();
  const dia = hoy();
  const [estado, setEstado] = useState(guardado);
  const [todos, setTodos] = useState(false);
  const cambiar = (parcial: Partial<typeof guardado>) => { guardado = { ...estado, ...parcial }; setEstado(guardado); setTodos(false); };
  const { tipo, vista } = estado;
  const actual = mesDe(dia).desde;
  const mes = estado.mes ?? actual;
  const primero = useMemo(() => primerMes(datos.movimientos, dia), [datos, dia]);
  // La ventana termina en el mes actual y se corre solo si eliges uno más viejo.
  const fin = mes < sumarMeses(actual, 1 - MESES) ? sumarMeses(mes, MESES - 1) : actual;

  const { comparacion, total, anterior, fijos, meses, grupos } = useMemo(() => {
    const c = compararMes(mes, dia);
    const de = (r: { ingresos: number; gastos: number }) => (tipo === 'gasto' ? r.gastos : r.ingresos);
    return {
      comparacion: c, total: de(resumir(datos.movimientos, c.actual)), anterior: de(resumir(datos.movimientos, c.anterior)),
      fijos: gastoFijo(datos.movimientos, c.actual),
      meses: resumirMeses(datos.movimientos, fin, MESES).map((m) => ({ ...m, valor: de(m) })),
      grupos: vista === 'mes' ? [] : agrupar(datos.movimientos, tipo, vista, c),
    };
  }, [datos, dia, mes, tipo, vista, fin]);

  const maximo = Math.max(1, ...meses.map((m) => m.valor));
  const previo = soloMes(comparacion.anterior.desde);
  const hayPrevio = comparacion.anterior.desde >= primero;
  const cambio = total - anterior;
  const bueno = tipo === 'gasto' ? cambio < 0 : cambio > 0;
  const porClasificar = pendientes(datos).length;
  const deExtractos = datos.movimientos.filter((m) => esSinClasificar(m.categoriaId)).length;
  const mayor = grupos[0]?.total ?? 1;
  const lista = todos ? grupos : grupos.slice(0, VISIBLES);

  if (!datos.movimientos.length) {
    return (
      <main class="pantalla">
        <Encabezado titulo="Estadísticas" atras="" />
        <Vacio><p>Cuando registres movimientos, aquí verás en qué se va tu dinero.</p><a class="boton" href="#/nuevo">Registrar el primero</a></Vacio>
      </main>
    );
  }
  return (
    <main class="pantalla">
      <Encabezado titulo="Estadísticas" atras="" />
      <Segmentado etiqueta="Qué ver" valor={tipo} onCambio={(t) => cambiar({ tipo: t })} opciones={[{ valor: 'gasto', texto: 'Gastos' }, { valor: 'ingreso', texto: 'Ingresos' }]} />

      <section class="mes-grafica" aria-label={`${tipo === 'gasto' ? 'Gastos' : 'Ingresos'} de ${nombreMes(mes)}`}>
        <div class="mes-cabeza">
          <button type="button" class="icono" aria-label="Mes anterior" disabled={mes <= primero} onClick={() => cambiar({ mes: sumarMeses(mes, -1) })}><ChevronLeft size={24} /></button>
          <h2>{nombreMes(mes)}</h2>
          <button type="button" class="icono" aria-label="Mes siguiente" disabled={mes >= actual} onClick={() => cambiar({ mes: sumarMeses(mes, 1) })}><ChevronRight size={24} /></button>
        </div>
        <p class="mes-total cifra">{formatearPesos(total)}</p>
        <p class="mes-cambio">
          {!hayPrevio ? <span>Sin datos de {previo} para comparar</span>
            : cambio === 0 ? <span>Igual que en {previo}</span>
              : (
                <>
                  <span class={bueno ? 'bien' : 'mal'}>{cambio > 0 ? <ArrowUp size={16} aria-hidden="true" /> : <ArrowDown size={16} aria-hidden="true" />}{formatearPesos(Math.abs(cambio))}{anterior > 0 && ` (${Math.round((Math.abs(cambio) * 100) / anterior)}\u00a0%)`}</span>
                  <span>{cambio > 0 ? 'más' : 'menos'} que en {previo}{comparacion.parcial && ', a esta misma fecha'}</span>
                </>
              )}
        </p>
        <div class="columnas" role="group" aria-label="Elegir mes">
          {meses.map((m) => (
            <button key={m.mes} type="button" aria-pressed={m.mes === mes} aria-label={`${nombreMes(m.mes)}: ${formatearPesos(m.valor)}`} disabled={m.mes < primero} onClick={() => cambiar({ mes: m.mes })}>
              <span class="columna"><i style={{ height: `${m.valor > 0 ? Math.max(2, (m.valor * 100) / maximo) : 0}%` }} /></span>
              <span>{mesCorto(m.mes)}</span>
            </button>
          ))}
        </div>
        {tipo === 'gasto' && fijos > 0 && <p class="ayuda centrado">Fijos {formatearPesos(fijos)} · Lo demás {formatearPesos(total - fijos)}</p>}
      </section>

      <AvisoHallazgos />

      <Segmentado etiqueta="Agrupar por" valor={vista} onCambio={(v) => cambiar({ vista: v })}
        opciones={[{ valor: 'categoria', texto: 'Categoría' }, { valor: 'comercio', texto: tipo === 'gasto' ? 'Comercio' : 'Persona' }, { valor: 'etiqueta', texto: 'Etiqueta' }, { valor: 'mes', texto: 'Meses' }]} />

      {vista === 'mes' ? (
        <div class="tabla">
          <table>
            <thead><tr><th scope="col">Mes</th><th scope="col">Ingresos</th><th scope="col">Gastos</th><th scope="col">Balance</th></tr></thead>
            <tbody>
              {[...meses].reverse().filter((m) => m.mes >= primero).map((m) => (
                <tr key={m.mes}><th scope="row">{mesCorto(m.mes)} {m.mes.slice(2, 4)}</th><td class="cifra">{formatearPesos(m.ingresos)}</td><td class="cifra">{formatearPesos(m.gastos)}</td><td class="cifra">{formatearPesos(m.balance)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : grupos.length === 0 ? (
        <Vacio><p>{tipo === 'gasto' ? 'No hay gastos' : 'No hay ingresos'}{vista === 'etiqueta' && ' con etiqueta'} en {soloMes(mes)}.</p></Vacio>
      ) : (
        <div class="grupo">
          {lista.map((g) => <Barra key={g.clave} g={g} total={total} mayor={mayor} vista={vista} previo={hayPrevio ? mesCorto(comparacion.anterior.desde) : null} rango={comparacion.actual} tipo={tipo} />)}
        </div>
      )}
      {grupos.length > lista.length && <button type="button" class="boton ancho" onClick={() => setTodos(true)}>Ver los {grupos.length}</button>}
      <p class="ayuda">
        {vista === 'etiqueta' && 'Lo que tiene varias etiquetas cuenta en cada una. '}Las devoluciones ya están restadas. Las transferencias entre tus cuentas y los préstamos no cuentan.
        {porClasificar > 0 && <> Falta contar {porClasificar === 1 ? '1 movimiento' : `${porClasificar} movimientos`} <a href="#/pendientes">por clasificar</a>.</>}
        {deExtractos > 0 && <> De tus extractos {deExtractos === 1 ? 'hay 1 movimiento' : `hay ${deExtractos} movimientos`} <a href="#/extractos/clasificar">sin clasificar</a>.</>}
      </p>
    </main>
  );
}

function Barra({ g, total, mayor, vista, previo, rango, tipo }: {
  g: Grupo; total: number; mayor: number; vista: Agrupacion; previo: string | null; rango: { desde: string; hasta: string }; tipo: TipoCategoria;
}) {
  const datos = useDatos();
  const categoria = vista === 'categoria' ? datos.categorias.find((c) => c.id === g.clave) : undefined;
  const nombre = vista === 'categoria' ? categoria?.nombre ?? 'Sin categoría' : g.nombre || (tipo === 'gasto' ? 'Sin comercio' : 'Sin nombre');
  const filtro = new URLSearchParams({ tipo, ...rango, ...(vista === 'categoria' ? { categoriaId: g.clave } : { [vista]: g.nombre }) });
  const cambio = g.total - g.anterior;
  const contenido = (
    <>
      {categoria && <Ficha icono={categoria.icono} color={categoria.color} tam={36} />}
      <span class="fila-texto">
        <span class="fila-doble"><strong>{nombre}</strong><b class="cifra">{formatearPesos(g.total)}</b></span>
        <span class="barra-dato" aria-hidden="true"><i style={{ width: `${Math.max(1, (g.total * 100) / mayor)}%` }} /></span>
        <span class="fila-doble"><small>{Math.round((g.total * 100) / total)}&nbsp;% · {g.cantidad === 1 ? '1 movimiento' : `${g.cantidad} movimientos`}</small>{previo && <small class="cifra">{cambio === 0 ? `igual que ${previo}` : `${formatearConSigno(cambio)} vs. ${previo}`}</small>}</span>
      </span>
    </>
  );
  // Sin comercio no hay un filtro exacto que mostrar.
  return g.clave ? <a class="fila alta" href={`#/movimientos?${filtro}`}>{contenido}</a> : <div class="fila alta">{contenido}</div>;
}
