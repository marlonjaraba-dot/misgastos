import { useMemo, useRef, useState } from 'preact/hooks';
import { ArrowDownUp, Check, ChevronRight, ClipboardPaste, CopyCheck, FileUp, TriangleAlert } from 'lucide-preact';
import {
  borradorDetectado, categoriaSugerida, clasificar, cuentaPara, describirDetectado, entra, estaCompleto, parecidos, parejaPropia, pendientes, pregunta,
} from '../dominio/bandeja';
import { cambiosImportacion, prepararImportacion, type Previa } from '../dominio/importacion';
import { formatearPesos } from '../dominio/montos';
import { NOMBRE_OPERACION } from '../dominio/nombres';
import { guardarMovimiento } from '../dominio/operaciones';
import { NOMBRE_MOTIVO_IGNORAR } from '../dominio/sms';
import type { Categoria, Datos, Detectado } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { avisar } from '../ui/avisos';
import { Encabezado, Hoja, Vacio } from '../ui/basicos';
import { Ficha } from '../ui/iconos';
import { detalleDetectado } from './Pregunta';

const TAMANO_MAXIMO = 5_000_000;
export const ARCHIVO_MOVIMIENTOS = 'misgastos-movimientos.txt';

export function Pendientes() {
  const datos = useDatos();
  const lista = useMemo(() => pendientes(datos), [datos]);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const leer = (texto: string) => {
    if (!texto.trim()) return avisar('No hay movimientos para importar: está vacío.', { tono: 'error' });
    setPrevia(prepararImportacion(texto, datosActuales()));
  };
  const leerArchivo = async (archivo: File) => {
    if (archivo.size > TAMANO_MAXIMO) return avisar('Ese archivo es demasiado grande. ¿Elegiste el correcto?', { tono: 'error' });
    try {
      leer(await archivo.text());
    } catch {
      avisar('No se pudo abrir. Si está en iCloud, espera a que se descargue e intenta de nuevo.', { tono: 'error' });
    }
  };
  const pegar = async () => {
    try {
      leer(await navigator.clipboard.readText());
    } catch {
      avisar('El iPhone no dejó pegar. Toca «Pegar» cuando aparezca o elige el archivo.', { tono: 'error' });
    }
  };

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
      {previa && <VistaPrevia previa={previa} datos={datos} onCerrar={() => setPrevia(null)} />}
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

const MAXIMO_FILAS = 60;

function VistaPrevia({ previa, datos, onCerrar }: { previa: Previa; datos: Datos; onCerrar: () => void }) {
  const [rescatados, setRescatados] = useState<ReadonlySet<string>>(new Set());
  const { listos, nuevos, ignorados, respondidos, repetidos } = previa;
  const total = listos.length + nuevos.length + rescatados.size;
  const hayCambios = total + ignorados.length + respondidos.length > 0;
  const importar = async () => {
    const mensaje = total === 0 ? 'Listo.' : total === 1 ? '1 movimiento importado.' : `${total} movimientos importados.`;
    if (await aplicar(cambiosImportacion(previa, rescatados), mensaje)) onCerrar();
  };
  const alternar = (id: string) => {
    const s = new Set(rescatados);
    if (!s.delete(id)) s.add(id);
    setRescatados(s);
  };
  const fila = (d: Detectado, detalle: string) => (
    <div class="fila" key={d.id}>
      <span class="fila-texto">
        <strong>{d.contraparte || (d.operacion ? NOMBRE_OPERACION[d.operacion] : 'Sin leer')}</strong>
        <small>{detalle}</small>
        {d.dudas.length > 0 && <small class="marca"><TriangleAlert size={15} aria-hidden="true" /> Revisar</small>}
      </span>
      <span class={`fila-monto cifra ${entra(d) ? 'entra' : ''}`}>{d.monto === null ? '¿?' : `${entra(d) ? '+' : d.operacion ? '−' : ''}${formatearPesos(d.monto)}`}</span>
    </div>
  );
  const sobran = (n: number) => n > MAXIMO_FILAS && <p class="ayuda">Y {n - MAXIMO_FILAS} más.</p>;
  return (
    <Hoja titulo="Vista previa" onCerrar={onCerrar}>
      {!hayCambios && <div class="texto"><p>No hay nada nuevo en el archivo.</p></div>}
      {listos.length > 0 && (
        <>
          <h3>Se guardan con la categoría de Atajos ({listos.length})</h3>
          <div class="grupo">{listos.slice(0, MAXIMO_FILAS).map((l) => fila(l.detectado, `${l.categoria} · ${cuentaPara(l.detectado, datos)?.cuenta.nombre ?? ''}`))}</div>
          {sobran(listos.length)}
        </>
      )}
      {nuevos.length > 0 && (
        <>
          <h3>Quedan por clasificar ({nuevos.length})</h3>
          <div class="grupo">{nuevos.slice(0, MAXIMO_FILAS).map((d) => fila(d, detalleDetectado(d)))}</div>
          {sobran(nuevos.length)}
        </>
      )}
      {respondidos.length > 0 && <div class="texto"><p>{respondidos.length === 1 ? '1 pendiente recibe' : `${respondidos.length} pendientes reciben`} la categoría que elegiste en Atajos.</p></div>}
      {ignorados.length > 0 && (
        <>
          <h3>No parecen movimientos ({ignorados.length})</h3>
          <div class="grupo">
            {ignorados.map(({ detectado: d, motivo }) => (
              <label class="interruptor" key={d.id}>
                <span><strong>{NOMBRE_MOTIVO_IGNORAR[motivo]}</strong><small>{d.texto}</small></span>
                <input type="checkbox" role="switch" aria-label={`Incluir: ${d.texto}`} checked={rescatados.has(d.id)} onChange={() => alternar(d.id)} />
              </label>
            ))}
          </div>
          <p class="ayuda">Activa los que sí quieras clasificar. Los demás no se guardan.</p>
        </>
      )}
      {repetidos > 0 && <div class="texto"><p>{repetidos === 1 ? '1 línea ya estaba importada y se omite.' : `${repetidos} líneas ya estaban importadas y se omiten.`}</p></div>}
      <div class="acciones">
        {hayCambios
          ? <button type="button" class="boton principal" onClick={importar}>{total === 0 ? 'Continuar' : total === 1 ? 'Importar 1 movimiento' : `Importar ${total} movimientos`}</button>
          : <a class="boton" href="#/atajos" onClick={onCerrar}>Cómo vaciar el archivo</a>}
        <button type="button" class="boton" onClick={onCerrar}>{hayCambios ? 'Cancelar' : 'Cerrar'}</button>
      </div>
    </Hoja>
  );
}
