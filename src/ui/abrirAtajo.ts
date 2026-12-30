import { CREAR_ATAJO, ENLACES } from '../dominio/textosAtajos';
import { avisar } from './avisos';

/**
 * Lo que necesita un enlace para agregar un atajo. Si ya hay uno hecho (`clase` en ENLACES), el iPhone
 * lo abre y se agrega con un toque; si no, copia la descripción y abre Atajos para pegarla.
 */
export function abrirAtajo(clase: keyof typeof ENLACES | null, texto: string, alAbrir?: () => unknown) {
  const enlace = clase && ENLACES[clase];
  if (enlace) return { href: enlace, onClick: () => { void alAbrir?.(); } };
  return {
    href: CREAR_ATAJO,
    onClick: async (e: Event) => {
      e.preventDefault();
      try {
        await navigator.clipboard.writeText(texto);
      } catch {
        return avisar('No se pudo copiar. Vuelve a tocarlo.', { tono: 'error' });
      }
      await alAbrir?.();
      avisar('Texto copiado. Pégalo en Atajos.');
      location.href = CREAR_ATAJO;
    },
  };
}
