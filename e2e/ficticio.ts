/** Datos inventados para pruebas y capturas. Ningún comercio, persona o monto es real. */
import { crearRespaldo } from '../src/datos/respaldo';
import { enBogota, mesDe, sumarDias, sumarMeses } from '../src/dominio/fechas';
import { ajustarSaldo, guardarMovimiento, type Borrador } from '../src/dominio/operaciones';
import { datosIniciales } from '../src/dominio/semillas';
import type { Color, Datos, Presupuesto, Recurrente, TipoCuenta } from '../src/dominio/tipos';

export function datosFicticios(): Datos {
  const datos = datosIniciales();
  const { fecha: hoy } = enBogota();
  const agregarCuenta = (id: string, nombre: string, tipo: TipoCuenta, saldoInicial: number, color: Color) =>
    datos.cuentas.push({ id, nombre, tipo, saldoInicial, color, exentaGmf: false, orden: datos.cuentas.length, archivada: false, creado: datos.ajustes.instaladoEn });
  datos.cuentas[0]!.saldoInicial = 120_000_00;
  agregarCuenta('banco', 'Banco Ficticio', 'banco', 1_850_000_00, 'azul');
  agregarCuenta('billetera', 'Nequi', 'billetera', 95_000_00, 'violeta');
  agregarCuenta('credito', 'Tarjeta Ejemplo', 'tarjeta', -430_000_00, 'naranja');
  datos.cuentas.at(-1)!.cupo = 3_000_000_00;

  const agregar = (diasAtras: number, hora: string, b: Partial<Borrador>): string => {
    const r = guardarMovimiento({
      tipo: 'gasto', monto: 0, fecha: sumarDias(hoy, -diasAtras), hora, categoriaId: null, contraparte: '', medio: 'tarjeta',
      cuentaId: 'banco', cuentaDestinoId: null, nota: '', cuotas: null, vinculoId: null, motivoDevolucion: 'comercio',
      clasePrestamo: 'preste', comision: 0, gmf: 0, fijo: false, etiquetas: [], recurrenteId: null, ...b,
    }, datos);
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    for (const c of r.cambios) if (c.almacen === 'movimientos') datos.movimientos.push(c.despues!);
    return r.id;
  };
  agregar(27, '09:00', { tipo: 'ingreso', monto: 3_200_000_00, categoriaId: 'cat-salario', contraparte: 'Empresa Inventada', medio: 'transferencia' });
  agregar(26, '10:30', { monto: 1_100_000_00, categoriaId: 'cat-vivienda', contraparte: 'Arriendo', medio: 'pse' });
  agregar(20, '18:10', { monto: 1_260_000_00, categoriaId: 'cat-hogar', contraparte: 'Muebles Imaginarios', cuentaId: 'credito', cuotas: 6 });
  const cena = agregar(12, '20:45', { monto: 184_000_00, categoriaId: 'cat-restaurantes', contraparte: 'Fogón Ejemplo', cuentaId: 'credito', cuotas: 1 });
  agregar(11, '09:15', { tipo: 'devolucion', monto: 92_000_00, vinculoId: cena, motivoDevolucion: 'compartido', cuentaId: 'billetera' });
  agregar(9, '12:00', { tipo: 'transferencia', monto: 200_000_00, cuentaDestinoId: 'cta-efectivo', gmf: 800_00 });
  agregar(8, '19:20', { tipo: 'prestamo', clasePrestamo: 'preste', monto: 150_000_00, contraparte: 'Persona Ejemplo', cuentaId: 'billetera' });
  agregar(5, '17:40', { monto: 236_450_00, categoriaId: 'cat-mercado', contraparte: 'Supermercado Ficticio' });
  agregar(3, '08:05', { monto: 89_900_00, categoriaId: 'cat-servicios', contraparte: 'Internet Hogar', medio: 'pse' });
  agregar(2, '13:15', { tipo: 'ingreso', monto: 180_000_00, categoriaId: 'cat-ventas', contraparte: 'Cliente Inventado', cuentaId: 'billetera', medio: 'nequi' });
  agregar(1, '12:30', { monto: 28_500_00, categoriaId: 'cat-restaurantes', contraparte: 'Café de Prueba', cuentaId: 'billetera', medio: 'nequi' });
  agregar(1, '19:00', { tipo: 'transferencia', monto: 400_000_00, cuentaDestinoId: 'credito' });
  agregar(0, '00:01', { monto: 3_200_00, categoriaId: 'cat-transporte', contraparte: 'Bus', cuentaId: 'cta-efectivo', medio: 'efectivo' });
  agregar(0, '00:02', { monto: 47_800_00, categoriaId: 'cat-mercado', contraparte: 'Supermercado Ficticio' });
  const ajuste = ajustarSaldo(datos.cuentas[0]!, 0, -4_000_00, { fecha: sumarDias(hoy, -4), hora: '21:00' });
  if (ajuste?.almacen === 'movimientos') datos.movimientos.push(ajuste.despues!);
  return datos;
}

