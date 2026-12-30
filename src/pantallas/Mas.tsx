import { useEffect, useState } from 'preact/hooks';
import { CalendarClock, ChartColumn, ChevronRight, Database, Gauge, Inbox, MessageSquareText, Share, ShieldCheck, Smartphone, SquarePlus, Tag, Tags } from 'lucide-preact';
import { pendientes } from '../dominio/bandeja';
import { useDatos } from '../datos/tienda';
import { diasSinCopia } from '../datos/respaldo';
import { instalada } from '../pwa/instalacion';
import { buscarActualizacion } from '../pwa/actualizacion';
import { avisar } from '../ui/avisos';
import { Encabezado } from '../ui/basicos';
import { categoriasDesactualizadas } from './Atajos';

export function Mas() {
  const datos = useDatos();
  const [persistente, setPersistente] = useState<boolean | null>(null);
  useEffect(() => { void navigator.storage?.persisted?.().then(setPersistente); }, []);
  const proteger = async () => {
    const ok = await navigator.storage.persist();
    setPersistente(ok);
    avisar(ok ? 'Almacenamiento protegido.' : 'El iPhone no lo concedió por ahora. Haz copias con frecuencia.');
  };
  const dias = diasSinCopia(datos.ajustes);
  const porClasificar = pendientes(datos).length;
  const desactualizadas = categoriasDesactualizadas(datos);
  const buscar = async () => {
    const r = await buscarActualizacion();
    avisar(r === 'al-dia' ? 'Ya tienes la última versión.' : r === 'hay' ? 'Hay una versión nueva.' : 'No se pudo revisar. Conéctate a internet e intenta de nuevo.');
  };
  return (
    <main class="pantalla">
      <Encabezado titulo="Más" />
      <nav class="grupo" aria-label="Opciones">
        <a class="fila menu" href="#/presupuesto"><Gauge size={22} aria-hidden="true" /><span class="fila-texto"><strong>Presupuesto</strong><small>General y por categoría</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/recurrentes"><CalendarClock size={22} aria-hidden="true" /><span class="fila-texto"><strong>Recurrentes</strong><small>Gastos fijos, suscripciones y salario</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/estadisticas"><ChartColumn size={22} aria-hidden="true" /><span class="fila-texto"><strong>Estadísticas</strong><small>Por categoría, comercio y mes</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/etiquetas"><Tag size={22} aria-hidden="true" /><span class="fila-texto"><strong>Etiquetas</strong><small>Todo lo de Amazon, un viaje o un proyecto</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/pendientes"><Inbox size={22} aria-hidden="true" /><span class="fila-texto"><strong>Por clasificar</strong><small>{porClasificar === 0 ? 'Importar pagos y SMS' : porClasificar === 1 ? '1 pendiente' : `${porClasificar} pendientes`}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/atajos"><MessageSquareText size={22} aria-hidden="true" /><span class="fila-texto"><strong>Atajos y SMS</strong><small class={desactualizadas ? 'marca' : ''}>{desactualizadas ? 'Actualiza la lista de categorías' : 'Automatizaciones y reglas por banco'}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/categorias"><Tags size={22} aria-hidden="true" /><span class="fila-texto"><strong>Categorías</strong></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/copias">
          <Database size={22} aria-hidden="true" />
          <span class="fila-texto"><strong>Copias de seguridad</strong><small>{!datos.ajustes.ultimaCopia ? 'Ninguna todavía' : dias === 0 ? 'Última copia hoy' : `Última copia hace ${dias} ${dias === 1 ? 'día' : 'días'}`}</small></span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
        {!instalada() && <a class="fila menu" href="#/instalar"><Smartphone size={22} aria-hidden="true" /><span class="fila-texto"><strong>Instalar en el iPhone</strong></span><ChevronRight size={20} aria-hidden="true" /></a>}
      </nav>

      <section>
        <div class="seccion"><h2>Tus datos</h2></div>
        <div class="grupo texto-grupo">
          <ShieldCheck size={22} aria-hidden="true" />
          <p>Todo se guarda solo en este iPhone. MisGastos no tiene servidor, cuentas de usuario, anuncios ni analítica.</p>
          <p><strong>Si borras el ícono de la app, se borran sus datos.</strong> Haz una copia antes.</p>
          {persistente === true && <p class="bien">Almacenamiento protegido: el iPhone no lo borrará para liberar espacio.</p>}
          {persistente === false && <button type="button" class="boton" onClick={proteger}>Proteger almacenamiento</button>}
        </div>
      </section>
      <p class="version">MisGastos {__VERSION__} <button type="button" class="enlace" onClick={buscar}>Buscar actualización</button></p>
      <Firma />
    </main>
  );
}

const AUTOR = 'Marlon Jaraba';
/** Barras de adorno, como las del pie de un tiquete. Salen de las letras del nombre. */
const BARRAS = [...AUTOR].flatMap((letra) => [1, 2, 4, 8].map((bit) => (letra.charCodeAt(0) & bit ? 3 : 1)));

function Firma() {
  let x = 0;
  const ancho = BARRAS.reduce((s, b) => s + b + 2, -2);
  return (
    <footer class="tiquete firma">
      <svg viewBox={`0 0 ${ancho} 30`} preserveAspectRatio="none" aria-hidden="true">
        {BARRAS.map((b, i) => { const en = x; x += b + 2; return <rect key={i} x={en} width={b} height="30" />; })}
      </svg>
      <p><small>Powered by</small> <strong>{AUTOR}</strong></p>
    </footer>
  );
}

export function Instalar() {
  return (
    <main class="pantalla">
      <Encabezado titulo="Instalar en el iPhone" atras="" />
      <ol class="pasos">
        <li>Abre esta página en <strong>Safari</strong>.</li>
        <li><span>Toca <strong>Compartir</strong> <Share size={18} aria-label="cuadro con flecha hacia arriba" />. Si no lo ves, toca primero el botón <strong>•••</strong>.</span></li>
        <li><span>Baja y elige <strong>Agregar a inicio</strong> <SquarePlus size={18} aria-hidden="true" />.</span></li>
        <li>Si aparece <strong>Abrir como app web</strong>, déjalo activado y toca <strong>Agregar</strong>.</li>
        <li>Abre MisGastos desde el ícono nuevo y registra siempre desde ahí.</li>
      </ol>
      <p class="ayuda">Safari y la app instalada guardan sus datos por separado. Si ya registraste algo aquí, haz una <a href="#/copias">copia</a> y restáurala en la app instalada.</p>
    </main>
  );
}
