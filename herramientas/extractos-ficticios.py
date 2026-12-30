"""Crea los PDF de prueba de e2e/extractos. Bancos reales, personas y movimientos inventados.

Uso: python3 herramientas/extractos-ficticios.py   (necesita reportlab y pypdf)
"""
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

SALIDA = Path(__file__).parent.parent / 'e2e' / 'extractos'
ALTO = letter[1]


def pesos(n: float) -> str:
    return f'{n:,.2f}'


def hoja(nombre: str):
    # invariant: el archivo sale igual cada vez que se genera.
    c = canvas.Canvas(str(SALIDA / nombre), pagesize=letter, invariant=1)
    c.setTitle('Extracto inventado para pruebas')
    return c


def bancolombia(nombre, desde, hasta, inicial, filas):
    c = hoja(nombre)
    c.setFont('Helvetica-Bold', 14); c.drawString(40, ALTO - 50, 'Bancolombia')
    c.setFont('Helvetica', 9)
    c.drawString(40, ALTO - 66, 'ESTADO DE CUENTA - CUENTA DE AHORROS')
    c.drawString(40, ALTO - 80, 'PERSONA INVENTADA DE PRUEBA')
    c.drawString(330, ALTO - 66, f'DESDE: {desde}    HASTA: {hasta}')
    c.drawString(330, ALTO - 80, 'NÚMERO 000-000000-00')
    abonos = sum(v for _, _, v in filas if v > 0); cargos = -sum(v for _, _, v in filas if v < 0)
    y = ALTO - 110
    for t, v in (('SALDO ANTERIOR', inicial), ('TOTAL ABONOS', abonos), ('TOTAL CARGOS', cargos), ('SALDO ACTUAL', inicial + abonos - cargos)):
        c.drawString(40, y, t); c.drawRightString(240, y, f'$ {pesos(v)}'); y -= 13
    y -= 12

    def titulos(y):
        c.setFont('Helvetica-Bold', 8)
        for x, t in ((40, 'FECHA'), (85, 'DESCRIPCIÓN'), (300, 'SUCURSAL')):
            c.drawString(x, y, t)
        for x, t in ((480, 'VALOR'), (570, 'SALDO')):
            c.drawRightString(x, y, t)
        c.setFont('Helvetica', 8)
    titulos(y); y -= 14
    saldo = inicial
    for i, (f, d, v) in enumerate(filas):
        saldo += v
        c.drawString(40, y, f); c.drawString(85, y, d)
        c.drawRightString(480, y, pesos(v)); c.drawRightString(570, y, pesos(saldo)); y -= 13
        if i == 9:
            c.showPage(); y = ALTO - 60; titulos(y); y -= 14
    c.drawString(40, y - 6, 'FIN ESTADO DE CUENTA')
    c.save()


def nequi(nombre, periodo, inicial, filas):
    c = hoja(nombre)
    c.setFont('Helvetica-Bold', 15); c.drawString(40, ALTO - 50, 'Nequi')
    c.setFont('Helvetica', 9)
    c.drawString(40, ALTO - 70, 'Extracto de tu depósito de bajo monto')
    c.drawString(40, ALTO - 84, f'Estado de cuenta para el período de: {periodo}')
    abonos = sum(v for _, _, v in filas if v > 0); cargos = -sum(v for _, _, v in filas if v < 0)
    y = ALTO - 108
    for t, v in (('Saldo anterior', inicial), ('Total abonos', abonos), ('Total cargos', cargos), ('Saldo actual', inicial + abonos - cargos)):
        c.drawString(40, y, t); c.drawRightString(260, y, f'${pesos(v)}'); y -= 13
    y -= 14
    c.setFont('Helvetica-Bold', 9)
    c.drawString(40, y, 'Fecha del movimiento'); c.drawString(150, y, 'Descripción')
    c.drawRightString(470, y, 'Valor'); c.drawRightString(570, y, 'Saldo'); y -= 15
    c.setFont('Helvetica', 9)
    saldo = inicial
    for f, d, v in filas:
        saldo += v
        c.drawString(40, y, f); c.drawString(150, y, d)
        c.drawRightString(470, y, f'${pesos(v)}' if v >= 0 else f'$-{pesos(-v)}'); c.drawRightString(570, y, f'${pesos(saldo)}'); y -= 15
    c.save()


def bbva(nombre, desde, hasta, inicial, filas, final=None):
    """Como el de BBVA: el nombre del banco y los títulos de las columnas son imagen, así que no hay texto."""
    c = hoja(nombre)
    c.setFont('Helvetica', 7)
    c.drawString(42, ALTO - 40, 'PERSONA INVENTADA DE PRUEBA'); c.drawString(350, ALTO - 90, 'CUENTA DE AHORROS INVENTADA')
    c.drawString(38, ALTO - 130, 'NÚMERO DE CUENTA:'); c.drawString(122, ALTO - 130, '001300000000000000')
    c.drawString(38, ALTO - 144, f'PERÍODO DESDE: {desde} HASTA: {hasta}')
    abonos = sum(v for *_, v in filas if v > 0); cargos = -sum(v for *_, v in filas if v < 0)
    y = ALTO - 170
    for izquierda, a, derecha, b in (('SALDO CIERRE MES ANTERIOR', inicial, '- IVA', 0), ('+ ABONOS', abonos, '- 4 POR MIL', 0),
                                     ('+ INTERESES RECIBIDOS', 0, '- RETENCION', 0), ('- CARGOS', cargos, 'SALDO FINAL', inicial + abonos - cargos if final is None else final)):
        c.drawString(38, y, izquierda); c.drawRightString(343, y, pesos(a)); c.drawString(355, y, derecha); c.drawRightString(568, y, pesos(b)); y -= 12
    y -= 30
    saldo = inicial
    for operacion, aplicada, d, v in filas:
        saldo += v
        c.drawString(40, y, '0101'); c.drawString(76, y, operacion); c.drawString(131, y, aplicada); c.drawString(181, y, d)
        c.drawRightString(510 if v > 0 else 440, y, pesos(abs(v))); c.drawRightString(576, y, pesos(saldo)); y -= 12
    c.drawString(513, 40, 'Página 1 de 1')
    c.save()


