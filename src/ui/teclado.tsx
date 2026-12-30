import { useEffect } from 'preact/hooks';
import { Delete } from 'lucide-preact';
import { agregarTecla } from '../dominio/montos';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '000'];

/**
 * Teclado propio para el monto principal. iOS no deja abrir el teclado del sistema
 * al entrar a una pantalla, y la tecla 000 ahorra toques con pesos colombianos.
 */
export function Teclado({ escrito, onCambio, onListo }: { escrito: string; onCambio: (v: string) => void; onListo: () => void }) {
  const agregar = (t: string) => onCambio(agregarTecla(escrito, t));
  const borrar = () => onCambio(escrito.slice(0, -1));

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea, dialog')) return;
      if (/^[\d,.]$/.test(e.key)) agregar(e.key === '.' ? ',' : e.key);
      else if (e.key === 'Backspace') borrar();
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  });

  return (
    <div class="teclado" role="group" aria-label="Teclado numérico">
      {TECLAS.map((t) => <button key={t} type="button" aria-label={t === ',' ? 'Coma decimal' : undefined} onClick={() => agregar(t)}>{t}</button>)}
      <button type="button" class="borrar" aria-label="Borrar" onClick={borrar}><Delete size={24} /></button>
      <button type="button" class="listo" onClick={onListo}>Listo</button>
    </div>
  );
}
