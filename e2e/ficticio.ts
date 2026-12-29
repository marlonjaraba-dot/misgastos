/** Datos inventados para pruebas y capturas. Ningún comercio, persona o monto es real. */
import { crearRespaldo } from '../src/datos/respaldo';
import { enBogota, sumarDias } from '../src/dominio/fechas';
import { ajustarSaldo, guardarMovimiento, type Borrador } from '../src/dominio/operaciones';
import { datosIniciales } from '../src/dominio/semillas';
import type { Color, Datos, TipoCuenta } from '../src/dominio/tipos';

export function datosFicticios(): Datos {
  const datos = datosIniciales();
  const { fecha: hoy } = enBogota();
  const agregarCuenta = (id: string, nombre: string, tipo: TipoCuenta, saldoInicial: number, color: Color) =>
    datos.cuentas.push({ id, nombre, tipo, saldoInicial, color, orden: datos.cuentas.length, archivada: false, creado: datos.ajustes.instaladoEn });
  datos.cuentas[0]!.saldoInicial = 120_000;
  agregarCuenta('banco', 'Banco Ficticio', 'banco', 1_850_000, 'azul');
  agregarCuenta('billetera', 'Nequi', 'billetera', 95_000, 'violeta');
  agregarCuenta('credito', 'Tarjeta Ejemplo', 'tarjeta', -430_000, 'naranja');

  const agregar = (diasAtras: number, hora: string, b: Partial<Borrador>): string => {
    const r = guardarMovimiento({
      tipo: 'gasto', monto: 0, fecha: sumarDias(hoy, -diasAtras), hora, categoriaId: null, contraparte: '', medio: 'tarjeta',
      cuentaId: 'banco', cuentaDestinoId: null, nota: '', cuotas: null, vinculoId: null, motivoDevolucion: 'comercio',
      clasePrestamo: 'preste', comision: 0, gmf: 0, ...b,
    }, datos);
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    for (const c of r.cambios) if (c.almacen === 'movimientos') datos.movimientos.push(c.despues!);
    return r.id;
  };
  agregar(27, '09:00', { tipo: 'ingreso', monto: 3_200_000, categoriaId: 'cat-salario', contraparte: 'Empresa Inventada', medio: 'transferencia' });
  agregar(26, '10:30', { monto: 1_100_000, categoriaId: 'cat-vivienda', contraparte: 'Arriendo', medio: 'pse' });
  agregar(20, '18:10', { monto: 1_260_000, categoriaId: 'cat-hogar', contraparte: 'Muebles Imaginarios', cuentaId: 'credito', cuotas: 6 });
  const cena = agregar(12, '20:45', { monto: 184_000, categoriaId: 'cat-restaurantes', contraparte: 'Fogón Ejemplo', cuentaId: 'credito', cuotas: 1 });
  agregar(11, '09:15', { tipo: 'devolucion', monto: 92_000, vinculoId: cena, motivoDevolucion: 'compartido', cuentaId: 'billetera' });
  agregar(9, '12:00', { tipo: 'transferencia', monto: 200_000, cuentaDestinoId: 'cta-efectivo', gmf: 800 });
  agregar(8, '19:20', { tipo: 'prestamo', clasePrestamo: 'preste', monto: 150_000, contraparte: 'Persona Ejemplo', cuentaId: 'billetera' });
  agregar(5, '17:40', { monto: 236_450, categoriaId: 'cat-mercado', contraparte: 'Supermercado Ficticio' });
  agregar(3, '08:05', { monto: 89_900, categoriaId: 'cat-servicios', contraparte: 'Internet Hogar', medio: 'pse' });
  agregar(2, '13:15', { tipo: 'ingreso', monto: 180_000, categoriaId: 'cat-ventas', contraparte: 'Cliente Inventado', cuentaId: 'billetera', medio: 'nequi' });
  agregar(1, '12:30', { monto: 28_500, categoriaId: 'cat-restaurantes', contraparte: 'Café de Prueba', cuentaId: 'billetera', medio: 'nequi' });
  agregar(1, '19:00', { tipo: 'transferencia', monto: 400_000, cuentaDestinoId: 'credito' });
  agregar(0, '00:01', { monto: 3_200, categoriaId: 'cat-transporte', contraparte: 'Bus', cuentaId: 'cta-efectivo', medio: 'efectivo' });
  agregar(0, '00:02', { monto: 47_800, categoriaId: 'cat-mercado', contraparte: 'Supermercado Ficticio' });
  const ajuste = ajustarSaldo(datos.cuentas[0]!, 0, -4_000, { fecha: sumarDias(hoy, -4), hora: '21:00' });
  if (ajuste?.almacen === 'movimientos') datos.movimientos.push(ajuste.despues!);
  return datos;
}

export const copiaFicticia = (): string => JSON.stringify(crearRespaldo(datosFicticios()));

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
