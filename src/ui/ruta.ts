import { useLayoutEffect, useState } from 'preact/hooks';

/** Navegación con #/ruta: funciona en GitHub Pages sin configurar nada en el servidor. */
export interface Ruta {
  partes: string[];
  consulta: URLSearchParams;
  clave: number;
}

const posiciones = new Map<number, number>();
let contador = Number(history.state?.n ?? 0);
let entradaActual = 0;

const decodificar = (parte: string): string => {
  try { return decodeURIComponent(parte); } catch { return parte; }
};

function leer(): Ruta {
  if (typeof history.state?.n !== 'number') history.replaceState({ n: ++contador }, '');
  entradaActual = history.state.n;
  const [ruta = '', consulta = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { partes: ruta.split('/').filter(Boolean).map(decodificar), consulta: new URLSearchParams(consulta), clave: entradaActual };
}

export const ir = (ruta: string): void => { location.hash = `#/${ruta}`; };

/** Cambia de apartado sin sumar un paso al volver. */
export function cambiarA(ruta: string): void {
  history.replaceState(null, '', `#/${ruta}`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function volver(alternativa = ''): void {
  if (entradaActual > 1) history.back();
  else cambiarA(alternativa);
}

export function useRuta(): Ruta {
  const [ruta, setRuta] = useState(leer);
  // Escucha desde que se dibuja: con useEffect, un toque muy rápido al abrir se perdía.
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual';
    const alCambiar = () => {
      posiciones.set(entradaActual, scrollY);
      const conocida = typeof history.state?.n === 'number';
      const nueva = leer();
      if (!conocida) posiciones.delete(nueva.clave);
      setRuta(nueva);
    };
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);
  // Al volver se conserva la posición; al entrar a una pantalla nueva se empieza arriba.
  useLayoutEffect(() => { scrollTo(0, posiciones.get(ruta.clave) ?? 0); }, [ruta.clave]);
  return ruta;
}
