import { useMemo } from 'preact/hooks';
import { ChevronRight, Coins, Gauge, Inbox, Landmark, Lightbulb, PiggyBank, Repeat, ShoppingBag, Store, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-preact';
import { hoy } from '../dominio/fechas';
import { baseDe, describirBase, hallazgos, type ClaseHallazgo } from '../dominio/hallazgos';
import { useDatos } from '../datos/tienda';
import { Encabezado, Vacio } from '../ui/basicos';
import { Burbuja, type Tono } from '../ui/iconos';

const DIBUJOS: Record<ClaseHallazgo, [LucideIcon, Tono]> = {
  ahorro: [PiggyBank, 'verde'], categoria: [ShoppingBag, 'azul'], comercio: [Store, 'violeta'], sube: [TrendingUp, 'coral'], baja: [TrendingDown, 'verde'],
  cobro: [Repeat, 'cielo'], pequenas: [Coins, 'ambar'], banco: [Landmark, 'gris'], meta: [Gauge, 'coral'], clasificar: [Inbox, 'azul'],
};

/** En Estadísticas: el primer hallazgo y la puerta a los demás. */
export function AvisoHallazgos() {
  const datos = useDatos();
  const dia = hoy();
  const lista = useMemo(() => hallazgos(datos, dia), [datos, dia]);
  // El del total por clasificar ya se dice más abajo.
  const primero = lista.find((h) => h.clase !== 'clasificar');
  if (!primero) return null;
  return (
    <a class="bandeja" href="#/hallazgos">
      <Burbuja tono="ambar"><Lightbulb size={20} /></Burbuja>
      <span><strong>{primero.titulo}</strong><small>{lista.length === 1 ? 'Ver el detalle' : `Ver ${lista.length} hallazgos`}</small></span><ChevronRight size={20} aria-hidden="true" />
    </a>
  );
}

export function Hallazgos() {
  const datos = useDatos();
  const dia = hoy();
  const lista = useMemo(() => hallazgos(datos, dia), [datos, dia]);
  const base = useMemo(() => baseDe(datos.movimientos, dia), [datos, dia]);
  return (
    <main class="pantalla">
      <Encabezado titulo="Hallazgos" atras="estadisticas" />
      {!lista.length || !base ? (
        <Vacio>
          <p>Con unos cuantos gastos registrados, aquí verás en qué se va tu dinero y dónde podrías ahorrar. Para no esperar, sube los extractos de meses anteriores.</p>
          <a class="boton" href="#/extractos">Subir extractos</a>
        </Vacio>
      ) : (
        <>
          <p class="ayuda">{describirBase(base)}</p>
          {lista.map((h) => {
            const [Dibujo, tono] = DIBUJOS[h.clase];
            return (
              <section key={h.clave} class="hallazgo">
                <Burbuja tono={tono}><Dibujo size={19} /></Burbuja>
                <div>
                  <h2>{h.titulo}</h2>
                  <p>{h.detalle}</p>
                  {h.accion && <a class="enlace" href={`#/${h.accion.ruta}`}>{h.accion.texto}<ChevronRight size={16} aria-hidden="true" /></a>}
                </div>
              </section>
            );
          })}
          <p class="ayuda">{datos.cuentas.some((c) => c.tipo === 'tarjeta') && 'Aquí también cuenta lo que compras con tarjeta de crédito. '}La app hace estas cuentas en tu iPhone, con lo que registraste. Son una guía, no asesoría financiera.</p>
        </>
      )}
    </main>
  );
}
