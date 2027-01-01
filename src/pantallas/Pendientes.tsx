import { useMemo } from 'preact/hooks';
import { ArrowDownUp, Check, ChevronRight, CopyCheck, Download, TriangleAlert } from 'lucide-preact';
import {
  borradorDetectado, categoriaSugerida, clasificar, cuentaPara, describirDetectado, entra, estaCompleto, faltaMonto, parecePropia, parecidos, parejaPropia, pendientes, pregunta,
} from '../dominio/bandeja';
import { conGmf } from '../dominio/gmf';
import { guardarMovimiento } from '../dominio/operaciones';
import type { Categoria, Datos, Detectado } from '../dominio/tipos';
import { ARCHIVO_MOVIMIENTOS } from '../dominio/textosAtajos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { Encabezado, Vacio } from '../ui/basicos';
import { Ficha } from '../ui/iconos';
import { useImportar } from './Importar';
import { AvisoListas } from './Listas';
import { detalleDetectado } from './Pregunta';


export function Pendientes() {
  const datos = useDatos();
  const lista = useMemo(() => pendientes(datos), [datos]);
  const { importar, vista } = useImportar();

  return (
    <main class="pantalla">
      <Encabezado titulo="Por clasificar" atras="" />
      <button type="button" class="boton principal ancho" onClick={importar}><Download size={18} /> Importar movimientos</button>
      <AvisoListas />

      {lista.length === 0 ? (
        <Vacio>
          <p>{datos.detectados.length ? 'No queda nada por clasificar.' : `Importar movimientos trae lo que tu iPhone guardó en ${ARCHIVO_MOVIMIENTOS}.`}</p>
          {!datos.detectados.length && <a class="boton" href="#/atajos">Preparar Atajos</a>}
        </Vacio>
      ) : (
        <>
          <p class="ayuda">No cuentan en tus totales hasta que los clasifiques. Un SMS no confirma que el dinero haya llegado: revisa tu saldo en el banco.</p>
          {lista.map((d) => <Tarjeta key={d.id} d={d} datos={datos} />)}
        </>
      )}
      {vista}
    </main>
  );
}

function icono(d: Detectado): Parameters<typeof Ficha>[0] {
  if (d.operacion === null) return { icono: 'puntos', color: 'gris' };
  return entra(d) ? { icono: 'billete', color: 'verde' }
    : d.origen === 'applepay' ? { icono: 'tarjeta', color: 'azul' }
      : d.operacion === 'retiro' || d.operacion === 'pago_tarjeta' ? { icono: 'repetir', color: 'petroleo' } : { icono: 'recibo', color: 'naranja' };
}

function Tarjeta({ d, datos }: { d: Detectado; datos: Datos }) {
  const sugerida = categoriaSugerida(d, datos);
  const directa = sugerida && estaCompleto(d, datos) ? sugerida : null;
  const hayParecido = parecidos(d, datos).length > 0;
  const hayPareja = !hayParecido && !!(parejaPropia(d, datos) ?? parecePropia(d, datos));
  const confirmar = async (c: Categoria) => {
    const actuales = datosActuales();
    const r = clasificar(d, guardarMovimiento(conGmf({ ...borradorDetectado(d, actuales), categoriaId: c.id }, actuales), actuales));
    if (r.ok) await aplicar(r.cambios, `Guardado en ${c.nombre}.`);
  };
  const enlace = `#/pendiente/${encodeURIComponent(d.id)}`;
  return (
    <article class="tarjeta">
      <a href={enlace}>
        <Ficha {...icono(d)} />
        <span class="tarjeta-texto">
          <span><strong>{describirDetectado(d)}</strong> {pregunta(d)}</span>
          <small>{detalleDetectado(d)}{directa && ` · ${cuentaPara(d, datos)!.cuenta.nombre}`}</small>
          {d.dudas.length > 0 && <small class="marca"><TriangleAlert size={15} aria-hidden="true" /> {d.dudas.includes('sospechoso') ? 'Puede ser una estafa' : faltaMonto(d) ? 'Falta el valor' : 'Hay datos por revisar'}</small>}
          {hayParecido && <small class="marca"><CopyCheck size={15} aria-hidden="true" /> Puede estar repetido</small>}
          {hayPareja && <small class="marca"><ArrowDownUp size={15} aria-hidden="true" /> Puede ser entre tus cuentas</small>}
        </span>
        <ChevronRight size={20} aria-hidden="true" />
      </a>
      {directa && (
        <div class="botonera">
          <button type="button" class="boton confirmar" style={{ '--c': `var(--c-${directa.color})` }} onClick={() => confirmar(directa)}>
            <Check size={18} aria-hidden="true" /> {directa.nombre}
          </button>
          <a class="boton" href={enlace}>Elegir otra</a>
        </div>
      )}
    </article>
  );
}
