import type { ComponentChildren, TargetedClipboardEvent } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { ChevronLeft, X } from 'lucide-preact';
import { escritoAMonto, formatearPesos, interpretarMonto, limpiarEscrito, montoAEscrito, mostrarEscrito } from '../dominio/montos';
import type { Centavos } from '../dominio/tipos';
import { avisar } from './avisos';
import { volver } from './ruta';

export function Encabezado({ titulo, atras, children }: { titulo: string; atras?: string; children?: ComponentChildren }) {
  return (
    <header class="encabezado">
      {atras !== undefined && (
        <button type="button" class="icono" aria-label="Volver" onClick={() => volver(atras)}><ChevronLeft size={26} /></button>
      )}
      <h1>{titulo}</h1>
      {children}
    </header>
  );
}

interface Opcion<T> { valor: T; texto: string }

export function Segmentado<T extends string>({ opciones, valor, onCambio, etiqueta }: {
  opciones: Array<Opcion<T>>; valor: T; onCambio: (v: T) => void; etiqueta: string;
}) {
  return (
    <div class="segmentado" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o.valor} type="button" aria-pressed={o.valor === valor} onClick={() => onCambio(o.valor)}>{o.texto}</button>
      ))}
    </div>
  );
}

/** Fila de formulario: etiqueta a la izquierda y control a la derecha. */
export function Campo({ etiqueta, error, children, para }: {
  etiqueta: string; error?: string; children: ComponentChildren; para?: string;
}) {
  return (
    <div class={`campo ${error ? 'con-error' : ''}`}>
      <label for={para}>{etiqueta}</label>
      {children}
      {error && <p class="error" role="alert">{error}</p>}
    </div>
  );
}

const CREAR = '+crear';

