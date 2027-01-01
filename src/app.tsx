import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { List, Menu, Plus } from 'lucide-preact';
import { Avisos, avisar, cerrarAviso } from './ui/avisos';
import { CasaLlena, TarjetaLlena } from './ui/iconos';
import { useRuta, type Ruta } from './ui/ruta';
import { instalarSiNoInterrumpe, recienActualizada, registrarServicio } from './pwa/actualizacion';
import { Inicio } from './pantallas/Inicio';
import { Movimientos } from './pantallas/Movimientos';
import { Clasificar, Formulario } from './pantallas/Formulario';
import { Pendientes } from './pantallas/Pendientes';
import { Atajos, ProbarSms } from './pantallas/Atajos';
import { Automatico } from './pantallas/Automatico';
import { Cuentas, DetalleCuenta } from './pantallas/Cuentas';
import { Categorias } from './pantallas/Categorias';
import { Copias } from './pantallas/Copias';
import { Exportar } from './pantallas/Exportar';
import { Empezar, Instalar } from './pantallas/Empezar';
import { Configuracion, Mas } from './pantallas/Mas';
import { Presupuestos } from './pantallas/Presupuestos';
import { Rapido } from './pantallas/Rapido';
import { Reportar } from './pantallas/Reportar';
import { Recurrentes } from './pantallas/Recurrentes';
import { Estadisticas } from './pantallas/Estadisticas';
import { Etiquetas } from './pantallas/Etiquetas';
import { ClasificarExtractos, Extractos } from './pantallas/Extractos';
import { Hallazgos } from './pantallas/Hallazgos';
import { ponerAlDia, useDato } from './datos/tienda';
import { esNueva, guiaAbierta } from './dominio/guia';
import { esIphone, instalada } from './pwa/instalacion';

function Pantalla({ partes: [seccion, id], consulta, guiando, sinInstalar }: Ruta & { guiando: boolean; sinInstalar: boolean }) {
  if (sinInstalar) return <Instalar inicial />;
  if (guiando) return <Empezar />;
  switch (seccion) {
    case 'movimientos': return <Movimientos key={consulta.toString()} consulta={consulta} />;
    case 'cuentas': return <Cuentas key={id ?? ''} apartado="cuentas" crear={id === 'nueva'} />;
    case 'tarjetas': return <Cuentas key="tarjetas" apartado="tarjetas" />;
    case 'cuenta': return <DetalleCuenta key={id} id={id ?? ''} />;
    case 'presupuesto': return <Presupuestos />;
    case 'recurrentes': return <Recurrentes key={consulta.get('desde')} desde={consulta.get('desde')} />;
    case 'estadisticas': return <Estadisticas />;
    case 'hallazgos': return <Hallazgos />;
    case 'categorias': return <Categorias />;
    case 'etiquetas': return <Etiquetas />;
    case 'extractos': return id === 'clasificar' ? <ClasificarExtractos /> : <Extractos />;
    case 'copias': return <Copias />;
    case 'exportar': return <Exportar />;
    case 'pendientes': return <Pendientes />;
    case 'pendiente': return <Clasificar key={id} id={id ?? ''} />;
    case 'atajos': return <Atajos />;
    case 'rapido': return <Rapido />;
    case 'automatico': return <Automatico />;
    case 'reportar': return <Reportar idea={consulta.get('idea')} />;
    case 'probar-sms': return <ProbarSms />;
    case 'mas': return <Mas />;
    case 'configuracion': return <Configuracion />;
    case 'instalar': return <Instalar />;
    case 'empezar': return <Empezar />;
    case 'nuevo': return <Formulario key="nuevo" consulta={consulta} />;
    case 'movimiento': return <Formulario key={id} id={id} consulta={consulta} />;
    default: return <Inicio />;
  }
}

