import { useMemo, useRef } from 'preact/hooks';
import { ArrowDownUp, Check, ChevronRight, ClipboardPaste, CopyCheck, FileUp, TriangleAlert } from 'lucide-preact';
import {
  borradorDetectado, categoriaSugerida, clasificar, cuentaPara, describirDetectado, entra, estaCompleto, parecidos, parejaPropia, pendientes, pregunta,
} from '../dominio/bandeja';
import { guardarMovimiento } from '../dominio/operaciones';
import type { Categoria, Datos, Detectado } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { Encabezado, Vacio } from '../ui/basicos';
import { Ficha } from '../ui/iconos';
import { useImportar } from './Importar';
import { detalleDetectado } from './Pregunta';

export const ARCHIVO_MOVIMIENTOS = 'misgastos-movimientos.txt';

export function Pendientes() {
  const datos = useDatos();
  const lista = useMemo(() => pendientes(datos), [datos]);
  const { leerArchivo, pegar, vista } = useImportar();
  const entrada = useRef<HTMLInputElement>(null);

  return (
    <main class="pantalla">
      <Encabezado titulo="Por clasificar" atras="" />
      <div class="botonera">
        <button type="button" class="boton principal" onClick={() => entrada.current!.click()}><FileUp size={18} /> Importar movimientos</button>
        <button type="button" class="boton corto" onClick={pegar}><ClipboardPaste size={18} /> Pegar</button>
        <input ref={entrada} type="file" accept=".txt,.json,text/plain,application/json" hidden aria-label="Archivo de movimientos"
          onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void leerArchivo(f); }} />
      </div>

      {lista.length === 0 ? (
        <Vacio>
          <p>{datos.detectados.length ? 'No queda nada por clasificar.' : `Elige ${ARCHIVO_MOVIMIENTOS}, el archivo que Atajos guarda en iCloud Drive. Primero verás una vista previa.`}</p>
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
  const hayPareja = !hayParecido && !!parejaPropia(d, datos);
  const confirmar = async (c: Categoria) => {
    const actuales = datosActuales();
    const r = clasificar(d, guardarMovimiento({ ...borradorDetectado(d, actuales), categoriaId: c.id }, actuales));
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
          {d.dudas.length > 0 && <small class="marca"><TriangleAlert size={15} aria-hidden="true" /> {d.dudas.includes('sospechoso') ? 'Puede ser una estafa' : 'Hay datos por revisar'}</small>}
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