export const copiaFicticia = (): string => JSON.stringify(crearRespaldo(datosFicticios()));

/** Lo mismo, con cinco meses anteriores, presupuestos y recurrentes. */
export function datosConHistoria(): Datos {
  const datos = datosFicticios();
  const { fecha: hoy } = enBogota();
  const creado = datos.ajustes.instaladoEn;
  const agregar = (fecha: string, b: Partial<Borrador>) => {
    const r = guardarMovimiento({
      tipo: 'gasto', monto: 0, fecha, hora: '12:00', categoriaId: null, contraparte: '', medio: 'tarjeta', cuentaId: 'banco', cuentaDestinoId: null,
      nota: '', cuotas: null, vinculoId: null, motivoDevolucion: 'comercio', clasePrestamo: 'preste', comision: 0, gmf: 0, fijo: false, etiquetas: [], recurrenteId: null, ...b,
    }, datos);
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    for (const c of r.cambios) if (c.almacen === 'movimientos') datos.movimientos.push(c.despues!);
  };
  for (let i = 1; i <= 5; i++) {
    const mes = sumarMeses(`${hoy.slice(0, 7)}-01`, -i);
    const vez = (n: number) => 1 + ((i * n) % 5) / 10;
    agregar(mes, { tipo: 'ingreso', monto: 3_200_000_00, categoriaId: 'cat-salario', contraparte: 'Empresa Inventada', medio: 'transferencia' });
    agregar(sumarDias(mes, 4), { monto: 1_100_000_00, categoriaId: 'cat-vivienda', contraparte: 'Arriendo', medio: 'pse', fijo: true, recurrenteId: 'rec-arriendo' });
    agregar(sumarDias(mes, 7), { monto: Math.round(310_000_00 * vez(3)), categoriaId: 'cat-mercado', contraparte: 'Supermercado Ficticio' });
    agregar(sumarDias(mes, 12), { monto: Math.round(145_000_00 * vez(2)), categoriaId: 'cat-restaurantes', contraparte: 'Fogón Ejemplo', cuentaId: 'credito' });
    agregar(sumarDias(mes, 16), { monto: Math.round(82_000_00 * vez(4)), categoriaId: 'cat-transporte', contraparte: 'Gasolina Inventada' });
    agregar(sumarDias(mes, 21), { monto: 89_900_00, categoriaId: 'cat-servicios', contraparte: 'Internet Hogar', medio: 'pse', fijo: true, recurrenteId: 'rec-internet' });
  }
  for (const [comercio, monto, dias, etiquetas] of [['AMZN Mktp US', 184_000_00, 40, ['Amazon', 'Regalos']], ['AMAZON.COM', 96_500_00, 12, ['Amazon']], ['Rappi', 42_300_00, 9, ['Rappi']], ['Netflix', 38_900_00, 20, ['Netflix']]] as const) {
    agregar(sumarDias(hoy, -dias), { monto, contraparte: comercio, categoriaId: 'cat-hogar', cuentaId: 'credito', etiquetas: [...etiquetas] });
  }
  for (const m of datos.movimientos) if (m.contraparte === 'Supermercado Ficticio') m.etiquetas = ['Supermercado Ficticio'];
  const presupuesto = (monto: number, categoriaId: string | null, periodo: Presupuesto['periodo'] = 'mensual'): Presupuesto =>
    ({ id: categoriaId ?? 'general', categoriaId, monto, periodo, creado });
  const gastado = datos.movimientos.filter((m) => m.tipo === 'gasto' && !m.fijo && m.fecha >= mesDe(hoy).desde).reduce((t, m) => t + m.monto, 0);
  // Relativos a lo gastado, para que cada uno quede siempre en un nivel distinto.
  datos.presupuestos = [presupuesto(Math.round(gastado / 0.62 / 1000_00) * 1000_00, null), presupuesto(60_000_00, 'cat-mercado', 'semanal'), presupuesto(200_000_00, 'cat-ropa')];
  const recurrente = (id: string, contraparte: string, monto: number, categoriaId: string, proxima: string, extra: Partial<Recurrente> = {}): Recurrente => ({
    id: `rec-${id}`, tipo: 'gasto', monto, categoriaId, contraparte, medio: 'pse', cuentaId: 'banco', frecuencia: 'mensual', proxima,
    dia: Number(proxima.slice(8)), automatico: true, fijo: true, pausado: false, creado, ...extra,
  });
  datos.recurrentes = [
    recurrente('energia', 'Energía Ficticia', 87_000_00, 'cat-servicios', hoy, { automatico: false, frecuencia: 'bimestral' }),
    recurrente('arriendo', 'Arriendo', 1_100_000_00, 'cat-vivienda', sumarDias(hoy, 3)),
    recurrente('musica', 'Música Inventada', 17_900_00, 'cat-suscripciones', sumarDias(hoy, 6), { medio: 'tarjeta', cuentaId: 'credito' }),
    recurrente('internet', 'Internet Hogar', 89_900_00, 'cat-servicios', sumarDias(hoy, 19)),
    recurrente('salario', 'Empresa Inventada', 1_600_000_00, 'cat-salario', sumarDias(hoy, 12), { tipo: 'ingreso', frecuencia: 'quincenal', fijo: false }),
    recurrente('gimnasio', 'Gimnasio de Mentira', 95_000_00, 'cat-salud', sumarDias(hoy, 9), { pausado: true }),
  ];
  return datos;
}
export const copiaConHistoria = (): string => JSON.stringify(crearRespaldo(datosConHistoria()));

