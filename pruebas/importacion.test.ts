import { describe, expect, it } from 'vitest';
import type { Datos, Detectado, ReglaBanco } from '../src/dominio/tipos';
import {
  borradorDetectado, borradorPareja, clasificar, cuentaPara, cuentaPorCrear, cuentasPropias, describirDetectado, destinoPorCrear, descartar, guardarDividido, llegoVacio, parecePropia, parecidos, parejaPropia, pendientes,
  pregunta, releerPendientes, sonDistintos, sonElMismo,
} from '../src/dominio/bandeja';
import { cambiosImportacion, categoriasParaAtajos, faltanEnAtajos, huella, leerLineas, prepararImportacion, resumenImportacion, traeMovimientos } from '../src/dominio/importacion';
import { calcularSaldos, resumir } from '../src/dominio/calculos';
import { guardarMovimiento, invertir } from '../src/dominio/operaciones';
import { aplicar, cuenta, datosPrueba, registrar } from './ayudas';

// Datos inventados: ningún mensaje, tarjeta ni comercio es real.
const AHORA = new Date('2026-03-10T20:00:00-05:00');
const pago = (id: string, extra: object = {}) =>
  JSON.stringify({ v: '1', tipo: 'applepay', id, fecha: '2026-03-10T12:30:00-05:00', monto: '$ 45.900,00', comercio: 'Tienda Ejemplo', tarjeta: 'Tarjeta Prueba', ...extra });
const sms = (id: string, texto: string, extra: object = {}) =>
  JSON.stringify({ v: '1', tipo: 'sms', id, fecha: '2026-03-10T12:32:00-05:00', texto, ...extra });
const respuesta = (id: string, categoria: string) => JSON.stringify({ v: '1', tipo: 'respuesta', id, categoria });
const RECIBO = 'Nequi: Recibiste $200.000 de PERSONA PRUEBA';
const ENVIO = 'Banco Ficticio: Transferiste $50.000 a PERSONA PRUEBA desde tu cuenta *0000';

const importar = (datos: Datos, ...lineas: string[]) => {
  const previa = prepararImportacion(lineas.join('\n'), datos, AHORA);
  return { previa, datos: aplicar(datos, cambiosImportacion(previa)) };
};
const guardarComo = (datos: Datos, d: Detectado, parcial: object) => {
  const r = clasificar(d, guardarMovimiento({ ...borradorDetectado(d, datos), ...parcial }, datos));
  if (!r.ok) throw new Error(JSON.stringify(r.errores));
  return { datos: aplicar(datos, r.cambios), cambios: r.cambios };
};
const RANGO = { desde: '2026-03-01', hasta: '2026-03-31' };

describe('lectura del archivo', () => {
  it('soporta comillas, tildes, saltos de línea, BOM y CRLF', () => {
    const texto = 'Recibiste $5.000 de "Ana Ñáñez"\nGracias';
    const [a, b] = leerLineas(`\uFEFF${sms('1', texto)}\r\n\r\n${pago('2')}\r\n`);
    expect(a).toMatchObject({ ok: true, objeto: { texto } });
    expect(b).toMatchObject({ ok: true, objeto: { id: '2' } });
  });

  it('acepta un JSON en varias líneas y dos pegados en la misma', () => {
    const largo = JSON.stringify(JSON.parse(pago('1')), null, 2);
    expect(leerLineas(`${largo}\n${pago('2')}${pago('3')}`).map((l) => l.ok && l.objeto.id)).toEqual(['1', '2', '3']);
  });

  it('un archivo muy dañado no congela la app ni se pierde nada', () => {
    const buena = '{"v":"1","tipo":"sms","id":"b1","fecha":"2026-03-10T10:00:00-05:00","texto":"Recibiste $50.000 de ANA"}';
    for (const mala of ['{"a', '{"a}', `{${'x'.repeat(200)}}`]) {
      const antes = performance.now();
      const eventos = leerLineas(`${`${mala}\n`.repeat(20_000)}${buena}`);
      expect(performance.now() - antes, mala.slice(0, 5)).toBeLessThan(3000);
      expect(eventos).toHaveLength(20_001);
      expect(eventos.at(-1)).toMatchObject({ ok: true, objeto: { id: 'b1' } });
    }
  });

  it('una línea cortada no arrastra a las siguientes', () => {
    const lineas = leerLineas(`${pago('1')}\n${pago('2').slice(0, 60)}\n${pago('3')}\ntexto suelto`);
    expect(lineas.map((l) => l.ok)).toEqual([true, false, true, false]);
  });
});

