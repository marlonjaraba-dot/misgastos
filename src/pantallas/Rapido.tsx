import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Check, Plus, Send } from 'lucide-preact';
import { atajosViejos } from '../dominio/guia';
import { faltanEnAtajos } from '../dominio/importacion';
import { ATAJO_MOVIMIENTO, ENLACES, MARCA, textoAtajo } from '../dominio/textosAtajos';
import type { Datos } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { abrirAtajo } from '../ui/abrirAtajo';
import { Encabezado } from '../ui/basicos';
import { ir } from '../ui/ruta';
import { BorrarAnterior } from './Automatico';
import { MandarListas } from './Listas';

/** Recuerda que ya se agregó, sin mover el paso en que va la puesta en marcha. «listas»: el que las recibe de la app. */
const marcarHecho = () => {
  const { ajustes } = datosActuales();
  const { paso, atajos } = ajustes.guia ?? { paso: 'lista' as const, atajos: [] };
  // El nuevo lee otro archivo: hay que mandarle las listas aunque el anterior las tuviera.
  const categoriasEnAtajos = atajos.includes('listas') ? ajustes.categoriasEnAtajos : null;
  return aplicar([{ almacen: 'ajustes', antes: ajustes, despues: { ...ajustes, categoriasEnAtajos, guia: { paso, atajos: [...new Set([...atajos, 'gasto', 'listas', MARCA.gasto])] } } }]);
};

const Titulo = ({ listo, children }: { listo?: boolean; children: ComponentChildren }) =>
  <h2 class="guia-titulo">{children}{listo && <span class="bien"><Check size={22} strokeWidth={3} aria-hidden="true" /> Listo</span>}</h2>;

/** Lo que falta para que el atajo funcione. */
export function estadoRapido(datos: Datos) {
  const hecho = !!datos.ajustes.guia?.atajos.includes(MARCA.gasto);
  return { hecho, alDia: hecho && datos.ajustes.categoriasEnAtajos !== null && !faltanEnAtajos(datos).length };
}

/** El atajo, las listas y dónde ponerlo. En la puesta en marcha, lo último sale cuando ya hay qué poner. */
export function PasosRapido({ guiado }: { guiado?: boolean }) {
  const datos = useDatos();
  const { alDia, hecho } = estadoRapido(datos);
  // Se queda a la vista aunque ya se haya agregado el nuevo: los números no deben correrse a mitad de camino.
  const [viejo] = useState(() => atajosViejos(datosActuales()).includes('gasto'));
  const n = viejo ? 1 : 0;
  const conEnlace = !!ENLACES.gasto;
  return (
    <>
      <p class="guia-ayuda">Un atajo te pregunta si fue <strong>gasto o ingreso</strong>, cuánto y en qué cuenta. Sirve también para el efectivo y para crear categorías.</p>

      {viejo && (
        <section>
          <Titulo>1. Borra el anterior</Titulo>
          <BorrarAnterior nombre={ATAJO_MOVIMIENTO} />
        </section>
      )}

      <section>
        <Titulo listo={hecho}>{n + 1}. Agrega el {viejo ? 'nuevo' : 'atajo'}</Titulo>
        <p class="guia-ayuda">{conEnlace
          ? <>Se abre Atajos. Toca <strong>Agregar atajo</strong>.</>
          : <>Se abre Atajos. Mantén el dedo en el cuadro de texto, toca <strong>Pegar</strong> y envíalo.</>}</p>
        <a class={`boton ancho ${hecho ? '' : 'principal'}`} {...abrirAtajo('gasto', textoAtajo('gasto'), marcarHecho)}>{hecho ? 'Volver a agregarlo' : <><Plus size={22} strokeWidth={2.75} /> Agregar</>}</a>
        {!conEnlace && <p class="ayuda">Necesita iOS 27 con Apple Intelligence.</p>}
      </section>

      <section>
        <Titulo listo={alDia}>{n + 2}. Mándale tus categorías</Titulo>
        <p class="guia-ayuda">Se abre Atajos y las guarda. Si pide permiso, toca <strong>Permitir siempre</strong>. Después vuelve a MisGastos.</p>
        {hecho
          ? <MandarListas clase={`boton ancho ${alDia ? '' : 'principal'}`}><Send size={20} /> {alDia ? 'Mandar otra vez' : 'Mandar'}</MandarListas>
          : <button type="button" class="boton ancho" disabled><Send size={20} /> Mandar</button>}
        {hecho && <p class="ayuda">Si dice que no lo encuentra, revisa que en Atajos se llame {ATAJO_MOVIMIENTO}.</p>}
      </section>

      {(!guiado || hecho) && (
        <section>
          <Titulo>{n + 3}. Ponlo en el Centro de control</Titulo>
          {viejo && <p class="guia-ayuda">Si el botón que tenías ahí ya no funciona, quítalo y ponlo otra vez:</p>}
          <ol class="pasos">
            <li>Desliza hacia abajo desde la esquina superior derecha.</li>
            <li><span>Toca <strong>+</strong> y después <strong>Agregar un control</strong>.</span></li>
            <li><span>Toca <strong>Atajo</strong>, después <strong>Elegir</strong>, y busca <strong>{ATAJO_MOVIMIENTO}</strong>.</span></li>
          </ol>
        </section>
      )}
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
      <p class="guia-ayuda">Lo que anotes ahí llega a la app cuando tocas <strong>Importar movimientos</strong> en Inicio. Las categorías que crees también, y quedan en la lista del atajo para la próxima vez.</p>
      <div class="guia-pie"><button type="button" class={`boton ancho ${alDia && hecho ? 'principal' : ''}`} onClick={() => ir('')}>Ir a Inicio</button></div>
    </main>
  );
}
