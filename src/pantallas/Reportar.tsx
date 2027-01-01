import { useState } from 'preact/hooks';
import { Send } from 'lucide-preact';
import { datosTecnicos, textoReporte, type ClaseReporte } from '../dominio/reporte';
import { useDatos } from '../datos/tienda';
import { compartir, instalada } from '../pwa/instalacion';
import { avisar } from '../ui/avisos';
import { Encabezado, Segmentado } from '../ui/basicos';
import { volver } from '../ui/ruta';

/** Sin servidor ni contacto publicado: cada quien lo manda por su app de mensajes a quien le pasó MisGastos. */
/** `idea` llega de buscar en Más algo que no existe. */
export function Reportar({ idea }: { idea: string | null }) {
  const datos = useDatos();
  const [clase, setClase] = useState<ClaseReporte>(idea ? 'idea' : 'problema');
  const [mensaje, setMensaje] = useState(idea ? `Busqué «${idea}» y no lo encontré. ` : '');
  const [error, setError] = useState('');
  const tecnicos = datosTecnicos(datos, { version: __VERSION__, instalada: instalada() });
  const enviar = async () => {
    if (!mensaje.trim()) return setError(clase === 'problema' ? 'Escribe qué pasó.' : 'Escribe tu idea.');
    const texto = textoReporte(clase, mensaje, tecnicos);
    const r = await compartir({ text: texto }, texto);
    // Si se arrepiente, lo escrito sigue ahí.
    if (r === 'cancelado') return;
    if (r === 'fallo') return avisar('No se pudo compartir.', { tono: 'error' });
    avisar(r === 'copiado' ? 'Reporte copiado. Pégalo en un mensaje.' : 'Listo. Si tienes una captura, mándala en el mismo chat.');
    volver('mas');
  };
  return (
    <main class="pantalla">
      <Encabezado titulo="Reportar" atras="mas" />
      <Segmentado etiqueta="Qué quieres contar" valor={clase} onCambio={(c) => { setClase(c); setError(''); }}
        opciones={[{ valor: 'problema', texto: 'Un problema' }, { valor: 'idea', texto: 'Una idea' }]} />
      <div>
        <textarea class="cuadro" rows={6} maxLength={1500} aria-label="Mensaje" value={mensaje} aria-invalid={!!error}
          placeholder={clase === 'problema' ? '¿Qué tocaste y qué pasó?' : '¿Qué te gustaría que hiciera la app?'}
          onInput={(e) => { setMensaje(e.currentTarget.value); setError(''); }} />
        {error && <p class="alerta" role="alert">{error}</p>}
      </div>
      <button type="button" class="boton principal" onClick={enviar}><Send size={18} /> Enviar</button>
      <p class="ayuda">Se abre el menú de compartir. Elige <strong>WhatsApp</strong> o <strong>Mensajes</strong> y a la persona que te pasó la app.</p>
      <section>
        <div class="seccion"><h2>También se envía</h2></div>
        <div class="grupo texto-grupo">
          <p>{tecnicos.map((t) => <span key={t}>{t}<br /></span>)}</p>
        </div>
        <p class="ayuda">No lleva tus movimientos, montos ni cuentas. Si mandas una captura, revisa qué se ve en ella.</p>
      </section>
    </main>
  );
}
