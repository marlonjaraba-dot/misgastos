import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { CircleMinus, Plus } from 'lucide-preact';
import { atajosViejos, avisosNecesarios } from '../dominio/guia';
import { ABRIR_ATAJOS, ATAJO_TODO, ENLACES, MARCA, textoTodo } from '../dominio/textosAtajos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { abrirAtajo } from '../ui/abrirAtajo';
import { Encabezado } from '../ui/basicos';
import { ir } from '../ui/ruta';

/** Recuerda que ya se agregó, sin mover el paso en que va la puesta en marcha. */
const marcarHecho = () => {
  const { ajustes } = datosActuales();
  const { paso, atajos } = ajustes.guia ?? { paso: 'lista' as const, atajos: [] };
  return aplicar([{ almacen: 'ajustes', antes: ajustes, despues: { ...ajustes, guia: { paso, atajos: [...new Set([...atajos, 'todo', MARCA.todo])] } } }]);
};

/** iOS no deja que una app borre ni cambie un atajo: esto sí tiene que hacerlo la persona. */
export function BorrarAnterior({ nombre }: { nombre: string }) {
  return (
    <>
      <p class="guia-ayuda">Se abre Atajos. Mantén el dedo sobre <strong>{nombre}</strong>, toca <strong>Eliminar</strong> y vuelve aquí.</p>
      <a class="boton ancho" href={ABRIR_ATAJOS}>Abrir Atajos</a>
    </>
  );
}

/** El atajo que anota los pagos solo. `pie` recibe si ya se agregó. */
export function PasosAvisos({ pie, children }: { pie: (hecho: boolean) => ComponentChildren; children?: ComponentChildren }) {
  const datos = useDatos();
  const [applePay, setApplePay] = useState(() => datosActuales().detectados.some((d) => d.origen === 'applepay'));
  const hecho = !!datos.ajustes.guia?.atajos.includes(MARCA.todo);
  const conEnlace = !!ENLACES.todo;
  const avisos = avisosNecesarios(datos.cuentas, applePay);
  return (
    <>
      <ol class="pasos">
        {conEnlace
          ? <li><span>Toca <strong>Agregar atajo</strong>.</span></li>
          : <li><span>Mantén el dedo en el cuadro de texto, toca <strong>Pegar</strong> y envíalo. Espera a que termine.</span></li>}
        {!conEnlace && <li><span>Si alguna dice <strong>Configura…</strong>, toca <CircleMinus size={24} aria-label="el círculo con un menos" /> en cada línea vacía.</span></li>}
        <li><span>Si ves interruptores apagados, <strong>enciéndelos</strong>. Después vuelve a MisGastos.</span></li>
      </ol>
      {!conEnlace && (
        <div class="grupo">
          <label class="interruptor">
            <span><strong>Pago acercando el iPhone</strong><small>Con Apple Pay</small></span>
            <input type="checkbox" role="switch" checked={applePay} onChange={(e) => setApplePay(e.currentTarget.checked)} />
          </label>
        </div>
      )}
      {!conEnlace && <p class="ayuda">Necesita iOS 27 con Apple Intelligence. Si tu iPhone no lo tiene, sigue sin esto: puedes anotar tú los gastos.</p>}
      {!hecho && children}
      <div class="guia-pie">
        {avisos.length > 0 && (
          <a class={`boton ancho ${hecho ? '' : 'principal'}`} {...abrirAtajo('todo', textoTodo(avisos), marcarHecho)}>
            {hecho ? 'Volver a agregarlo' : <><Plus size={22} strokeWidth={2.75} /> Agregar</>}
          </a>
        )}
        {pie(hecho)}
      </div>
    </>
  );
}

/** Para cambiarlo cuando el de la persona quedó viejo, o agregarlo sin repetir la puesta en marcha. */
export function Automatico() {
  const [viejo] = useState(() => atajosViejos(datosActuales()).includes('todo'));
  const terminar = async (hecho: boolean) => { if (hecho || !viejo || await marcarHecho()) ir(''); };
  return (
    <main class="pantalla guia con-barra">
      <Encabezado titulo="Que los pagos se anoten solos" atras="" />
      {viejo && (
        <>
          <p class="guia-ayuda">El atajo nuevo también anota <strong>la plata que te mandan por Nequi</strong>. Hay que cambiarlo una sola vez.</p>
          <section>
            <h2 class="guia-titulo">1. Borra el anterior</h2>
            <BorrarAnterior nombre={ATAJO_TODO} />
          </section>
          <h2 class="guia-titulo">2. Agrega el nuevo</h2>
        </>
      )}
      <p class="guia-ayuda">Toca Agregar. Se abre la app Atajos y ahí:</p>
      <PasosAvisos pie={(hecho) => (
        <button type="button" class={hecho ? 'boton principal ancho' : 'enlace'} onClick={() => terminar(hecho)}>{hecho ? 'Ya terminé' : viejo ? 'Ya lo había cambiado' : 'Ahora no'}</button>
      )} />
    </main>
  );
}
