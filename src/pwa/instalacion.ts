export const instalada = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export const esIphone = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Instagram, Facebook y otras apps abren los enlaces en un navegador propio, que no puede instalar. */
export const enNavegadorDeOtraApp = (): boolean => esIphone() && !instalada() && !/Safari\//.test(navigator.userAgent);

export const enlaceApp = (): string => location.origin + location.pathname;

export const copiarEnlace = (): Promise<boolean> => navigator.clipboard.writeText(enlaceApp()).then(() => true, () => false);

/** Manda el enlace de la app por WhatsApp, Mensajes o lo que elija. No lleva ningún dato. */
export async function compartirApp(): Promise<'compartido' | 'copiado' | 'fallo'> {
  if (navigator.share) {
    try {
      await navigator.share({ title: 'MisGastos', text: 'MisGastos te muestra en qué se va la plata. Ábrela en tu iPhone y sigue los pasos:', url: enlaceApp() });
      return 'compartido';
    } catch (error) {
      if ((error as DOMException).name === 'AbortError') return 'compartido';
    }
  }
  return await copiarEnlace() ? 'copiado' : 'fallo';
}

/** Abre la hoja de compartir del iPhone ("Guardar en Archivos"). Si no existe, descarga el archivo. */
export async function entregarArchivo(archivo: File): Promise<'entregado' | 'cancelado'> {
  if (esIphone() && navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo] });
      return 'entregado';
    } catch (error) {
      if ((error as DOMException).name === 'AbortError') return 'cancelado';
      // Cualquier otro fallo de compartir: se intenta la descarga normal.
    }
  }
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = archivo.name;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'entregado';
}
