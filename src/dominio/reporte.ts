import type { Datos } from './tipos';

export type ClaseReporte = 'problema' | 'idea';

/** Lo que ayuda a encontrar una falla. Nunca lleva montos, cuentas, bancos, categorías ni personas. */
export function datosTecnicos(datos: Datos, app: { version: string; instalada: boolean }): string[] {
  const { guia, importar } = datos.ajustes;
  return [
    `Versión ${app.version}, ${app.instalada ? 'instalada' : 'abierta en el navegador'}`,
    `Atajos: ${guia?.atajos.length ? 'agregado' : 'sin agregar desde la app'}`,
    `Importar: ${importar === 'atajo' ? 'copiar y pegar' : 'tocar el archivo'}, ${datos.detectados.length ? 'ya trajo movimientos' : 'todavía no ha traído nada'}`,
  ];
}

export function textoReporte(clase: ClaseReporte, mensaje: string, tecnicos: string[]): string {
  return [`${clase === 'problema' ? 'Problema' : 'Idea'} en MisGastos`, mensaje.trim(), tecnicos.join('\n')].join('\n\n');
}