def cifrar(nombre, clave):
    ruta = SALIDA / nombre
    w = PdfWriter(clone_from=PdfReader(str(ruta)))
    w.encrypt(clave, algorithm='AES-256')
    w.write(str(ruta))


SALIDA.mkdir(exist_ok=True)
bancolombia('bancolombia-octubre.pdf', '2025/09/30', '2025/10/31', 850_000.00, [
    ('1/10', 'PAGO DE NOMINA EMPRESA INVENTAD', 2_400_000.00),
    ('2/10', 'COMPRA EN EXITO FICTI', -186_420.50),
    ('3/10', 'PAGO PSE ENERGIA FICTICIA', -92_310.00),
    ('5/10', 'COMPRA EN RAPPI COL', -48_900.00),
    ('8/10', 'RETIRO CAJERO PLAZA INVENTADA', -200_000.00),
    ('10/10', 'TRANSFERENCIA CTA SUC VIRTUAL', -150_000.00),
    ('12/10', 'COMPRA EN AMAZON MKTPL', -129_990.99),
    ('15/10', 'COMPRA EN EXITO FICTI', -95_100.00),
    ('18/10', 'TRANSFERENCIA A PERSONA EJEMPLO', -80_000.00),
    ('20/10', 'COMPRA EN NETFLIX COM', -26_900.00),
    ('25/10', 'COMPRA EN RAPPI COL', -37_500.00),
    ('28/10', 'CUOTA MANEJO TARJETA DEBITO', -13_900.00),
    ('31/10', 'IMPTO GOBIERNO 4X1000', -4_244.09),
    ('31/10', 'ABONO INTERESES AHORROS', 312.45),
])
bancolombia('bancolombia-noviembre.pdf', '2025/10/31', '2025/11/30', 2_185_046.87, [
    ('1/11', 'PAGO DE NOMINA EMPRESA INVENTAD', 2_400_000.00),
    ('4/11', 'COMPRA EN EXITO FICTI', -210_700.00),
    ('9/11', 'COMPRA EN AMAZON MKTPL', -64_300.25),
    ('16/11', 'COMPRA EN CAFE INVENTADO', -18_400.00),
    ('20/11', 'COMPRA EN NETFLIX COM', -26_900.00),
    ('28/11', 'CUOTA MANEJO TARJETA DEBITO', -13_900.00),
    ('30/11', 'IMPTO GOBIERNO 4X1000', -1_336.80),
])
nequi('nequi-octubre.pdf', '2025/10/01 a 2025/10/31', 20_000.00, [
    ('10/10/2025', 'TRANSFERENCIA DESDE BANCOLOMBIA', 150_000.00),
    ('11/10/2025', 'COMPRA EN TIENDA EJEMPLO', -35_000.00),
    ('17/10/2025', 'PAGO QR PANADERIA INVENTADA', -12_600.00),
    ('24/10/2025', 'ENVIO A PERSONA EJEMPLO', -40_000.00),
])
cifrar('nequi-octubre.pdf', '1000000000')
c = hoja('sin-movimientos.pdf')
c.setFont('Helvetica', 11)
for i, t in enumerate(('Certificado inventado', 'Persona Inventada tiene una cuenta desde 2019.', 'Saldo 45.000')):
    c.drawString(60, ALTO - 80 - 20 * i, t)
c.save()
BBVA = [
    ('31-10-2025', '04-11-2025', 'CARGO POR IMPUESTO 4X1.000', -245.40), ('31-10-2025', '04-11-2025', 'COMPRA EN TIENDA INVENTADA', -61_350.00),
    ('07-11-2025', '07-11-2025', 'ABONO DOMI. EMPRESA INVENTADA', 900_000.00), ('15-11-2025', '18-11-2025', 'ENVIO POR BRE-B ENLACE DE APLICATIVO', -120_000.00),
    ('15-11-2025', '18-11-2025', 'CARGO POR IMPUESTO 4X1.000', -480.00), ('30-11-2025', '30-11-2025', 'ABONO POR INTERESES DE CUENTA', 35.12),
]
bbva('bbva-noviembre.pdf', '01-11-2025', '30-11-2025', 100_000.00, BBVA)
# A este le falta un renglón: no puede cuadrar.
bbva('bbva-incompleto.pdf', '01-11-2025', '30-11-2025', 100_000.00, BBVA[:4], final=700_000.00)
