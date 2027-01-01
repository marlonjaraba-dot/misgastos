let registro: ServiceWorkerRegistration | null = null;
let ocupada = (): boolean => false;
/** Nadie ha tocado la pantalla desde que se abrió la app, se volvió a ella o se llegó a Inicio. */
let quieta = true;
/** La pidió la persona desde Más: se instala apenas termine de bajar. */
let pedida = false;
/** Da tiempo de terminar algo que venía en camino, como leer el archivo que se acaba de elegir. */
const CALMA = 700;
const RECIEN = 'misgastos-recien-actualizada';

const instalar = () => { if (navigator.serviceWorker.controller) registro?.waiting?.postMessage('activar'); };

/** Cambia de versión solo si no interrumpe: la página se recarga, y eso borraría lo que alguien esté escribiendo. */
export function instalarSiNoInterrumpe(): void {
  if (!registro?.waiting) return;
  quieta = true;
  setTimeout(() => { if (quieta && !ocupada()) instalar(); }, CALMA);
}

/** Registra el modo sin conexión y deja que las versiones nuevas se instalen solas. `estaOcupada`: hay algo a medias. */
export async function registrarServicio(estaOcupada: () => boolean): Promise<void> {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  ocupada = estaOcupada;
  let recargando = false;
  // En la primera visita también cambia el controlador; ahí no hay nada que recargar.
  let habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (habia && !recargando) {
      recargando = true;
      try { sessionStorage.setItem(RECIEN, '1'); } catch { /* Solo se pierde el aviso. */ }
      location.reload();
    }
    habia = true;
  });
  addEventListener('pointerdown', () => { quieta = false; }, { capture: true, passive: true });
  registro = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  registro.addEventListener('updatefound', () => {
    const nueva = registro!.installing;
    nueva?.addEventListener('statechange', () => {
      if (nueva.state !== 'installed') return;
      if (pedida) instalar();
      else if (quieta) instalarSiNoInterrumpe();
    });
  });
  instalarSiNoInterrumpe();
  // iOS deja las apps abiertas durante días: se revisa cada vez que vuelven a primer plano.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    quieta = true;
    instalarSiNoInterrumpe();
    void registro!.update().catch(() => {});
  });
}

/** Cierto una sola vez, al abrir después de un cambio de versión. */
export function recienActualizada(): boolean {
  try {
    const si = sessionStorage.getItem(RECIEN) !== null;
    sessionStorage.removeItem(RECIEN);
    return si;
  } catch {
    return false;
  }
}

export async function buscarActualizacion(): Promise<'hay' | 'al-dia' | 'error'> {
  if (!registro) return 'error';
  try {
    await registro.update();
  } catch {
    return 'error';
  }
  if (!registro.installing && !registro.waiting) return 'al-dia';
  pedida = true;
  instalar();
  return 'hay';
}
