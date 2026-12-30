import { useRef, useState } from 'preact/hooks';
import { ArrowDownToLine, Download, FileUp, TriangleAlert } from 'lucide-preact';
import { cuentaPara, entra } from '../dominio/bandeja';
import { cambiosImportacion, prepararImportacion, resumenImportacion, traeMovimientos, type Previa } from '../dominio/importacion';
import { formatearPesos } from '../dominio/montos';
import { NOMBRE_OPERACION } from '../dominio/nombres';
import { NOMBRE_MOTIVO_IGNORAR } from '../dominio/sms';
import { ATAJO_COPIAR, ATAJO_TODO, ejecutarAtajo } from '../dominio/textosAtajos';
import type { Datos, Detectado } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { avisar } from '../ui/avisos';
import { Hoja } from '../ui/basicos';
import { detalleDetectado } from './Pregunta';

const TAMANO_MAXIMO = 5_000_000;

/**
 * Traer los movimientos de Atajos. `importar` toma lo que copió el atajo y lo guarda de una vez;
 * `elegirArchivo` es la alternativa manual y muestra antes una vista previa.
 * `vista` va al final de la pantalla. `alTerminar` se llama al acabar una importación directa.
 */
export function useImportar(alTerminar?: () => void) {
  const datos = useDatos();
  const atajo = datos.ajustes.guia?.atajos.includes('todo') ? ATAJO_TODO : ATAJO_COPIAR;
  const [abierta, setAbierta] = useState<{ previa: Previa; directa: boolean } | null>(null);
  const [falta, setFalta] = useState<'nada' | 'permiso' | 'trayendo' | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const ocupado = useRef(false);

  const leerArchivo = async (archivo: File) => {
    if (archivo.size > TAMANO_MAXIMO) return avisar('Ese archivo es demasiado grande. ¿Elegiste el correcto?', { tono: 'error' });
    try {
      const texto = await archivo.text();
      if (!texto.trim()) return avisar('No hay movimientos para importar: está vacío.', { tono: 'error' });
      setAbierta({ previa: prepararImportacion(texto, datosActuales()), directa: false });
    } catch {
      avisar('No se pudo abrir. Si está en iCloud, espera a que se descargue e intenta de nuevo.', { tono: 'error' });
    }
  };
  const elegirArchivo = () => { setFalta(null); entrada.current!.click(); };

  /** Ejecuta el atajo que copia el archivo. Al volver hace falta otro toque: iOS lo exige para leer lo copiado. */
  const traer = () => { setFalta('trayendo'); location.href = ejecutarAtajo(atajo); };

  const importar = async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    try {
      let texto: string;
      try { texto = await navigator.clipboard.readText(); } catch { return setFalta('permiso'); }
      if (!traeMovimientos(texto)) return setFalta('nada');
      const previa = prepararImportacion(texto, datosActuales());
      const { ignorados } = previa;
      const cambios = cambiosImportacion({ ...previa, ignorados: [] });
      const resumen = resumenImportacion(previa);
      if (!await aplicar(cambios, resumen)) return;
      if (!cambios.length && !ignorados.length) avisar(resumen, { accion: { texto: 'Traer más', hacer: traer } });
      // Lo que no parece un movimiento se muestra: nada se descarta sin que lo veas.
      if (ignorados.length) setAbierta({ previa: { listos: [], nuevos: [], ignorados, respondidos: [], repetidos: 0, arreglados: [] }, directa: true });
      else alTerminar?.();
    } finally {
      ocupado.current = false;
    }
  };

  const vista = (
    <>
      <input ref={entrada} type="file" accept=".txt,.json,text/plain,application/json" hidden aria-label="Archivo de movimientos"
        onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void leerArchivo(f); }} />
      {abierta && <VistaPrevia previa={abierta.previa} directa={abierta.directa} datos={datos} onCerrar={() => { setAbierta(null); if (abierta.directa) alTerminar?.(); }} />}
      {falta && (
        <Hoja titulo={{ nada: 'No hay movimientos copiados', permiso: 'No se pudo leer lo copiado', trayendo: 'Vuelve cuando termine Atajos' }[falta]} onCerrar={() => setFalta(null)}>
          <div class="texto">
            {falta === 'nada' ? <p>Este botón importa lo que copia tu atajo <strong>{atajo}</strong>. Ejecútalo desde aquí y después vuelve a MisGastos.</p>
              : falta === 'trayendo' ? <p>Cuando el atajo <strong>{atajo}</strong> termine, regresa a MisGastos y toca el botón. Si Atajos no lo encontró, todavía hay que crearlo.</p>
              : <p>El iPhone no dejó leer lo copiado. Vuelve a tocar <strong>Importar movimientos</strong> y, si aparece un globo que dice <strong>Pegar</strong>, tócalo.</p>}
          </div>
          <div class="acciones">
            {falta === 'nada'
              ? <button type="button" class="boton principal" onClick={traer}><ArrowDownToLine size={18} /> Ejecutar el atajo</button>
              : <button type="button" class="boton principal" onClick={() => { setFalta(null); void importar(); }}><Download size={18} /> Importar movimientos</button>}
            <button type="button" class="boton" onClick={elegirArchivo}><FileUp size={18} /> Elegir el archivo</button>
            <a class="enlace" href="#/empezar">Cómo crear el atajo</a>
          </div>
        </Hoja>
      )}
    </>
  );
  return { importar, elegirArchivo, vista };
}

const MAXIMO_FILAS = 60;

function VistaPrevia({ previa, directa, datos, onCerrar }: { previa: Previa; directa: boolean; datos: Datos; onCerrar: () => void }) {
  const [rescatados, setRescatados] = useState<ReadonlySet<string>>(new Set());
  const { listos, nuevos, ignorados, respondidos, repetidos } = previa;
  const total = listos.length + nuevos.length + rescatados.size;
  const hayCambios = total + ignorados.length + respondidos.length > 0;
  const importar = async () => {
    // En la directa, el aviso de lo importado sigue a la vista con su «Deshacer».
    const mensaje = total === 0 ? (directa ? undefined : 'Listo.') : total === 1 ? '1 movimiento importado.' : `${total} movimientos importados.`;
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
    <Hoja titulo={directa ? 'Revisa estos mensajes' : 'Vista previa'} onCerrar={onCerrar}>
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
        {!directa && <button type="button" class="boton" onClick={onCerrar}>{hayCambios ? 'Cancelar' : 'Cerrar'}</button>}
      </div>
    </Hoja>
  );
}
