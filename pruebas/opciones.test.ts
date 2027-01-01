import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buscarOpciones, OPCIONES } from '../src/pantallas/opciones';

const titulos = (t: string) => buscarOpciones(t).map((o) => o.titulo);

describe('buscador de Más', () => {
  it('encuentra por nombre, sin importar tildes ni mayúsculas', () => {
    expect(titulos('categorias')[0]).toBe('Categorías');
    expect(titulos('ESTADÍ')[0]).toBe('Estadísticas');
    expect(titulos('copias seguridad')[0]).toBe('Copias de seguridad');
    expect(titulos('   ')).toEqual([]);
  });

  it.each([
    ['respaldo', 'Copias de seguridad'], ['excel', 'Exportar a Excel'], ['pdf', 'Extractos'], ['arriendo', 'Recurrentes'], ['4x1000', 'Exenta de 4x1000'],
    ['apple pay', 'Atajos y SMS'], ['centro de control', 'Anotar sin abrir la app'], ['cupo', 'Tarjetas de crédito'], ['quincena', 'Día en que empieza tu mes'],
    ['saldo', 'Cuentas'], ['version', 'Buscar actualización'], ['error', 'Reportar un problema o idea'], ['privacidad', 'Tus datos y privacidad'],
    ['iphone nuevo', 'Restaurar una copia'], ['ajustes', 'Configuración'], ['prestamo', 'Cuentas'], ['nequi', 'Crear los atajos'], ['ahorro', 'Hallazgos'],
  ])('«%s» lleva a %s', (texto, titulo) => expect(titulos(texto)).toContain(titulo));

  it('no inventa resultados', () => expect(titulos('criptomonedas')).toEqual([]));

  it('cada opción lleva a una pantalla que existe y no se repite', () => {
    const app = readFileSync('src/app.tsx', 'utf8');
    for (const o of OPCIONES) {
      expect(!!o.ruta !== !!o.accion, o.titulo).toBe(true);
      if (o.ruta) expect(app, o.titulo).toContain(`case '${o.ruta}'`);
    }
    expect(new Set(OPCIONES.map((o) => o.titulo)).size).toBe(OPCIONES.length);
  });
});