const PESTANAS: Array<{ ruta: string; texto: string; icono: ComponentType<{ size?: number }>; secciones: Array<string | undefined> }> = [
  { ruta: '', texto: 'Inicio', icono: CasaLlena, secciones: [undefined, 'instalar', 'pendientes', 'presupuesto', 'estadisticas', 'hallazgos'] },
  { ruta: 'movimientos', texto: 'Movimientos', icono: List, secciones: ['movimientos'] },
  { ruta: 'cuentas', texto: 'Cuentas', icono: TarjetaLlena, secciones: ['cuentas', 'cuenta', 'tarjetas'] },
  { ruta: 'mas', texto: 'Más', icono: Menu, secciones: ['mas', 'configuracion', 'recurrentes', 'etiquetas', 'categorias', 'extractos', 'exportar', 'copias', 'atajos', 'rapido', 'automatico', 'reportar', 'probar-sms'] },
];

/** Aquí no se escribe nada que se pierda al recargar. En las demás, la versión nueva espera. */
const TRANQUILAS = new Set(['', 'movimientos', 'cuentas', 'tarjetas', 'cuenta', 'pendientes', 'presupuesto', 'recurrentes', 'estadisticas', 'hallazgos', 'categorias', 'etiquetas', 'mas', 'configuracion', 'atajos']);
const hayAlgoAMedias = (): boolean =>
  !TRANQUILAS.has(location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]!) || !!document.activeElement?.matches('input, textarea, select')
  || !!document.querySelector('dialog[open], .guia, .aviso button');

export function App() {
  const ruta = useRuta();
  useEffect(() => {
    void registrarServicio(hayAlgoAMedias).catch(console.error);
    if (recienActualizada()) avisar('MisGastos se actualizó.');
  }, []);
  // Al volver a la app después de medianoche, "hoy" debe recalcularse y puede tocar un recurrente.
  const [, pintar] = useState(0);
  useEffect(() => {
    const f = () => {
      if (document.visibilityState !== 'visible') return;
      pintar((n) => n + 1);
      void ponerAlDia();
    };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  const seccion = ruta.partes[0];
  // Solo estos dos datos: redibujar todo con cada cambio cerraría el formulario antes de volver.
  const nueva = useDato(esNueva);
  const abierta = useDato(guiaAbierta);
  // Quien estrena la app ve una sola cosa a la vez. Lo primero es instalarla: Safari guarda sus datos aparte.
  const enInicio = seccion === undefined;
  // Quien la deja abierta todo el día también recibe la versión nueva.
  useEffect(() => { if (enInicio) instalarSiNoInterrumpe(); }, [enInicio]);
  const sinInstalar = enInicio && nueva && esIphone() && !instalada();
  const guiando = seccion === 'empezar' || (enInicio && !sinInstalar && abierta && (esIphone() || instalada()));
  const enFormulario = seccion === 'nuevo' || seccion === 'movimiento' || seccion === 'pendiente';
  // El aviso anterior taparía el teclado al registrar varios movimientos seguidos.
  useEffect(() => { if (enFormulario) cerrarAviso(); }, [enFormulario]);
  const enlace = ({ ruta: r, texto, icono: Dibujo, secciones }: (typeof PESTANAS)[number]) => (
    <a key={r} href={`#/${r}`} aria-current={secciones.includes(seccion) ? 'page' : undefined}><Dibujo size={24} /><span>{texto}</span></a>
  );
  return (
    <>
      <Pantalla {...ruta} guiando={guiando} sinInstalar={sinInstalar} />
      {!enFormulario && !guiando && !sinInstalar && (
        <nav class="barra" aria-label="Principal">
          {PESTANAS.slice(0, 2).map(enlace)}
          <a class="registrar" href="#/nuevo" aria-label="Registrar movimiento"><Plus size={30} strokeWidth={2.5} aria-hidden="true" /></a>
          {PESTANAS.slice(2).map(enlace)}
        </nav>
      )}
      <Avisos arriba={enFormulario || guiando} />
    </>
  );
}
