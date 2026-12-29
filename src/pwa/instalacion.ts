export const instalada = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export const esIphone = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent);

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
