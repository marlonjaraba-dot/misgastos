import { describe, expect, it } from 'vitest';
import type { ReglaBanco } from '../src/dominio/tipos';
import { compilarFrase, EJEMPLOS_FICTICIOS, FRASES_GENERALES, leerSms, limpiarSms, motivoIgnorar, plegar, proponerFrase } from '../src/dominio/sms';

// Todos los mensajes, bancos y nombres de estas pruebas son inventados.
const RECIBIDO = { fecha: '2026-01-05', hora: '15:00' };
const leer = (t: string, reglas: ReglaBanco[] = []) => leerSms(t, reglas, RECIBIDO);

describe('lectura de SMS', () => {
  it('lee los ejemplos ficticios', () => {
    const [compra, envio, recibo, retiro, rechazo, codigo] = EJEMPLOS_FICTICIOS.map((t) => leer(t));
    expect(compra).toMatchObject({ operacion: 'compra', monto: 45900, contraparte: 'TIENDA EJEMPLO', fecha: '2026-01-05', hora: '14:32', dudas: [] });
    expect(envio).toMatchObject({ operacion: 'envio', monto: 50000, contraparte: 'PERSONA PRUEBA', hora: '09:15', dudas: [], fuente: '*0000' });
    expect(recibo).toMatchObject({ operacion: 'recibo', monto: 200000, contraparte: 'PERSONA PRUEBA', dudas: [] });
    expect(retiro).toMatchObject({ operacion: 'retiro', monto: 100000, dudas: [] });
    expect(rechazo!.ignorar).toBe('rechazada');
    expect(codigo!.ignorar).toBe('clave');
  });

  it.each([
    ['$50.000', 50000], ['$50,000.00', 50000], ['COP 50.000,00', 50000], ['50000', 50000], ['COP1500000', 1500000],
    ["$1'500.000", 1500000], ['$1,500,000.00', 1500000],
  ])('entiende el monto %s', (monto, esperado) => {
    expect(leer(`Recibiste ${monto} de ANA PRUEBA.`)).toMatchObject({ operacion: 'recibo', monto: esperado, contraparte: 'ANA PRUEBA', dudas: [] });
  });

  it('marca las dudas en vez de adivinar', () => {
    expect(leer('Compraste $50.00 en TIENDA').dudas).toEqual(['monto']);
    expect(leer('Compraste USD 20.00 en TIENDA EJEMPLO')).toMatchObject({ operacion: 'compra', monto: null, dudas: ['interpretacion', 'moneda'] });
    expect(leer('Compra por US$20 en TIENDA')).toMatchObject({ monto: null });
    expect(leer('Compraste $20 USD en TIENDA')).toMatchObject({ monto: null, dudas: ['interpretacion', 'moneda'] });
    // Dos montos y ninguna frase conocida: puede ser el movimiento o el saldo.
    expect(leer('Tu envio de $30.000 fue recibido. Saldo $500.000')).toMatchObject({ operacion: 'envio', monto: null, dudas: ['interpretacion', 'monto'] });
    expect(leer('Movimiento registrado $30.000')).toMatchObject({ operacion: null, monto: 30000, dudas: ['interpretacion'] });
    expect(leer('Hola, ¿almorzamos?')).toMatchObject({ operacion: null, monto: null });
  });

  it('usa el día primero y avisa si la fecha es vieja', () => {
    expect(leer('Compraste $9.000 en TIENDA el 04/01/2026').fecha).toBe('2026-01-04');
    expect(leer('Compraste $9.000 en TIENDA el 01/04/2026').fecha).toBe('2026-01-04');
    expect(leer('Compraste $9.000 en TIENDA el 2026/01/03').fecha).toBe('2026-01-03');
    expect(leer('Compraste $9.000 en TIENDA el 20/12/2025')).toMatchObject({ fecha: '2025-12-20', dudas: ['fecha'] });
    expect(leer('Compraste $9.000 en TIENDA el 45/45/2026')).toMatchObject({ fecha: '2026-01-05', dudas: ['fecha'] });
  });

  it('ignora claves, publicidad y transacciones rechazadas', () => {
    expect(motivoIgnorar('Tu clave dinámica es 123456 para transferir $50.000')).toBe('clave');
    expect(motivoIgnorar('123456 es tu código. No lo compartas')).toBe('clave');
    expect(motivoIgnorar('Tu codigo de seguridad: 9876')).toBe('clave');
    expect(motivoIgnorar('Tu transferencia por $80.000 no fue exitosa')).toBe('rechazada');
    expect(motivoIgnorar('Compra declinada por fondos insuficientes $10.000')).toBe('rechazada');
    expect(motivoIgnorar('Tu pago no se pudo procesar')).toBe('rechazada');
    expect(motivoIgnorar('Aprovecha: crédito preaprobado por $5.000.000. Aplican T&C')).toBe('publicidad');
  });

  it('no ignora un movimiento real por su texto final', () => {
    expect(motivoIgnorar('Recibiste $50.000 de ANA. No compartas tu clave, dudas al 018000123456')).toBeNull();
    expect(motivoIgnorar(limpiarSms('Recibiste $50.000 de ANA. Nunca pedimos tu clave 018000123456'))).toBeNull();
    expect(motivoIgnorar('Compraste $50.000 en TIENDA. Si no es tuya, llámanos')).toBeNull();
    expect(motivoIgnorar('Compraste $50.000 en OFERTAS LA 14 con descuento')).toBeNull();
  });

  it('distingue pagar la tarjeta de pagar con la tarjeta', () => {
    expect(leer('Pagaste $300.000 a tu tarjeta de crédito *0000').operacion).toBe('pago_tarjeta');
    expect(leer('Pago de tarjeta de crédito exitoso por $300.000').operacion).toBe('pago_tarjeta');
    expect(leer('Pagaste $30.000 en CINE PRUEBA con tu tarjeta de crédito *0000')).toMatchObject({ operacion: 'pago', contraparte: 'CINE PRUEBA' });
    expect(leer('Compraste $30.000 en CINE PRUEBA con tu tarjeta de crédito *0000')).toMatchObject({ operacion: 'compra', contraparte: 'CINE PRUEBA' });
  });

  it('oculta números de cuenta y enlaces, pero no los montos', () => {
    expect(limpiarSms('Cuenta 12345678901, $12345678 y COP 9876543. Ve a https://ejemplo.co/x?y=1 o bit.ly/abc'))
      .toBe('Cuenta ***, $12345678 y COP 9876543. Ve a [enlace] o [enlace]');
    expect(limpiarSms('Línea 1\nLínea 2')).toBe('Línea 1\nLínea 2');
  });

  it('reconoce el banco nombrado primero', () => {
    expect(leer('Nequi: Recibiste $5.000 de ANA').banco).toBe('Nequi');
    expect(leer('Bancolombia: Transferiste $5.000 a Nequi de ANA').banco).toBe('Bancolombia');
    expect(leer('Nequi: Ana Prueba te envió $5.000')).toMatchObject({ operacion: 'recibo', contraparte: 'Ana Prueba' });
  });

  it('las frases generales son válidas', () => {
    for (const f of FRASES_GENERALES) expect(typeof compilarFrase(f.plantilla), f.plantilla).toBe('object');
  });
});

