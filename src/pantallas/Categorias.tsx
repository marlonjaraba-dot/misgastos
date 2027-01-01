import { useState } from 'preact/hooks';
import { ChevronRight, Plus } from 'lucide-preact';
import {
  eliminarCategoria, nombreRepetido, nuevoId, porNombre, usoCategoria,
} from '../dominio/operaciones';
import { COLORES, type Categoria, type Color, type TipoCategoria } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { CampoTexto, Encabezado, Hoja, Segmentado, Selector } from '../ui/basicos';
import { Ficha, Icono, ICONOS } from '../ui/iconos';
import { categoriasDesactualizadas } from './Atajos';

let tipoGuardado: TipoCategoria = 'gasto';

export function Categorias() {
  const datos = useDatos();
  const [tipo, setTipo] = useState(tipoGuardado);
  const [editar, setEditar] = useState<Categoria | 'nueva' | null>(null);
  const propias = datos.categorias.filter((c) => c.tipo === tipo).sort(porNombre);
  const activas = propias.filter((c) => !c.archivada);
  const archivadas = propias.filter((c) => c.archivada);
  const boton = (c: Categoria) => (
    <button key={c.id} type="button" class="fila menu" onClick={() => setEditar(c)}>
      <Ficha icono={c.icono} color={c.color} /><span class="fila-texto"><strong>{c.nombre}</strong></span><ChevronRight size={20} aria-hidden="true" />
    </button>
  );
  return (
    <main class="pantalla">
      <Encabezado titulo="Categorías" atras="configuracion" />
      {categoriasDesactualizadas(datos) && <p class="ayuda">Atajos todavía usa la lista anterior. <a href="#/atajos">Actualizarla</a></p>}
      <Segmentado etiqueta="Tipo de categoría" valor={tipo} onCambio={(t) => { tipoGuardado = t; setTipo(t); }}
        opciones={[{ valor: 'gasto', texto: 'Gastos' }, { valor: 'ingreso', texto: 'Ingresos' }]} />
      <div class="grupo">
        {activas.map(boton)}
      </div>
      <button type="button" class="boton ancho" onClick={() => setEditar('nueva')}><Plus size={18} /> Nueva categoría</button>
      {archivadas.length > 0 && (
        <section>
          <div class="seccion"><h2>Archivadas</h2></div>
          <div class="grupo atenuado">{archivadas.map(boton)}</div>
        </section>
      )}
      {editar && (
        <FormCategoria tipo={tipo} categoria={editar === 'nueva' ? null : editar} onCerrar={() => setEditar(null)} onGuardada={() => setEditar(null)} />
      )}
    </main>
  );
}

/** Lista de categorías que también deja crear una y la elige al guardarla. */
export function SelectorCategoria({ etiqueta = 'Categoría', tipo, valor, categorias, onCambio, error }: {
  etiqueta?: string; tipo: TipoCategoria; valor: string | null; categorias: Categoria[]; onCambio: (id: string) => void; error?: string;
}) {
  const [creando, setCreando] = useState(false);
  return (
    <>
      <Selector etiqueta={etiqueta} valor={valor} error={error} onCambio={onCambio}
        opciones={categorias.map((c) => ({ valor: c.id, texto: c.nombre }))}
        crear={{ texto: 'Crear categoría', alElegir: () => setCreando(true) }} />
      {creando && <FormCategoria tipo={tipo} onCerrar={() => setCreando(false)} onGuardada={(c) => { setCreando(false); onCambio(c.id); }} />}
    </>
  );
}

