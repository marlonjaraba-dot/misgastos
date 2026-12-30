import { useState } from 'preact/hooks';
import { TriangleAlert } from 'lucide-preact';
import { cuentaPara, entra } from '../dominio/bandeja';
import { cambiosImportacion, prepararImportacion, type Previa } from '../dominio/importacion';
import { formatearPesos } from '../dominio/montos';
import { NOMBRE_OPERACION } from '../dominio/nombres';
import { NOMBRE_MOTIVO_IGNORAR } from '../dominio/sms';
import type { Datos, Detectado } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { avisar } from '../ui/avisos';
import { Hoja } from '../ui/basicos';
import { detalleDetectado } from './Pregunta';

const TAMANO_MAXIMO = 5_000_000;

/** Leer el archivo de Atajos o lo copiado, siempre con vista previa. `vista` va al final de la pantalla. */
export function useImportar(onImportado?: () => void) {
  const datos = useDatos();
  const [previa, setPrevia] = useState<Previa | null>(null);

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
  const vista = previa && <VistaPrevia previa={previa} datos={datos} onCerrar={() => setPrevia(null)} onImportado={onImportado} />;
  return { leerArchivo, pegar, vista };
}

const MAXIMO_FILAS = 60;

function VistaPrevia({ previa, datos, onCerrar, onImportado }: { previa: Previa; datos: Datos; onCerrar: () => void; onImportado?: () => void }) {
  const [rescatados, setRescatados] = useState<ReadonlySet<string>>(new Set());
  const { listos, nuevos, ignorados, respondidos, repetidos } = previa;
  const total = listos.length + nuevos.length + rescatados.size;
  const hayCambios = total + ignorados.length + respondidos.length > 0;
  const importar = async () => {
    const mensaje = total === 0 ? 'Listo.' : total === 1 ? '1 movimiento importado.' : `${total} movimientos importados.`;
    if (!await aplicar(cambiosImportacion(previa, rescatados), mensaje)) return;
    onCerrar();
    onImportado?.();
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