describe('importación', () => {
  it('lee pagos y SMS, y no los cuenta hasta clasificarlos', () => {
    const inicio = datosPrueba();
    const { datos, previa } = importar(inicio, pago('a1'), sms('s1', RECIBO));
    expect(previa.nuevos).toHaveLength(2);
    expect(pendientes(datos).map((d) => [d.id, d.monto, d.contraparte, d.dudas])).toEqual([
      ['a1', 45_900_00, 'Tienda Ejemplo', []], ['s1', 200_000_00, 'PERSONA PRUEBA', []],
    ]);
    expect(resumir(datos.movimientos, RANGO)).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
    expect(calcularSaldos(datos.cuentas, datos.movimientos)).toEqual(calcularSaldos(inicio.cuentas, []));
  });

  it('omite lo ya importado, aunque se haya clasificado o descartado', () => {
    let { datos } = importar(datosPrueba(), pago('a1'), sms('s1', RECIBO), sms('s2', ENVIO));
    const [a1, s1] = pendientes(datos);
    datos = guardarComo(datos, a1!, { cuentaId: 'visa', categoriaId: 'cat-mercado' }).datos;
    datos = aplicar(datos, descartar(s1!));
    const otra = importar(datos, pago('a1'), sms('s1', RECIBO), sms('s2', ENVIO), pago('a2', { monto: '$1.000' }));
    expect(otra.previa).toMatchObject({ repetidos: 3 });
    expect(otra.previa.nuevos.map((d) => d.id)).toEqual(['a2']);
    // Una línea repetida dentro del mismo archivo también cuenta una vez.
    expect(importar(datosPrueba(), pago('a1'), pago('a1')).previa).toMatchObject({ repetidos: 1, nuevos: [{ id: 'a1' }] });
  });

  it('la respuesta de Atajos guarda el movimiento cuando la cuenta ya se conoce', () => {
    const primera = importar(datosPrueba(), pago('a1'), respuesta('a1', 'mercado'));
    // Primera vez con esa tarjeta: falta confirmar la cuenta.
    expect(primera.previa).toMatchObject({ listos: [], nuevos: [{ id: 'a1', respuesta: 'mercado' }] });
    const d = pendientes(primera.datos)[0]!;
    expect(borradorDetectado(d, primera.datos)).toMatchObject({ categoriaId: 'cat-mercado', cuentaId: '' });
    const { datos } = guardarComo(primera.datos, d, { cuentaId: 'visa' });

    const segunda = importar(datos, pago('a2', { monto: '$8.000', fecha: '2026-03-10T18:00:00-05:00' }), respuesta('a2', 'Comidas'));
    expect(segunda.previa.listos).toMatchObject([{ categoria: 'Comidas' }]);
    expect(pendientes(segunda.datos)).toHaveLength(0);
    expect(segunda.datos.movimientos.find((m) => m.monto === 8_000_00)).toMatchObject({ cuentaId: 'visa', categoriaId: 'cat-restaurantes', hora: '18:00', medio: 'tarjeta' });
    expect(importar(segunda.datos, pago('a2', { monto: '$8.000' }), respuesta('a2', 'Comidas')).previa).toMatchObject({ repetidos: 1, nuevos: [], listos: [] });
  });

  it('"Después", una categoría que ya no existe o ninguna respuesta lo dejan pendiente', () => {
    const { previa } = importar(datosPrueba(), pago('a1'), respuesta('a1', 'Después'), pago('a2', { monto: '$1.000' }), respuesta('a2', 'Categoría vieja'), pago('a3', { monto: '$2.000' }));
    expect(previa.nuevos.map((d) => d.respuesta)).toEqual([null, 'Categoría vieja', null]);
  });

  it('un aviso que llegó sin texto se guarda y lo dice claro', () => {
    const { previa, datos } = importar(datosPrueba(), sms('v1', ': .'));
    expect(previa.nuevos).toHaveLength(1);
    const [d] = pendientes(datos);
    expect(llegoVacio(d!)).toBe(true);
    expect(describirDetectado(d!)).toBe('Llegó un aviso, pero sin texto.');
    // Así quedó guardado con la versión 2.9.6.
    expect(llegoVacio({ ...d!, texto: ': .' })).toBe(true);
    expect(llegoVacio({ ...d!, texto: 'Hola' })).toBe(false);
  });

  it('un pendiente guardado con iniciales se completa al importar otra vez', () => {
    const linea = sms('c1', 'Banco Ficticio: Transferiste $50.000 a la llave persona.falsa@ejemplo.com desde tu cuenta 12345678901');
    const { datos } = importar(datosPrueba(), linea);
    const [d] = pendientes(datos);
    expect(d).toMatchObject({ contraparte: 'persona.falsa@ejemplo.com', texto: expect.stringContaining('cuenta ***') });
    // Así lo guardaba la versión 2.9.3.
    const viejo = { ...datos, detectados: [{ ...d!, contraparte: 'pe***', texto: d!.texto.replace('persona.falsa@ejemplo.com', 'pe***') }] };
    const r = importar(viejo, linea);
    expect(r.previa).toMatchObject({ nuevos: [], repetidos: 1 });
    expect(resumenImportacion(r.previa)).toBe('Los pendientes ya muestran a quién fue.');
    expect(pendientes(r.datos)).toEqual([d]);
    // Con una respuesta nueva del atajo se guardan las dos cosas.
    expect(pendientes(importar(viejo, linea, respuesta('c1', 'Mercado')).datos)).toEqual([{ ...d, respuesta: 'Mercado' }]);
    expect(importar(r.datos, linea).previa.completados).toEqual([]);
  });

  it('una respuesta que llega después completa el pendiente guardado', () => {
    const { datos } = importar(datosPrueba(), pago('a1'));
    const r = importar(datos, pago('a1'), respuesta('a1', 'Mercado'));
    expect(r.previa.respondidos).toHaveLength(1);
    expect(pendientes(r.datos)[0]!.respuesta).toBe('Mercado');
    expect(importar(r.datos, pago('a1'), respuesta('a1', 'Mercado')).previa.respondidos).toHaveLength(0);
  });

  it('las líneas dañadas quedan señaladas en la bandeja y no se repiten', () => {
    const lineas = ['{"v":"1","tipo":"sms","id":"x', 'hola', pago('', { monto: '$7.000' }), JSON.stringify({ v: '1', tipo: 'otra', id: 'z' }), respuesta('perdida', 'Mercado')];
    const { datos, previa } = importar(datosPrueba(), ...lineas);
    expect(previa.nuevos).toHaveLength(5);
    expect(previa.nuevos.every((d) => d.dudas.includes('linea'))).toBe(true);
    expect(previa.nuevos.find((d) => d.monto === 7_000_00)).toBeTruthy();
    expect(previa.nuevos.filter((d) => d.origen === 'otro').every((d) => d.texto !== '')).toBe(true);
    expect(importar(datos, ...lineas).previa).toMatchObject({ nuevos: [], repetidos: 5 });
  });

  it('el mismo ID con otros datos no se pierde', () => {
    const { previa } = importar(datosPrueba(), pago('a1'), pago('a1', { monto: '$9.000' }));
    expect(previa.nuevos.map((d) => [d.monto, d.dudas])).toEqual([[45_900_00, []], [9_000_00, ['linea']]]);
    expect(new Set(previa.nuevos.map((d) => d.id)).size).toBe(2);
  });

  it('muestra los mensajes ignorados, deja rescatarlos y no guarda su texto', () => {
    const contenido = [sms('c1', 'Tu código es 123456'), sms('r1', 'Tu compra por $80.000 en TIENDA fue rechazada')].join('\n');
    const base = datosPrueba();
    const previa = prepararImportacion(contenido, base, AHORA);
    expect(previa.ignorados.map((i) => i.motivo)).toEqual(['clave', 'rechazada']);
    const datos = aplicar(base, cambiosImportacion(previa, new Set(['r1'])));
    expect(pendientes(datos).map((d) => [d.id, d.monto])).toEqual([['r1', 80_000_00]]);
    expect(datos.detectados.find((d) => d.id === 'c1')).toMatchObject({ estado: 'ignorado', texto: '' });
    expect(prepararImportacion(contenido, datos, AHORA)).toMatchObject({ ignorados: [], repetidos: 2 });
  });

  it('señala montos y fechas dudosos', () => {
    const { previa } = importar(datosPrueba(),
      pago('a1', { monto: '' }), pago('a2', { monto: 'US$ 20.00' }), pago('a3', { monto: 'COP 50,000.00' }), pago('a4', { monto: 50000 }),
      pago('20260309081500123-1', { fecha: 'ayer' }), pago('a6', { fecha: '2031-01-01T10:00:00-05:00' }), pago('a7', { fecha: '2026-03-10T03:30:00+0000' }));
    expect(previa.nuevos.map((d) => [d.monto, d.dudas, d.fecha, d.hora])).toEqual([
      [null, ['monto'], '2026-03-10', '12:30'], [null, ['moneda'], '2026-03-10', '12:30'],
      [50_000_00, [], '2026-03-10', '12:30'], [50_000_00, [], '2026-03-10', '12:30'],
      [45_900_00, ['fecha'], '2026-03-09', '08:15'], [45_900_00, ['fecha'], '2026-03-10', '20:00'],
      [45_900_00, [], '2026-03-09', '22:30'],
    ]);
  });

  it('se puede deshacer completa', () => {
    const base = datosPrueba();
    const cambios = cambiosImportacion(prepararImportacion([pago('a1'), sms('s1', RECIBO)].join('\n'), base, AHORA));
    expect(aplicar(aplicar(base, cambios), invertir(cambios))).toEqual(base);
  });

  it('un archivo de prueba de la fase 0 también sirve', () => {
    const linea = '{"v":"1","tipo":"sms","id":"20260310183012345-482913","fecha":"2026-03-10T18:30:12-05:00","texto":"PRUEBA MISGASTOS: Recibiste $50.000 de \\"María Ñáñez\\"\\nen tu cuenta ***"}';
    expect(importar(datosPrueba(), linea).previa.nuevos[0]).toMatchObject({ operacion: 'recibo', monto: 50_000_00, contraparte: 'María Ñáñez', fecha: '2026-03-10', hora: '18:30' });
  });
});

describe('líneas que el atajo escribió como texto', () => {
  // Llaves dobles, "v" sin comillas y comillas del mensaje sin proteger.
  const smsTexto = (id: string, texto: string) => `{{"v": 1, "tipo": "sms", "id": "${id}", "fecha": "2026-03-10T16:49:48-05:00", "texto": "${texto}"}}`;
  const PRUEBA = 'PRUEBA MISGASTOS: Recibiste $50.000 de "María Ñáñez" en tu cuenta ***';
  const RECIBIDO = { origen: 'sms', operacion: 'recibo', monto: 50_000_00, contraparte: 'María Ñáñez', fecha: '2026-03-10', hora: '16:49', dudas: [] };

  it('se entienden sin marcarlas como dudosas', () => {
    expect(importar(datosPrueba(), smsTexto('20260310164948001-292645', PRUEBA)).previa.nuevos).toMatchObject([{ id: '20260310164948001-292645', ...RECIBIDO }]);
  });

  it('también con un salto de línea en el mensaje, pegadas o junto a una cortada', () => {
    const conSalto = smsTexto('t1', PRUEBA.replace(' en tu', '\nen tu'));
    const { nuevos } = importar(datosPrueba(), conSalto, `${smsTexto('t2', ENVIO)}${smsTexto('t3', RECIBO)}`, smsTexto('t4', ENVIO).slice(0, 70), sms('t5', RECIBO)).previa;
    expect(nuevos.map((d) => [d.origen === 'otro' ? 'cortada' : d.id, d.monto])).toEqual([['t1', 50_000_00], ['t2', 50_000_00], ['t3', 200_000_00], ['cortada', null], ['t5', 200_000_00]]);
  });

  it('Apple Pay y la respuesta, con comillas en el comercio y montos sin comillas', () => {
    const apple = (id: string, monto: string) => `{{"v": 1, "tipo": "applepay", "id": "${id}", "fecha": "2026-03-10T12:30:00-05:00", "monto": ${monto}, "comercio": "Asadero "El Falso", local 2", "tarjeta": "Tarjeta Prueba"}}`;
    const { nuevos } = importar(datosPrueba(), apple('p1', '"$ 45.900,00"'), apple('p2', '$100.000'), apple('p3', '100.000'),
      '{{"v": 1, "tipo": "respuesta", "id": "p1", "categoria": "Mercado"}}').previa;
    expect(nuevos.map((d) => [d.id, d.monto, d.contraparte, d.fuente, d.respuesta])).toEqual([
      ['p1', 45_900_00, 'Asadero "El Falso", local 2', 'Tarjeta Prueba', 'Mercado'],
      ['p2', 100_000_00, 'Asadero "El Falso", local 2', 'Tarjeta Prueba', null],
      ['p3', 100_000_00, 'Asadero "El Falso", local 2', 'Tarjeta Prueba', null],
    ]);
    // Aunque el JSON sea válido, 100.000 sin comillas no se lee como 100.
    expect(importar(datosPrueba(), pago('p4').replace('"$ 45.900,00"', '100.000')).previa.nuevos[0]).toMatchObject({ monto: 100_000_00 });
  });

  it('al importar otra vez reemplaza la línea que no se entendía, y se puede deshacer', () => {
    const linea = smsTexto('t1', PRUEBA);
    const vieja: Detectado = {
      id: huella(linea), origen: 'otro', estado: 'pendiente', operacion: null, monto: null, fecha: '2026-03-10', hora: '17:40', contraparte: '', banco: '',
      fuente: '', texto: linea, dudas: ['linea', 'fecha'], respuesta: null, distintoDe: [], duplicadoDe: null, movimientoIds: [], recibido: AHORA.toISOString(),
    };
    const antes: Datos = { ...datosPrueba(), detectados: [vieja] };
    const { previa, datos } = importar(antes, linea);
    expect(pendientes(datos)).toMatchObject([{ id: 't1', ...RECIBIDO }]);
    expect(aplicar(datos, invertir(cambiosImportacion(previa))).detectados).toEqual([vieja]);
    expect(importar(datos, linea).previa).toMatchObject({ nuevos: [], repetidos: 1, arreglados: [] });
    // Si ya la habías descartado o clasificado, no vuelve a aparecer.
    expect(importar({ ...antes, detectados: [{ ...vieja, estado: 'descartado' }] }, linea).previa).toMatchObject({ nuevos: [], repetidos: 1 });
  });

  it('lo que no tiene claves claras sigue señalado', () => {
    const { nuevos } = importar(datosPrueba(), '{{"texto": "sin tipo"}}', '{{"tipo": "sms", "id": "x", "tipo": "sms", "texto": "repetida"}}', '{hola}').previa;
    expect(nuevos.map((d) => [d.origen, d.dudas.includes('linea')])).toEqual([['otro', true], ['otro', true], ['otro', true]]);
  });
});

