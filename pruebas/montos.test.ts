import { describe, expect, it } from 'vitest';
import { agregarTecla, calcularGmf, escritoAMonto, formatearConSigno, formatearPesos, interpretarMonto, limpiarEscrito, montoAEscrito, mostrarEscrito } from '../src/dominio/montos';

describe('interpretarMonto', () => {
  it.each([
    ['$50.000', 50_000_00], ['$50,000.00', 50_000_00], ['COP 50.000,00', 50_000_00], ['50000', 50_000_00],
    ['$ 1.500.000', 1_500_000_00], ["$1'500.000", 1_500_000_00], ['1,500,000', 1_500_000_00], ['50000,00', 50_000_00], ['$41.565,60', 41_565_60], ['$50,000.75', 50_000_75],
    ['50.000 COP', 50_000_00], ['$\u00a050.000', 50_000_00], ['COP$12.345.678,00', 12_345_678_00], ['800', 800_00],
  ])('%s es seguro', (texto, valor) => {
    expect(interpretarMonto(texto)).toEqual({ estado: 'seguro', valor });
  });
  it.each([
    ['$50.000,5', 50_000_50], ['50.00', 50_00], ['$183,60', 183_60], ['1.500,000', 1_500_000_00], ['0.500', 500_00],
  ])('%s es dudoso', (texto, valor) => {
    expect(interpretarMonto(texto)).toEqual({ estado: 'dudoso', valor });
  });
  it.each(['', 'hola', '$', '0', '1.50.000', '50.', '-5000', '12.34.56', '9999999999999999'])('%s es inválido', (texto) => {
    expect(interpretarMonto(texto).estado).toBe('invalido');
  });
});

describe('formato', () => {
  it('usa puntos de miles, y coma solo si hay centavos', () => {
    expect(formatearPesos(1_234_567_00)).toBe('$1.234.567');
    expect(formatearPesos(183_60)).toBe('$183,60');
    expect(formatearPesos(-1_234_05)).toBe('−$1.234,05');
    expect(formatearPesos(5)).toBe('$0,05');
    expect(formatearPesos(0)).toBe('$0');
    expect(formatearPesos(-50_000_00)).toBe('−$50.000');
    expect(formatearConSigno(50_000_00)).toBe('+$50.000');
  });
  it('lo escrito admite una coma y dos decimales, y siempre da un entero dentro del tope', () => {
    const casos: Array<[string, string, number]> = [
      ['$ 50.000', '50000', 50_000_00], ['', '', 0], ['$1.234,5', '1234,5', 1_234_50], ['$1.234,567', '1234,56', 1_234_56], [',5', '0,5', 50],
      ['$1.234.', '1234,', 1_234_00], ['007', '7', 7_00], ['9'.repeat(30), '9'.repeat(12), 999_999_999_999_00],
    ];
    for (const [texto, escrito, monto] of casos) {
      expect(limpiarEscrito(texto), texto).toBe(escrito);
      expect(escritoAMonto(texto), texto).toBe(monto);
    }
  });
  it('el teclado escribe la coma y no se pasa del tope', () => {
    const escribir = (teclas: string[]) => teclas.reduce(agregarTecla, '');
    expect(escribir(['4', '5', '9', '0', '0', ',', '5', '0', '9'])).toBe('45900,50');
    expect(escribir([',', ',', '5'])).toBe('0,5');
    expect(escribir(['000', '5'])).toBe('5');
    expect(escribir([...'999999999999', '9', '000'])).toBe('999999999999');
    expect(mostrarEscrito('45900,')).toBe('$45.900,');
    expect(mostrarEscrito('')).toBe('$0');
  });
  it('un monto guardado se vuelve a escribir igual', () => {
    for (const m of [0, 5, 183_60, 45_900_00, 41_565_05]) expect(escritoAMonto(montoAEscrito(m))).toBe(m);
  });
  it('4x1000', () => {
    expect(calcularGmf(1_000_000_00)).toBe(4_000_00);
    expect(calcularGmf(45_900_00)).toBe(183_60);
    expect(calcularGmf(41_565_60)).toBe(166_26);
  });
});
