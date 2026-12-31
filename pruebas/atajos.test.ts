import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { limpiarSms } from '../src/dominio/sms';
import { ATAJO_COPIAR, ejecutarAtajo, textoAtajo, textoTodo, type ClaseAtajo } from '../src/dominio/textosAtajos';

const CLASES: ClaseAtajo[] = ['gasto', 'sms', 'applepay', 'nequi', 'bbva', 'copiar'];

describe('textos para crear los atajos', () => {
  it('la guía trae los mismos textos que copia la app', () => {
    const guia = readFileSync('docs/atajos.md', 'utf8');
    for (const clase of CLASES) expect(guia, clase).toContain(`\`\`\`text\n${textoAtajo(clase, true)}\n\`\`\``);
    expect(guia).toContain(`\`\`\`text\n${textoTodo(['sms', 'nequi', 'bbva', 'applepay'])}\n\`\`\``);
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
    expect(textoAtajo('sms')).toContain('No muestres nada más ni pidas confirmación.');
    expect(ejecutarAtajo(ATAJO_COPIAR)).toBe('shortcuts://run-shortcut?name=Copiar%20movimientos');
  });

  it('el atajo único solo trae las automatizaciones y los pasos de quien lo pide', () => {
    const completo = textoTodo(['sms', 'nequi', 'bbva', 'applepay']);
    expect(completo.match(/^- Cuando /gm)).toHaveLength(10);
    expect(completo).toContain('Crea un solo atajo llamado "MisGastos"');
    expect(completo).toContain('Si la Entrada del atajo no tiene ningún valor');
    const deSms = textoTodo(['sms']);
    expect(deSms).toContain('con esta automatización:');
    expect(deSms).not.toMatch(/una notificación|Apple Pay|BBVA|Nequi/);
    expect(textoTodo(['nequi'])).not.toMatch(/contenido del mensaje|BBVA|Apple Pay/);
    expect(textoTodo(['applepay'])).not.toContain('AVISO');
    // El aviso va después de escribir en el archivo: si no sale, no se guardó.
    for (const t of [completo, deSms, ...(['sms', 'applepay', 'nequi', 'bbva'] as ClaseAtajo[]).map((c) => textoAtajo(c, true))]) {
      const partes = t.split('Muestra la notificación "Guardado en MisGastos".');
      expect(partes.length).toBe(t === completo ? 3 : 2);
      for (const antes of partes.slice(0, -1)) expect(antes.trimEnd()).toMatch(/sin borrar lo que ya tenga\.(\n\d+\.)?$/);
    }
    // Con un filtro vacío, la automatización de una notificación no se activa.
    for (const t of [completo, textoTodo(['bbva']), textoAtajo('nequi'), textoAtajo('bbva')]) expect(t).toContain('no dejes Título, Subtítulo ni Mensaje vacíos');
    // Cada automatización de notificación dice en qué campo va su único filtro.
    for (const l of completo.split('\n').filter((x) => x.includes('una notificación de la app'))) expect(l).toMatch(/con un solo filtro: (Título|Mensaje) contiene "[^"]+"\.$/);
    expect(textoAtajo('sms')).not.toContain('Subtítulo');
    for (const t of [completo, deSms]) {
      const numeros = [...t.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
      expect(numeros).toEqual(numeros.map((_, i) => i + 1));
    }
  });

  it('la expresión del texto oculta cuentas y respeta montos', () => {
    const fuente = /regular (\S.*) por \*\*\*/.exec(textoAtajo('sms'))![1]!;
    const oculto = 'Pagaste $1.250.000 y COP 1250000 desde 12345678901'.replace(new RegExp(fuente, 'g'), '***');
    expect(oculto).toBe('Pagaste $1.250.000 y COP 1250000 desde ***');
    expect(limpiarSms(oculto)).toBe(oculto);
    // El celular de la otra persona dice a quién le pagaste; una cuenta que empieza por 3 no lo es.
    const pasar = (t: string) => t.replace(new RegExp(fuente, 'g'), '***');
    for (const t of ['Enviaste $20.000 a la llave 3001234567 el 10/03/26', 'Enviaste $20.000 al +573001234567.']) expect(pasar(t)).toBe(t);
    expect(pasar('cuenta 30012345678, tarjeta 4111111111111111, llave 900123456')).toBe('cuenta ***, tarjeta ***, llave ***');
  });
});
