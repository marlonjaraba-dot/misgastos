import { useEffect, useState } from 'preact/hooks';
import { ChevronRight, Search, ShieldCheck } from 'lucide-preact';
import { pendientes } from '../dominio/bandeja';
import { esSinClasificar } from '../dominio/conciliar';
import { faltanEnAtajos } from '../dominio/importacion';
import type { Datos } from '../dominio/tipos';
import { useDatos } from '../datos/tienda';
import { diasSinCopia } from '../datos/respaldo';
import { compartirApp, instalada } from '../pwa/instalacion';
import { buscarActualizacion } from '../pwa/actualizacion';
import { avisar } from '../ui/avisos';
import { Encabezado, Vacio } from '../ui/basicos';
import { Burbuja } from '../ui/iconos';
import { buscarOpciones, OPCIONES, type Opcion } from './opciones';

const ACCIONES = {
  async compartir() {
    const r = await compartirApp();
    if (r === 'copiado' || r === 'fallo') avisar(r === 'copiado' ? 'Enlace copiado. Pégalo en un mensaje.' : 'No se pudo compartir.');
  },
  async actualizar() {
    const r = await buscarActualizacion();
    avisar(r === 'al-dia' ? 'Ya tienes la última versión.' : r === 'hay' ? 'Hay una versión nueva. Se está instalando.' : 'No se pudo revisar. Conéctate a internet e intenta de nuevo.');
  },
};

/** Lo que cambia según tus datos. `marca` pide atención. */
function estadoDe({ titulo }: Opcion, datos: Datos): { texto: string; marca?: boolean } | null {
  const plural = (n: number, uno: string, varios: string) => (n ? { texto: n === 1 ? `1 ${uno}` : `${n} ${varios}` } : null);
  switch (titulo) {
    case 'Por clasificar': return plural(pendientes(datos).length, 'pendiente', 'pendientes');
    case 'Extractos': return plural(datos.movimientos.filter((m) => esSinClasificar(m.categoriaId)).length, 'sin clasificar', 'sin clasificar');
    case 'Configuración': case 'Atajos y SMS': return faltanEnAtajos(datos).length ? { texto: 'Hay categorías o cuentas por mandar', marca: true } : null;
    case 'Copias de seguridad': {
      const dias = diasSinCopia(datos.ajustes);
      return { texto: !datos.ajustes.ultimaCopia ? 'Ninguna todavía' : dias === 0 ? 'Última copia hoy' : `Última copia hace ${dias} ${dias === 1 ? 'día' : 'días'}` };
    }
    default: return null;
  }
}

function Fila({ opcion, datos }: { opcion: Opcion; datos: Datos }) {
  const { icono: Dibujo, tono, titulo, detalle, ruta, accion } = opcion;
  const estado = estadoDe(opcion, datos);
  const dentro = (
    <>
      <Burbuja tono={tono}><Dibujo size={19} /></Burbuja>
      <span class="fila-texto"><strong>{titulo}</strong><small class={estado?.marca ? 'marca' : ''}>{estado?.texto ?? detalle}</small></span>
      <ChevronRight size={20} aria-hidden="true" />
    </>
  );
  return accion ? <button type="button" class="fila menu" onClick={ACCIONES[accion]}>{dentro}</button> : <a class="fila menu" href={`#/${ruta}`}>{dentro}</a>;
}

const disponibles = () => OPCIONES.filter((o) => o.ruta !== 'instalar' || !instalada());
const Grupo = ({ de, etiqueta, datos }: { de: Opcion['grupo']; etiqueta: string; datos: Datos }) => (
  <nav class="grupo" aria-label={etiqueta}>{disponibles().filter((o) => o.grupo === de).map((o) => <Fila key={o.titulo} opcion={o} datos={datos} />)}</nav>
);

export function Mas() {
  const datos = useDatos();
  const [texto, setTexto] = useState('');
  const buscado = texto.trim();
  const halladas = buscarOpciones(buscado, disponibles());
  return (
    <main class="pantalla">
      <Encabezado titulo="Más" />
      <div class="busqueda">
        <label>
          <Search size={20} aria-hidden="true" />
          <input type="search" placeholder="Buscar una opción" aria-label="Buscar una opción" enterkeyhint="search" autocomplete="off" autocorrect="off"
            value={texto} onInput={(e) => setTexto(e.currentTarget.value)} />
        </label>
      </div>
      {buscado ? (
        <>
          {halladas.length > 0
            ? <nav class="grupo" aria-label="Resultados">{halladas.map((o) => <Fila key={o.titulo} opcion={o} datos={datos} />)}</nav>
            : <Vacio><p role="status">No hay ninguna opción con «{buscado}».</p></Vacio>}
          <div class="acciones">
            <a class="boton" href={`#/movimientos?${new URLSearchParams({ texto: buscado })}`}>Buscarlo en mis movimientos</a>
            {halladas.length === 0 && <a class="boton" href={`#/reportar?${new URLSearchParams({ idea: buscado })}`}>Pedir esta opción</a>}
          </div>
        </>
      ) : (
        <>
          <Grupo de="uso" etiqueta="Opciones" datos={datos} />
          <Grupo de="ayuda" etiqueta="Configuración y ayuda" datos={datos} />
          <p class="version">MisGastos {__VERSION__} <button type="button" class="enlace" onClick={ACCIONES.actualizar}>Buscar actualización</button></p>
          <p class="firma">Powered by Marlon Jaraba</p>
        </>
      )}
    </main>
  );
}

/** Lo que se ajusta una vez y casi no se vuelve a tocar. */
export function Configuracion() {
  const datos = useDatos();
  const [persistente, setPersistente] = useState<boolean | null>(null);
  useEffect(() => { void navigator.storage?.persisted?.().then(setPersistente); }, []);
  const proteger = async () => {
    const ok = await navigator.storage.persist();
    setPersistente(ok);
    avisar(ok ? 'Almacenamiento protegido.' : 'El iPhone no lo concedió por ahora. Haz copias con frecuencia.');
  };
  return (
    <main class="pantalla">
      <Encabezado titulo="Configuración" atras="mas" />
      <Grupo de="configuracion" etiqueta="Configuración" datos={datos} />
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
    </main>
  );
}
