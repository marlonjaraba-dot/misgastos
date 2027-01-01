import { describe, expect, it } from 'vitest';
import { datosTecnicos, textoReporte } from '../src/dominio/reporte';
import { datosPrueba, registrar } from './ayudas';

describe('reporte de problemas', () => {
  const app = { version: '9.9.9', instalada: true };

  it('dice qué pasó, la versión y cómo importa', () => {
    const d = datosPrueba();
    const datos = { ...d, ajustes: { ...d.ajustes, importar: 'atajo' as const, guia: { paso: 'lista' as const, atajos: ['todo'] } } };
    expect(textoReporte('problema', '  El botón no abre\nnada  ', datosTecnicos(datos, app))).toBe(
      'Problema en MisGastos\n\nEl botón no abre\nnada\n\nVersión 9.9.9, instalada\nAtajos: agregado\nImportar: copiar y pegar, todavía no ha traído nada');
    expect(textoReporte('idea', 'Más colores', datosTecnicos(d, { ...app, instalada: false }))).toBe(
      'Idea en MisGastos\n\nMás colores\n\nVersión 9.9.9, abierta en el navegador\nAtajos: sin agregar desde la app\nImportar: tocar el archivo, todavía no ha traído nada');
  });

  it('no lleva montos, cuentas, categorías ni personas', () => {
    const { datos: d } = registrar(datosPrueba(), { monto: 45_678_00, contraparte: 'PERSONA PRUEBA', nota: 'nota privada' });
    const t = datosTecnicos(d, app).join('\n');
    for (const privado of ['45', '678', 'PERSONA', 'nota', ...d.cuentas.map((c) => c.nombre), ...d.categorias.map((c) => c.nombre)]) expect(t).not.toContain(privado);
  });
});
