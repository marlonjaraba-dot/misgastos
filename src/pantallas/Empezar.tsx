import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { BellRing, Check, CircleMinus, Copy, Download, Plus, Share, ShieldCheck, SquarePlus } from 'lucide-preact';
import { CLAVES_BANCO, esBilletera, nombreBanco, type Banco } from '../dominio/bancos';
import { avisosNecesarios, BANCOS_COMUNES, bancosConCuenta, crearCuentas } from '../dominio/guia';
import { conCambios } from '../dominio/operaciones';
import { ENLACES, textoTodo } from '../dominio/textosAtajos';
import type { Ajustes, Cambio, Centavos } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { copiarEnlace, enlaceApp, enNavegadorDeOtraApp } from '../pwa/instalacion';
import { abrirAtajo } from '../ui/abrirAtajo';
import { avisar, cerrarAviso } from '../ui/avisos';
import { CampoMonto, Encabezado } from '../ui/basicos';
import { IconoCuenta } from '../ui/iconos';
import { ir } from '../ui/ruta';
import { estadoRapido, PasosRapido } from './Rapido';

type Guia = NonNullable<Ajustes['guia']>;
/** Todo en un solo cambio: si el iPhone cierra la app, sigue justo donde iba. */
const guardarGuia = (paso: Guia['paso'], atajos: string[], cambios: Cambio[] = []) => {
  const { ajustes } = datosActuales();
  return aplicar([...cambios, { almacen: 'ajustes', antes: ajustes, despues: { ...ajustes, guia: { paso, atajos } } }]);
};

const PASOS = [1, 2, 3, 4];

function Paso({ n, titulo, ayuda, children }: { n?: number; titulo: string; ayuda?: string; children: ComponentChildren }) {
  return (
    <main class="pantalla guia">
      {n && <p class="guia-paso" aria-label={`Paso ${n} de ${PASOS.length}`}>{PASOS.map((i) => <i key={i} class={i <= n ? 'va' : ''} />)}</p>}
      <h1>{titulo}</h1>
      {ayuda && <p class="guia-ayuda">{ayuda}</p>}
      {children}
    </main>
  );
}

