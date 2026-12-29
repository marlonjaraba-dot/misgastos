import { useEffect } from 'preact/hooks';
import { Delete } from 'lucide-preact';
import type { Pesos } from '../dominio/tipos';
import { digitosAMonto, MONTO_MAXIMO } from '../dominio/montos';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '000'];

/**
 * Teclado propio para el monto principal. iOS no deja abrir el teclado del sistema
 * al entrar a una pantalla, y la tecla 000 ahorra toques con pesos colombianos.
 */
export function Teclado({ valor, onCambio, onListo }: { valor: Pesos; onCambio: (v: Pesos) => void; onListo: () => void }) {
  const agregar = (t: string) => {
    const nuevo = digitosAMonto(`${valor}${t}`);
    if (Number(`${valor}${t}`) <= MONTO_MAXIMO) onCambio(nuevo);
  };
  const borrar = () => onCambio(Math.floor(valor / 10));

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea, dialog')) return;
      if (/^\d$/.test(e.key)) agregar(e.key);
      else if (e.key === 'Backspace') borrar();
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  });

  return (
    <div class="teclado" role="group" aria-label="Teclado numérico">
      {TECLAS.map((t) => <button key={t} type="button" onClick={() => agregar(t)}>{t}</button>)}
      <button type="button" class="borrar" aria-label="Borrar" onClick={borrar}><Delete size={24} /></button>
      <button type="button" class="listo" onClick={onListo}>Listo</button>
    </div>
  );
}
