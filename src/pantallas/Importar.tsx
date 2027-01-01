import { useRef, useState } from 'preact/hooks';
import { ClipboardPaste, FolderOpen } from 'lucide-preact';
import { cambiosImportacion, prepararImportacion, resumenImportacion, traeMovimientos, type Previa } from '../dominio/importacion';
import { NOMBRE_MOTIVO_IGNORAR } from '../dominio/sms';
import { ARCHIVO_MOVIMIENTOS, ATAJO_COPIAR, ATAJO_TODO, ejecutarAtajo } from '../dominio/textosAtajos';
import type { Ajustes } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { avisar } from '../ui/avisos';
import { Hoja } from '../ui/basicos';

const TAMANO_MAXIMO = 5_000_000;
const NUESTRO = /^misgastos-(movimientos|prueba)/i;

export async function recordarModo(importar: NonNullable<Ajustes['importar']>): Promise<void> {
  const { ajustes } = datosActuales();
  if (ajustes.importar !== importar) await aplicar([{ almacen: 'ajustes', antes: ajustes, despues: { ...ajustes, importar } }]);
}

/**
 * Traer los movimientos de Atajos. iOS no deja que una app web lo haga sola: pide tocar el archivo
 * o el globo «Pegar». El botón usa siempre la misma de las dos, para que nunca sorprenda: Archivos,
 * salvo que en la configuración se elija copiar con Atajos.
 * `vista` va al final de la pantalla. `alTerminar` se llama al acabar.
 */