describe('bandeja', () => {
  it('pregunta según lo que pasó', () => {
    const { datos } = importar(datosPrueba(), sms('s1', ENVIO), sms('s2', RECIBO, { fecha: '2026-03-10T13:00:00-05:00' }));
    expect(pendientes(datos).map((d) => `${describirDetectado(d)} ${pregunta(d)}`)).toEqual([
      'Transferiste $50.000 a PERSONA PRUEBA. ¿A qué gasto corresponde?',
      'Recibiste $200.000 de PERSONA PRUEBA. ¿A qué ingreso corresponde?',
    ]);
  });

  it('un retiro y el pago de la tarjeta se proponen como transferencia propia', () => {
    const base = datosPrueba();
    const { datos } = importar(base, sms('s1', 'Nequi: Retiraste $100.000 en CAJERO'), sms('s2', 'Nequi: Pagaste $300.000 a tu tarjeta de crédito'));
    const [retiro, tarjeta] = pendientes(datos);
    expect(borradorDetectado(retiro!, datos)).toMatchObject({ tipo: 'transferencia', cuentaId: 'nequi', cuentaDestinoId: 'cta-efectivo' });
    expect(borradorDetectado(tarjeta!, datos)).toMatchObject({ tipo: 'transferencia', cuentaId: 'nequi', cuentaDestinoId: 'visa' });
    const r = guardarComo(datos, retiro!, {});
    expect(resumir(r.datos.movimientos, RANGO)).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
    expect(calcularSaldos(r.datos.cuentas, r.datos.movimientos).get('cta-efectivo')).toBe(100_000_00);
  });

  it('recuerda la cuenta de cada tarjeta; el nombre parecido solo se propone', () => {
    let { datos } = importar(datosPrueba(), sms('s1', RECIBO), pago('a1'));
    const [a1, s1] = pendientes(datos);
    expect(cuentaPara(s1!, datos)).toMatchObject({ cuenta: { id: 'nequi' }, segura: false });
    expect(cuentaPara(a1!, datos)).toBeNull();
    // Un banco que la app no conoce se reconoce por el nombre de tu cuenta.
    const propia = { ...datos, cuentas: datos.cuentas.map((c) => (c.id === 'banco' ? { ...c, nombre: 'Banco Ficticio' } : c)) };
    const envio = importar(propia, sms('s9', 'Banco Ficticio: Retiraste $10.000 de efectivo')).datos;
    expect(cuentaPara(envio.detectados.find((d) => d.id === 's9')!, envio)).toMatchObject({ cuenta: { id: 'banco' }, segura: false });
    datos = guardarComo(datos, a1!, { cuentaId: 'visa', categoriaId: 'cat-mercado' }).datos;
    ({ datos } = importar(datos, pago('a2', { monto: '$3.000', comercio: 'Otro' })));
    expect(cuentaPara(datos.detectados.find((d) => d.id === 'a2')!, datos)).toMatchObject({ cuenta: { id: 'visa' }, segura: true });
  });

  it('dividir conserva el total y liga la comisión una sola vez', () => {
    const { datos } = importar(datosPrueba(), pago('a1'));
    const d = pendientes(datos)[0]!;
    const b = { ...borradorDetectado(d, datos), cuentaId: 'visa', comision: 1_000_00 };
    const partes = [{ categoriaId: 'cat-mercado', monto: 40_000_00 }, { categoriaId: 'cat-hogar', monto: 5_900_00 }];
    const r = clasificar(d, guardarDividido(b, partes, datos));
    if (!r.ok) throw new Error();
    const listo = aplicar(datos, r.cambios);
    expect(listo.movimientos.filter((m) => !m.cargo).map((m) => [m.categoriaId, m.monto]).sort()).toEqual([['cat-hogar', 5_900_00], ['cat-mercado', 40_000_00]]);
    expect(resumir(listo.movimientos, RANGO).gastos).toBe(46_900_00);
    expect(listo.detectados[0]).toMatchObject({ estado: 'clasificado', texto: '', movimientoIds: { length: 2 } });
    expect(aplicar(listo, invertir(r.cambios))).toEqual(datos);

    const falla = (p: typeof partes) => { const x = guardarDividido(b, p, datos); return x.ok ? '' : x.errores.partes; };
    expect(falla([{ categoriaId: 'cat-mercado', monto: 40_000_00 }, { categoriaId: 'cat-hogar', monto: 1_50 }])).toMatch('suman $40.001,50');
    expect(falla([{ categoriaId: 'cat-mercado', monto: 45_900_00 }, { categoriaId: 'cat-hogar', monto: 0 }])).toMatch('mayor que cero');
    expect(falla([{ categoriaId: 'cat-mercado', monto: 45_900_00 }])).toMatch('al menos dos');
    expect(falla([{ categoriaId: 'cat-mercado', monto: 45_000_00 }, { categoriaId: null as never, monto: 900_00 }])).toMatch('categoría');
    const sinCuenta = guardarDividido({ ...b, cuentaId: '' }, partes, datos);
    expect(sinCuenta).toMatchObject({ ok: false, errores: { cuenta: expect.any(String) } });
  });

  it('releer con una regla nueva completa los SMS pendientes', () => {
    const raro = 'MiBanco: mov. debito VR 32.500 y saldo 900.000 comercio PANADERIA SOL';
    const { datos } = importar(datosPrueba(), sms('s1', raro), pago('a1'));
    expect(datos.detectados.find((d) => d.id === 's1')).toMatchObject({ monto: null });
    const regla: ReglaBanco = { id: 'r', nombre: 'MiBanco', palabras: ['MiBanco'], cuentaId: 'banco', creado: '', frases: [{ operacion: 'compra', plantilla: 'debito VR {monto} y {...} comercio {comercio}' }] };
    const cambios = releerPendientes(datos, [regla]);
    expect(cambios).toHaveLength(1);
    const listo = { ...aplicar(datos, cambios), reglas: [regla] };
    const d = listo.detectados.find((x) => x.id === 's1')!;
    expect(d).toMatchObject({ operacion: 'compra', monto: 32_500_00, contraparte: 'PANADERIA SOL', dudas: [], fecha: '2026-03-10', hora: '12:32' });
    expect(cuentaPara(d, listo)).toMatchObject({ cuenta: { id: 'banco' }, segura: true });
  });

  it('exporta la lista de categorías activas de la A a la Z', () => {
    const datos = datosPrueba();
    datos.categorias = datos.categorias.map((c) => (c.id === 'cat-ropa' ? { ...c, archivada: true } : c));
    const lista = JSON.parse(categoriasParaAtajos(datos));
    expect(lista.gasto.slice(0, 3)).toEqual(['Después', 'Comidas', 'Comisiones']);
    expect(lista.gasto.at(-1)).toBe('4x1000');
    expect(lista.gasto).not.toContain('Ropa');
    expect(lista.ingreso).toEqual(['Después', 'Otros ingresos', 'Salario', 'Ventas']);
    // «Nuevo movimiento» usa las mismas, con la opción de crear una.
    expect(lista.Ingreso).toEqual(['Después', '+ Crear categoría de ingreso', 'Otros ingresos', 'Salario', 'Ventas']);
    expect(lista.Gasto).toEqual(['Después', '+ Crear categoría de gasto', ...lista.gasto.slice(1)]);
  });

  it('solo avisa si a Atajos le falta algo que la app sí tiene', () => {
    const datos = datosPrueba();
    datos.categorias = datos.categorias.map((c) => (c.id === 'cat-ropa' ? { ...c, archivada: true } : c));
    // Nunca se le mandaron: no hay nada que poner al día.
    expect(faltanEnAtajos(datos)).toEqual([]);
    const mandado = { ...datos, ajustes: { ...datos.ajustes, categoriasEnAtajos: categoriasParaAtajos(datos) } };
    expect(faltanEnAtajos(mandado)).toEqual([]);
    const cambiar = (id: string, extra: object) => ({ ...mandado, categorias: mandado.categorias.map((c) => (c.id === id ? { ...c, ...extra } : c)) });
    expect(faltanEnAtajos(cambiar('cat-ropa', { archivada: false }))).toEqual(['Ropa']);
    expect(faltanEnAtajos(cambiar('cat-mercado', { nombre: 'Víveres' }))).toEqual(['Víveres']);
    // Lo que se quita, se reordena o solo cambia de tildes no molesta.
    expect(faltanEnAtajos(cambiar('cat-mercado', { archivada: true }))).toEqual([]);
    expect(faltanEnAtajos(cambiar('cat-mercado', { nombre: 'MERCADO', orden: 99 }))).toEqual([]);
    expect(faltanEnAtajos({ ...mandado, cuentas: [...mandado.cuentas, { ...mandado.cuentas[1]!, id: 'x', nombre: 'Banco Nuevo' }] })).toEqual(['Banco Nuevo']);
    // Un contenido dañado cuenta como que no tiene nada, sin romper la pantalla.
    expect(faltanEnAtajos({ ...datos, ajustes: { ...datos.ajustes, categoriasEnAtajos: 'x' } })).toContain('Mercado');
  });
});

