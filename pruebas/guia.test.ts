import { describe, expect, it } from 'vitest';
import { avisosNecesarios, crearCuentas, esNueva, guiaAbierta } from '../src/dominio/guia';
import { conCambios } from '../src/dominio/operaciones';
import { datosIniciales } from '../src/dominio/semillas';
import { crearRespaldo, leerRespaldo } from '../src/datos/respaldo';

const con = (d: ReturnType<typeof datosIniciales>, guia: NonNullable<typeof d.ajustes.guia>) => ({ ...d, ajustes: { ...d.ajustes, guia } });

describe('puesta en marcha', () => {
  it('se abre sola solo en una app sin estrenar, y sigue hasta terminar', () => {
    const d = datosIniciales();
    expect(esNueva(d)).toBe(true);
    const lista = conCambios(d, crearCuentas(['nequi'], { nequi: 500_000 }, d));
    // Quien ya tenía cuentas antes de esta versión no la ve.
    expect(guiaAbierta(lista)).toBe(false);
    expect(guiaAbierta(con(lista, { paso: 'avisos', atajos: [] }))).toBe(true);
    expect(guiaAbierta(con(lista, { paso: 'rapido', atajos: [] }))).toBe(true);
    expect(guiaAbierta(con(lista, { paso: 'lista', atajos: ['todo'] }))).toBe(false);
    expect(guiaAbierta(con(d, { paso: 'lista', atajos: [] }))).toBe(false);
  });

  it('crea cada cuenta una vez, con su tipo y su saldo', () => {
    const d = datosIniciales();
    const antes = conCambios(d, crearCuentas(['nequi', 'bancolombia'], { efectivo: 100, nequi: 200 }, d));
    expect(antes.cuentas.map((c) => [c.nombre, c.tipo, c.saldoInicial])).toEqual([['Efectivo', 'efectivo', 100], ['Nequi', 'billetera', 200], ['Bancolombia', 'banco', 0]]);
    expect(new Set(antes.cuentas.map((c) => c.orden)).size).toBe(3);
    expect(crearCuentas(['nequi'], { nequi: 900 }, antes)).toEqual([]);
  });

  it('pide solo los avisos de sus bancos', () => {
    const d = datosIniciales();
    const avisos = (bancos: Parameters<typeof crearCuentas>[0], pay = false) => avisosNecesarios(conCambios(d, crearCuentas(bancos, {}, d)).cuentas, pay);
    expect(avisos([])).toEqual([]);
    expect(avisos(['nequi'])).toEqual(['nequi']);
    expect(avisos(['bbva', 'davivienda'], true)).toEqual(['sms', 'bbva', 'applepay']);
  });

  it('la copia conserva por dónde iba y rechaza una dañada', () => {
    const d = con(datosIniciales(), { paso: 'avisos', atajos: ['todo'] });
    const copia = JSON.stringify(crearRespaldo(d));
    expect(leerRespaldo(copia)).toMatchObject({ respaldo: { datos: { ajustes: { guia: { paso: 'avisos', atajos: ['todo'] } } } } });
    expect(() => leerRespaldo(copia.replace('"avisos"', '"otro"'))).toThrow(/ajustes/);
    // Cómo se importa también viaja en la copia; las de antes no lo traen y siguen sirviendo.
    const elegido = JSON.stringify(crearRespaldo({ ...d, ajustes: { ...d.ajustes, importar: 'archivo' } }));
    expect(leerRespaldo(elegido)).toMatchObject({ respaldo: { datos: { ajustes: { importar: 'archivo' } } } });
    expect(() => leerRespaldo(elegido.replace('"importar":"archivo"', '"importar":"otro"'))).toThrow(/ajustes/);
  });
});
