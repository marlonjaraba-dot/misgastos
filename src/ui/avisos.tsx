import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

interface Aviso {
  texto: string;
  tono?: 'error';
  deshacer?: () => unknown;
}

let actual: Aviso | null = null;
let reloj: ReturnType<typeof setTimeout> | undefined;
let refrescar: (() => void) | null = null;

export function avisar(texto: string, opciones: Omit<Aviso, 'texto'> = {}): void {
  actual = { texto, ...opciones };
  clearTimeout(reloj);
  reloj = setTimeout(cerrarAviso, opciones.deshacer ? 8000 : 4000);
  refrescar?.();
}

export function cerrarAviso(): void {
  clearTimeout(reloj);
  actual = null;
  refrescar?.();
}

export function Avisos({ arriba }: { arriba: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [, pintar] = useState(0);
  useEffect(() => {
    refrescar = () => pintar((n) => n + 1);
    refrescar();
    return () => { refrescar = null; };
  }, []);
  const aviso = actual;
  // Como popover queda por encima de las hojas abiertas (iOS 17 en adelante).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (aviso) el.showPopover();
  }, [aviso]);
  return (
    <div ref={ref} popover="manual" class={`avisos ${arriba ? 'arriba' : ''}`} role="status" aria-live="polite">
      {aviso && (
        <div class={`aviso ${aviso.tono ?? ''}`}>
          <span onClick={cerrarAviso}>{aviso.texto}</span>
          {aviso.deshacer && (
            <button type="button" onClick={() => { const f = aviso.deshacer!; cerrarAviso(); f(); }}>Deshacer</button>
          )}
        </div>
      )}
    </div>
  );
}
