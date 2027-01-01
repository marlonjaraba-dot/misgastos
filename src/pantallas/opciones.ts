import type { ComponentType } from 'preact';
import {
  CalendarClock, ChartColumn, CreditCard, Database, FileSpreadsheet, FileText, Gauge, Inbox, Lightbulb, List, MessageCircleQuestionMark,
  MessageSquareText, Plus, RefreshCw, Send, Settings, ShieldCheck, Smartphone, Tag, Tags, WandSparkles, Zap,
} from 'lucide-preact';
import { normalizar } from '../dominio/calculos';
import type { Tono } from '../ui/iconos';

/** Dónde se dibuja: en los ••• del resumen de Inicio, en Más o en Configuración. Las que no tienen grupo viven dentro de otra pantalla: solo salen al buscar. */
type Grupo = 'resumen' | 'ayuda' | 'configuracion';
export interface Opcion {
  titulo: string;
  detalle: string;
  icono: ComponentType<{ size?: number }>;
  tono: Tono;
  /** Una pantalla, o algo que se hace sin salir de Más. */
  ruta?: string;
  accion?: 'compartir' | 'actualizar';
  grupo?: Grupo;
  /** Otras palabras con las que alguien la buscaría. */
  claves?: string;
}

export const OPCIONES: Opcion[] = [
  { grupo: 'resumen', titulo: 'Estadísticas', detalle: 'Por categoría, comercio y mes', icono: ChartColumn, tono: 'cielo', ruta: 'estadisticas', claves: 'grafica comparar mes anterior resumen' },
  { grupo: 'resumen', titulo: 'Extractos', detalle: 'Sube los PDF de meses anteriores', icono: FileText, tono: 'coral', ruta: 'extractos', claves: 'banco cuadrar' },
  { grupo: 'resumen', titulo: 'Exportar a Excel', detalle: 'Ingresos, gastos y saldos', icono: FileSpreadsheet, tono: 'verde', ruta: 'exportar', claves: 'extracto descargar informe reporte hoja de calculo' },

  { grupo: 'ayuda', titulo: 'Configuración', detalle: 'Atajos, categorías y copias', icono: Settings, tono: 'gris', ruta: 'configuracion', claves: 'ajustes opciones' },
  { grupo: 'ayuda', titulo: 'Reportar un problema o idea', detalle: 'Lo mandas por WhatsApp o Mensajes', icono: MessageCircleQuestionMark, tono: 'ambar', ruta: 'reportar', claves: 'error falla ayuda sugerencia mejora contacto' },
  { grupo: 'ayuda', titulo: 'Compartir MisGastos', detalle: 'Manda el enlace, sin tus datos', icono: Send, tono: 'azul', accion: 'compartir', claves: 'enviar invitar amigo' },

  { grupo: 'configuracion', titulo: 'Configurar paso a paso', detalle: 'Cuentas y atajos', icono: WandSparkles, tono: 'violeta', ruta: 'empezar', claves: 'empezar guia bancos puesta en marcha' },
  { grupo: 'configuracion', titulo: 'Atajos y SMS', detalle: 'Automatizaciones y reglas por banco', icono: MessageSquareText, tono: 'verde', ruta: 'atajos', claves: 'apple pay notificaciones mensajes nequi bbva bancolombia' },
  { grupo: 'configuracion', titulo: 'Categorías', detalle: 'Nombre, ícono y color', icono: Tags, tono: 'ambar', ruta: 'categorias', claves: 'crear editar archivar' },
  { grupo: 'configuracion', titulo: 'Copias de seguridad', detalle: 'Guardar y restaurar tus datos', icono: Database, tono: 'gris', ruta: 'copias', claves: 'respaldo backup recuperar cambiar de celular iphone nuevo' },
  { grupo: 'configuracion', titulo: 'Instalar en el iPhone', detalle: 'Para abrirla como cualquier app', icono: Smartphone, tono: 'azul', ruta: 'instalar', claves: 'pantalla de inicio icono' },

  { titulo: 'Presupuesto', detalle: 'General y por categoría', icono: Gauge, tono: 'coral', ruta: 'presupuesto', claves: 'limite tope meta aviso semanal mensual' },
  { titulo: 'Recurrentes', detalle: 'Gastos fijos, suscripciones y salario', icono: CalendarClock, tono: 'violeta', ruta: 'recurrentes', claves: 'arriendo nomina automatico cada mes repetir programar' },
  { titulo: 'Etiquetas', detalle: 'Por tienda, viaje o proyecto', icono: Tag, tono: 'rosa', ruta: 'etiquetas' },
  { titulo: 'Por clasificar', detalle: 'Importar pagos y SMS', icono: Inbox, tono: 'azul', ruta: 'pendientes', claves: 'pendientes bandeja movimientos archivo' },
  { titulo: 'Cuentas', detalle: 'Agregar, editar o ajustar un saldo', icono: CreditCard, tono: 'azul', ruta: 'cuentas', claves: 'banco billetera efectivo corregir dinero plata prestamos archivadas' },
  { titulo: 'Tarjetas de crédito', detalle: 'En Cuentas', icono: CreditCard, tono: 'violeta', ruta: 'tarjetas', claves: 'cupo deuda cuotas pagar' },
  { titulo: 'Exenta de 4x1000', detalle: 'Abre la cuenta en Cuentas y toca Editar', icono: CreditCard, tono: 'azul', ruta: 'cuentas', claves: 'gmf impuesto 4 por mil cuatro exencion marcar tope' },
  { titulo: 'Movimientos', detalle: 'Historial, con búsqueda y filtros', icono: List, tono: 'cielo', ruta: 'movimientos', claves: 'lista compras buscar eliminar' },
  { titulo: 'Nuevo movimiento', detalle: 'Anotar un gasto, ingreso o transferencia', icono: Plus, tono: 'ambar', ruta: 'nuevo', claves: 'registrar agregar devolucion prestamo' },
  { titulo: 'Hallazgos', detalle: 'En qué se te va la plata y cómo ahorrar', icono: Lightbulb, tono: 'ambar', ruta: 'hallazgos', claves: 'consejos sugerencias ahorro' },
  { titulo: 'Día en que empieza tu mes', detalle: 'En Presupuesto', icono: Gauge, tono: 'coral', ruta: 'presupuesto', claves: 'corte quincena fecha pago inicio' },
  { titulo: 'Crear los atajos', detalle: 'En Atajos y SMS', icono: MessageSquareText, tono: 'verde', ruta: 'atajos', claves: 'automatizacion agregar apple pay nequi bbva' },
  { titulo: 'Que los pagos se anoten solos', detalle: 'El atajo «MisGastos»', icono: Zap, tono: 'ambar', ruta: 'automatico', claves: 'automatizacion banco avisos nequi bbva sms cambiar atajo' },
  { titulo: 'Anotar sin abrir la app', detalle: 'El atajo «Nuevo movimiento»', icono: Zap, tono: 'ambar', ruta: 'rapido', claves: 'centro de control rapido efectivo gasto ingreso' },
  { titulo: 'Cómo importar movimientos', detalle: 'En Atajos y SMS: tocar el archivo o copiar y pegar', icono: MessageSquareText, tono: 'verde', ruta: 'atajos', claves: 'forma modo' },
  { titulo: 'Reglas por banco', detalle: 'En Atajos y SMS', icono: MessageSquareText, tono: 'verde', ruta: 'atajos', claves: 'frases palabras mensaje' },
  { titulo: 'Probar un SMS', detalle: 'En Atajos y SMS', icono: MessageSquareText, tono: 'verde', ruta: 'probar-sms', claves: 'mensaje texto leer' },
  { titulo: 'Vaciar el archivo de movimientos', detalle: 'En Atajos y SMS', icono: MessageSquareText, tono: 'verde', ruta: 'atajos', claves: 'borrar limpiar icloud txt' },
  { titulo: 'Restaurar una copia', detalle: 'En Copias de seguridad', icono: Database, tono: 'gris', ruta: 'copias', claves: 'recuperar cambiar de celular iphone nuevo contrasena' },
  { titulo: 'Exportar CSV', detalle: 'En Copias de seguridad', icono: Database, tono: 'gris', ruta: 'copias', claves: 'hoja de calculo numbers' },
  { titulo: 'Tus datos y privacidad', detalle: 'En Configuración', icono: ShieldCheck, tono: 'verde', ruta: 'configuracion', claves: 'seguridad almacenamiento proteger borrar' },
  { titulo: 'Buscar actualización', detalle: 'Revisa si hay una versión nueva', icono: RefreshCw, tono: 'cielo', accion: 'actualizar', claves: 'actualizar version' },
];

/** Primero las que empiezan por lo escrito, después las que lo tienen en el nombre y al final las demás. */
export function buscarOpciones(texto: string, opciones = OPCIONES): Opcion[] {
  const buscado = normalizar(texto).trim();
  if (!buscado) return [];
  const partes = buscado.split(/\s+/);
  const puesto = (o: Opcion) => {
    const titulo = normalizar(o.titulo);
    if (titulo.startsWith(buscado)) return 0;
    if (partes.every((p) => titulo.includes(p))) return 1;
    // Fuera del nombre solo vale el comienzo de una palabra: «mes» no debe traer «números».
    const palabras = normalizar(`${o.titulo} ${o.detalle} ${o.claves ?? ''}`).split(/[^a-z0-9ñ]+/);
    return partes.every((p) => palabras.some((x) => x.startsWith(p))) ? 2 : 3;
  };
  return opciones.map((o) => ({ o, p: puesto(o) })).filter((x) => x.p < 3).sort((a, b) => a.p - b.p).map((x) => x.o);
}
