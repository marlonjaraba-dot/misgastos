import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { limpiarSms } from '../src/dominio/sms';
import { EJECUTAR_COPIAR, textoAtajo, type ClaseAtajo } from '../src/dominio/textosAtajos';

const CLASES: ClaseAtajo[] = ['gasto', 'sms', 'applepay', 'nequi', 'correo', 'copiar'];

describe('textos para crear los atajos', () => {
  it('la guía trae los mismos textos que copia la app', () => {
    const guia = readFileSync('docs/atajos.md', 'utf8');
    for (const clase of CLASES) expect(guia, clase).toContain(`\`\`\`text\n${textoAtajo(clase, true)}\n\`\`\``);
  });

  it('numera los pasos y solo pregunta si lo pides', () => {
    for (const clase of CLASES) {
      for (const pregunta of [true, false]) {
        const texto = textoAtajo(clase, pregunta);
        const numeros = [...texto.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
        expect(numeros, clase).toEqual(numeros.map((_, i) => i + 1));
        expect(texto.includes('¿A qué corresponde?'), clase).toBe(pregunta && clase !== 'copiar' && clase !== 'gasto');
        expect(texto).toContain('misgastos-movimientos.txt');
      }
    }
    expect(textoAtajo('sms')).toContain('No muestres nada ni pidas confirmación.');
    expect(EJECUTAR_COPIAR).toBe('shortcuts://run-shortcut?name=Copiar%20movimientos');
  });

  it('la expresión del texto oculta cuentas y respeta montos', () => {
    const fuente = /regular (\S.*) por \*\*\*/.exec(textoAtajo('sms'))![1]!;
    const oculto = 'Pagaste $1.250.000 y COP 1250000 desde 12345678901'.replace(new RegExp(fuente, 'g'), '***');
    expect(oculto).toBe('Pagaste $1.250.000 y COP 1250000 desde ***');
    expect(limpiarSms(oculto)).toBe(oculto);
  });
});
