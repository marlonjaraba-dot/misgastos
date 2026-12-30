import { useEffect, useState } from 'preact/hooks';
import { CalendarClock, ChartColumn, ChevronRight, Database, FileSpreadsheet, FileText, Gauge, Inbox, MessageSquareText, Send, ShieldCheck, Smartphone, Tag, Tags, WandSparkles } from 'lucide-preact';
import { pendientes } from '../dominio/bandeja';
import { esSinClasificar } from '../dominio/conciliar';
import { useDatos } from '../datos/tienda';
import { diasSinCopia } from '../datos/respaldo';
import { compartirApp, instalada } from '../pwa/instalacion';
import { buscarActualizacion } from '../pwa/actualizacion';
import { avisar } from '../ui/avisos';
import { Encabezado } from '../ui/basicos';
import { Burbuja } from '../ui/iconos';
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
  const sinClasificar = datos.movimientos.filter((m) => esSinClasificar(m.categoriaId)).length;
  const desactualizadas = categoriasDesactualizadas(datos);
  const compartir = async () => {
    const r = await compartirApp();
    if (r !== 'compartido') avisar(r === 'copiado' ? 'Enlace copiado. Pégalo en un mensaje.' : 'No se pudo compartir.');
  };
  const buscar = async () => {
    const r = await buscarActualizacion();
    avisar(r === 'al-dia' ? 'Ya tienes la última versión.' : r === 'hay' ? 'Hay una versión nueva.' : 'No se pudo revisar. Conéctate a internet e intenta de nuevo.');
  };
  return (
    <main class="pantalla">
      <Encabezado titulo="Más" />
      <nav class="grupo" aria-label="Opciones">
        <a class="fila menu" href="#/presupuesto"><Burbuja tono="coral"><Gauge size={19} /></Burbuja><span class="fila-texto"><strong>Presupuesto</strong><small>General y por categoría</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/recurrentes"><Burbuja tono="violeta"><CalendarClock size={19} /></Burbuja><span class="fila-texto"><strong>Recurrentes</strong><small>Gastos fijos, suscripciones y salario</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/estadisticas"><Burbuja tono="cielo"><ChartColumn size={19} /></Burbuja><span class="fila-texto"><strong>Estadísticas</strong><small>Por categoría, comercio y mes</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/etiquetas"><Burbuja tono="rosa"><Tag size={19} /></Burbuja><span class="fila-texto"><strong>Etiquetas</strong><small>Por tienda, viaje o proyecto</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/pendientes"><Burbuja tono="azul"><Inbox size={19} /></Burbuja><span class="fila-texto"><strong>Por clasificar</strong><small>{porClasificar === 0 ? 'Importar pagos y SMS' : porClasificar === 1 ? '1 pendiente' : `${porClasificar} pendientes`}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/atajos"><Burbuja tono="verde"><MessageSquareText size={19} /></Burbuja><span class="fila-texto"><strong>Atajos y SMS</strong><small class={desactualizadas ? 'marca' : ''}>{desactualizadas ? 'Actualiza la lista de categorías' : 'Automatizaciones y reglas por banco'}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/extractos"><Burbuja tono="coral"><FileText size={19} /></Burbuja><span class="fila-texto"><strong>Extractos</strong><small>{sinClasificar ? `${sinClasificar} sin clasificar` : 'Sube los PDF de meses anteriores'}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/categorias"><Burbuja tono="ambar"><Tags size={19} /></Burbuja><span class="fila-texto"><strong>Categorías</strong></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/exportar"><Burbuja tono="verde"><FileSpreadsheet size={19} /></Burbuja><span class="fila-texto"><strong>Exportar a Excel</strong><small>Un extracto con ingresos, gastos y saldos</small></span><ChevronRight size={20} aria-hidden="true" /></a>
        <a class="fila menu" href="#/copias">
          <Burbuja tono="gris"><Database size={19} /></Burbuja>
          <span class="fila-texto"><strong>Copias de seguridad</strong><small>{!datos.ajustes.ultimaCopia ? 'Ninguna todavía' : dias === 0 ? 'Última copia hoy' : `Última copia hace ${dias} ${dias === 1 ? 'día' : 'días'}`}</small></span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
        {!instalada() && <a class="fila menu" href="#/instalar"><Burbuja tono="azul"><Smartphone size={19} /></Burbuja><span class="fila-texto"><strong>Instalar en el iPhone</strong></span><ChevronRight size={20} aria-hidden="true" /></a>}
      </nav>

      <section>
        <div class="seccion"><h2>Ayuda</h2></div>
        <div class="grupo">
          <a class="fila menu" href="#/empezar"><Burbuja tono="violeta"><WandSparkles size={19} /></Burbuja><span class="fila-texto"><strong>Configurar paso a paso</strong><small>Cuentas y atajos</small></span><ChevronRight size={20} aria-hidden="true" /></a>
          <button type="button" class="fila menu" onClick={compartir}><Burbuja tono="azul"><Send size={19} /></Burbuja><span class="fila-texto"><strong>Compartir MisGastos</strong><small>Manda el enlace, sin tus datos</small></span><ChevronRight size={20} aria-hidden="true" /></button>
        </div>
      </section>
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
      <p class="firma">Powered by Marlon Jaraba</p>
    </main>
  );
}