/** Puesta en marcha: las cuentas, lo que hay en ellas y los dos atajos. Se puede dejar a medias y volver a abrir desde Más. */
export function Empezar() {
  const datos = useDatos();
  const guardado = datos.ajustes.guia?.paso;
  const [inicio, setInicio] = useState<'cuentas' | 'saldos' | null>(!guardado || guardado === 'lista' ? 'cuentas' : null);
  const paso = inicio ?? guardado;
  const [elegidos, setElegidos] = useState<Banco[]>([]);
  const [saldos, setSaldos] = useState<Partial<Record<Banco | 'efectivo', Centavos>>>({});
  const [todos, setTodos] = useState(false);
  const [applePay, setApplePay] = useState(false);
  const hechos = datos.ajustes.guia?.atajos ?? [];
  const ya = bancosConCuenta(datos.cuentas);
  const pedirEfectivo = !datos.movimientos.length && datos.cuentas.some((c) => c.tipo === 'efectivo' && !c.archivada && c.saldoInicial === 0);

  const arriba = () => { cerrarAviso(); scrollTo(0, 0); };
  const pasar = (p: 'cuentas' | 'saldos') => { setInicio(p); arriba(); };
  const seguirA = async (p: 'avisos' | 'rapido' | 'final', cambios?: Cambio[]) => { if (await guardarGuia(p, hechos, cambios)) { setInicio(null); arriba(); } };
  const terminar = async () => { if (await guardarGuia('lista', hechos)) ir(''); };
  const guardarCuentas = () => {
    const nuevas = crearCuentas(elegidos, saldos, datosActuales());
    const cuentas = conCambios(datosActuales(), nuevas).cuentas;
    return seguirA(avisosNecesarios(cuentas, false).length ? 'avisos' : 'rapido', nuevas);
  };

  if (paso === 'cuentas') {
    const visibles = todos ? [...BANCOS_COMUNES, ...CLAVES_BANCO.filter((b) => !BANCOS_COMUNES.includes(b)).sort((a, b) => nombreBanco(a).localeCompare(nombreBanco(b), 'es'))] : BANCOS_COMUNES;
    return (
      <Paso n={1} titulo="¿Dónde tienes tu plata?" ayuda="Toca todos los que uses. El efectivo ya está incluido.">
        <div class="bancos" role="group" aria-label="Bancos y billeteras">
          {visibles.map((b) => {
            const marcado = ya.has(b) || elegidos.includes(b);
            return (
              <button key={b} type="button" aria-pressed={marcado} disabled={ya.has(b)} onClick={() => setElegidos(marcado ? elegidos.filter((x) => x !== b) : [...elegidos, b])}>
                <IconoCuenta cuenta={{ nombre: nombreBanco(b), tipo: esBilletera(b) ? 'billetera' : 'banco', color: 'azul' }} ficha />
                <span>{nombreBanco(b)}</span>
                {marcado && <Check size={24} strokeWidth={3} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        {!todos && <button type="button" class="boton ancho" onClick={() => setTodos(true)}>Ver más bancos</button>}
        <div class="guia-pie">
          <button type="button" class="boton principal ancho" onClick={() => (elegidos.length || pedirEfectivo ? pasar('saldos') : void guardarCuentas())}>Seguir</button>
          <button type="button" class="enlace" onClick={terminar}>Ahora no</button>
        </div>
      </Paso>
    );
  }

  if (paso === 'saldos') {
    return (
      <Paso n={2} titulo="¿Cuánto tienes hoy?" ayuda="Si no sabes, déjalo vacío. Lo puedes cambiar después.">
        <div class="grupo">
          {pedirEfectivo && <CampoMonto etiqueta="Efectivo" valor={saldos.efectivo ?? 0} onCambio={(v) => setSaldos({ ...saldos, efectivo: v })} />}
          {elegidos.map((b) => <CampoMonto key={b} etiqueta={nombreBanco(b)} valor={saldos[b] ?? 0} onCambio={(v) => setSaldos({ ...saldos, [b]: v })} />)}
        </div>
        <div class="guia-pie">
          <button type="button" class="boton principal ancho" onClick={guardarCuentas}>Seguir</button>
          <button type="button" class="enlace" onClick={() => pasar('cuentas')}>Atrás</button>
        </div>
      </Paso>
    );
  }

  if (paso === 'avisos') {
    const hecho = hechos.includes('todo');
    const conEnlace = !!ENLACES.todo;
    const avisos = avisosNecesarios(datos.cuentas, applePay);
    return (
      <Paso n={3} titulo="Que los pagos se anoten solos" ayuda="Toca Agregar. Se abre la app Atajos y ahí:">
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
        {datos.detectados.length > 0 && !hecho && <p class="ayuda">Cuando veas que funciona, borra los atajos de MisGastos que tenías. Con los dos, cada aviso llega dos veces.</p>}
        <div class="guia-pie">
          {avisos.length > 0 && (
            <a class={`boton ancho ${hecho ? '' : 'principal'}`} {...abrirAtajo('todo', textoTodo(avisos), () => guardarGuia('avisos', [...new Set([...hechos, 'todo'])]))}>
              {hecho ? 'Volver a agregarlo' : <><Plus size={22} strokeWidth={2.75} /> Agregar</>}
            </a>
          )}
          <button type="button" class={hecho ? 'boton principal ancho' : 'enlace'} onClick={() => seguirA('rapido')}>{hecho ? 'Ya terminé' : 'Seguir sin esto'}</button>
        </div>
      </Paso>
    );
  }

  if (paso === 'rapido') {
    const { alDia } = estadoRapido(datos);
    return (
      <Paso n={4} titulo="Anotar sin abrir la app">
        <PasosRapido guiado />
        <div class="guia-pie">
          <button type="button" class={alDia ? 'boton principal ancho' : 'enlace'} onClick={() => seguirA('final')}>{alDia ? 'Ya terminé' : 'Seguir sin esto'}</button>
        </div>
      </Paso>
    );
  }

  return (
    <Paso titulo="¡Listo!">
      <ul class="pasos guia-fin">
        <li><span class="guia-mas" aria-hidden="true"><Plus size={24} strokeWidth={2.75} /></span><span>Para anotar un gasto, toca el <strong>botón amarillo</strong>.</span></li>
        {hechos.length > 0 && (
          <>
            <li><BellRing size={28} aria-hidden="true" /><span>Cuando se anote un movimiento, el iPhone avisa <strong>«Guardado en MisGastos»</strong>.</span></li>
            <li><Download size={28} aria-hidden="true" /><span>Después de ese aviso, toca <strong>Importar movimientos</strong> en Inicio para traerlo.</span></li>
            <li><ShieldCheck size={28} aria-hidden="true" /><span>Si el iPhone pide permiso para Atajos, toca <strong>Permitir siempre</strong>.</span></li>
          </>
        )}
      </ul>
      <div class="guia-pie">
        <button type="button" class="boton principal ancho" onClick={terminar}>Empezar</button>
      </div>
    </Paso>
  );
}

/** `inicial`: es lo primero que ve quien abre el enlace en su iPhone. */
export function Instalar({ inicial }: { inicial?: boolean }) {
  const otraApp = enNavegadorDeOtraApp();
  return (
    <main class={`pantalla guia ${inicial ? '' : 'con-barra'}`}>
      {inicial ? <h1>Instala MisGastos</h1> : <Encabezado titulo="Instalar en el iPhone" atras="" />}
      {otraApp ? (
        <>
          <p class="guia-ayuda">Primero hay que abrirla en <strong>Safari</strong>.</p>
          <ol class="pasos">
            <li>Toca el botón azul para copiar el enlace.</li>
            <li><span>Abre <strong>Safari</strong>, toca la barra de dirección y elige <strong>Pegar e ir</strong>.</span></li>
          </ol>
          <button type="button" class="boton principal ancho" onClick={async () => avisar(await copiarEnlace() ? 'Enlace copiado.' : `Escribe en Safari: ${enlaceApp()}`)}><Copy size={20} /> Copiar enlace</button>
        </>
      ) : (
        <>
          {inicial && <p class="guia-ayuda">Son tres toques, aquí en Safari.</p>}
          <ol class="pasos">
            <li><span>Toca <strong>Compartir</strong> <Share size={26} aria-label="cuadro con flecha hacia arriba" /><small>Si no lo ves, toca primero <strong>•••</strong></small></span></li>
            <li><span>Baja y toca <strong>Agregar a inicio</strong> <SquarePlus size={26} aria-hidden="true" /></span></li>
            <li><span>Toca <strong>Agregar</strong></span></li>
          </ol>
          <p class="guia-ayuda">Después cierra Safari y abre <strong>MisGastos</strong> desde su ícono.</p>
        </>
      )}
      {inicial
        ? <a class="enlace" href="#/empezar">Seguir sin instalar</a>
        : <p class="ayuda">Safari y la app instalada guardan sus datos por separado. Si ya registraste algo aquí, haz una <a href="#/copias">copia</a> y restáurala en la app instalada.</p>}
    </main>
  );
}
