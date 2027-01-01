import { useMemo, useState } from 'preact/hooks';
import { ChevronRight, Pencil, Plus, Tag, X } from 'lucide-preact';
import { normalizar } from '../dominio/calculos';
import { LARGO_ETIQUETA, limpiarEtiquetas, mismaEtiqueta, renombrarEtiqueta, resumirEtiquetas, tieneEtiqueta, type ResumenEtiqueta } from '../dominio/etiquetas';
import { formatearPesos } from '../dominio/montos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { CampoTexto, Encabezado, Hoja, Vacio } from '../ui/basicos';

export const rutaEtiqueta = (nombre: string): string => `movimientos?${new URLSearchParams({ etiqueta: nombre })}`;

/** Todas las etiquetas, con lo que suma cada una en total. */
export function Etiquetas() {
  const datos = useDatos();
  const [texto, setTexto] = useState('');
  const [editar, setEditar] = useState<ResumenEtiqueta | null>(null);
  const todas = resumirEtiquetas(datos.movimientos);
  const lista = todas.filter((e) => normalizar(e.nombre).includes(normalizar(texto)));
  return (
    <main class="pantalla">
      <Encabezado titulo="Etiquetas" atras="estadisticas" />
      {todas.length === 0 ? (
        <Vacio>
          <p>Al clasificar una compra de Apple Pay o de un SMS, la app le pone la etiqueta del comercio, como Amazon. También puedes agregar las tuyas al registrar un movimiento.</p>
        </Vacio>
      ) : (
        <>
          {todas.length > 8 && (
            <div class="busqueda"><label><input type="search" placeholder="Buscar etiqueta" aria-label="Buscar etiqueta" value={texto} onInput={(e) => setTexto(e.currentTarget.value)} /></label></div>
          )}
          <p class="ayuda">Toca una para ver todos sus movimientos. Los totales son desde que usas la app.</p>
          <div class="grupo">
            {lista.map((e) => (
              <div key={normalizar(e.nombre)} class="fila-editable">
                <a class="fila" href={`#/${rutaEtiqueta(e.nombre)}`}>
                  <Tag size={20} aria-hidden="true" />
                  <span class="fila-texto"><strong>{e.nombre}</strong><small>{e.cantidad === 1 ? '1 movimiento' : `${e.cantidad} movimientos`}{e.ingresos > 0 && ` · Ingresos ${formatearPesos(e.ingresos)}`}</small></span>
                  <span class="fila-monto cifra">{formatearPesos(e.gastos)}</span>
                  <ChevronRight size={18} aria-hidden="true" />
                </a>
                <button type="button" class="icono" aria-label={`Editar etiqueta ${e.nombre}`} onClick={() => setEditar(e)}><Pencil size={18} /></button>
              </div>
            ))}
          </div>
          {lista.length === 0 && <Vacio><p>Ninguna etiqueta coincide.</p></Vacio>}
        </>
      )}
      {editar && <EditarEtiqueta e={editar} onCerrar={() => setEditar(null)} />}
    </main>
  );
}

function EditarEtiqueta({ e, onCerrar }: { e: ResumenEtiqueta; onCerrar: () => void }) {
  const [nombre, setNombre] = useState(e.nombre);
  const [error, setError] = useState('');
  const [limpia] = limpiarEtiquetas([nombre]);
  const otra = limpia && !mismaEtiqueta(limpia, e.nombre) ? resumirEtiquetas(datosActuales().movimientos).find((x) => mismaEtiqueta(x.nombre, limpia)) : undefined;
  const guardar = async () => {
    if (!limpia) return setError('Escribe un nombre.');
    if (await aplicar(renombrarEtiqueta(datosActuales().movimientos, e.nombre, otra?.nombre ?? limpia), otra ? 'Etiquetas unidas.' : 'Etiqueta guardada.')) onCerrar();
  };
  const quitar = async () => {
    if (await aplicar(renombrarEtiqueta(datosActuales().movimientos, e.nombre, null), 'Etiqueta eliminada. Los movimientos se conservan.')) onCerrar();
  };
  return (
    <Hoja titulo="Editar etiqueta" onCerrar={onCerrar}>
      <div class="grupo"><CampoTexto etiqueta="Nombre" maxLength={LARGO_ETIQUETA} value={nombre} error={error} onCambio={(v) => { setNombre(v); setError(''); }} /></div>
      {otra && <p class="ayuda">Ya existe {otra.nombre}: quedarán como una sola.</p>}
      <div class="acciones">
        <button type="button" class="boton principal" onClick={guardar}>{otra ? 'Unir etiquetas' : 'Guardar etiqueta'}</button>
        <button type="button" class="boton peligro" onClick={quitar}>Eliminar etiqueta</button>
      </div>
    </Hoja>
  );
}

/** Etiquetas del movimiento, dentro del formulario. Tocar una la quita. */
export function CampoEtiquetas({ etiquetas, onCambio }: { etiquetas: string[]; onCambio: (lista: string[]) => void }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <div class="fichas" role="group" aria-label="Etiquetas">
      {etiquetas.map((e) => (
        <button key={e} type="button" class="etiqueta" aria-label={`Quitar etiqueta ${e}`} onClick={() => onCambio(etiquetas.filter((x) => x !== e))}>
          <Tag size={16} aria-hidden="true" /><span>{e}</span><X size={16} aria-hidden="true" />
        </button>
      ))}
      <button type="button" class="etiqueta" onClick={() => setAbierta(true)}><Plus size={16} aria-hidden="true" /> Etiqueta</button>
      {abierta && <ElegirEtiquetas etiquetas={etiquetas} onCambio={onCambio} onCerrar={() => setAbierta(false)} />}
    </div>
  );
}

function ElegirEtiquetas({ etiquetas, onCambio, onCerrar }: { etiquetas: string[]; onCambio: (lista: string[]) => void; onCerrar: () => void }) {
  const [texto, setTexto] = useState('');
  const usadas = useMemo(() => resumirEtiquetas(datosActuales().movimientos).map((e) => e.nombre), []);
  const [nueva] = limpiarEtiquetas([texto]);
  const visibles = limpiarTodas([...etiquetas, ...usadas]).filter((e) => normalizar(e).includes(normalizar(texto))).slice(0, 24);
  const alternar = (e: string) => onCambio(tieneEtiqueta(etiquetas, e) ? etiquetas.filter((x) => !mismaEtiqueta(x, e)) : limpiarEtiquetas([...etiquetas, e]));
  const crear = () => {
    if (nueva) onCambio(limpiarEtiquetas([...etiquetas, usadas.find((u) => mismaEtiqueta(u, nueva)) ?? nueva]));
    onCerrar();
  };
  return (
    <Hoja titulo="Etiquetas" onCerrar={onCerrar}>
      <div class="grupo"><CampoTexto etiqueta="Nueva" placeholder="Viaje, regalo…" maxLength={LARGO_ETIQUETA} value={texto} onCambio={setTexto} /></div>
      {visibles.length > 0 && (
        <div class="fichas" role="group" aria-label="Ya usadas">
          {visibles.map((e) => <button key={e} type="button" aria-pressed={tieneEtiqueta(etiquetas, e)} onClick={() => alternar(e)}>{e}</button>)}
        </div>
      )}
      <button type="button" class="boton principal ancho" onClick={crear}>{nueva ? `Agregar ${nueva}` : 'Listo'}</button>
    </Hoja>
  );
}

const limpiarTodas = (lista: string[]): string[] => [...new Map([...lista].reverse().map((e) => [normalizar(e), e])).values()].reverse();
