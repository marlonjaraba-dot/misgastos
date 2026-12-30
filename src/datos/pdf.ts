import urlLector from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url';
import type { Pagina } from '../dominio/extractos';

/** El PDF pide clave, o la que se escribió no es. */
export class ClavePdf extends Error {
  constructor(readonly incorrecta: boolean) { super('El PDF tiene clave'); }
}
export class PdfIlegible extends Error {}

/** Un extracto largo tiene unas 30 páginas: esto evita que un libro entero bloquee el iPhone. */
const PAGINAS_MAXIMAS = 120;

/** Texto del PDF con su posición. Se lee en el iPhone; el archivo no sale de aquí ni se guarda. */
export async function leerPdf(archivo: Blob, clave?: string): Promise<Pagina[]> {
  // Solo se carga al usarlo: es más grande que el resto de la app.
  const { getDocument, GlobalWorkerOptions, VerbosityLevel } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  GlobalWorkerOptions.workerSrc = urlLector;
  const tarea = getDocument({
    data: new Uint8Array(await archivo.arrayBuffer()), password: clave, verbosity: VerbosityLevel.ERRORS,
    // Solo interesa el texto: no hacen falta fuentes, imágenes ni formularios.
    disableFontFace: true, useSystemFonts: false, useWasm: false, enableXfa: false, stopAtErrors: false,
  });
  try {
    const pdf = await tarea.promise;
    if (pdf.numPages > PAGINAS_MAXIMAS) throw new PdfIlegible('El PDF tiene demasiadas páginas para ser un extracto.');
    const paginas: Pagina[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const hoja = await pdf.getPage(n);
      const vista = hoja.getViewport({ scale: 1 });
      const { items } = await hoja.getTextContent();
      paginas.push(items.flatMap((t) => {
        if (!('str' in t) || !t.str.trim()) return [];
        const [x, y] = vista.convertToViewportPoint(t.transform[4], t.transform[5]) as [number, number];
        return [{ texto: t.str, x, y, ancho: t.width, alto: t.height || Math.hypot(t.transform[2], t.transform[3]) }];
      }));
      hoja.cleanup();
    }
    return paginas;
  } catch (e) {
    const nombre = (e as Error)?.name;
    if (nombre === 'PasswordException') throw new ClavePdf(clave !== undefined);
    if (nombre === 'InvalidPDFException') throw new PdfIlegible('El archivo está dañado o no es un PDF.');
    throw e;
  } finally {
    await tarea.destroy();
  }
}