/** `crear`: primera opción de la lista, para agregar lo que falta sin salir de la pantalla. */
export function Selector<T extends string>({ etiqueta, valor, opciones, onCambio, error, vacio, crear }: {
  etiqueta: string; valor: T | null; opciones: Array<Opcion<T>>; onCambio: (v: T) => void; error?: string; vacio?: string;
  crear?: { texto: string; alElegir: () => void };
}) {
  const id = useId();
  return (
    <Campo etiqueta={etiqueta} error={error} para={id}>
      <select id={id} value={valor ?? ''} onChange={(e) => {
        if (e.currentTarget.value !== CREAR) return onCambio(e.currentTarget.value as T);
        // La lista vuelve a lo que tenía, por si cierras sin crear.
        e.currentTarget.value = valor ?? '';
        crear?.alElegir();
      }}>
        {(vacio !== undefined || valor === null) && <option value="" disabled={vacio === undefined}>{vacio ?? 'Elegir'}</option>}
        {crear && <><option value={CREAR}>+ {crear.texto}</option><hr /></>}
        {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
      </select>
    </Campo>
  );
}

interface PropsTexto {
  etiqueta: string;
  value: string;
  onCambio: (v: string) => void;
  error?: string;
  type?: 'text' | 'password' | 'date';
  inputMode?: 'numeric' | 'text';
  placeholder?: string;
  max?: string;
  maxLength?: number;
  class?: string;
  autocomplete?: 'off' | 'new-password' | 'current-password';
  onFocus?: () => void;
  onPaste?: (e: TargetedClipboardEvent<HTMLInputElement>) => void;
}

export function CampoTexto({ etiqueta, error, onCambio, type = 'text', ...resto }: PropsTexto) {
  const id = useId();
  return (
    <Campo etiqueta={etiqueta} error={error} para={id}>
      <input id={id} type={type as 'text'} autocomplete="off" {...resto} onInput={(e) => onCambio(e.currentTarget.value)} />
    </Campo>
  );
}

/** Monto con teclado numérico y coma decimal. Al pegar texto se interpretan los separadores. */
export function CampoMonto({ etiqueta, valor, onCambio, error }: {
  etiqueta: string; valor: Centavos; onCambio: (v: Centavos) => void; error?: string;
}) {
  const id = useId();
  const [previo, setPrevio] = useState(() => montoAEscrito(valor));
  // Si el valor cambió por otro lado, como un botón, se muestra ese.
  const escrito = escritoAMonto(previo) === Math.abs(valor) ? previo : montoAEscrito(valor);
  const mostrar = (e: string) => (e ? mostrarEscrito(e) : '');
  return (
    <Campo etiqueta={etiqueta} error={error} para={id}>
      <input
        id={id} type="text" class="cifra" inputMode="decimal" autocomplete="off" placeholder="$0" value={mostrar(escrito)}
        onInput={(e) => {
          const nuevo = limpiarEscrito(e.currentTarget.value);
          // Un tercer decimal no cambia nada, pero hay que quitarlo de la vista.
          e.currentTarget.value = mostrar(nuevo);
          setPrevio(nuevo);
          onCambio(escritoAMonto(nuevo));
        }}
        onPaste={(e) => {
          e.preventDefault();
          const leido = interpretarMonto(e.clipboardData?.getData('text') ?? '');
          if (leido.valor === null) return avisar('Lo que pegaste no parece un monto.', { tono: 'error' });
          onCambio(leido.valor);
          if (leido.estado === 'dudoso') avisar(`Lo leí como ${formatearPesos(leido.valor)}. Revisa que esté bien.`);
        }}
      />
    </Campo>
  );
}

/** Saldo con signo: el teclado numérico del iPhone no tiene tecla de menos. */
export function CampoSaldo({ etiqueta, valor, onCambio, esTarjeta }: {
  etiqueta: string; valor: Centavos; onCambio: (v: Centavos) => void; esTarjeta: boolean;
}) {
  const [negativo, setNegativo] = useState(valor < 0 || (valor === 0 && esTarjeta));
  const signo = (n: boolean, v: Centavos) => (n ? -Math.abs(v) : Math.abs(v)) || 0;
  return (
    <>
      <Segmentado
        etiqueta="Signo del saldo" valor={negativo ? 'menos' : 'mas'}
        opciones={esTarjeta
          ? [{ valor: 'menos', texto: 'Debo' }, { valor: 'mas', texto: 'A mi favor' }]
          : [{ valor: 'mas', texto: 'Tengo' }, { valor: 'menos', texto: 'Sobregiro' }]}
        onCambio={(v) => { setNegativo(v === 'menos'); onCambio(signo(v === 'menos', valor)); }}
      />
      <div class="grupo"><CampoMonto etiqueta={etiqueta} valor={valor} onCambio={(v) => onCambio(signo(negativo, v))} /></div>
    </>
  );
}

/** Hoja inferior. Usa <dialog>: el foco y la tecla Escape funcionan solos. */
export function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref} class="hoja" aria-labelledby={idTitulo} tabIndex={-1} autofocus
      onCancel={(e) => { e.preventDefault(); onCerrar(); }}
      onClick={(e) => { if (e.target === ref.current) onCerrar(); }}
    >
      <div class="hoja-cuerpo">
        <header>
          <h2 id={idTitulo}>{titulo}</h2>
          <button type="button" class="icono" aria-label="Cerrar" onClick={onCerrar}><X size={22} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Confirmar({ titulo, children, accion, peligro, onSi, onNo }: {
  titulo: string; children: ComponentChildren; accion: string; peligro?: boolean; onSi: () => void; onNo: () => void;
}) {
  return (
    <Hoja titulo={titulo} onCerrar={onNo}>
      <div class="texto">{children}</div>
      <div class="acciones">
        <button type="button" class={`boton ${peligro ? 'peligro' : 'principal'}`} onClick={onSi}>{accion}</button>
        <button type="button" class="boton" onClick={onNo}>Cancelar</button>
      </div>
    </Hoja>
  );
}

export function Vacio({ children }: { children: ComponentChildren }) {
  return <div class="vacio">{children}</div>;
}
