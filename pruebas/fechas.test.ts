import { describe, expect, it } from 'vitest';
import { diasEntre, enBogota, esFechaValida, etiquetaDia, horaCorta, mesDe, nombreMes, semanaDe, sumarDias } from '../src/dominio/fechas';

describe('fechas de Bogotá', () => {
  it('usa Bogotá aunque el equipo esté en otra zona', () => {
    // Las pruebas corren con TZ=Asia/Tokyo (ver vite.config.ts).
    expect(new Date().getTimezoneOffset()).toBe(-540);
    expect(enBogota(new Date('2026-01-01T04:59:00Z'))).toEqual({ fecha: '2025-12-31', hora: '23:59' });
    expect(enBogota(new Date('2026-01-01T05:00:00Z'))).toEqual({ fecha: '2026-01-01', hora: '00:00' });
  });
  it('coincide con la zona America/Bogota del sistema', () => {
    for (const iso of ['2026-07-15T03:30:00Z', '2027-02-28T23:59:00Z']) {
      const esperado = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short',
      }).format(new Date(iso));
      const { fecha, hora } = enBogota(new Date(iso));
      expect(`${fecha} ${hora}`).toBe(esperado);
    }
  });
  it('semanas de lunes a domingo', () => {
    expect(semanaDe('2026-12-29')).toEqual({ desde: '2026-12-28', hasta: '2027-01-03' });
    expect(semanaDe('2026-12-27')).toEqual({ desde: '2026-12-21', hasta: '2026-12-27' });
  });
  it('meses, incluido febrero bisiesto', () => {
    expect(mesDe('2028-02-10')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' });
    expect(mesDe('2026-12-31').hasta).toBe('2026-12-31');
    expect(nombreMes('2026-12-01')).toBe('Diciembre de 2026');
  });
  it('suma días, valida y etiqueta', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(diasEntre('2026-02-27', '2026-03-01')).toBe(2);
    expect(esFechaValida('2026-02-30')).toBe(false);
    expect(esFechaValida('2026-2-3')).toBe(false);
    expect(etiquetaDia('2026-03-09', '2026-03-10')).toBe('Ayer');
    expect(etiquetaDia('2026-03-02', '2026-03-10')).toMatch(/^Lunes/);
  });
});

it('escribe la hora como en Colombia', () => {
  expect(['00:05', '09:30', '12:52', '21:05'].map((h) => horaCorta(h).replace(/\u00a0/g, ' '))).toEqual(['12:05 a. m.', '9:30 a. m.', '12:52 p. m.', '9:05 p. m.']);
});