export function useImportar(alTerminar?: () => void) {
  const { ajustes } = useDatos();
  const atajo = ajustes.guia?.atajos.includes('todo') ? ATAJO_TODO : ATAJO_COPIAR;
  const [ignorados, setIgnorados] = useState<Previa['ignorados'] | null>(null);
  const [hoja, setHoja] = useState<'primera' | 'archivo' | 'pegar' | null>(null);
  const [error, setError] = useState('');
  const entrada = useRef<HTMLInputElement>(null);
  const ocupado = useRef(false);

  /** Guarda de una vez. Lo que no parece un movimiento se muestra: nada se descarta sin que lo veas. */
  const guardar = async (texto: string) => {
    const previa = prepararImportacion(texto, datosActuales());
    const cambios = cambiosImportacion({ ...previa, ignorados: [] });
    const resumen = resumenImportacion(previa);
    if (!await aplicar(cambios, resumen)) return;
    setHoja(null);
    if (!cambios.length && !previa.ignorados.length) avisar(resumen);
    if (previa.ignorados.length) setIgnorados(previa.ignorados);
    else alTerminar?.();
  };
  /** Un solo proceso a la vez, aunque se toque dos veces. */
  const unaVez = async (hacer: () => Promise<void>) => {
    if (ocupado.current) return;
    ocupado.current = true;
    try { await hacer(); } finally { ocupado.current = false; }
  };

  const abrirArchivos = () => entrada.current!.click();
  const leerArchivo = (archivo: File) => unaVez(async () => {
    if (archivo.size > TAMANO_MAXIMO) return avisar('Ese archivo es demasiado grande. ¿Elegiste el correcto?', { tono: 'error' });
    let texto: string;
    try { texto = await archivo.text(); } catch {
      return avisar('No se pudo abrir. Si está en iCloud, espera a que se descargue e intenta de nuevo.', { tono: 'error' });
    }
    if (!texto.trim()) return avisar('No hay movimientos para importar: está vacío.', { tono: 'error' });
    // En el nuestro, una línea dañada se muestra para revisarla. Cualquier otro archivo no se toca.
    if (!NUESTRO.test(archivo.name) && !traeMovimientos(texto)) return avisar(`Ese no es el archivo. Elige ${ARCHIVO_MOVIMIENTOS}.`, { tono: 'error' });
    await recordarModo('archivo');
    await guardar(texto);
  });

  /** El atajo copia el archivo. Al volver hace falta otro toque: iOS lo exige para leer lo copiado. */
  const copiarConAtajo = () => {
    setError('');
    setHoja('pegar');
    location.href = ejecutarAtajo(atajo);
  };
  const pegar = () => unaVez(async () => {
    let texto: string;
    try { texto = await navigator.clipboard.readText(); } catch { return setError('No se pudo leer. Toca otra vez el botón y después el globo «Pegar».'); }
    if (!traeMovimientos(texto)) return setError(datosActuales().detectados.length
      ? `Lo copiado no son movimientos. Ejecuta otra vez el atajo ${atajo} y espera a que termine.`
      : 'Todavía no hay movimientos guardados. Espera a tu próximo pago o aviso del banco e intenta de nuevo.');
    await guardar(texto);
  });

  const seguir = () => {
    if (ajustes.importar === 'archivo') abrirArchivos();
    else if (ajustes.importar === 'atajo') copiarConAtajo();
    else setHoja('archivo');
  };
  /**
   * El archivo nace con el primer aviso. Antes de eso, buscarlo solo mostraría un error del iPhone.
   * La primera vez se elige el archivo: hasta la 2.11.2, probar Atajos una vez lo dejaba fijo aunque fallara.
   */
  const importar = () => (datosActuales().detectados.length ? seguir() : setHoja('primera'));

  const vista = (
    <>
      <input ref={entrada} type="file" accept=".txt,text/plain" hidden aria-label="Archivo de movimientos"
        onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void leerArchivo(f); }} />
      {ignorados && <Revisar ignorados={ignorados} onCerrar={() => { setIgnorados(null); alTerminar?.(); }} />}
      {hoja === 'primera' && (
        <Hoja titulo="¿Ya guardó algún pago?" onCerrar={() => setHoja(null)}>
          <div class="texto">
            <p>Cuando tu iPhone guarda un pago, sale la notificación <strong>«Guardado en MisGastos»</strong>.</p>
            <p>Si todavía no la has visto, no hay nada que importar. Espera a tu próximo pago o aviso del banco.</p>
          </div>
          <div class="acciones">
            <button type="button" class="boton principal" onClick={() => setHoja('archivo')}>Ya la vi, importar</button>
            <button type="button" class="boton" onClick={() => setHoja(null)}>Todavía no</button>
          </div>
        </Hoja>
      )}
      {hoja === 'archivo' && (
        <Hoja titulo="Toca tu archivo" onCerrar={() => setHoja(null)}>
          <ol class="pasos">
            <li>Toca el botón azul. Se abre Archivos.</li>
            <li><span>Entra a <strong>iCloud Drive</strong> y a la carpeta <strong>Atajos</strong>.</span></li>
            <li><span>Toca <strong>{ARCHIVO_MOVIMIENTOS}</strong>.</span></li>
          </ol>
          <p class="ayuda">Si no ves ese archivo, tu iPhone todavía no ha guardado ningún pago. Las próximas veces, el botón abre Archivos directamente.</p>
          <div class="acciones">
            <button type="button" class="boton principal" onClick={abrirArchivos}><FolderOpen size={18} /> Abrir Archivos</button>
            {ajustes.importar === 'atajo' && <button type="button" class="enlace" onClick={copiarConAtajo}>Copiar y pegar con Atajos</button>}
          </div>
        </Hoja>
      )}
      {hoja === 'pegar' && (
        <Hoja titulo="Falta pegar" onCerrar={() => setHoja(null)}>
          <div class="texto">
            <p>Cuando el atajo <strong>{atajo}</strong> termine, vuelve aquí y toca el botón. Sale un globo que dice <strong>Pegar</strong>: tócalo. Es el permiso del iPhone, no un error.</p>
            {error && <p class="alerta" role="alert">{error}</p>}
          </div>
          <div class="acciones">
            <button type="button" class="boton principal" onClick={pegar}><ClipboardPaste size={18} /> Pegar movimientos</button>
            <button type="button" class="boton" onClick={copiarConAtajo}>Ejecutar otra vez el atajo</button>
            <button type="button" class="enlace" onClick={() => setHoja('archivo')}>Prefiero elegir el archivo</button>
          </div>
        </Hoja>
      )}
    </>
  );
  return { importar, vista };
}

function Revisar({ ignorados, onCerrar }: { ignorados: Previa['ignorados']; onCerrar: () => void }) {
  const [rescatados, setRescatados] = useState<ReadonlySet<string>>(new Set());
  const total = rescatados.size;
  const guardar = async () => {
    // Sin rescatar ninguno, el aviso de lo importado sigue a la vista con su «Deshacer».
    const mensaje = total === 0 ? undefined : total === 1 ? '1 movimiento importado.' : `${total} movimientos importados.`;
    const previa: Previa = { listos: [], nuevos: [], categorias: [], ignorados, respondidos: [], completados: [], repetidos: 0, arreglados: [] };
    if (await aplicar(cambiosImportacion(previa, rescatados), mensaje)) onCerrar();
  };
  const alternar = (id: string) => {
    const s = new Set(rescatados);
    if (!s.delete(id)) s.add(id);
    setRescatados(s);
  };
  return (
    <Hoja titulo="Revisa estos mensajes" onCerrar={onCerrar}>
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
      <div class="acciones">
        <button type="button" class="boton principal" onClick={guardar}>{total === 0 ? 'Continuar' : total === 1 ? 'Importar 1 movimiento' : `Importar ${total} movimientos`}</button>
      </div>
    </Hoja>
  );
}
