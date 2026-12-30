import { useMemo, useState } from 'preact/hooks';
import { FileSpreadsheet } from 'lucide-preact';
import { excelGastos, gastosDelPeriodo } from '../datos/informe';
import { datosActuales, useDatos } from '../datos/tienda';
import { esFechaValida, hoy, mesDe, sumarMeses, type Rango } from '../dominio/fechas';
import { formatearPesos } from '../dominio/montos';
import { avisar } from '../ui/avisos';
import { CampoTexto, Encabezado, Selector } from '../ui/basicos';
import { Entregar } from '../ui/entregar';

const PERIODOS = { mes: 'Este mes', anterior: 'Mes anterior', tres: 'Últimos 3 meses', anio: 'Este año', todo: 'Todo', otro: 'Elegir fechas' };
type Periodo = keyof typeof PERIODOS;

export function Exportar() {
  const datos = useDatos();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [rango, setRango] = useState<Rango>(() => ({ desde: mesDe(hoy()).desde, hasta: hoy() }));
  const [ocupado, setOcupado] = useState(false);
  const [listo, setListo] = useState<File | null>(null);

  const elegir = (p: Periodo) => {
    setPeriodo(p);
    const hasta = hoy();
    const primero = datos.movimientos.reduce((f, m) => (m.tipo === 'gasto' && m.fecha < f ? m.fecha : f), hasta);
    if (p === 'mes') setRango({ desde: mesDe(hasta).desde, hasta });
    if (p === 'anterior') setRango(mesDe(sumarMeses(hasta, -1)));
    if (p === 'tres') setRango({ desde: mesDe(sumarMeses(hasta, -2)).desde, hasta });
    if (p === 'anio') setRango({ desde: `${hasta.slice(0, 4)}-01-01`, hasta });
    if (p === 'todo') setRango({ desde: primero, hasta });
  };
  const fecha = (parcial: Partial<Rango>) => { setPeriodo('otro'); setRango({ ...rango, ...parcial }); };

  const alReves = rango.desde > rango.hasta;
  const valido = esFechaValida(rango.desde) && esFechaValida(rango.hasta) && !alReves;
  const { filas, total, porClasificar } = useMemo(() => gastosDelPeriodo(datos, rango), [datos, rango]);

  const preparar = async () => {
    setOcupado(true);
    try {
      setListo(await excelGastos(datosActuales(), rango));
    } catch (e) {
      console.error(e);
      avisar('No se pudo crear el archivo.', { tono: 'error' });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <main class="pantalla">
      <Encabezado titulo="Exportar a Excel" atras="mas" />
      <div class="grupo">
        <Selector etiqueta="Período" valor={periodo} onCambio={elegir} opciones={(Object.keys(PERIODOS) as Periodo[]).map((valor) => ({ valor, texto: PERIODOS[valor] }))} />
        <CampoTexto etiqueta="Desde" type="date" value={rango.desde} onCambio={(desde) => fecha({ desde })} />
        <CampoTexto etiqueta="Hasta" type="date" value={rango.hasta} error={alReves ? 'Debe ser igual o posterior a la primera fecha.' : ''} onCambio={(hasta) => fecha({ hasta })} />
      </div>
      {valido && (
        <p class="conteo"><span>{filas.length === 0 ? 'No hay gastos en estas fechas.' : <>{filas.length === 1 ? '1 gasto' : `${filas.length} gastos`} · Total <strong class="cifra">{formatearPesos(total)}</strong></>}</span></p>
      )}
      {valido && porClasificar > 0 && (
        <p class="ayuda">{porClasificar === 1 ? 'Hay 1 movimiento por clasificar en estas fechas y no va en el archivo.' : `Hay ${porClasificar} movimientos por clasificar en estas fechas y no van en el archivo.`} <a href="#/pendientes">Clasificar</a></p>
      )}
      <button type="button" class="boton principal ancho" disabled={!valido || !filas.length || ocupado} onClick={preparar}>
        <FileSpreadsheet size={18} /> {ocupado ? 'Creando…' : 'Crear Excel'}
      </button>
      <p class="ayuda">Cada gasto lleva fecha, hora, valor, categoría, comercio, cuenta, medio de pago, 4x1000, comisión, devoluciones, etiquetas, cuotas y nota. Otra hoja suma por categoría, cuenta y mes.</p>
      {listo && <Entregar archivo={listo} titulo="Tu Excel está listo" onGuardado={() => avisar('Excel guardado.')} onCerrar={() => setListo(null)} />}
    </main>
  );
}
