import { describe, expect, it } from 'vitest';
import { calcularGmf, digitosAMonto, formatearConSigno, formatearPesos, interpretarMonto } from '../src/dominio/montos';

describe('interpretarMonto', () => {
  it.each([
    ['$50.000', 50_000], ['$50,000.00', 50_000], ['COP 50.000,00', 50_000], ['50000', 50_000],
    ['$ 1.500.000', 1_500_000], ["$1'500.000", 1_500_000], ['1,500,000', 1_500_000], ['50000,00', 50_000], ['$41.565,60', 41_566], ['$50,000.75', 50_001],
    ['50.000 COP', 50_000], ['$\u00a050.000', 50_000], ['COP$12.345.678,00', 12_345_678], ['800', 800],
  ])('%s es seguro', (texto, valor) => {
    expect(interpretarMonto(texto)).toEqual({ estado: 'seguro', valor });
  });
  it.each([
    ['$50.000,5', 50_001], ['50.00', 50], ['1.500,000', 1_500_000], ['0.500', 500],
  ])('%s es dudoso', (texto, valor) => {
    expect(interpretarMonto(texto)).toEqual({ estado: 'dudoso', valor });
  });
  it.each(['', 'hola', '$', '0', '1.50.000', '50.', '-5000', '12.34.56', '9999999999999999'])('%s es inválido', (texto) => {
    expect(interpretarMonto(texto).estado).toBe('invalido');
  });
});

describe('formato', () => {
  it('usa puntos de miles y no muestra decimales', () => {
    expect(formatearPesos(1_234_567)).toBe('$1.234.567');
    expect(formatearPesos(0)).toBe('$0');
    expect(formatearPesos(-50_000)).toBe('−$50.000');
    expect(formatearConSigno(50_000)).toBe('+$50.000');
  });
  it('lo digitado siempre da un entero dentro del tope', () => {
    expect(digitosAMonto('$ 50.000')).toBe(50_000);
    expect(digitosAMonto('')).toBe(0);
    expect(digitosAMonto('9'.repeat(30))).toBe(999_999_999_999);
  });
  it('4x1000', () => {
    expect(calcularGmf(1_000_000)).toBe(4_000);
    expect(calcularGmf(50_100)).toBe(200);
  });
});
