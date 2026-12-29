let registro: ServiceWorkerRegistration | null = null;
let alHaberNueva: (() => void) | null = null;

/** Registra el modo sin conexión y avisa cuando hay una versión nueva descargada. */
export async function registrarServicio(avisar: () => void): Promise<void> {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  alHaberNueva = avisar;
  let recargando = false;
  // En la primera visita también cambia el controlador; ahí no hay nada que recargar.
  let habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (habia && !recargando) { recargando = true; location.reload(); }
    habia = true;
  });
  registro = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  if (registro.waiting && navigator.serviceWorker.controller) avisar();
  registro.addEventListener('updatefound', () => {
    const nueva = registro!.installing;
    nueva?.addEventListener('statechange', () => {
      if (nueva.state === 'installed' && navigator.serviceWorker.controller) alHaberNueva?.();
    });
  });
  // iOS deja las apps abiertas durante días: se revisa cada vez que vuelven a primer plano.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void registro!.update().catch(() => {});
  });
}

export async function buscarActualizacion(): Promise<'hay' | 'al-dia' | 'error'> {
  if (!registro) return 'error';
  try {
    await registro.update();
  } catch {
    return 'error';
  }
  return registro.installing || registro.waiting ? 'hay' : 'al-dia';
}

export const activarActualizacion = (): void => registro?.waiting?.postMessage('activar');
