import { describe, expect, it } from 'vitest';
import { leerExtracto, muestraSinDatos, type Pagina, type Trozo } from '../src/dominio/extractos';

// Extractos inventados: imitan cómo se ordenan las columnas, sin datos de nadie.
const HOY = '2026-03-20';
type Celda = [x: number, texto: string];
/** Cada renglón baja 14 puntos. Un número con `x` negativa se alinea por la derecha en -x. */
export const pagina = (...renglones: Celda[][]): Pagina =>
  renglones.flatMap((celdas, i) => celdas.map(([x, texto]): Trozo => {
    const ancho = texto.length * 4.5;
    return { texto, x: x < 0 ? -x - ancho : x, y: 40 + i * 14, ancho, alto: 9 };
  }));
const resumido = (p: Pagina[], hoy = HOY) => {
  const e = leerExtracto(p, hoy)!;
  return { ...e, filas: e.filas.map((f) => [f.fecha, f.descripcion, f.monto, ...(f.duda ? ['?'] : [])]) };
};

describe('lectura de extractos', () => {
  it('saldo corrido, año deducido del período y centavos con punto', () => {
    const e = resumido([pagina(
      [[40, 'BANCOLOMBIA'], [300, 'CUENTA DE AHORROS']],
      [[40, 'DESDE: 2025/12/01'], [200, 'HASTA: 2026/01/31']],
      [[40, 'SALDO ANTERIOR'], [200, '$'], [-320, '1,000,000.00']],
      [[40, 'TOTAL ABONOS'], [200, '$'], [-320, '500,000.00']],
      [[40, 'TOTAL CARGOS'], [200, '$'], [-320, '241,166.26']],
      [[40, 'SALDO ACTUAL'], [200, '$'], [-320, '1,258,833.74']],
      [[40, 'FECHA'], [90, 'DESCRIPCION'], [300, 'SUCURSAL'], [370, 'DCTO.'], [430, 'VALOR'], [510, 'SALDO']],
      [[40, '29/12'], [90, 'COMPRA EN TIENDA EJEMPLO'], [-470, '-41,000.00'], [-550, '959,000.00']],
      [[40, '30/12'], [90, 'RETIRO CAJERO CENTRO'], [300, 'SEDE UNO'], [370, '123456'], [-470, '-200,000.00'], [-550, '759,000.00']],
      [[40, '2/01'], [90, 'CONSIGNACION NIT 900.123.456'], [-470, '500,000.00'], [-550, '1,259,000.00']],
      [[40, '2/01'], [90, 'COBRO 4X1000'], [-470, '-166.26'], [-550, '1,258,833.74']],
      [[40, 'FIN ESTADO DE CUENTA']],
    )]);
    expect(e).toMatchObject({ banco: 'bancolombia', desde: '2025-12-01', hasta: '2026-01-31', inicial: 1_000_000_00, final: 1_258_833_74, diferencia: 0, sinAnio: false });
    expect(e.filas).toEqual([
      ['2025-12-29', 'COMPRA EN TIENDA EJEMPLO', -41_000_00], ['2025-12-30', 'RETIRO CAJERO CENTRO SEDE UNO 123456', -200_000_00],
      ['2026-01-02', 'CONSIGNACION NIT', 500_000_00], ['2026-01-02', 'COBRO 4X1000', -166_26],
    ]);
  });

  it('del más reciente al más antiguo, sin signos y con coma decimal', () => {
    const e = resumido([pagina(
      [[40, 'Nequi'], [200, 'Extracto de febrero de 2026']],
      [[40, 'Fecha del movimiento'], [180, 'Descripción'], [400, 'Valor'], [500, 'Saldo']],
      [[40, '20/02/2026'], [180, 'Recibí de PERSONA PRUEBA'], [-440, '$70.000,00'], [-540, '$125.819,00']],
      [[40, '12/02/2026'], [180, '4x1000'], [-440, '$181,00'], [-540, '$55.819,00']],
      [[40, '12/02/2026'], [180, 'Pago en Tienda Falsa'], [-440, '$45.250,00'], [-540, '$56.000,00']],
      [[40, '03/02/2026'], [180, 'Recarga'], [-440, '$1.250,00'], [-540, '$101.250,00']],
    )]);
    expect(e).toMatchObject({ banco: 'nequi', desde: '2026-02-01', hasta: '2026-02-28', inicial: 100_000_00, final: 125_819_00, diferencia: 0 });
    expect(e.filas.map((f) => f[2])).toEqual([1_250_00, -45_250_00, -181_00, 70_000_00]);
  });

  it('columnas de débito y crédito, títulos encima de los valores y otra página', () => {
    const e = resumido([
      pagina(
        [[40, 'BBVA'], [200, 'PERIODO 01-02-2026 AL 28-02-2026']],
        [[40, 'SALDO ANTERIOR'], [180, 'ABONOS'], [300, 'CARGOS'], [420, 'SALDO ACTUAL']],
        [[40, '$ 200,000.00'], [180, '$ 80,000.00'], [300, '$ 30,120.00'], [420, '$ 249,880.00']],
        [[40, 'FECHA'], [110, 'CONCEPTO'], [320, 'DEBITO'], [420, 'CREDITO'], [510, 'SALDO']],
        [[40, '03-02-2026'], [110, 'COMPRA COMERCIO UNO'], [-355, '30,000.00'], [-550, '170,000.00']],
      ),
      pagina(
        [[40, 'FECHA'], [110, 'CONCEPTO'], [320, 'DEBITO'], [420, 'CREDITO'], [510, 'SALDO']],
        [[40, '05-02-2026'], [110, 'ABONO DE OTRO BANCO'], [-460, '80,000.00'], [-550, '250,000.00']],
        [[40, '05-02-2026'], [110, 'GRAVAMEN MOVIMIENTOS FINANCIEROS'], [-355, '120.00'], [-550, '249,880.00']],
      ),
    ]);
    expect(e).toMatchObject({ banco: 'bbva', desde: '2026-02-01', hasta: '2026-02-28', inicial: 200_000_00, final: 249_880_00, diferencia: 0 });
    expect(e.filas.map((f) => f[2])).toEqual([-30_000_00, 80_000_00, -120_00]);
  });

  it('número de movimiento antes de la fecha, y fecha de valor después del monto', () => {
    const e = resumido([pagina(
      [[40, 'BBVA'], [200, 'PERIODO 01/02/2026 AL 28/02/2026']],
      // Un renglón parecido en el encabezado no es un movimiento.
      [[40, '1111'], [80, '2222'], [130, '28/02/2026'], [-400, '249,880.00']],
      [[40, 'SALDO ANTERIOR'], [-400, '200,000.00']],
      [[40, 'MOV'], [80, 'FECHA OPER'], [200, 'VALOR'], [260, 'FECHA VALOR'], [340, 'CONCEPTO'], [510, 'SALDO']],
      [[40, '0001'], [80, '03/02/2026'], [-240, '30,000.00'], [260, '03/02/2026'], [340, 'COMPRA COMERCIO UNO'], [-550, '170,000.00']],
      [[40, '0002'], [80, '05/02/2026'], [-240, '80,000.00'], [260, '06/02/2026'], [340, 'ABONO DE OTRO BANCO'], [-550, '250,000.00']],
      [[40, '0003'], [80, '05/02/2026'], [-240, '120.00'], [260, '05/02/2026'], [340, 'COBRO 4X1000'], [-550, '249,880.00']],
      [[40, 'SALDO FINAL'], [-400, '249,880.00']],
    )]);
    expect(e).toMatchObject({ banco: 'bbva', inicial: 200_000_00, final: 249_880_00, diferencia: 0 });
    expect(e.filas).toEqual([['2026-02-03', 'COMPRA COMERCIO UNO', -30_000_00], ['2026-02-05', 'ABONO DE OTRO BANCO', 80_000_00], ['2026-02-05', 'COBRO 4X1000', -120_00]]);
  });

  it('BBVA sin su nombre en el texto ni títulos de columna, con saldo de cierre anterior', () => {
    const e = resumido([pagina(
      [[38, 'NÚMERO DE CUENTA:'], [122, '001300000000000000']],
      [[38, 'PERÍODO DESDE: 01-02-2026 HASTA: 28-02-2026']],
      [[38, 'SALDO CIERRE MES ANTERIOR'], [-343, '100,000.00'], [355, '- IVA'], [-568, '0.00']],
      [[38, '+ ABONOS'], [238, '1'], [-343, '50,000.00'], [355, '- 4 POR MIL'], [-568, '80.00']],
      [[38, '+ INTERESES RECIBIDOS'], [238, '0'], [-343, '0.00']],
      [[38, '- CARGOS'], [235, '02'], [-343, '20,080.00'], [355, 'SALDO FINAL'], [-568, '129,920.00']],
      [[40, '0101'], [76, '31-01-2026'], [131, '02-02-2026'], [181, 'CARGO POR IMPUESTO 4X1.000'], [-440, '80.00'], [-576, '99,920.00']],
      [[40, '0101'], [76, '31-01-2026'], [131, '02-02-2026'], [181, 'COMPRA EN TIENDA EJEMPLO'], [-440, '20,000.00'], [-576, '79,920.00']],
      [[40, '0101'], [76, '10-02-2026'], [131, '10-02-2026'], [181, 'ABONO DOMI. EMPRESA FALSA'], [-510, '50,000.00'], [-576, '129,920.00']],
      [[181, 'FIN DEL EXTRACTO']],
    )]);
    expect(e).toMatchObject({ banco: 'bbva', inicial: 100_000_00, final: 129_920_00, diferencia: 0 });
    // Cuenta la fecha de la compra, no la fecha en que el banco la aplicó.
    expect(e.filas).toEqual([['2026-01-31', 'CARGO POR IMPUESTO 4X1.000', -80_00], ['2026-01-31', 'COMPRA EN TIENDA EJEMPLO', -20_000_00], ['2026-02-10', 'ABONO DOMI. EMPRESA FALSA', 50_000_00]]);
  });

  it('sin saldo corrido: valor con signo al final, antes de la descripción, y día y mes separados', () => {
    const e = resumido([pagina(
      [[40, 'DAVIVIENDA'], [200, 'INFORME DEL MES: ENERO /2026']],
      [[40, 'Saldo Anterior'], [200, '$300,000.00']],
      [[40, 'Más Créditos'], [200, '$150,000.00']],
      [[40, 'Menos Débitos'], [200, '$90,000.00']],
      [[40, 'Nuevo Saldo'], [200, '$360,000.00']],
      [[40, 'Fecha'], [120, 'Valor'], [220, 'Doc.'], [280, 'Clase de Movimiento'], [450, 'Oficina']],
      [[40, 'Dia Mes']],
      [[40, '04'], [60, '01'], [-190, '$ 90,000.00-'], [220, '0012'], [280, 'Compra ALMACEN PRUEBA'], [450, 'CENTRO']],
      [[40, '15'], [60, '01'], [-190, '$ 150,000.00+'], [220, '0013'], [280, 'Abono Transferencia'], [450, 'CENTRO']],
    )]);
    expect(e).toMatchObject({ banco: 'davivienda', desde: '2026-01-01', hasta: '2026-01-31', inicial: 300_000_00, final: 360_000_00, diferencia: 0 });
    expect(e.filas).toEqual([['2026-01-04', '0012 Compra ALMACEN PRUEBA CENTRO', -90_000_00], ['2026-01-15', '0013 Abono Transferencia CENTRO', 150_000_00]]);
  });

  it('deduce los signos con los saldos, y si falta un renglón lo dice', () => {
    const base = (filas: Celda[][]) => [pagina([[40, 'Periodo: Febrero 2026']], [[40, 'Saldo inicial'], [200, '$100.000,00']], [[40, 'Saldo final'], [200, '$150.000,00']], ...filas)];
    const bien = resumido(base([[[40, '3 feb'], [100, 'Movimiento A'], [-400, '$80.000,00']], [[40, '9 feb'], [100, 'Movimiento B'], [-400, '$30.000,00']]]));
    expect(bien.filas).toEqual([['2026-02-03', 'Movimiento A', 80_000_00], ['2026-02-09', 'Movimiento B', -30_000_00]]);
    const falta = resumido(base([[[40, '3 feb'], [100, 'Abono A'], [-400, '$80.000,00']]]));
    expect(falta.diferencia).toBe(-30_000_00);
    expect(falta.filas[0]![3]).toBe('?');
  });

  it('un renglón que no encaja con el saldo queda marcado y los demás no', () => {
    const e = resumido([pagina(
      [[40, 'Del 01/02/2026 al 28/02/2026']], [[40, 'Saldo anterior'], [200, '100.000,00']],
      [[40, '01/02/2026'], [110, 'PAGO UNO'], [-400, '10.000,00'], [-500, '90.000,00']],
      [[40, '02/02/2026'], [110, 'PAGO DOS'], [-400, '5.000,00'], [-500, '70.000,00']],
      [[40, '03/02/2026'], [110, 'PAGO TRES'], [-400, '1.000,00'], [-500, '69.000,00']],
    )]);
    expect(e.filas.map((f) => [f[2], f[3]])).toEqual([[-10_000_00, undefined], [-5_000_00, '?'], [-1_000_00, undefined]]);
    expect(e.diferencia).toBe(-15_000_00);
  });

  it('une la descripción que sigue en otro renglón y las letras sueltas', () => {
    const letras = [...'PAGO'].map((texto, i): Trozo => ({ texto, x: 110 + i * 5, y: 54, ancho: 5, alto: 9 }));
    const e = resumido([[
      ...pagina([[40, 'Extracto febrero 2026']], [[40, '01/02/2026'], [-400, '10.000,00'], [-500, '90.000,00']], [[110, 'TIENDA LARGA']], [[40, '02/02/2026'], [110, 'OTRO'], [-400, '10.000,00'], [-500, '80.000,00']]),
      ...letras,
    ]]);
    expect(e.filas.map((f) => f[1])).toEqual(['PAGO TIENDA LARGA', 'OTRO']);
  });

  it('otros formatos de fecha', () => {
    const una = (fecha: string, titulo = 'Extracto febrero de 2026', hoy = HOY) => leerExtracto([pagina([[40, titulo]], [[40, fecha], [130, 'PAGO X'], [-400, '$10.000']])], hoy)?.filas[0]?.fecha;
    for (const f of ['2026-02-05', '05/02/2026', '05-02-26', '05 FEB 2026', '05 FEB', 'Feb 05', '05/FEB/2026', '5 de febrero de 2026']) expect(una(f), f).toBe('2026-02-05');
    // Sin año en ninguna parte se toma el último que ya pasó.
    expect(una('28/12', 'Extracto')).toBe('2025-12-28');
    expect(leerExtracto([pagina([[40, 'Extracto']], [[40, '28/12'], [130, 'PAGO X'], [-400, '$10.000']])], HOY)!.sinAnio).toBe(true);
  });

  it('un PDF que no es un extracto no inventa movimientos', () => {
    expect(leerExtracto([pagina([[40, 'Certificado bancario']], [[40, 'La cuenta fue abierta el 05/02/2020.']])], HOY)).toBeNull();
    expect(leerExtracto([], HOY)).toBeNull();
  });

  it('la muestra para revisar un formato no lleva datos', () => {
    const m = muestraSinDatos([pagina([[40, 'PERSONA PRUEBA'], [200, 'CUENTA 12345678901']], [[40, '01/02/2026'], [110, 'COMPRA TIENDA SECRETA'], [-400, '$45.900,00']])]);
    expect(m).not.toMatch(/PERSONA|PRUEBA|SECRETA|[1-9]\d{3}|45|900/);
    expect(m).toContain('CUENTA');
    expect(m).toContain('00/00/0000');
    expect(m).toContain('$00.000,00');
    // Un nombre puede empezar como un mes, o llamarse igual.
    const nombres = muestraSinDatos([pagina([[40, 'MARTA AGOSTINA JULIO ENEIDA'], [300, '05 FEB 2026']])]);
    expect(nombres).not.toMatch(/MART|AGOST|JULIO|ENEI/);
    expect(nombres).toContain('MES');
  });
});
