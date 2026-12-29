import type { ComponentChildren } from 'preact';
import { entregarArchivo } from '../pwa/instalacion';
import { Hoja } from './basicos';

/** Paso aparte: iOS solo abre la hoja de compartir justo después de un toque. */
export function Entregar({ archivo, titulo, children, onGuardado, onCerrar }: {
  archivo: File; titulo: string; children?: ComponentChildren; onGuardado: () => unknown; onCerrar: () => void;
}) {
  const guardar = async () => {
    if (await entregarArchivo(archivo) === 'cancelado') return;
    await onGuardado();
    onCerrar();
  };
  return (
    <Hoja titulo={titulo} onCerrar={onCerrar}>
      <div class="texto">
        <p><strong>{archivo.name}</strong><br />{Math.max(1, Math.round(archivo.size / 1024))} KB</p>
        {children ?? <p>Toca el botón y elige «Guardar en Archivos».</p>}
      </div>
      <div class="acciones"><button type="button" class="boton principal" onClick={guardar}>Guardar archivo</button></div>
    </Hoja>
  );
}