describe('posibles duplicados', () => {
  const COMPRA = 'Banco Ficticio: Compraste $45.900 en TIENDA EJ con tu T.Deb *0000';
  const par = () => {
    const { datos } = importar(datosPrueba(), pago('a1'), sms('s1', COMPRA));
    return { datos, a1: datos.detectados.find((d) => d.id === 'a1')!, s1: datos.detectados.find((d) => d.id === 's1')! };
  };

  it('pregunta si un pago y un SMS se parecen, y no los guarda solo', () => {
    const { datos, a1, s1 } = par();
    expect(parecidos(a1, datos)).toMatchObject([{ tipo: 'detectado', otro: { id: 's1' } }]);
    expect(parecidos(s1, datos)).toMatchObject([{ tipo: 'detectado', otro: { id: 'a1' } }]);
    const conocida = guardarComo(datos, a1, { cuentaId: 'visa', categoriaId: 'cat-mercado' }).datos;
    const r = importar(conocida, pago('a5', { fecha: '2026-03-10T17:00:00-05:00' }), respuesta('a5', 'Mercado'), sms('s5', COMPRA, { fecha: '2026-03-10T17:04:00-05:00' }));
    expect(r.previa.listos).toHaveLength(0);
  });

  it('"son distintos" deja de preguntar', () => {
    const { datos, a1 } = par();
    const listo = aplicar(datos, sonDistintos(a1, 's1'));
    for (const d of listo.detectados) expect(parecidos(d, listo)).toEqual([]);
    expect(pendientes(listo)).toHaveLength(2);
  });

  it('"es el mismo" deja el de Apple Pay con los datos del SMS', () => {
    const { datos, a1, s1 } = par();
    for (const [uno, otro] of [[a1, s1], [s1, a1]] as const) {
      const r = sonElMismo(uno, { tipo: 'detectado', otro }, datos);
      const listo = aplicar(datos, r.cambios);
      expect(r.queda).toBe('a1');
      expect(pendientes(listo)).toMatchObject([{ id: 'a1', banco: '', contraparte: 'Tienda Ejemplo' }]);
      expect(listo.detectados.find((d) => d.id === 's1')).toMatchObject({ estado: 'descartado', duplicadoDe: 'a1' });
      expect(aplicar(listo, invertir(r.cambios)).detectados.map((d) => d.estado)).toEqual(['pendiente', 'pendiente']);
    }
  });

  it('compara con lo ya registrado a mano', () => {
    const manual = registrar(datosPrueba(), { monto: 45_900_00, hora: '14:00', fecha: '2026-03-10' });
    const { datos } = importar(manual.datos, pago('a1'));
    const d = pendientes(datos)[0]!;
    const [p] = parecidos(d, datos);
    expect(p).toMatchObject({ tipo: 'movimiento', otro: { id: manual.movimiento.id } });
    const listo = aplicar(datos, sonElMismo(d, p!, datos).cambios);
    expect(listo.movimientos).toHaveLength(1);
    expect(pendientes(listo)).toHaveLength(0);
  });

  it('no molesta con otro monto, otra dirección, otra hora ni dos compras iguales', () => {
    const { datos } = importar(datosPrueba(),
      pago('a1'), pago('a2', { fecha: '2026-03-10T12:50:00-05:00' }),
      sms('s1', COMPRA.replace('45.900', '45.901')), sms('s2', 'Nequi: Recibiste $45.900 de ANA'),
      sms('s3', COMPRA, { fecha: '2026-03-10T19:00:00-05:00' }));
    for (const d of datos.detectados) expect(parecidos(d, datos), d.id).toEqual([]);
  });

  it('pregunta si salió de un banco propio y entró a otro, y guarda una sola transferencia', () => {
    const SALE = 'Banco Ficticio: Transferiste $50.000 desde tu cuenta *0000 a la cuenta *1111';
    const LLEGA = 'Nequi: Recibiste $50.000 de PERSONA PRUEBA';
    const { datos } = importar(datosPrueba(), sms('s1', SALE), sms('s2', LLEGA));
    const [sale, llega] = pendientes(datos) as [Detectado, Detectado];
    expect(parejaPropia(sale, datos)?.id).toBe('s2');
    expect(parejaPropia(llega, datos)?.id).toBe('s1');
    const b = borradorPareja(llega, sale, datos);
    expect(b).toMatchObject({ tipo: 'transferencia', cuentaDestinoId: 'nequi' });
    const r = clasificar(llega, guardarMovimiento({ ...borradorDetectado(llega, datos), ...b, cuentaId: 'banco' }, datos), sale);
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    const listo = aplicar(datos, r.cambios);
    expect(pendientes(listo)).toHaveLength(0);
    expect(listo.movimientos).toHaveLength(1);
    expect(resumir(listo.movimientos, RANGO)).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
    expect(aplicar(listo, invertir(r.cambios)).detectados.map((d) => d.estado)).toEqual(['pendiente', 'pendiente']);
    // La próxima vez ya sabe a qué cuenta corresponde cada aviso.
    const otra = importar(listo, sms('s3', SALE.replace('50.000', '70.000')), sms('s4', LLEGA.replace('50.000', '70.000'))).datos;
    const [a, c] = pendientes(otra) as [Detectado, Detectado];
    expect(borradorPareja(a, c, otra)).toMatchObject({ cuentaId: 'banco', cuentaDestinoId: 'nequi' });

    const aparte = aplicar(datos, sonDistintos(sale, 's2'));
    expect(pendientes(aparte).map((d) => parejaPropia(d, aparte))).toEqual([null, null]);
    const lejos = importar(datosPrueba(), sms('s1', SALE), sms('s2', LLEGA, { fecha: '2026-03-10T13:30:00-05:00' })).datos;
    expect(pendientes(lejos).map((d) => parejaPropia(d, lejos))).toEqual([null, null]);
  });

  it('una devolución propone el gasto original y no cuenta como ingreso', () => {
    const { datos: base, movimiento } = registrar(datosPrueba(), { monto: 45_900_00, contraparte: 'TIENDA FALSA', fecha: '2026-03-08' });
    const { datos } = importar(base, sms('s1', 'Nequi: Reversamos 45.900,00 de tu compra en TIENDA FALSA a tu Tarjeta'));
    const d = pendientes(datos)[0]!;
    expect(`${describirDetectado(d)} ${pregunta(d)}`).toBe('Te devolvieron $45.900 de TIENDA FALSA. ¿De qué gasto es la devolución?');
    expect(borradorDetectado(d, datos)).toMatchObject({ tipo: 'devolucion', vinculoId: movimiento.id });
    const listo = guardarComo(datos, d, { cuentaId: 'nequi' }).datos;
    expect(resumir(listo.movimientos, RANGO)).toEqual({ ingresos: 0, gastos: 0, balance: 0 });
  });

  it('dos avisos idénticos del mismo SMS sí se preguntan', () => {
    const { datos } = importar(datosPrueba(), sms('s1', COMPRA), sms('s2', COMPRA));
    expect(parecidos(pendientes(datos)[0]!, datos)).toHaveLength(1);
  });
});

