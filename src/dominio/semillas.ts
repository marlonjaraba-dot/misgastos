import type { Categoria, Color, Cuenta, Datos, TipoCategoria } from './tipos';

type Semilla = [id: string, nombre: string, icono: string, color: Color];

const GASTOS: Semilla[] = [
  ['mercado', 'Mercado', 'carrito', 'verde'],
  ['restaurantes', 'Comidas', 'cubiertos', 'naranja'],
  ['transporte', 'Transporte', 'bus', 'azul'],
  ['vivienda', 'Vivienda', 'casa', 'cafe'],
  ['servicios', 'Servicios', 'rayo', 'mostaza'],
  ['salud', 'Salud', 'corazon', 'rojo'],
  ['ocio', 'Salidas', 'boleta', 'violeta'],
  ['ropa', 'Ropa', 'camiseta', 'rosa'],
  ['educacion', 'Educación', 'birrete', 'cielo'],
  ['suscripciones', 'Suscripciones', 'repetir', 'petroleo'],
  ['hogar', 'Hogar', 'sofa', 'oliva'],
  ['comisiones', 'Comisiones', 'banco', 'gris'],
  ['gmf', '4x1000', 'porcentaje', 'gris'],
  ['otros-gastos', 'Otros gastos', 'puntos', 'gris'],
];
const INGRESOS: Semilla[] = [
  ['salario', 'Salario', 'maletin', 'verde'],
  ['ventas', 'Ventas', 'tienda', 'azul'],
  ['otros-ingresos', 'Otros ingresos', 'puntos', 'gris'],
];

/** Datos con los que arranca una instalación nueva. */
export function datosIniciales(momento: string = new Date().toISOString()): Datos {
  const crear = (tipo: TipoCategoria) => ([id, nombre, icono, color]: Semilla, orden: number): Categoria => ({
    id: `cat-${id}`, tipo, nombre, icono, color, orden, archivada: false, creado: momento,
  });
  const efectivo: Cuenta = {
    id: 'cta-efectivo', nombre: 'Efectivo', tipo: 'efectivo', saldoInicial: 0, exentaGmf: false,
    color: 'verde', orden: 0, archivada: false, creado: momento,
  };
  return {
    cuentas: [efectivo],
    categorias: [...GASTOS.map(crear('gasto')), ...INGRESOS.map(crear('ingreso'))],
    movimientos: [],
    detectados: [],
    reglas: [],
    recurrentes: [],
    presupuestos: [],
    extractos: [],
    ajustes: {
      id: 'general', instaladoEn: momento, ultimaCopia: null,
      categoriaComisionId: 'cat-comisiones', categoriaGmfId: 'cat-gmf', categoriasEnAtajos: null, diaInicioMes: 1,
    },
  };
}
