import { useMemo, useState } from 'preact/hooks';
import { FileSpreadsheet } from 'lucide-preact';
import { excelExtracto, extractoDelPeriodo } from '../datos/informe';
import { datosActuales, useDatos } from '../datos/tienda';
import { esFechaValida, hoy, mesDe, sumarMeses, type Rango } from '../dominio/fechas';
import { formatearPesos } from '../dominio/montos';
import { porOrden } from '../dominio/operaciones';
import { avisar } from '../ui/avisos';
import { CampoTexto, Encabezado, Selector } from '../ui/basicos';
import { Entregar } from '../ui/entregar';

const PERIODOS = { mes: 'Este mes', anterior: 'Mes anterior', tres: 'Últimos 3 meses', anio: 'Este año', todo: 'Todo', otro: 'Elegir fechas' };
type Periodo = keyof typeof PERIODOS;

export function Exportar() {
  const datos = useDatos();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [rango, setRango] = useState<Rango>(() => ({ desde: mesDe(hoy()).desde, hasta: hoy() }));
  const [cuentaId, setCuentaId] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [listo, setListo] = useState<File | null>(null);

  const elegir = (p: Periodo) => {
    setPeriodo(p);
    const hasta = hoy();
    const primero = datos.movimientos.reduce((f, m) => (m.fecha < f ? m.fecha : f), hasta);
    if (p === 'mes') setRango({ desde: mesDe(hasta).desde, hasta });
    if (p === 'anterior') setRango(mesDe(sumarMeses(hasta, -1)));
    if (p === 'tres') setRango({ desde: mesDe(sumarMeses(hasta, -2)).desde, hasta });
    if (p === 'anio') setRango({ desde: `${hasta.slice(0, 4)}-01-01`, hasta });
    if (p === 'todo') setRango({ desde: primero, hasta });
  };
  const fecha = (parcial: Partial<Rango>) => { setPeriodo('otro'); setRango({ ...rango, ...parcial }); };

  const alReves = rango.desde > rango.hasta;
  const valido = esFechaValida(rango.desde) && esFechaValida(rango.hasta) && !alReves;
  const { cantidad, totalIngresos, totalGastos, porClasificar } = useMemo(() => extractoDelPeriodo(datos, rango, cuentaId || null), [datos, rango, cuentaId]);

  const preparar = async () => {
    setOcupado(true);
    try {
      setListo(await excelExtracto(datosActuales(), rango, cuentaId || null));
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
        <Selector etiqueta="Cuenta" valor={cuentaId} onCambio={setCuentaId}
          opciones={[{ valor: '', texto: 'Todas' }, ...[...datos.cuentas].sort(porOrden).map((c) => ({ valor: c.id, texto: c.nombre }))]} />
      </div>
      {valido && (
        <p class="conteo varios">{cantidad === 0 ? <span>No hay movimientos en estas fechas.</span> : (
          <>
            <span>{cantidad === 1 ? '1 movimiento' : `${cantidad} movimientos`}</span>
            <span>Ingresos <strong class="cifra">{formatearPesos(totalIngresos)}</strong></span>
            <span>Gastos <strong class="cifra">{formatearPesos(totalGastos)}</strong></span>
          </>
        )}</p>
      )}
      {valido && porClasificar > 0 && (
        <p class="ayuda">{porClasificar === 1 ? 'Hay 1 movimiento por clasificar en estas fechas y no va en el archivo.' : `Hay ${porClasificar} movimientos por clasificar en estas fechas y no van en el archivo.`} <a href="#/pendientes">Clasificar</a></p>
      )}
      <button type="button" class="boton principal ancho" disabled={!valido || !cantidad || ocupado} onClick={preparar}>
        <FileSpreadsheet size={18} /> {ocupado ? 'Creando…' : 'Crear Excel'}
      </button>
      <p class="ayuda">Es como el extracto de un banco: saldo anterior, entradas, salidas y saldo después de cada movimiento, con su hora, categoría, cuenta y nota. Otra hoja resume ingresos, gastos y saldos.</p>
      {listo && <Entregar archivo={listo} titulo="Tu Excel está listo" onGuardado={() => avisar('Excel guardado.')} onCerrar={() => setListo(null)}>
        <p>Toca el botón y elige «Guardar en Archivos».</p>
        <p>No lleva contraseña: compártelo solo con quien deba ver tus movimientos.</p>
      </Entregar>}
    </main>
  );
}