describe('importar de una vez lo copiado', () => {
  it('solo acepta lo que escribieron los atajos', () => {
    for (const x of ['', 'Lista de compras', '{"tipo":"nota"}', '123456', '[]']) expect(traeMovimientos(x), x).toBe(false);
    expect(traeMovimientos(`basura\n${JSON.stringify({ v: '1', tipo: 'sms', id: 's1', fecha: '', texto: 'x' })}`)).toBe(true);
    expect(traeMovimientos('{{"v": 1, "tipo": "applepay", "id": "a", "monto": "$ 5.000", "comercio": "Café "Uno"", "tarjeta": "x"}}')).toBe(true);
  });
  it('resume lo que pasó', () => {
    const previa = (listos: number, nuevos: number, respondidos = 0) =>
      resumenImportacion({ listos: Array(listos), nuevos: Array(nuevos), categorias: [], respondidos: Array(respondidos), completados: [], ignorados: [], repetidos: 0, arreglados: [] });
    expect([previa(0, 1), previa(2, 1), previa(1, 0), previa(0, 0, 1), previa(0, 0)]).toEqual([
      '1 movimiento importado, 1 por clasificar.', '3 movimientos importados, 1 por clasificar.', '1 movimiento importado.',
      'Tus respuestas de Atajos ya están en los pendientes.', 'No hay movimientos nuevos.',
    ]);
  });
});