const RARO = 'BancoInventado informa: mov. débito VR 32.500 saldo 910.000 comercio PANADERIA DE MENTIRA ref 88';

/** Archivo como el que guarda Atajos: pagos, SMS, una línea cortada y mensajes que no son movimientos. */
export function archivoFicticio(ahora = Date.now()): string {
  const hace = (minutos: number) => `${new Date(ahora - minutos * 60_000 - 5 * 3_600_000).toISOString().slice(0, 19)}-05:00`;
  const sms = (id: string, minutos: number, texto: string) => JSON.stringify({ v: '1', tipo: 'sms', id, fecha: hace(minutos), texto });
  return [
    JSON.stringify({ v: '1', tipo: 'applepay', id: 'prueba-1', fecha: hace(400), monto: '$ 45.900,00', comercio: 'Supermercado Ficticio', tarjeta: 'Visa de Mentira' }),
    sms('prueba-2', 398, 'Banco Ficticio: Compraste $45.900 en SUPERMERCADO FICT con tu T.Cred *0000. No compartas tus claves.'),
    sms('prueba-3', 350, 'Banco Ficticio: Transferiste $50,000.00 desde tu cuenta *1111 a "Ñoño Prueba"\nDudas en https://ejemplo.invalid/x'),
    sms('prueba-4', 300, 'Nequi: Recibiste $200.000 de PERSONA PRUEBA'),
    sms('prueba-5', 250, 'Banco Ficticio: Retiraste $100.000 en CAJERO DE MENTIRA'),
    sms('prueba-6', 200, RARO),
    sms('prueba-7', 150, 'Banco Ficticio: 123456 es tu código de verificación'),
    sms('prueba-8', 100, 'Banco Ficticio: tu compra por $80.000 en TIENDA FICT fue rechazada'),
    '{"v":"1","tipo":"sms","id":"prueba-9","fecha":"20',
  ].join('\n') + '\n';
}