export function FormCategoria({ tipo, categoria = null, onCerrar, onGuardada }: {
  tipo: TipoCategoria; categoria?: Categoria | null; onCerrar: () => void; onGuardada: (c: Categoria) => void;
}) {
  const datos = datosActuales();
  const hermanas = datos.categorias.filter((c) => c.tipo === tipo);
  const [nombre, setNombre] = useState(categoria?.nombre ?? '');
  const [icono, setIcono] = useState(categoria?.icono ?? 'puntos');
  const [color, setColor] = useState<Color>(categoria?.color ?? 'azul');
  const [error, setError] = useState('');
  const [eliminando, setEliminando] = useState(false);
  const [destino, setDestino] = useState<string | null>(null);

  const guardar = async (parcial: Partial<Categoria> = {}, mensaje?: string) => {
    const limpio = nombre.trim();
    if (!limpio) return setError('Escribe un nombre.');
    if (nombreRepetido(hermanas, limpio, categoria?.id)) return setError('Ya tienes una categoría con ese nombre.');
    const despues: Categoria = {
      id: nuevoId(), tipo, archivada: false, creado: new Date().toISOString(),
      orden: Math.max(-1, ...hermanas.map((c) => c.orden)) + 1,
      ...categoria, nombre: limpio, icono, color, ...parcial,
    };
    const texto = mensaje ?? (categoria ? 'Categoría actualizada.' : 'Categoría creada.');
    if (await aplicar([{ almacen: 'categorias', antes: categoria, despues }], texto)) onGuardada(despues);
  };

  if (categoria && eliminando) {
    const uso = usoCategoria(categoria.id, datos);
    const n = uso.movimientos.length;
    const recurrentes = uso.recurrentes.length;
    const enUso = n > 0 || recurrentes > 0 || uso.reservada;
    const conPresupuesto = datos.presupuestos.some((p) => p.categoriaId === categoria.id);
    const opciones = hermanas.filter((c) => c.id !== categoria.id && !c.archivada).sort(porNombre);
    const eliminar = async () => {
      const nueva = opciones.find((c) => c.id === destino) ?? null;
      if (enUso && !nueva) return setError('Elige a cuál categoría pasarlos.');
      if (await aplicar(eliminarCategoria(categoria, nueva, datosActuales()), 'Categoría eliminada.')) onCerrar();
    };
    return (
      <Hoja titulo={`Eliminar ${categoria.nombre}`} onCerrar={onCerrar}>
        <div class="texto">
          {n > 0 && <p>{n === 1 ? 'Hay 1 movimiento' : `Hay ${n} movimientos`} en esta categoría. ¿A cuál los pasamos?</p>}
          {recurrentes > 0 && <p>{recurrentes === 1 ? 'También la usa 1 recurrente, que pasará' : `También la usan ${recurrentes} recurrentes, que pasarán`} a la categoría que elijas.</p>}
          {conPresupuesto && <p>Su presupuesto se eliminará.</p>}
          {!n && uso.reservada && <p>La app guarda aquí las comisiones o el 4x1000. ¿Qué categoría la reemplaza?</p>}
          {!enUso && <p>Ningún movimiento la usa.</p>}
        </div>
        {enUso && (
          <div class="grupo">
            <Selector etiqueta="Mover a" valor={destino} error={error} onCambio={(v) => { setDestino(v); setError(''); }}
              opciones={opciones.map((c) => ({ valor: c.id, texto: c.nombre }))} />
          </div>
        )}
        <div class="acciones">
          <button type="button" class="boton peligro" onClick={eliminar}>{enUso ? 'Mover y eliminar' : 'Eliminar'}</button>
          <button type="button" class="boton" onClick={() => { setEliminando(false); setError(''); }}>Cancelar</button>
        </div>
      </Hoja>
    );
  }

  return (
    <Hoja titulo={categoria ? 'Editar categoría' : `Nueva categoría de ${tipo}`} onCerrar={onCerrar}>
      <div class="previa"><Ficha icono={icono} color={color} tam={56} /></div>
      <div class="grupo">
        <CampoTexto etiqueta="Nombre" placeholder="Por ejemplo, Mascotas" maxLength={30} value={nombre} error={error} onCambio={(v) => { setNombre(v); setError(''); }} />
      </div>
      <h3>Color</h3>
      <div class="paleta" role="group" aria-label="Color">
        {COLORES.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={c === color} style={{ '--c': `var(--c-${c})` }} onClick={() => setColor(c)} />)}
      </div>
      <h3>Icono</h3>
      <div class="paleta iconos" role="group" aria-label="Icono" style={{ '--c': `var(--c-${color})` }}>
        {Object.keys(ICONOS).map((i) => <button key={i} type="button" aria-label={i} aria-pressed={i === icono} onClick={() => setIcono(i)}><Icono nombre={i} tam={22} /></button>)}
      </div>
      <div class="acciones">
        <button type="button" class="boton principal" onClick={() => guardar()}>{categoria ? 'Guardar cambios' : 'Crear categoría'}</button>
        {categoria && (
          <div class="par">
            <button type="button" class="boton" onClick={() => guardar({ archivada: !categoria.archivada }, categoria.archivada ? 'Categoría restaurada.' : 'Categoría archivada.')}>
              {categoria.archivada ? 'Restaurar' : 'Archivar'}
            </button>
            <button type="button" class="boton peligro" onClick={() => { setError(''); setEliminando(true); }}>Eliminar</button>
          </div>
        )}
      </div>
    </Hoja>
  );
}
