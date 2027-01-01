import { describe, expect, it } from 'vitest';
import type { ReglaBanco } from '../src/dominio/tipos';
import { bancoDeLlave, compilarFrase, EJEMPLOS_FICTICIOS, FRASES_GENERALES, leerSms, limpiarSms, motivoIgnorar, plegar, proponerFrase } from '../src/dominio/sms';

// Todos los mensajes, bancos y nombres de estas pruebas son inventados.
const RECIBIDO = { fecha: '2026-01-05', hora: '15:00' };
const leer = (t: string, reglas: ReglaBanco[] = []) => leerSms(t, reglas, RECIBIDO);

describe('lectura de SMS', () => {
  it('lee los ejemplos ficticios', () => {
    const [compra, envio, recibo, retiro, rechazo, codigo] = EJEMPLOS_FICTICIOS.map((t) => leer(t));
    expect(compra).toMatchObject({ operacion: 'compra', monto: 45900_00, contraparte: 'TIENDA EJEMPLO', fecha: '2026-01-05', hora: '14:32', dudas: [] });
    expect(envio).toMatchObject({ operacion: 'envio', monto: 50000_00, contraparte: 'PERSONA PRUEBA', hora: '09:15', dudas: [], fuente: '*0000' });
    expect(recibo).toMatchObject({ operacion: 'recibo', monto: 200000_00, contraparte: 'PERSONA PRUEBA', dudas: [] });
    expect(retiro).toMatchObject({ operacion: 'retiro', monto: 100000_00, dudas: [] });
    expect(rechazo!.ignorar).toBe('rechazada');
    expect(codigo!.ignorar).toBe('clave');
  });

  it.each([
    ['$50.000', 50000_00], ['$50,000.00', 50000_00], ['COP 50.000,00', 50000_00], ['50000', 50000_00], ['COP1500000', 1500000_00],
    ["$1'500.000", 1500000_00], ['$1,500,000.00', 1500000_00],
  ])('entiende el monto %s', (monto, esperado) => {
    expect(leer(`Recibiste ${monto} de ANA PRUEBA.`)).toMatchObject({ operacion: 'recibo', monto: esperado, contraparte: 'ANA PRUEBA', dudas: [] });
  });

  it('conserva los centavos', () => {
    expect(leer('Compraste $41.565,60 en TIENDA EJEMPLO')).toMatchObject({ monto: 41_565_60, dudas: [] });
    expect(leer('Compraste $41,565.60 en TIENDA EJEMPLO')).toMatchObject({ monto: 41_565_60, dudas: [] });
  });

  it('marca las dudas en vez de adivinar', () => {
    expect(leer('Compraste $50.00 en TIENDA').dudas).toEqual(['monto']);
    expect(leer('Compraste USD 20.00 en TIENDA EJEMPLO')).toMatchObject({ operacion: 'compra', monto: null, dudas: ['interpretacion', 'moneda'] });
    expect(leer('Compra por US$20 en TIENDA')).toMatchObject({ monto: null });
    expect(leer('Compraste $20 USD en TIENDA')).toMatchObject({ monto: null, dudas: ['interpretacion', 'moneda'] });
    // Dos montos y ninguna frase conocida: puede ser el movimiento o el saldo.
    expect(leer('Tu envio de $30.000 fue recibido. Saldo $500.000')).toMatchObject({ operacion: 'envio', monto: null, dudas: ['interpretacion', 'monto'] });
    expect(leer('Movimiento registrado $30.000')).toMatchObject({ operacion: null, monto: 30000_00, dudas: ['interpretacion'] });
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

  it('lee igual un SMS, una notificación o las dos cosas repetidas en el mismo texto', () => {
    const aviso = 'Compraste $32.500 en TIENDA FALSA con tu tarjeta *0000';
    for (const t of [`: . . BBVA: ${aviso}`, `BBVA: Compra exitosa. ${aviso}. `, `BBVA: Compra exitosa. ${aviso}. Compra exitosa\n${aviso}`]) {
      expect(leerSms(t, []), t).toMatchObject({ operacion: 'compra', monto: 32_500_00, contraparte: 'TIENDA FALSA', fuente: 'BBVA *0000', dudas: [] });
    }
    // La persona al final no arrastra la repetición.
    for (const t of ['Nequi: Listo. Recibiste $5.000 de PERSONA PRUEBA. ', 'Nequi: Listo. Recibiste $5.000 de PERSONA PRUEBA. Listo Recibiste $5.000 de PERSONA PRUEBA', ': . . Recibiste 5000 de PERSONA PRUEBA']) {
      expect(leerSms(t, []), t).toMatchObject({ operacion: 'recibo', monto: 5_000_00, contraparte: 'PERSONA PRUEBA', dudas: [] });
    }
    expect(limpiarSms(': . . Recibiste 5000')).toBe('Recibiste 5000');
    expect(limpiarSms(': .')).toBe('');
  });

  it('oculta números de cuenta y enlaces, pero no los montos', () => {
    expect(limpiarSms('Cuenta 12345678901, $12345678 y COP 9876543. Ve a https://ejemplo.co/x?y=1 o bit.ly/abc'))
      .toBe('Cuenta ***, $12345678 y COP 9876543. Ve a [enlace] o [enlace]');
    expect(limpiarSms('Línea 1\nLínea 2')).toBe('Línea 1\nLínea 2');
    // Escritos con espacios o guiones.
    for (const [antes, despues] of [
      ['Compra con tarjeta 4111 1111 1111 1111 por $50.000', 'Compra con tarjeta *** por $50.000'],
      ['Compra 50000 con 4111-1111-1111-1111.', 'Compra 50000 con ***.'],
      ['Tarjeta 3711 111111 11111', 'Tarjeta ***'],
      ['Cuenta 123-456789-01 recibiste $50.000', 'Cuenta *** recibiste $50.000'],
      ['Cuenta No. 123 456 789 01', 'Cuenta No. ***'],
      ['Recibiste $20.000 en tu cuenta 3001234567', 'Recibiste $20.000 en tu cuenta ***'],
      ['Enviaste $20.000 a la llave 900123456', 'Enviaste $20.000 a la llave ***'],
    ] as const) expect(limpiarSms(antes)).toBe(despues);
    // El correo o el celular dicen a quién le pagaste. También siguen igual fechas, horas, montos y los últimos cuatro números.
    for (const igual of [
      'Pagaste $1.250.000 el 2026-03-10 10:20 con tu tarjeta *1234', 'El 10-03-2026 15:30 pagaste COP 1 250 000 en TIENDA 24 7',
      'Transferiste $27,800.00 a la llave @bbva*** desde tu cuenta *0000 el 09/03/26 a las 05:36', 'Compra 10-03-26 por 50.000 en la cuenta 1234',
      'Compra por $ 4111 1111 1111 1111', 'Enviaste $20.000 a la llave persona.falsa@ejemplo.com desde tu cuenta *1234',
      'Enviaste $20.000 a la llave 3001234567', 'Enviaste $20.000 al 300 123 4567', 'Enviaste $20.000 al +57 300-123-4567', 'Enviaste $20.000 al +573001234567',
    ]) expect(limpiarSms(igual)).toBe(igual);
    expect(leerSms('Banco Ficticio: Transferiste $20.000 a la llave persona.falsa@ejemplo.com desde tu cuenta *1234', []).contraparte).toBe('persona.falsa@ejemplo.com');
    expect(leerSms('Banco Ficticio: Enviaste $20.000 a la llave p.falsa@ejemplo.com.co. Con llaves es gratis.', []).contraparte).toBe('p.falsa@ejemplo.com.co');
    expect(leerSms('Banco Ficticio: Transferiste $20.000 a la llave 3001234567 desde tu cuenta *1234', []).contraparte).toBe('3001234567');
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

// Formatos publicados por otros proyectos, con datos inventados. No son SMS del usuario.
describe('formatos de bancos colombianos', () => {
  const caso = (texto: string) => {
    const l = leer(texto);
    return [l.operacion, l.monto, l.contraparte, l.fuente, l.dudas.join()];
  };
  it.each<[string, unknown[]]>([
    ['Bancolombia: Compraste $26.390,00 en TIENDA FALSA con tu T.Deb *0000, el 05/01/2026 a las 14:39. Si tienes dudas, encuentranos aqui: 6040000000. Estamos cerca.', ['compra', 26_390_00, 'TIENDA FALSA', 'Bancolombia *0000', '']],
    ['Bancolombia: Compraste COP19.917,00 en VIAJES*FALSOS con tu T.Cred *0000, el 05/01/2026 a las 14:43.', ['compra', 19_917_00, 'VIAJES*FALSOS', 'Bancolombia *0000', '']],
    ['Bancolombia: Compraste $9.900,00 en APPLE.COM/BILL con tu T.Cred *0000, el 05/01/2026 a las 14:43.', ['compra', 9_900_00, 'APPLE.COM/BILL', 'Bancolombia *0000', '']],
    ['Bancolombia: PEPITO, transferiste $8,000.00 a la llave 3000000000 desde tu cuenta *0000 a PERSONA PRUEBA el 05/01/26 a las 13:53. Con Bre-b es de una y gratis.', ['envio', 8_000_00, 'PERSONA PRUEBA', 'Bancolombia *0000', '']],
    ['Bancolombia: Transferiste $8,000.00 a la llave 3000000000 desde tu cuenta *0000 el 05/01/26 a las 13:53.', ['envio', 8_000_00, '3000000000', 'Bancolombia *0000', '']],
    ['Bancolombia: Transferiste $20,000.00 desde tu cuenta *0000 a la cuenta *1111 el 05/01/26 a las 14:41. ¿Dudas? Llamanos.', ['envio', 20_000_00, 'Cuenta *1111', 'Bancolombia *0000', '']],
    ['Bancolombia: Transferiste $20,000.00 desde tu cuenta *0000 el 05/01/26 a las 14:41.', ['envio', 20_000_00, '', 'Bancolombia *0000', '']],
    ['Bancolombia: Recibiste una transferencia por $26,000 de PERSONA PRUEBA en tu cuenta **0000, el 05/01/2026 a las 13:00.', ['recibo', 26_000_00, 'PERSONA PRUEBA', 'Bancolombia *0000', '']],
    ['Bancolombia: PEPITO, recibiste una transferencia de PERSONA PRUEBA por $26,000.00 en tu cuenta *0000 conectada a la llave 3000000000 el 05/01/26 a las 13:00.', ['recibo', 26_000_00, 'PERSONA PRUEBA', 'Bancolombia *0000', '']],
    ['Bancolombia: Recibiste un pago de Nomina de EMPRESA FALSA SAS por $2,500,000.00 en tu cuenta de Ahorros el 05/01/2026 a las 05:10.', ['recibo', 2_500_000_00, 'EMPRESA FALSA SAS', 'Bancolombia', '']],
    ['Bancolombia: Pagaste $80,000.00 a AGUA FALSA desde tu producto *0000 el 05/01/2026 10:22:33.', ['pago', 80_000_00, 'AGUA FALSA', 'Bancolombia *0000', '']],
    ['Bancolombia: Pagaste $500,000.00 en la tarjeta de credito *2222 desde la cuenta *0000, el 05/01/2026 a las 10:22.', ['pago_tarjeta', 500_000_00, '', 'Bancolombia *0000', '']],
    ['Bancolombia: Retiraste $200.000,00 en CAJ_FALSO1 de tu T.Deb *0000 el 05/01/2026 a las 10:22.', ['retiro', 200_000_00, '', 'Bancolombia *0000', '']],
    ['Bancolombia le informa Compra por $45.000,00 en TIENDA FALSA 12:30. 05/01/2026 T.Cred *0000.', ['compra', 45_000_00, 'TIENDA FALSA', 'Bancolombia *0000', '']],
    ['Bancolombia le informa Pago por $80.000 a EMPRESA FALSA desde cta *0000', ['pago', 80_000_00, 'EMPRESA FALSA', 'Bancolombia *0000', '']],
    ['NEQUI: Pagaste 36.620,00 en TIENDA FALSA con tu Tarjeta', ['pago', 36_620_00, 'TIENDA FALSA', 'Nequi', '']],
    ['NEQUI: Reversamos 3.000,00 de tu compra en TIENDA FALSA a tu Tarjeta', ['devolucion', 3_000_00, 'TIENDA FALSA', 'Nequi', '']],
    ['Nequi: Envío. PERSONA PRUEBA te envió 120000, ¡lo mejor!', ['recibo', 120_000_00, 'PERSONA PRUEBA', 'Nequi', '']],
    ['Nequi: Te enviaron plata por Bre-B. Te enviaron $5.000. Entra a tu app y revisa tu saldo.', ['recibo', 5_000_00, '', 'Nequi', '']],
    ['Nequi: Envío. PERSONA PRUEBA te envió 100, ¡lo mejor!. ', ['recibo', 100_00, 'PERSONA PRUEBA', 'Nequi', '']],
    ['Nequi: Envío. PERSONA PRUEBA te envió 50.000, ¡lo mejor!', ['recibo', 50_000_00, 'PERSONA PRUEBA', 'Nequi', '']],
    ['Nequi: Te contamos que el envío de plata por $4.000 fue exitoso.', ['envio', 4_000_00, '', 'Nequi', '']],
    ['Nu: Recibiste 2.500,00 en tu cuenta. Te llegó dinero de PERSONA PRUEBA con tu llave.', ['recibo', 2_500_00, 'PERSONA PRUEBA', 'Nu', '']],
    ['Nu: Pago aprobado por $41.565,60. Pagaste en TIENDA FALSA con tu cuenta de ahorros.', ['pago', 41_565_60, 'TIENDA FALSA', 'Nu', '']],
    ['Recibiste  1,087,000. Para saber mas, consulta tus movimientos.', ['recibo', 1_087_000_00, '', '', '']],
    ['DaviPlata: acabas de Sacar $300,000 de tu DaviPlata. Para saber mas, consulta tus movimientos en la app.', ['retiro', 300_000_00, '', 'Daviplata', '']],
    ['DaviPlata: Pago exitoso por 64,300. Para saber mas consulta tus movimientos.', ['pago', 64_300_00, '', 'Daviplata', '']],
    ['DaviPlata: pagaste 5,000. usando un QR. Consulta tus movimientos para saber mas.', ['pago', 5_000_00, '', 'Daviplata', '']],
    ['DaviPlata: Transaccion exitosa: Pasaste $87.000 a PERSONA PRUEBA usando Llaves.', ['envio', 87_000_00, 'PERSONA PRUEBA', 'Daviplata', '']],
    ['Pagaste $80.000 por PSE a EMPRESA FALSA', ['pago', 80_000_00, 'EMPRESA FALSA', '', '']],
    ['Pagaste tu factura de TELEFONO FALSO por $89.900', ['pago', 89_900_00, 'TELEFONO FALSO', '', '']],
    ['Recibiste $80.000 por Bre-B de PERSONA PRUEBA', ['recibo', 80_000_00, 'PERSONA PRUEBA', '', '']],
  ])('%s', (texto, esperado) => expect(caso(texto)).toEqual(esperado));

  it('en el pago de la tarjeta de crédito, sus números son los de la cuenta que recibe', () => {
    const pago = 'BBVA: ¡Gracias por tu pago!. Realizaste con éxito el pago de tu tarjeta de crédito terminada en *1111 por valor de $80,000.00 el 2026-03-10 a las 17:27';
    expect(leerSms(pago, [], { fecha: '2026-03-10', hora: '17:30' }))
      .toMatchObject({ operacion: 'pago_tarjeta', monto: 80_000_00, banco: 'BBVA', fuente: 'BBVA', tarjeta: 'BBVA *1111', fecha: '2026-03-10', hora: '17:27', ignorar: null, dudas: [] });
    expect(leer('Bancolombia: Pagaste $500,000.00 en la tarjeta de credito *2222 desde la cuenta *0000, el 05/01/2026 a las 10:22.'))
      .toMatchObject({ operacion: 'pago_tarjeta', fuente: 'Bancolombia *0000', tarjeta: 'Bancolombia *2222' });
    // Un recordatorio todavía no es un pago.
    expect(leer('BBVA: Recuerda el pago de tu tarjeta de crédito terminada en *1111 por valor de $80,000.00 antes del 2026-03-20').dudas).toContain('interpretacion');
    expect(leer('Compraste $30.000 en CINE PRUEBA con tu tarjeta de crédito *0000')).not.toHaveProperty('tarjeta');
  });

  it('avisos de la app de BBVA: compra y envío con llave', () => {
    const cuando = { fecha: '2026-03-10', hora: '15:00' };
    const compra = 'BBVA: Compra Exitosa. Hola, realizaste una compra por $84,570.00 en tiendafalsa con tu tarjeta BBVA *4321. El 2026-03-10 a las 12:47.';
    expect(leerSms(compra, [], cuando)).toMatchObject({ operacion: 'compra', monto: 84_570_00, contraparte: 'tiendafalsa', fuente: 'BBVA *4321', fecha: '2026-03-10', hora: '12:47', ignorar: null, dudas: [] });
    // Dice «recibió», pero es dinero que salió. Y la llave es de la otra persona.
    const envio = (final: string) => `BBVA: Tu envío con llave fue exitoso. ${final} recibió el valor de $ 120.000,00 que enviaste a su llave *****9876 registrada en Nequi. Si no reconoces la operación, comunícate al 01 8000 000 000.`;
    expect(leerSms(envio('2026/03/10 14:55 PERSONA INVENTADA DE PRUEBA'), [], cuando))
      .toMatchObject({ operacion: 'envio', monto: 120_000_00, contraparte: 'PERSONA INVENTADA DE PRUEBA', banco: 'BBVA', fuente: 'BBVA', fecha: '2026-03-10', hora: '14:55', ignorar: null, dudas: [] });
    expect(leerSms(envio('PERSONA INVENTADA'), [], cuando)).toMatchObject({ operacion: 'envio', monto: 120_000_00, dudas: [] });
    expect(bancoDeLlave(envio('2026/03/10 14:55 PERSONA'))).toBe('Nequi');
  });

  it('el movimiento es lo que el mensaje dice primero', () => {
    expect(caso('Pagaste $20.000 en TIENDA FALSA. Recibiste 50 puntos')).toEqual(['pago', 20_000_00, 'TIENDA FALSA', '', '']);
    expect(caso('Compraste $20.000 en TIENDA FALSA. Recibiste $500 de regalo')).toEqual(['compra', 20_000_00, 'TIENDA FALSA', '', '']);
    expect(leer('Tu compra por $30.000 en TIENDA FALSA fue reversada')).toMatchObject({ operacion: 'devolucion', monto: 30_000_00 });
  });

  it('un código o una solicitud no es un movimiento, aunque diga "recibiste" y traiga un monto', () => {
    for (const t of ['Recibiste un código 839201 para tu compra por $50.000', 'Usa 493021 para aprobar tu compra por $50.000 en TIENDA FALSA',
      'Recibiste una solicitud para aprobar tu compra por $50.000']) expect(motivoIgnorar(t), t).toBe('clave');
    for (const t of ['Pagaste la solicitud de pago de ANA por $12.000', 'Compraste $32.000 en TIENDA. Código de aprobación 884213']) expect(motivoIgnorar(t), t).toBeNull();
  });

  it('avisa si parece una estafa y no la ignora', () => {
    for (const t of ['Su Daviplata fue cargado con $168.000 tiene 1 hora para aceptarlos ingresando aqui: https://ejemplo.invalid/x',
      'PEPITO, te enviaron $655.000 por medio de (Bre..B) Confírmalos dentro de 24 Hrs o serán retornados a su emisor.']) {
      expect(leer(t).dudas, t).toContain('sospechoso');
      expect(leer(t).ignorar, t).toBeNull();
    }
  });
});

describe('reglas por banco', () => {
  const regla = (frases: ReglaBanco['frases']): ReglaBanco => ({
    id: 'r1', nombre: 'Mi Banco', palabras: ['MiBanco', 'Mi Banco'], cuentaId: null, frases, creado: '',
  });
  const SMS = 'MiBanco informa: mov. debito VR 32.500 comercio PANADERIA SOL ref 88';

  it('la frase propia gana a las generales', () => {
    expect(leer(SMS)).toMatchObject({ operacion: null, monto: 32500_00, dudas: ['interpretacion'] });
    const reglas = [regla([{ operacion: 'compra', plantilla: 'debito VR {monto} comercio {comercio} ref' }])];
    expect(leer(SMS, reglas)).toMatchObject({ operacion: 'compra', monto: 32500_00, contraparte: 'PANADERIA SOL', banco: 'Mi Banco', dudas: [] });
    expect(leer(SMS.replace('MiBanco', 'Otro'), reglas).operacion).toBeNull();
  });

  it('no distingue tildes, mayúsculas ni espacios', () => {
    const reglas = [regla([{ operacion: 'envio', plantilla: 'Débito  vr {monto} … ref' }])];
    expect(leer(SMS, reglas)).toMatchObject({ operacion: 'envio', monto: 32500_00 });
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