describe('reglas por banco', () => {
  const regla = (frases: ReglaBanco['frases']): ReglaBanco => ({
    id: 'r1', nombre: 'Mi Banco', palabras: ['MiBanco', 'Mi Banco'], cuentaId: null, frases, creado: '',
  });
  const SMS = 'MiBanco informa: mov. debito VR 32.500 comercio PANADERIA SOL ref 88';

  it('la frase propia gana a las generales', () => {
    expect(leer(SMS)).toMatchObject({ operacion: null, monto: 32500, dudas: ['interpretacion'] });
    const reglas = [regla([{ operacion: 'compra', plantilla: 'debito VR {monto} comercio {comercio} ref' }])];
    expect(leer(SMS, reglas)).toMatchObject({ operacion: 'compra', monto: 32500, contraparte: 'PANADERIA SOL', banco: 'Mi Banco', dudas: [] });
    expect(leer(SMS.replace('MiBanco', 'Otro'), reglas).operacion).toBeNull();
  });

  it('no distingue tildes, mayúsculas ni espacios', () => {
    const reglas = [regla([{ operacion: 'envio', plantilla: 'Débito  vr {monto} … ref' }])];
    expect(leer(SMS, reglas)).toMatchObject({ operacion: 'envio', monto: 32500 });
  });

  it('explica qué le falta a una frase', () => {
    expect(compilarFrase('compraste en {comercio}')).toMatch('{monto}');
    expect(compilarFrase('{monto} {comercio}')).toMatch('palabra fija');
    expect(compilarFrase('pago {monto} {valor}')).toMatch('{valor}');
    expect(compilarFrase('de {persona} a {persona} {monto}')).toMatch('un solo {persona}');
  });

  it('la frase propuesta vuelve a leer el mismo mensaje', () => {
    for (const texto of EJEMPLOS_FICTICIOS.slice(0, 4)) {
      const original = leer(texto);
      const frase = proponerFrase(original);
      expect(frase.plantilla).not.toMatch(/\d/);
      const banco: ReglaBanco = { ...regla([frase]), palabras: ['Banco Ficticio'] };
      const nueva = leer(texto, [banco]);
      expect(nueva.frase).toEqual(frase);
      expect(nueva).toMatchObject({ operacion: original.operacion, monto: original.monto, contraparte: original.contraparte, fecha: original.fecha });
    }
  });

  it('plegar conserva la posición de las letras', () => {
    const t = 'Ñáñez “Éxito” İ 👍 fin';
    expect(plegar(t)).toHaveLength(t.length);
  });

  it('un mensaje raro no bloquea la app', () => {
    const inicio = performance.now();
    leer('compra pago transferencia por a en de '.repeat(60));
    expect(performance.now() - inicio).toBeLessThan(500);
  });
});
