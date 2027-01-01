import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Check, Plus, Tags } from 'lucide-preact';
import { ATAJO_MOVIMIENTO, ENLACES, textoAtajo } from '../dominio/textosAtajos';
import type { Datos } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { abrirAtajo } from '../ui/abrirAtajo';
import { Encabezado } from '../ui/basicos';
import { ir } from '../ui/ruta';
import { categoriasDesactualizadas, GuardarCategorias } from './Atajos';

/** Recuerda que ya se agregó, sin mover el paso en que va la puesta en marcha. */
const marcarHecho = () => {
  const { ajustes } = datosActuales();
  const { paso, atajos } = ajustes.guia ?? { paso: 'lista' as const, atajos: [] };
  return aplicar([{ almacen: 'ajustes', antes: ajustes, despues: { ...ajustes, guia: { paso, atajos: [...new Set([...atajos, 'gasto'])] } } }]);
};

const Titulo = ({ listo, children }: { listo?: boolean; children: ComponentChildren }) =>
  <h2 class="guia-titulo">{children}{listo && <span class="bien"><Check size={22} strokeWidth={3} aria-hidden="true" /> Listo</span>}</h2>;

/** Lo que falta para que el atajo funcione. */
function estadoRapido(datos: Datos) {
  const conListas = datos.ajustes.categoriasEnAtajos !== null;
  return { conListas, alDia: conListas && !categoriasDesactualizadas(datos), hecho: !!datos.ajustes.guia?.atajos.includes('gasto') };
}

/** Las listas, el atajo y dónde ponerlo. En la puesta en marcha, lo último sale cuando ya hay qué poner. */
export function PasosRapido({ guiado }: { guiado?: boolean }) {
  const datos = useDatos();
  const [guardando, setGuardando] = useState(false);
  const { conListas, alDia, hecho } = estadoRapido(datos);
  const teniaOtro = !hecho && datos.detectados.some((d) => d.origen === 'manual');
  const conEnlace = !!ENLACES.gasto;
  return (
    <>
      <p class="guia-ayuda">Un atajo te pregunta si fue <strong>gasto o ingreso</strong>, cuánto y en qué cuenta. Sirve también para el efectivo y para crear categorías.</p>

      <section>
        <Titulo listo={alDia}>1. Guarda tus listas</Titulo>
        <p class="guia-ayuda">{conListas && !alDia ? 'Tus categorías o cuentas cambiaron. Guárdalas otra vez.' : 'Así pregunta con tus categorías y cuentas.'}</p>
        <button type="button" class={`boton ancho ${alDia ? '' : 'principal'}`} onClick={() => setGuardando(true)}><Tags size={20} /> {alDia ? 'Guardar otra vez' : 'Guardar listas'}</button>
      </section>

      <section>
        <Titulo listo={hecho}>2. Agrega el atajo</Titulo>
        <p class="guia-ayuda">{conEnlace
          ? <>Se abre Atajos. Toca <strong>Agregar atajo</strong>.</>
          : <>Se abre Atajos. Mantén el dedo en el cuadro de texto, toca <strong>Pegar</strong> y envíalo.</>}</p>
        {alDia
          ? <a class={`boton ancho ${hecho ? '' : 'principal'}`} {...abrirAtajo('gasto', textoAtajo('gasto'), marcarHecho)}>{hecho ? 'Volver a agregarlo' : <><Plus size={22} strokeWidth={2.75} /> Agregar</>}</a>
          : <button type="button" class="boton ancho" disabled><Plus size={22} strokeWidth={2.75} /> Agregar</button>}
        {teniaOtro && <p class="ayuda">Cuando veas que funciona, borra el que tenías, «Nuevo gasto».</p>}
        {!conEnlace && <p class="ayuda">Necesita iOS 27 con Apple Intelligence.</p>}
      </section>

      {(!guiado || hecho) && (
        <section>
          <Titulo>3. Ponlo en el Centro de control</Titulo>
          <ol class="pasos">
            <li>Desliza hacia abajo desde la esquina superior derecha.</li>
            <li><span>Toca <strong>+</strong> y después <strong>Agregar un control</strong>.</span></li>
            <li><span>Toca <strong>Atajo</strong>, después <strong>Elegir</strong>, y busca <strong>{ATAJO_MOVIMIENTO}</strong>.</span></li>
          </ol>
        </section>
      )}
      {guardando && <GuardarCategorias onCerrar={() => setGuardando(false)} />}
    </>
  );
}

/** La misma configuración, para hacerla o repetirla cuando se quiera. */
export function Rapido() {
  const { alDia, hecho } = estadoRapido(useDatos());
  return (
    <main class="pantalla guia con-barra">
      <Encabezado titulo="Anotar sin abrir la app" atras="atajos" />
      <PasosRapido />
      <p class="guia-ayuda">Lo que anotes ahí llega a la app cuando tocas <strong>Importar movimientos</strong> en Inicio. Las categorías que crees también: después guarda otra vez tus listas.</p>
      <div class="guia-pie"><button type="button" class={`boton ancho ${alDia && hecho ? 'principal' : ''}`} onClick={() => ir('')}>Ir a Inicio</button></div>
    </main>
  );
}
