import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { categoriasParaAtajos, faltanEnAtajos } from '../dominio/importacion';
import { ARCHIVO_CATEGORIAS, ATAJO_MOVIMIENTO, pasarAlAtajo } from '../dominio/textosAtajos';
import type { Datos } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { avisar } from '../ui/avisos';
import { Entregar } from '../ui/entregar';

const recordarListas = (contenido: string) => {
  const { ajustes } = datosActuales();
  return aplicar([{ almacen: 'ajustes', antes: ajustes, despues: { ...ajustes, categoriasEnAtajos: contenido } }]);
};

/** El atajo «Nuevo movimiento» de la 2.14 en adelante recibe las listas de la app y él mismo guarda el archivo. */
export const recibeListas = (datos: Datos): boolean => !!datos.ajustes.guia?.atajos.includes('listas');

/** iOS no deja que una app web escriba en iCloud Drive: se las pasa al atajo, que sí puede. Basta un toque. */
export function MandarListas({ clase, children }: { clase: string; children: ComponentChildren }) {
  const contenido = categoriasParaAtajos(useDatos());
  return <a class={clase} href={pasarAlAtajo(ATAJO_MOVIMIENTO, contenido)} onClick={() => { void recordarListas(contenido); }}>{children}</a>;
}

const enumerar = (nombres: string[]): string => {
  const [vistos, resto] = [nombres.slice(0, 3), nombres.length - 3];
  return resto > 0 ? `${vistos.join(', ')} y ${resto} más` : new Intl.ListFormat('es').format(vistos);
};

/** Solo sale cuando en la app hay algo que el atajo no puede ofrecer. Lo que se borra o archiva no estorba. */
export function AvisoListas() {
  const datos = useDatos();
  const faltan = faltanEnAtajos(datos);
  if (!faltan.length) return null;
  const directo = recibeListas(datos);
  return (
    <div class="estado">
      <strong>A tu atajo le falta: {enumerar(faltan)}</strong>
      <span>{directo ? 'Se abre Atajos un momento y queda al día. Después vuelve aquí.' : 'Agrega otra vez «Nuevo movimiento». Desde ahí se pone al día con un toque.'}</span>
      {directo ? <MandarListas clase="boton">Poner al día</MandarListas> : <a class="boton" href="#/rapido">Ver cómo</a>}
    </div>
  );
}

/** A mano, para quien armó sus atajos acción por acción. */
export function GuardarCategorias({ onCerrar }: { onCerrar: () => void }) {
  const [contenido] = useState(() => categoriasParaAtajos(datosActuales()));
  const [archivo] = useState(() => new File([contenido], ARCHIVO_CATEGORIAS, { type: 'text/plain' }));
  return (
    <Entregar archivo={archivo} titulo="Categorías para Atajos" onCerrar={onCerrar}
      onGuardado={async () => { await recordarListas(contenido); avisar('Archivo guardado.'); }}>
      <p>Toca el botón, elige «Guardar en Archivos» y guárdalo en <strong>iCloud Drive → Atajos</strong>. Si ya existe, elige <strong>Reemplazar</strong> y no cambies el nombre.</p>
    </Entregar>
  );
}