describe('pago de Apple Pay sin datos', () => {
  const leer = (extra: object) => {
    const previa = prepararImportacion(pago('vacio-1', extra), datosPrueba(), AHORA);
    return previa.nuevos[0]!;
  };
  it('lo dice y conserva la línea para saber qué pasó', () => {
    for (const nada of [{ monto: '', comercio: '', tarjeta: '' }, { monto: '0.0', comercio: ' ', tarjeta: '' }, { monto: null, comercio: [], tarjeta: {} }]) {
      const d = leer({ ...nada, otro: '12345678901' });
      expect(d).toMatchObject({ estado: 'pendiente', monto: null, contraparte: '', dudas: ['monto'] });
      if (nada.monto !== '0.0') {
        expect(llegoVacio(d)).toBe(true);
        expect(d.texto).toMatch(/^Línea recibida: \{.*"comercio"/);
        expect(d.texto).not.toContain('12345678901');
      }
    }
    expect(describirDetectado(leer({ monto: '', comercio: '', tarjeta: '' }))).toBe('Apple Pay avisó de un pago, pero sin datos.');
    expect(llegoVacio(leer({ monto: '' }))).toBe(false);
  });
  it('lee los datos aunque vengan en una lista o un diccionario', () => {
    expect(prepararImportacion(pago('l-1', { monto: ['$ 45.900,00'], comercio: { nombre: 'Tienda Ejemplo' }, tarjeta: ['Tarjeta Prueba'] }), datosPrueba(), AHORA).nuevos[0])
      .toMatchObject({ monto: 45_900_00, contraparte: 'Tienda Ejemplo', fuente: 'Tarjeta Prueba', dudas: [] });
  });
});

describe('dinero propio y cuentas que faltan', () => {
  const PROPIO = 'Bancolombia: PEPITA, recibiste una transferencia de PEPITA PRUEBA FALSA por $1,000.00 en tu cuenta *0000 conectada a la llave *** el 09/03/26 a las 21:21. Con llaves es de una y gratis. Dudas al ***';
  const AJENO = PROPIO.replace('de PEPITA PRUEBA FALSA', 'de PERSONA INVENTADA');
  const soloEfectivo = (): Datos => ({ ...datosPrueba(), cuentas: datosPrueba().cuentas.filter((c) => c.tipo === 'efectivo') });
  const con = (datos: Datos, ...lineas: string[]) => aplicar(datos, cambiosImportacion(prepararImportacion(lineas.join('\n'), datos, AHORA)));
  const cuenta = (id: string, nombre: string, tipo: 'banco' | 'billetera') => ({ ...datosPrueba().cuentas[0]!, id, nombre, tipo, orden: 9 });

  it('entiende los formatos de llaves, código QR y cuenta oculta', () => {
    const leer = (t: string) => pendientes(con(datosPrueba(), sms('x', t)))[0]!;
    expect(leer(PROPIO)).toMatchObject({ operacion: 'recibo', monto: 1_000_00, contraparte: 'PEPITA PRUEBA FALSA', fuente: 'Bancolombia *0000', fecha: '2026-03-09', hora: '21:21', dudas: [] });
    expect(leer('Bancolombia: PEPITA PRUEBA FALSA pagaste $24,000.00 por codigo QR desde tu cuenta *0000 a la llave 0090000000 el 07/03/2026 a las 21:22. Con codigo QR es facil y de una. Dudas al 018000000000'))
      .toMatchObject({ operacion: 'pago', monto: 24_000_00, contraparte: '', dudas: [] });
    expect(leer('Bancolombia: Transferiste $60,000 desde tu cuenta *0000 a la cuenta *00000000001 el 08/03/2026 a las 14:47. ¿Dudas? Llamanos al 018000000000. Estamos cerca.'))
      .toMatchObject({ operacion: 'envio', monto: 60_000_00, contraparte: '', dudas: [] });
    expect(leer('Nequi: Envío de plata exitoso. Te contamos que el envío de plata por $1.000 fue exitoso. Puedes revisar en tus movimientos el detalle del envío.'))
      .toMatchObject({ operacion: 'envio', monto: 1_000_00, banco: 'Nequi', dudas: [] });
  });

  it('un aviso que no dice cuánto se guarda igual y lo pregunta', () => {
    const LLEGO = 'Nequi: Tu plata llegó con éxito 💜. Envío exitoso, la plata ya está en el Nequi destino.✈️ Recuerda que no se puede cancelar. Avísale a tu amigo que ya le llegó. ✨';
    const base = datosPrueba();
    let datos = con(base, sms('n1', LLEGO));
    const n1 = () => datos.detectados.find((d) => d.id === 'n1')!;
    expect(n1()).toMatchObject({ operacion: 'envio', monto: null, fuente: 'Nequi', estado: 'pendiente', dudas: ['monto'] });
    expect(describirDetectado(n1())).toBe('Transferiste dinero, pero el aviso no dice cuánto.');
    expect(borradorDetectado(n1(), datos)).toMatchObject({ tipo: 'gasto', monto: 0, cuentaId: 'nequi', medio: 'nequi' });
    expect(parecidos(n1(), datos)).toEqual([]);
    // Si Nequi manda además el que sí dice cuánto, pregunta si son el mismo y se queda con ese.
    datos = con(datos, sms('n2', 'Nequi: Envío de plata exitoso. Te contamos que el envío de plata por $4.000 fue exitoso.'));
    const [p] = parecidos(n1(), datos);
    expect(p).toMatchObject({ tipo: 'detectado', otro: { id: 'n2' } });
    const r = sonElMismo(n1(), p!, datos);
    expect(r.queda).toBe('n2');
    expect(pendientes(aplicar(datos, r.cambios)).map((d) => [d.id, d.monto])).toEqual([['n2', 4_000_00]]);
    // Uno que habla de varios montos no es lo mismo: ahí el valor sí está, pero no es claro.
    expect(describirDetectado(pendientes(con(base, sms('n3', 'Nequi: Envío exitoso de $1.000 y $2.000')))[0]!)).toBe('Transferiste un monto sin leer.');
  });

  it('propone crear el banco del aviso solo si falta', () => {
    const datos = con(soloEfectivo(), sms('s1', PROPIO), sms('s2', 'Nequi: Recibiste $5.000 de PERSONA INVENTADA'));
    expect(pendientes(datos).map((d) => cuentaPorCrear(d, datos)).sort((a, b) => a!.nombre.localeCompare(b!.nombre)))
      .toEqual([{ nombre: 'Bancolombia', tipo: 'banco' }, { nombre: 'Nequi', tipo: 'billetera' }]);
    const lista = { ...datos, cuentas: [...datos.cuentas, cuenta('b', 'Ahorros Bancolombia', 'banco')] };
    expect(cuentaPorCrear(pendientes(lista).find((d) => d.id === 's1')!, lista)).toBeNull();
  });

  it('la llave dice a qué banco va el dinero, no de cuál sale', () => {
    const LLAVE = 'Bancolombia: PEPITA, transferiste $27,800.00 a la llave @bbva*** desde tu cuenta *0000 a PEPITA PRUEBA FALSA el 09/03/26 a las 05:36. Con Bre-b es de una y gratis. Dudas al ***';
    const conCuentas = (...cuentas: Datos['cuentas']) => {
      const base = soloEfectivo();
      const datos = con({ ...base, cuentas: [...base.cuentas, ...cuentas] }, sms('s1', LLAVE));
      const d = pendientes(datos)[0]!;
      return { d, datos, propias: cuentasPropias(d, datos), falta: cuentaPorCrear(d, datos), destino: destinoPorCrear(d, datos) };
    };
    const [bancolombia, bbva, nequi] = [cuenta('b', 'Bancolombia', 'banco'), cuenta('v', 'BBVA', 'banco'), cuenta('n', 'Nequi', 'billetera')];
    expect(conCuentas().d).toMatchObject({ operacion: 'envio', monto: 27_800_00, banco: 'Bancolombia', contraparte: 'PEPITA PRUEBA FALSA', dudas: [] });
    // Con BBVA creada y Bancolombia no, BBVA no puede ser la cuenta de la que salió.
    const { d, datos, falta, destino } = conCuentas(bbva);
    expect(cuentaPara(d, datos)).toBeNull();
    expect([falta, destino]).toEqual([{ nombre: 'Bancolombia', tipo: 'banco' }, null]);
    expect(conCuentas(bancolombia, bbva, nequi).propias).toEqual({ cuentaId: 'b', cuentaDestinoId: 'v' });
    // Si BBVA falta, se propone crearla en vez de adivinar otra.
    expect(conCuentas(bancolombia, nequi)).toMatchObject({ propias: { cuentaId: 'b', cuentaDestinoId: null }, destino: { nombre: 'BBVA', tipo: 'banco' } });
  });

  it('una compra que pide un código todavía no ocurrió', () => {
    const v = prepararImportacion(sms('s1', 'Estas realizando una compra en Tienda Inventada por COP 425.000,00 con tu tarjeta BBVA *0000. Ingresa el codigo 00000000 para confirmar tu compra.'), datosPrueba(), AHORA);
    expect(pendientes(aplicar(datosPrueba(), cambiosImportacion(v)))).toEqual([]);
  });

  it('sospecha que es tuyo por el nombre y después recuerda lo que elegiste', () => {
    let datos = con(soloEfectivo(), sms('s1', PROPIO), sms('s2', AJENO));
    const [d, ajeno] = ['s1', 's2'].map((id) => pendientes(datos).find((x) => x.id === id)!) as [Detectado, Detectado];
    expect(parecePropia(d, datos)).toBe('nombre');
    expect(parecePropia(ajeno, datos)).toBeNull();
    expect(cuentasPropias(d, datos)).toEqual({ cuentaId: '', cuentaDestinoId: null });
    datos = { ...datos, cuentas: [...datos.cuentas, cuenta('b', 'Bancolombia', 'banco'), cuenta('n', 'Nequi', 'billetera')] };
    expect(cuentasPropias(d, datos)).toEqual({ cuentaId: 'n', cuentaDestinoId: 'b' });
    datos = { ...datos, cuentas: [...datos.cuentas, cuenta('o', 'Otro Banco', 'banco')] };
    expect(cuentasPropias(d, datos)).toEqual({ cuentaId: '', cuentaDestinoId: 'b' });

    const guardar = (x: Detectado, extra: object) => {
      const r = clasificar(x, guardarMovimiento({ ...borradorDetectado(x, datos), ...extra }, datos));
      if (!r.ok) throw new Error(JSON.stringify(r.errores));
      datos = aplicar(datos, r.cambios);
    };
    guardar(d, { tipo: 'transferencia', cuentaId: 'n', cuentaDestinoId: 'b' });
    guardar(ajeno, { cuentaId: 'b', categoriaId: datos.categorias.find((c) => c.tipo === 'ingreso')!.id });
    datos = con(datos, sms('s3', PROPIO.replace('$1,000.00', '$7,000.00')), sms('s4', AJENO.replace('$1,000.00', '$8,000.00')));
    const [otra, otroAjeno] = pendientes(datos).sort((a, b) => a.id.localeCompare(b.id)) as [Detectado, Detectado];
    expect(parecePropia(otra, datos)).toBe('antes');
    expect(cuentasPropias(otra, datos)).toEqual({ cuentaId: 'n', cuentaDestinoId: 'b' });
    expect(parecePropia(otroAjeno, datos)).toBeNull();
  });
});

describe('tope exento de 4x1000 al importar', () => {
  it('los de una misma importación gastan el mismo tope', () => {
    const base = datosPrueba();
    const datos: Datos = { ...base, cuentas: base.cuentas.map((c) => (c.id === 'nequi' ? { ...c, nombre: 'Nequi', exentaGmf: true } : c)) };
    // La primera compra enseña de qué cuenta es la tarjeta; ya usa $330.900 del tope.
    const uno = importar(datos, pago('g0', { monto: '$330.900' }));
    const listo = guardarComo(uno.datos, uno.datos.detectados[0]!, { cuentaId: 'nequi', categoriaId: 'cat-mercado' }).datos;
    const { previa } = importar(listo, pago('g1', { monto: '$10.000.000' }), pago('g2', { monto: '$9.000.000' }), respuesta('g1', 'Mercado'), respuesta('g2', 'Mercado'));
    expect(previa.listos).toHaveLength(2);
    const cobros = previa.listos.map((l) => l.cambios.flatMap((c) => (c.almacen === 'movimientos' && c.despues?.cargo === 'gmf' ? [c.despues.monto] : [])));
    expect(cobros).toEqual([[], [4_000_00]]);
  });
});

describe('una cuenta y una tarjeta de crédito del mismo banco', () => {
  const aviso = (id: string, texto: string) => JSON.stringify({ v: '1', tipo: 'sms', id, fecha: '2026-03-10T12:48:00-05:00', texto: `BBVA: ${texto}` });
  const compra = (id: string, tarjeta: string, valor = '84,570.00') => aviso(id, `Compra Exitosa. Hola, realizaste una compra por $${valor} en tiendafalsa con tu tarjeta BBVA *${tarjeta}. El 2026-03-10 a las 12:47.`);
  const envio = aviso('e1', 'Tu envío con llave fue exitoso. 2026/03/10 12:40 PERSONA PRUEBA recibió el valor de $ 120.000,00 que enviaste a su llave *****9876 registrada en Nequi.');
  const base = datosPrueba();
  const conBbva: Datos = { ...base, cuentas: [...base.cuentas, { ...cuenta('ahorros', 'banco'), nombre: 'BBVA' }, { ...cuenta('credito', 'tarjeta'), nombre: 'BBVA crédito' }] };
  const uno = (d: Datos, id: string) => d.detectados.find((x) => x.id === id)!;

  it('una transferencia sale de la cuenta, no de la tarjeta', () => {
    const { datos: d } = importar(conBbva, envio);
    expect(cuentaPara(uno(d, 'e1'), d)).toMatchObject({ cuenta: { id: 'ahorros' } });
    expect(borradorDetectado(uno(d, 'e1'), d)).toMatchObject({ tipo: 'gasto', medio: 'transferencia', cuentaId: 'ahorros', contraparte: 'PERSONA PRUEBA' });
  });

  it('una compra pregunta la primera vez y después recuerda cada tarjeta', () => {
    let { datos: d } = importar(conBbva, compra('c1', '4321'), compra('c2', '1111', '20,000.00'));
    expect(cuentaPara(uno(d, 'c1'), d)).toBeNull();
    d = guardarComo(d, uno(d, 'c1'), { cuentaId: 'credito', categoriaId: 'cat-ropa' }).datos;
    expect(cuentaPara(uno(d, 'c2'), d)).toBeNull();
    d = importar(d, compra('c3', '4321', '30,000.00')).datos;
    expect(cuentaPara(uno(d, 'c3'), d)).toMatchObject({ cuenta: { id: 'credito' }, segura: true });
  });

  it('el pago de la tarjeta sale de la cuenta y entra a la tarjeta', () => {
    const pago = (id: string, tarjeta = '4321') => aviso(id, `¡Gracias por tu pago!. Realizaste con éxito el pago de tu tarjeta de crédito terminada en *${tarjeta} por valor de $80,000.00 el 2026-03-10 a las 11:27`);
    const esperado = { tipo: 'transferencia', monto: 80_000_00, cuentaId: 'ahorros', cuentaDestinoId: 'credito' };
    // Aunque haya otra tarjeta, el banco dice cuál es.
    let d = importar(conBbva, pago('p1')).datos;
    expect(uno(d, 'p1').dudas).toEqual([]);
    expect(borradorDetectado(uno(d, 'p1'), d)).toMatchObject(esperado);
    // Pagarla enseña cuál es la tarjeta, y no que sus compras salen de la cuenta.
    const guardado = guardarComo(d, uno(d, 'p1'), {});
    d = importar(guardado.datos, compra('c1', '4321')).datos;
    expect(cuentaPara(uno(d, 'c1'), d)).toMatchObject({ cuenta: { id: 'credito' }, segura: true });
    // Ni un gasto ni un ingreso: la cuenta baja y la deuda también.
    const [antes, despues] = [calcularSaldos(conBbva.cuentas, conBbva.movimientos), calcularSaldos(d.cuentas, d.movimientos)];
    expect(despues.get('credito')! - antes.get('credito')!).toBe(80_000_00);
    expect(antes.get('ahorros')! - despues.get('ahorros')!).toBeGreaterThanOrEqual(80_000_00);
    // Con una compra anterior de esa tarjeta, tampoco se toma como la cuenta de la que salió.
    d = importar(conBbva, compra('c1', '4321')).datos;
    d = guardarComo(d, uno(d, 'c1'), { cuentaId: 'credito', categoriaId: 'cat-ropa' }).datos;
    d = importar(d, pago('p1')).datos;
    expect(borradorDetectado(uno(d, 'p1'), d)).toMatchObject(esperado);
    // Con otro nombre y sin el banco en él, vale lo que se recuerda de sus números.
    const otras: Datos = { ...d, cuentas: d.cuentas.map((c) => (c.id === 'credito' ? { ...c, nombre: 'La morada' } : c)) };
    expect(borradorDetectado(uno(otras, 'p1'), otras)).toMatchObject(esperado);
    const nueva = importar(otras, pago('p2', '9999')).datos;
    expect(borradorDetectado(uno(nueva, 'p2'), nueva)).toMatchObject({ cuentaId: 'ahorros', cuentaDestinoId: null });
  });
});

describe('correos del banco', () => {
  const correo = (id: string, texto: string) => JSON.stringify({ v: '1', tipo: 'correo', id, fecha: '2026-03-10T12:40:00-05:00', texto });
  const FICHA = ['Tarjeta terminada en: *0000', 'Fecha de la operación: 2026-03-09', 'Establecimiento: Merpago*mercadoli', 'Valor: $84,500.00', 'Hora: 12:52'];
  const armar = (union: string, final = '') => `BBVA: Compra Exitosa. Detalles de la operación:${union}${FICHA.join(union)}${final}`;
  const leer = (texto: string) => pendientes(aplicar(datosPrueba(), cambiosImportacion(prepararImportacion(correo('c1', texto), datosPrueba(), AHORA))))[0]!;

  it('lee los datos por su nombre, con cualquier separación', () => {
    const esperado = {
      origen: 'correo', operacion: 'compra', monto: 84_500_00, contraparte: 'Merpago*mercadoli', banco: 'BBVA', fuente: 'BBVA *0000',
      fecha: '2026-03-09', hora: '12:52', dudas: [],
    };
    for (const texto of [armar('\n\n• '), armar(' '), armar('\n'), armar(' ', ' Gracias por utilizar nuestros Canales Transaccionales. Como medida'), armar('\n- ', '\n\nGracias por utilizar')]) {
      expect(leer(texto), texto).toMatchObject(esperado);
    }
    expect(describirDetectado(leer(armar(' ')))).toContain('$84.500 en Merpago*mercadoli');
    expect(borradorDetectado(leer(armar(' ')), datosPrueba())).toMatchObject({ tipo: 'gasto', medio: 'tarjeta', etiquetas: ['Mercado Libre'] });
  });

  it('también si el atajo escribió la línea como texto, con saltos y comillas sueltas', () => {
    const cruda = `{"v": 1, "tipo": "correo", "id": "c9", "fecha": "2026-03-10T12:40:00-05:00", "texto": "${armar('\n\n• ')}"}`;
    const v = prepararImportacion(`${cruda}\n${correo('c10', armar(' ').replace('84,500', '91,300'))}\n`, datosPrueba(), AHORA);
    expect(v.nuevos.map((d) => [d.origen, d.monto, d.contraparte])).toEqual([['correo', 84_500_00, 'Merpago*mercadoli'], ['correo', 91_300_00, 'Merpago*mercadoli']]);
  });

  it('un archivo con solo correos cuenta como movimientos copiados', () => {
    expect(traeMovimientos(correo('c1', armar(' ')))).toBe(true);
  });

  it('un correo con otros datos queda señalado, no se pierde', () => {
    expect(leer('BBVA: Retiro Exitoso.')).toMatchObject({ origen: 'correo', banco: 'BBVA', operacion: 'retiro', monto: null });
    expect(leer('BBVA: Retiro Exitoso.').dudas).not.toEqual([]);
  });

  it('pregunta si es el mismo pago cuando también avisó Apple Pay', () => {
    const pagado = JSON.stringify({ v: '1', tipo: 'applepay', id: 'a1', fecha: '2026-03-09T12:52:30-05:00', monto: '$84.500', comercio: 'Mercado Libre', tarjeta: 'BBVA' });
    const datos = aplicar(datosPrueba(), cambiosImportacion(prepararImportacion([pagado, correo('c1', armar(' '))].join('\n'), datosPrueba(), AHORA)));
    const d = pendientes(datos).find((x) => x.origen === 'correo')!;
    expect(parecidos(d, datos).map((p) => p.otro.id)).toEqual(['a1']);
  });
});

describe('atajo «Nuevo movimiento»', () => {
  const linea = (id: string, extra: object = {}) =>
    JSON.stringify({ v: '1', tipo: 'manual', id, fecha: '2026-03-10T18:45:00-05:00', monto: '12500', categoria: 'Mercado', cuenta: 'Efectivo', comercio: 'Tienda Ejemplo', ...extra });
  const importar = (contenido: string, datos = datosPrueba()) => prepararImportacion(contenido, datos, AHORA);
  const guardados = (contenido: string, datos = datosPrueba()) => aplicar(datos, cambiosImportacion(importar(contenido, datos))).movimientos;

  it('se guarda de una vez con su hora, categoría, cuenta y 4x1000', () => {
    const datos = datosPrueba();
    expect(traeMovimientos(linea('m1'))).toBe(true);
    const [efectivo] = guardados(linea('m1'), datos);
    expect(efectivo).toMatchObject({ tipo: 'gasto', monto: 12_500_00, categoriaId: 'cat-mercado', cuentaId: 'cta-efectivo', medio: 'efectivo', fecha: '2026-03-10', hora: '18:45', contraparte: 'Tienda Ejemplo' });
    const deBanco = guardados(linea('m2', { cuenta: 'banco', monto: '41565,6', comercio: '' }), datos);
    expect(deBanco.map((m) => [m.monto, m.cuentaId, m.cargo])).toEqual([[41_565_60, 'banco', null], [166_26, 'banco', 'gmf']]);
    // La segunda vez no se repite.
    const listo = aplicar(datos, cambiosImportacion(importar(linea('m1'), datos)));
    expect(importar(linea('m1'), listo)).toMatchObject({ listos: [], nuevos: [], repetidos: 1 });
  });

  it('un ingreso en efectivo sube el efectivo, sin 4x1000 ni pasar por la bandeja', () => {
    const ingreso = (id: string, extra: object = {}) => linea(id, { operacion: 'ingreso', categoria: 'Ventas', monto: '200000', comercio: 'Cliente Ejemplo', ...extra });
    const datos = datosPrueba();
    const previa = importar(ingreso('i1'), datos);
    expect(previa.nuevos).toEqual([]);
    const listo = aplicar(datos, cambiosImportacion(previa));
    expect(listo.movimientos).toHaveLength(1);
    expect(listo.movimientos[0]).toMatchObject({ tipo: 'ingreso', monto: 200_000_00, categoriaId: 'cat-ventas', cuentaId: 'cta-efectivo', medio: 'efectivo', hora: '18:45', contraparte: 'Cliente Ejemplo', etiquetas: [] });
    const saldo = (d: typeof datos) => calcularSaldos(d.cuentas, d.movimientos).get('cta-efectivo')!;
    expect(saldo(listo) - saldo(datos)).toBe(200_000_00);
    // A una cuenta que cobra 4x1000 tampoco se le descuenta por recibir.
    expect(guardados(ingreso('i2', { cuenta: 'banco' }), datos).map((m) => [m.tipo, m.cargo])).toEqual([['ingreso', null]]);
    // «Ingreso» con mayúscula es lo mismo. Sin categoría, pregunta como un ingreso.
    expect(importar(ingreso('i3', { operacion: ' Ingreso ' }), datos).listos).toHaveLength(1);
    const [pendiente] = importar(ingreso('i4', { categoria: 'Después' }), datos).nuevos;
    expect(`${describirDetectado(pendiente!)} ${pregunta(pendiente!)}`.replace(/\u00a0/g, ' ')).toBe('Recibiste $200.000 de Cliente Ejemplo. ¿A qué ingreso corresponde?');
  });

  it('una categoría de ingreso no se guarda como gasto, y una clase rara queda señalada', () => {
    // Las líneas del atajo anterior no dicen la clase: siguen siendo gastos.
    expect(importar(linea('m1')).listos[0]?.detectado.operacion).toBe('compra');
    expect(importar(linea('m1', { operacion: 'gasto' })).listos).toHaveLength(1);
    expect(importar(linea('m1', { operacion: 'gasto', categoria: 'Salario' }))).toMatchObject({ listos: [], nuevos: [{ operacion: 'compra' }] });
    expect(importar(linea('m1', { operacion: '[el texto CLASE]' }))).toMatchObject({ listos: [], nuevos: [{ dudas: ['linea'] }] });
    // Escrita como texto, con comillas sin proteger, cada dato queda en su lugar.
    const suelta = '{"v":"1","tipo":"manual","id":"i9","fecha":"2026-03-10T18:45:00-05:00","operacion":"ingreso","monto":"30000","categoria":"Ventas","cuenta":"Efectivo","comercio":"Doña "Ejemplo""}';
    expect(importar(suelta).listos[0]?.detectado).toMatchObject({ operacion: 'recibo', monto: 30_000_00, contraparte: 'Doña "Ejemplo"' });
  });

  it('crea la categoría que escribiste, una sola vez, y la usa', () => {
    const crear = (id: string, nueva: string, extra: object = {}) => linea(id, { operacion: 'gasto', categoria: '+ Crear categoría', nueva, ...extra });
    const datos = datosPrueba();
    const previa = importar([crear('n1', 'Mascotas'), crear('n2', 'mascotas ', { monto: '9000', comercio: 'Otra Tienda' }), crear('n3', 'Arriendos', { operacion: 'ingreso' })].join('\n'), datos);
    expect(previa.nuevos).toEqual([]);
    expect(resumenImportacion(previa)).toBe('3 movimientos importados. Categorías nuevas: Mascotas, Arriendos.');
    const cambios = cambiosImportacion(previa);
    const listo = aplicar(datos, cambios);
    const nuevas = listo.categorias.filter((c) => !datos.categorias.includes(c));
    expect(nuevas.map((c) => [c.nombre, c.tipo, c.archivada])).toEqual([['Mascotas', 'gasto', false], ['Arriendos', 'ingreso', false]]);
    expect(listo.movimientos.filter((m) => !m.cargo).map((m) => m.categoriaId)).toEqual([nuevas[0]!.id, nuevas[0]!.id, nuevas[1]!.id]);
    // Deshacer la quita junto con sus movimientos, y el archivo de Atajos queda por actualizar.
    expect(aplicar(listo, invertir(cambios))).toMatchObject({ categorias: datos.categorias, movimientos: [] });
    expect(categoriasParaAtajos(listo)).not.toBe(categoriasParaAtajos(datos));
    // Repetir el archivo no la vuelve a crear, ni siquiera si después la eliminaste.
    const sinElla = { ...listo, categorias: datos.categorias };
    expect(importar(crear('n1', 'Mascotas'), sinElla)).toMatchObject({ categorias: [], listos: [], nuevos: [], repetidos: 1 });
  });

  it('la que creó el atajo ya está en su lista: no pide ponerlo al día', () => {
    const base = datosPrueba();
    const con = (atajos: string[]) => ({ ...base, ajustes: { ...base.ajustes, categoriasEnAtajos: categoriasParaAtajos(base), guia: { paso: 'lista', atajos } } }) as typeof base;
    const nueva = linea('n1', { operacion: 'Gasto', categoria: '+ Crear categoría de gasto', nueva: 'Mascotas' });
    const datos = con(['gasto', 'listas']);
    const cambios = cambiosImportacion(importar(nueva, datos));
    const listo = aplicar(datos, cambios);
    expect(listo.categorias.some((c) => c.nombre === 'Mascotas' && c.tipo === 'gasto')).toBe(true);
    expect(faltanEnAtajos(listo)).toEqual([]);
    // Al deshacer vuelve a quedar como estaba.
    expect(aplicar(listo, invertir(cambios)).ajustes).toEqual(datos.ajustes);
    // El atajo anterior no toca su archivo: ahí sí falta.
    const anterior = con(['gasto']);
    expect(faltanEnAtajos(aplicar(anterior, cambiosImportacion(importar(nueva, anterior))))).toEqual(['Mascotas']);
  });

  it('si la categoría ya existe la usa, y sin nombre pregunta', () => {
    const crear = (nueva: string, extra: object = {}) => linea('n1', { operacion: 'gasto', categoria: '+ Crear categoría', nueva, ...extra });
    const datos = datosPrueba();
    expect(importar(crear('MERCADO'), datos)).toMatchObject({ categorias: [], listos: [{ categoria: 'Mercado' }] });
    datos.categorias = datos.categorias.map((c) => (c.id === 'cat-ropa' ? { ...c, archivada: true } : c));
    const previa = importar(crear('Ropa'), datos);
    expect(previa.categorias.map((c) => [c.antes?.id, c.despues.archivada])).toEqual([['cat-ropa', false]]);
    expect(previa.listos).toHaveLength(1);
    for (const nueva of ['', 'Después']) expect(importar(crear(nueva), datos)).toMatchObject({ categorias: [], listos: [], nuevos: [{ respuesta: null }] });
    // Elegiste una que ya existe: lo demás no cuenta.
    expect(importar(linea('n1', { nueva: 'Otra cosa' }), datos).categorias).toEqual([]);
    // Si no se sabe si fue gasto o ingreso, no crea nada a ciegas.
    expect(importar(crear('Mascotas', { operacion: 'x' }), datos)).toMatchObject({ categorias: [], nuevos: [{ respuesta: 'Mascotas' }] });
    // Un aviso del banco no pregunta el nombre: queda pendiente, como «Después».
    const aviso = importar([sms('s1', 'Banco Ficticio: Pagaste $9.000 a TIENDA FALSA'), respuesta('s1', '+ Crear categoría')].join('\n'), datos);
    expect(aviso).toMatchObject({ categorias: [], listos: [], nuevos: [{ respuesta: null }] });
  });

  it('entiende el número como lo escriba el iPhone', () => {
    for (const [monto, esperado] of [['12500', 12_500_00], [12500, 12_500_00], ['12500.5', 12_500_50], ['12500,55', 12_500_55], ['800,5', 800_50], ['12.500', 12_500_00], ['1.250.000', 1_250_000_00]] as const) {
      expect(importar(linea('m1', { monto })).listos[0]?.detectado.monto, String(monto)).toBe(esperado);
    }
  });

  it('si falta algo o ya no existe, queda por clasificar', () => {
    const casos: Array<[object, object]> = [
      [{ categoria: 'Ya no existe' }, { fuente: 'Efectivo', monto: 12_500_00 }], [{ categoria: 'Después' }, { respuesta: null }], [{ cuenta: 'Otra' }, { fuente: 'Otra' }],
      [{ monto: '' }, { monto: null, dudas: ['monto'] }],
    ];
    for (const [extra, esperado] of casos) {
      const previa = importar(linea('m1', extra));
      expect(previa.listos, JSON.stringify(extra)).toHaveLength(0);
      expect(previa.nuevos[0], JSON.stringify(extra)).toMatchObject(esperado);
    }
  });

  it('si el banco también avisó, pregunta antes de contarlo dos veces', () => {
    const previa = importar(`${linea('m1', { cuenta: 'banco', monto: '45900' })}\n${sms('s1', 'Banco Ficticio: Compraste $45.900 en TIENDA EJEMPLO', { fecha: '2026-03-10T18:44:00-05:00' })}`);
    expect(previa.listos).toHaveLength(0);
    expect(previa.nuevos).toHaveLength(2);
  });

  it('las cuentas activas van en el archivo, con el efectivo primero', () => {
    const datos = datosPrueba();
    datos.cuentas = [{ ...datos.cuentas[1]!, orden: -1 }, ...datos.cuentas.slice(2), { ...datos.cuentas[1]!, id: 'x', nombre: 'Vieja', archivada: true }, datos.cuentas[0]!];
    const { cuentas } = JSON.parse(categoriasParaAtajos(datos));
    expect(cuentas[0]).toBe('Efectivo');
    expect(cuentas).toContain('nequi');
    expect(cuentas).not.toContain('Vieja');
  });
});
