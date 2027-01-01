import { bancoDeCuenta, esBilletera, nombreBanco, type Banco } from './bancos';
import { nombreRepetido, nuevoId } from './operaciones';
import { MARCA, type Aviso } from './textosAtajos';
import { COLORES, type Cambio, type Centavos, type Cuenta, type Datos } from './tipos';

/** Una instalación sin estrenar: todavía no hay nada propio. */
export const esNueva = (d: Datos): boolean =>
  !d.ajustes.guia && !d.movimientos.length && !d.detectados.length && d.cuentas.length === 1 && d.cuentas[0]!.saldoInicial === 0;

/** La puesta en marcha no ha terminado: se muestra en vez de Inicio, aunque el iPhone haya cerrado la app. */
export const guiaAbierta = (d: Datos): boolean => esNueva(d) || (!!d.ajustes.guia && d.ajustes.guia.paso !== 'lista');

/** Atajos que la persona tiene en una versión anterior y vale la pena cambiar. */
export function atajosViejos(d: Datos): Array<keyof typeof MARCA> {
  const tiene = new Set(d.ajustes.guia?.atajos);
  const viejos: Array<keyof typeof MARCA> = [];
  if ((tiene.has('gasto') || d.detectados.some((x) => x.origen === 'manual')) && !tiene.has(MARCA.gasto)) viejos.push('gasto');
  // El cambio de «MisGastos» es para «… te envió 100» de Nequi. Si ya llegó uno, tiene el nuevo.
  if (tiene.has('todo') && !tiene.has(MARCA.todo) && avisosNecesarios(d.cuentas, false).includes('nequi')
    && !d.detectados.some((x) => /te envi[oó]/i.test(x.texto))) viejos.push('todo');
  return viejos;
}

/** Los que más se usan van primero; el resto, detrás de «Ver más». */
export const BANCOS_COMUNES: Banco[] = ['nequi', 'bancolombia', 'daviplata', 'davivienda', 'bbva', 'nu'];

export const bancosConCuenta = (cuentas: Cuenta[]): Set<Banco> =>
  new Set(cuentas.filter((c) => !c.archivada && c.tipo !== 'efectivo').flatMap((c) => bancoDeCuenta(c.nombre) ?? []));

/** Crea las cuentas elegidas con lo que hay en cada una. El efectivo ya existe. */
export function crearCuentas(bancos: Banco[], saldos: Partial<Record<Banco | 'efectivo', Centavos>>, datos: Datos): Cambio[] {
  const cambios: Cambio[] = [];
  const efectivo = datos.cuentas.find((c) => c.tipo === 'efectivo' && !c.archivada);
  // Con movimientos ya registrados, el saldo se corrige con «Ajustar saldo».
  if (efectivo && saldos.efectivo && !datos.movimientos.length) {
    cambios.push({ almacen: 'cuentas', antes: efectivo, despues: { ...efectivo, saldoInicial: saldos.efectivo } });
  }
  let orden = Math.max(-1, ...datos.cuentas.map((c) => c.orden));
  for (const banco of bancos) {
    const nombre = nombreBanco(banco);
    if (nombreRepetido(datos.cuentas, nombre)) continue;
    orden++;
    cambios.push({
      almacen: 'cuentas', antes: null,
      despues: {
        id: nuevoId(), nombre, tipo: esBilletera(banco) ? 'billetera' : 'banco', saldoInicial: saldos[banco] ?? 0, exentaGmf: false,
        color: COLORES[orden % COLORES.length]!, orden, archivada: false, creado: new Date().toISOString(),
      },
    });
  }
  return cambios;
}

/** Los avisos que esa persona necesita guardar, según sus cuentas. */
export function avisosNecesarios(cuentas: Cuenta[], conApplePay: boolean): Aviso[] {
  const conBanco = cuentas.filter((c) => !c.archivada && (c.tipo === 'banco' || c.tipo === 'billetera'));
  const bancos = bancosConCuenta(conBanco);
  return [
    // Nequi y BBVA avisan desde su app; los demás, por mensaje de texto.
    ...(conBanco.some((c) => !['nequi', 'bbva'].includes(bancoDeCuenta(c.nombre) ?? '')) ? ['sms' as const] : []),
    ...(bancos.has('nequi') ? ['nequi' as const] : []),
    ...(bancos.has('bbva') ? ['bbva' as const] : []),
    ...(conApplePay ? ['applepay' as const] : []),
  ];
}
