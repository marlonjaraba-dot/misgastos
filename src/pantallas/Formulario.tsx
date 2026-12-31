import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowDownUp, CalendarClock, Plus, Repeat, Split, Trash2, X } from 'lucide-preact';
import {
  borradorDetectado, borradorPareja, clasificar, categoriaRespondida, cuentaPorCrear, cuentasPropias, descartar, destinoPorCrear, entra, faltaMonto, guardarDividido, MEDIO_HABITUAL,
  nombraComercio, parecePropia, parecidos, parejaPropia, type CuentaPropuesta, type Parte,
} from '../dominio/bandeja';
import {
  buscarContrapartes, calcularSaldos, compararRecientes, devueltoPorGasto, normalizar, sugerir,
} from '../dominio/calculos';
import { etiquetasPara } from '../dominio/etiquetas';
import { enBogota, fechaCorta, hoy, SIN_HORA, sumarDias } from '../dominio/fechas';
import { CampoEtiquetas } from './Etiquetas';
import { borradorRecurrente, omitir, siguienteFecha } from '../dominio/recurrentes';
import { entrePropiasSinGmf, gmfAutomatico, saleDinero } from '../dominio/gmf';
import { esPagoDeTarjeta } from '../dominio/tarjetas';
import { calcularGmf, escritoAMonto, formatearPesos, montoAEscrito, mostrarEscrito } from '../dominio/montos';
import { describirTransferencia, NOMBRE_CLASE_PRESTAMO, NOMBRE_MEDIO, NOMBRE_MOTIVO } from '../dominio/nombres';
import {
  admiteCargos, cargosDe, dependientes, eliminarMovimiento, guardarMovimiento, masUsadas, porNombre, porOrden, type Borrador, type Errores,
} from '../dominio/operaciones';
import { CLASES_PRESTAMO, MEDIOS, type Categoria, type Cuenta, type Datos, type Detectado, type Medio, type Movimiento, type TipoMovimiento } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { Campo, CampoMonto, CampoSaldo, CampoTexto, Confirmar, Hoja, Segmentado, Selector, Vacio } from '../ui/basicos';
import { describir, FilaMovimiento } from '../ui/fila';
import { Ficha } from '../ui/iconos';
import { ir, volver } from '../ui/ruta';
import { Teclado } from '../ui/teclado';
import { FormCategoria, SelectorCategoria } from './Categorias';
import { FormCuenta } from './Cuentas';
import { Pregunta, PreguntaPareja, PreguntaParecido, PreguntaPropia } from './Pregunta';

/** Última opción de las listas de cuentas. */
const CUENTA_NUEVA = 'nueva';

function medioPara(cuenta: Cuenta | undefined, movimientos: Movimiento[]): Medio | null {
  if (!cuenta) return null;
  const ultimo = movimientos.filter((m) => m.cuentaId === cuenta.id && m.medio).sort(compararRecientes)[0];
  return ultimo?.medio ?? MEDIO_HABITUAL[cuenta.tipo];
}

function borradorNuevo(datos: Datos, consulta: URLSearchParams): Borrador {
  const recurrente = datos.recurrentes.find((r) => r.id === consulta.get('recurrente'));
  if (recurrente) return { ...borradorRecurrente(recurrente, datos.movimientos), hora: enBogota().hora };
  const repetido = datos.movimientos.find((m) => m.id === consulta.get('repetir'));
  if (repetido) {
    const activa = (id: string | null) => datos.cuentas.some((c) => c.id === id && !c.archivada);
    const categoria = datos.categorias.find((c) => c.id === repetido.categoriaId && !c.archivada);
    return {
      ...borradorDe(repetido, datos.movimientos), ...enBogota(), vinculoId: null, recurrenteId: null, categoriaId: categoria?.id ?? null,
      cuentaId: activa(repetido.cuentaId) ? repetido.cuentaId : '', cuentaDestinoId: activa(repetido.cuentaDestinoId) ? repetido.cuentaDestinoId : null,
    };
  }
  const vinculo = datos.movimientos.find((m) => m.id === consulta.get('gasto'));
  const activas = datos.cuentas.filter((c) => !c.archivada).sort(porOrden);
  const reciente = [...datos.movimientos].sort((a, b) => b.creado.localeCompare(a.creado))
    .find((m) => activas.some((c) => c.id === m.cuentaId));
  /** Registrar el pago de una tarjeta, desde la cuenta con la que la pagaste la última vez. */
  const tarjeta = activas.find((c) => c.id === consulta.get('pagar'));
  const propias = activas.filter((c) => c.tipo !== 'tarjeta');
  const pagador = tarjeta && (propias.find((c) => c.id === [...datos.movimientos].sort(compararRecientes)
    .find((m) => m.tipo === 'transferencia' && m.cuentaDestinoId === tarjeta.id && propias.some((p) => p.id === m.cuentaId))?.cuentaId)
    ?? propias.find((c) => c.tipo === 'banco') ?? propias[0]);
  const cuenta = pagador ?? activas.find((c) => c.id === (consulta.get('cuenta') ?? vinculo?.cuentaId ?? reciente?.cuentaId)) ?? activas[0];
  return {
    tipo: tarjeta ? 'transferencia' : vinculo ? 'devolucion' : 'gasto', monto: 0, ...enBogota(), categoriaId: null, contraparte: '',
    medio: medioPara(cuenta, datos.movimientos), cuentaId: cuenta?.id ?? '', cuentaDestinoId: tarjeta?.id ?? null, nota: '', cuotas: null,
    vinculoId: vinculo?.id ?? null, motivoDevolucion: 'comercio', clasePrestamo: 'preste', comision: 0, gmf: 0, fijo: false, etiquetas: [], recurrenteId: null,
  };
}

function borradorDe(m: Movimiento, movimientos: Movimiento[]): Borrador {
  const { comision, gmf } = cargosDe(movimientos, m.id);
  return {
    ...m, motivoDevolucion: m.motivoDevolucion ?? 'comercio', clasePrestamo: m.clasePrestamo ?? 'preste',
    comision: comision?.monto ?? 0, gmf: gmf?.monto ?? 0,
  };
}

const VERBO: Record<TipoMovimiento, string> = {
  gasto: 'Guardar gasto', ingreso: 'Guardar ingreso', transferencia: 'Guardar transferencia',
  devolucion: 'Guardar devolución', prestamo: 'Guardar préstamo', ajuste: 'Guardar ajuste',
};
const GUARDADO: Record<TipoMovimiento, string> = {
  gasto: 'Gasto guardado.', ingreso: 'Ingreso guardado.', transferencia: 'Transferencia guardada.',
  devolucion: 'Devolución guardada.', prestamo: 'Préstamo guardado.', ajuste: 'Ajuste guardado.',
};

export function Formulario({ id, consulta }: { id?: string; consulta: URLSearchParams }) {
  const datos = useDatos();
  const original = id ? (datos.movimientos.find((m) => m.id === id) ?? null) : null;
  if (id && !original) {
    return (
      <main class="pantalla">
        <Vacio><p>Este movimiento ya no existe.</p><a class="boton" href="#/movimientos">Ver movimientos</a></Vacio>
      </main>
    );
  }
  return <Editor key={id ?? 'nuevo'} original={original} datos={datos} consulta={consulta} />;
}

/** El mismo formulario, con los datos leídos del pago o del SMS para confirmarlos o corregirlos. */
export function Clasificar({ id }: { id: string }) {
  const datos = useDatos();
  const detectado = datos.detectados.find((d) => d.id === id && d.estado === 'pendiente');
  if (!detectado) {
    return (
      <main class="pantalla">
        <Vacio><p>Este movimiento ya no está pendiente.</p><a class="boton" href="#/pendientes">Ver por clasificar</a></Vacio>
      </main>
    );
  }
  return <Editor key={id} original={null} datos={datos} detectado={detectado} />;
}

function Editor({ original, datos, consulta, detectado }: {
  original: Movimiento | null; datos: Datos; consulta?: URLSearchParams; detectado?: Detectado;
}) {
  const [b, setB] = useState<Borrador>(() => (
    original ? borradorDe(original, datos.movimientos)
      : detectado ? borradorDetectado(detectado, datos)
        : borradorNuevo(datos, consulta ?? new URLSearchParams())));
  /** El monto de la última parte es siempre lo que falta para completar el total. */
  const [partes, setPartes] = useState<Parte[] | null>(null);
  const [errores, setErrores] = useState<Errores>({});
  /** El aviso del otro banco, si esto fue una transferencia entre cuentas propias. */
  const [pareja, setPareja] = useState<Detectado | null>(null);
  const [teclado, setTeclado] = useState(!original && !b.monto && (!detectado || faltaMonto(detectado)));
  /** Lo digitado en el teclado, con su coma. Si el monto cambia por otro lado, manda el monto. */
  const [digitado, setDigitado] = useState('');
  const escrito = escritoAMonto(digitado) === b.monto ? digitado : montoAEscrito(b.monto);
  /** El 4x1000 sigue al monto y a la cuenta hasta que lo quites o lo escribas tú. */
  const [gmfPropio, setGmfPropio] = useState(() => !!original && b.gmf !== gmfAutomatico(b, datos, original));
  const gmfCuenta = gmfAutomatico(b, datos, original);
  const gmf = gmfPropio ? b.gmf : gmfCuenta;
  const [hoja, setHoja] = useState<'categoria' | 'gasto' | 'eliminar' | null>(null);
  /** Para cuál campo se está creando una cuenta. */
  const [creando, setCreando] = useState<{ campo: 'cuentaId' | 'cuentaDestinoId'; propuesta?: CuentaPropuesta } | null>(null);
  const [verMas, setVerMas] = useState(!!(b.nota || b.comision || (gmfPropio && b.gmf) || b.fijo));
  const recurrente = datos.recurrentes.find((r) => r.id === (original ? original.recurrenteId : b.recurrenteId));
  /** Hasta que las cambies, siguen al comercio que escribas. */
  const [misEtiquetas, setMisEtiquetas] = useState<string[] | null>(original || (!detectado && b.etiquetas.length) ? b.etiquetas : null);
  const guardando = useRef(false);
  const abierto = useRef(true);
  useEffect(() => () => { abierto.current = false; }, []);
  const cuerpo = useRef<HTMLDivElement>(null);
  // Si el aviso no trae el valor, es lo único que falta: queda a la vista, encima del teclado.
  useLayoutEffect(() => {
    if (detectado && faltaMonto(detectado)) cuerpo.current?.querySelector('.monto')?.scrollIntoView({ block: 'center' });
  }, []);
  const cambiar = (parcial: Partial<Borrador>) => {
    setB((previo) => ({ ...previo, ...parcial }));
    setErrores({});
  };

  // El teclado del iPhone tapa la parte de abajo: la pantalla se ajusta a lo que queda visible.
  useEffect(() => {
    const vista = window.visualViewport;
    if (!vista) return;
    const ajustar = () => {
      const raiz = document.documentElement.style;
      raiz.setProperty('--alto-visible', `${vista.height}px`);
      raiz.setProperty('--corrimiento', `${vista.offsetTop}px`);
    };
    ajustar();
    vista.addEventListener('resize', ajustar);
    vista.addEventListener('scroll', ajustar);
    return () => {
      vista.removeEventListener('resize', ajustar);
      vista.removeEventListener('scroll', ajustar);
    };
  }, []);

  const saldos = useMemo(() => calcularSaldos(datos.cuentas, datos.movimientos), [datos]);
  const devuelto = useMemo(() => devueltoPorGasto(datos.movimientos), [datos]);
  const cuentas = datos.cuentas
    .filter((c) => !c.archivada || c.id === b.cuentaId || c.id === b.cuentaDestinoId)
    .sort(porOrden);
  const opcionesCuenta = [
    ...cuentas.map((c) => ({ valor: c.id, texto: `${c.nombre} (${formatearPesos(saldos.get(c.id) ?? 0)})` })),
    { valor: CUENTA_NUEVA, texto: 'Nueva cuenta…' },
  ];
  const cuenta = cuentas.find((c) => c.id === b.cuentaId);
  const conCategoria = b.tipo === 'gasto' || b.tipo === 'ingreso';
  const pagaTarjeta = esPagoDeTarjeta(b, cuentas);
  const categorias = datos.categorias
    .filter((c) => c.tipo === b.tipo && (!c.archivada || c.id === b.categoriaId))
    .sort(porNombre);
  const sugerida = conCategoria && b.contraparte
    ? sugerir(datos.movimientos, datos.categorias, b.tipo as 'gasto' | 'ingreso', b.contraparte)
    : null;
  const coincidencias = conCategoria || b.tipo === 'prestamo' ? buscarContrapartes(datos.movimientos, b.contraparte) : [];
  const etiquetas = useMemo(
    () => misEtiquetas ?? (b.tipo === 'gasto' ? etiquetasPara(datos.movimientos, b.contraparte, !!detectado && nombraComercio(detectado)) : []),
    [misEtiquetas, b.tipo, b.contraparte, datos],
  );
  const gastoOriginal = datos.movimientos.find((m) => m.id === b.vinculoId);
  const sale = saleDinero(b);
  const cambiarGmf = (valor: number) => { setGmfPropio(true); cambiar({ gmf: valor }); };
  const reembolsos = original ? datos.movimientos.filter((m) => m.tipo === 'devolucion' && m.vinculoId === original.id) : [];

  const elegirTipo = (tipo: TipoMovimiento) => {
    const categoria = datos.categorias.find((c) => c.id === b.categoriaId);
    const cruza = !!detectado && (tipo === 'transferencia') !== (b.tipo === 'transferencia');
    cambiar({
      tipo, categoriaId: categoria?.tipo === tipo ? b.categoriaId : null,
      ...(cruza && tipo === 'transferencia' && cuentasPropias(detectado, datos, b.cuentaId)),
      // Si el dinero entró, en una transferencia la cuenta conocida era la de destino.
      ...(cruza && tipo !== 'transferencia' && entra(detectado) && { cuentaId: b.cuentaDestinoId ?? '', cuentaDestinoId: null }),
    });
    if (tipo !== b.tipo) {
      setPartes(null);
      setPareja(null);
    }
  };
  const elegirCuenta = (cuentaId: string) => {
    const nueva = datos.cuentas.find((c) => c.id === cuentaId);
    cambiar({ cuentaId, medio: detectado ? b.medio : medioPara(nueva, datos.movimientos), cuotas: nueva?.tipo === 'tarjeta' ? b.cuotas : null });
  };
  /** Todas las listas de cuentas terminan en «Nueva cuenta…». */
  const alElegir = (campo: 'cuentaId' | 'cuentaDestinoId', elegir: (id: string) => void = (id) => cambiar({ [campo]: id })) =>
    (id: string) => (id === CUENTA_NUEVA ? setCreando({ campo }) : elegir(id));
  const usarNueva = (nueva: Cuenta) => cambiar(creando?.campo === 'cuentaDestinoId' ? { cuentaDestinoId: nueva.id }
    : { cuentaId: nueva.id, ...(conCategoria && !detectado && { medio: medioPara(nueva, datos.movimientos) }) });
  const elegirMedio = (medio: Medio) => {
    // Pagar en efectivo solo tiene sentido desde una cuenta de efectivo.
    const efectivo = cuentas.find((c) => c.tipo === 'efectivo');
    const cambia = medio === 'efectivo' && cuenta?.tipo !== 'efectivo' && efectivo;
    cambiar({ medio, ...(cambia ? { cuentaId: efectivo.id, cuotas: null } : {}) });
  };

  const completas = conCategoria && partes
    ? partes.map((p, i) => (i < partes.length - 1 ? p : { ...p, monto: b.monto - partes.slice(0, -1).reduce((t, x) => t + x.monto, 0) }))
    : null;
  const cambiarParte = (i: number, parcial: Partial<Parte>) => {
    setPartes(partes!.map((p, j) => (j === i ? { ...p, ...parcial } : p)));
    setErrores({});
  };

  const guardar = async () => {
    if (guardando.current) return;
    const listo = { ...b, etiquetas, gmf: sale ? gmf : 0 };
    const guardado = completas ? guardarDividido(listo, completas, datos) : guardarMovimiento(listo, datos, original);
    const resultado = detectado ? clasificar(detectado, guardado, pareja) : guardado;
    if (!resultado.ok) {
      setErrores(resultado.errores);
      setTeclado(!!resultado.errores.monto && b.tipo !== 'ajuste');
      if (resultado.errores.cargos) setVerMas(true);
      requestAnimationFrame(() => cuerpo.current?.querySelector('.error')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      return;
    }
    guardando.current = true;
    // El que venía a registrar ya quedó hecho: pasa a la fecha que sigue.
    const extra = recurrente && !original ? omitir(recurrente) : [];
    const ok = await aplicar([...resultado.cambios, ...extra], original ? 'Cambios guardados.' : GUARDADO[b.tipo]);
    guardando.current = false;
    if (ok && abierto.current) volver(detectado && 'pendientes');
  };
  const noEsMio = async () => {
    if (detectado && await aplicar(descartar(detectado), 'Movimiento descartado.')) volver('pendientes');
  };
  const eliminar = async () => {
    setHoja(null);
    if (original && await aplicar(eliminarMovimiento(original, datos.movimientos), 'Movimiento eliminado.')) volver('movimientos');
  };

  const sinParecidos = !!detectado && !pareja && !parecidos(detectado, datos).length;
  const posiblePareja = sinParecidos ? parejaPropia(detectado!, datos) : null;
  const motivoPropia = sinParecidos && b.tipo !== 'transferencia' ? parecePropia(detectado!, datos) : null;
  // El banco del aviso todavía no está en Cuentas: se puede crear aquí mismo.
  const ladoPropio = b.tipo === 'transferencia' && detectado && entra(detectado) ? 'cuentaDestinoId' : 'cuentaId';
  const otroLado = ladoPropio === 'cuentaId' ? 'cuentaDestinoId' : 'cuentaId';
  const porCrear = [
    [ladoPropio, detectado ? cuentaPorCrear(detectado, datos) : null],
    [otroLado, pareja ? cuentaPorCrear(pareja, datos) : detectado && b.tipo === 'transferencia' ? destinoPorCrear(detectado, datos) : null],
  ] as const;
  const botonesCrear = porCrear.flatMap(([campo, propuesta]) => (
    propuesta && !b[campo] ? [<button key={campo} type="button" class="boton ancho" onClick={() => setCreando({ campo, propuesta })}><Plus size={18} /> Crear cuenta {propuesta.nombre}</button>] : []));
  const segmento = b.tipo === 'devolucion' || b.tipo === 'prestamo' ? 'otro' : b.tipo;
  return (
    <main class="formulario">
      <header class="encabezado">
        <button type="button" class="icono" aria-label="Cerrar sin guardar" onClick={() => volver()}><X size={24} /></button>
        <h1>{original ? 'Editar movimiento' : detectado ? 'Clasificar' : 'Nuevo movimiento'}</h1>
        {original && <button type="button" class="icono peligro" aria-label="Eliminar movimiento" onClick={() => setHoja('eliminar')}><Trash2 size={22} /></button>}
      </header>

      <div class="formulario-cuerpo" ref={cuerpo}>
        {detectado && (
          <>
            <Pregunta d={detectado} respuestaPerdida={!!detectado.respuesta && !categoriaRespondida(detectado, datos)} />
            {parecidos(detectado, datos).slice(0, 1).map((p) => (
              <PreguntaParecido key={p.otro.id} d={detectado} parecido={p} datos={datos} onResuelto={(queda) => { if (queda !== detectado.id) volver('pendientes'); }} />
            ))}
            {posiblePareja && <PreguntaPareja d={detectado} otro={posiblePareja} onSi={() => { setPartes(null); setPareja(posiblePareja); cambiar(borradorPareja(detectado, posiblePareja, datos)); }} />}
            {motivoPropia && <PreguntaPropia d={detectado} motivo={motivoPropia} onSi={() => elegirTipo('transferencia')} />}
            {pareja && <p class="ayuda">Al guardar se resuelven los dos avisos con una sola transferencia.</p>}
            <div class="fichas" role="group" aria-label="Otras opciones">
              {b.tipo !== 'transferencia' && <button type="button" onClick={() => elegirTipo('transferencia')}>Es entre mis cuentas</button>}
              <button type="button" class="peligro" onClick={noEsMio}>Descartar</button>
            </div>
          </>
        )}
        {b.tipo !== 'ajuste' && (
          <Segmentado
            etiqueta="Tipo de movimiento" valor={segmento}
            opciones={[
              { valor: 'gasto', texto: 'Gasto' }, { valor: 'ingreso', texto: 'Ingreso' },
              { valor: 'transferencia', texto: 'Transferir' }, { valor: 'otro', texto: 'Otro' },
            ]}
            onCambio={(v) => elegirTipo(v === 'otro' ? (segmento === 'otro' ? b.tipo : 'devolucion') : v as TipoMovimiento)}
          />
        )}
        {errores.tipo && <p class="error" role="alert">{errores.tipo}</p>}

        {segmento === 'otro' && (
          <div class="fichas" role="group" aria-label="Clase de movimiento">
            <button type="button" aria-pressed={b.tipo === 'devolucion' && b.motivoDevolucion === 'comercio'}
              onClick={() => cambiar({ tipo: 'devolucion', motivoDevolucion: 'comercio' })}>{NOMBRE_MOTIVO.comercio}</button>
            <button type="button" aria-pressed={b.tipo === 'devolucion' && b.motivoDevolucion === 'compartido'}
              onClick={() => cambiar({ tipo: 'devolucion', motivoDevolucion: 'compartido' })}>{NOMBRE_MOTIVO.compartido}</button>
            {CLASES_PRESTAMO.map((clase) => (
              <button key={clase} type="button" aria-pressed={b.tipo === 'prestamo' && b.clasePrestamo === clase}
                onClick={() => cambiar({ tipo: 'prestamo', clasePrestamo: clase })}>{NOMBRE_CLASE_PRESTAMO[clase]}</button>
            ))}
          </div>
        )}

        {b.tipo === 'ajuste' ? (
          <CampoSaldo etiqueta="Ajuste" valor={b.monto} onCambio={(monto) => cambiar({ monto })} esTarjeta={cuenta?.tipo === 'tarjeta'} />
        ) : (
          <button type="button" class={`monto ${teclado ? 'activo' : ''} ${escrito ? '' : 'vacio'}`} aria-label={`Monto ${mostrarEscrito(escrito)}. Cambiar`} onClick={() => setTeclado(true)}>
            <span class="cifra">{teclado ? mostrarEscrito(escrito) : formatearPesos(b.monto)}</span>
          </button>
        )}
        {errores.monto && <p class="error centrado" role="alert">{errores.monto}</p>}

        {b.tipo === 'transferencia' && (
          <>
            <div class="grupo">
              <Selector etiqueta="Sale de" valor={b.cuentaId || null} opciones={opcionesCuenta} onCambio={alElegir('cuentaId')} error={errores.cuenta} />
              <Selector etiqueta="Entra a" valor={b.cuentaDestinoId} opciones={opcionesCuenta} onCambio={alElegir('cuentaDestinoId')} error={errores.destino} />
            </div>
            {botonesCrear}
            {cuentas.length < 2 ? (
              <>
                <p class="ayuda">Necesitas las dos cuentas en la app: la que envía y la que recibe. Tienes solo {cuentas[0]?.nombre ?? 'una'}.</p>
                {!botonesCrear.length && <button type="button" class="boton ancho" onClick={() => setCreando({ campo: b.cuentaId ? 'cuentaDestinoId' : 'cuentaId' })}><Plus size={18} /> Agregar cuenta</button>}
              </>
            ) : (
              <div class="ayuda con-boton">
                <span>
                  {b.cuentaDestinoId && <strong>{describirTransferencia(cuenta, cuentas.find((c) => c.id === b.cuentaDestinoId))}. </strong>}
                  {pagaTarjeta ? 'Cuenta en tus gastos, porque sale de tu cuenta, y baja lo que debes.'
                    : <>Es dinero tuyo que cambia de cuenta: no cuenta como gasto ni ingreso{entrePropiasSinGmf(b, cuentas) && ', y desde 2027 no paga 4x1000'}.</>}
                </span>
                {b.cuentaDestinoId && (
                  <button type="button" class="boton" aria-label="Invertir cuentas"
                    onClick={() => cambiar({ cuentaId: b.cuentaDestinoId!, cuentaDestinoId: b.cuentaId })}><ArrowDownUp size={18} /></button>
                )}
              </div>
            )}
          </>
        )}

        {b.tipo === 'devolucion' && (
          <div class="grupo">
            <Campo etiqueta="Gasto original" error={errores.vinculo}>
              <button type="button" class="valor" onClick={() => { setTeclado(false); setHoja('gasto'); }}>
                {gastoOriginal ? `${describir(gastoOriginal, datos).titulo} · ${formatearPesos(gastoOriginal.monto)}` : 'Elegir gasto'}
              </button>
            </Campo>
            <Selector etiqueta="Entra a" valor={b.cuentaId || null} opciones={opcionesCuenta} onCambio={alElegir('cuentaId')} error={errores.cuenta} />
          </div>
        )}
        {b.tipo === 'devolucion' && <p class="ayuda">Reduce el gasto original en su mes. No cuenta como ingreso.</p>}

        {(conCategoria || b.tipo === 'prestamo') && (
          <div class="grupo">
            <CampoTexto
              etiqueta={b.tipo === 'ingreso' ? 'De quién' : b.tipo === 'prestamo' ? 'Persona' : 'Dónde o a quién'}
              placeholder={b.tipo === 'prestamo' ? 'Nombre' : 'Comercio o persona'} maxLength={80}
              value={b.contraparte} error={errores.contraparte}
              onFocus={() => setTeclado(false)} onCambio={(contraparte) => cambiar({ contraparte })}
            />
            {coincidencias.length > 0 && normalizar(b.contraparte).length > 0 && !teclado && (
              <div class="fichas" role="group" aria-label="Usados antes">
                {coincidencias.map((c) => <button key={c} type="button" onClick={() => cambiar({ contraparte: c })}>{c}</button>)}
              </div>
            )}
          </div>
        )}

        {sugerida && !partes && sugerida.categoria.id !== b.categoriaId && (
          <button type="button" class="sugerencia" onClick={() => cambiar({ categoriaId: sugerida.categoria.id })}>
            <Ficha icono={sugerida.categoria.icono} color={sugerida.categoria.color} tam={36} />
            <span><strong>¿{sugerida.categoria.nombre}?</strong><small>La usaste la última vez con {sugerida.con}</small></span>
            <b>Usar</b>
          </button>
        )}
        {conCategoria && !completas && (
          <ElegirCategoria
            key={b.tipo} categorias={categorias} elegida={b.categoriaId} error={errores.categoria}
            onElegir={(categoriaId) => cambiar({ categoriaId })} onNueva={() => setHoja('categoria')}
          />
        )}
        {conCategoria && !original && !completas && b.monto > 0 && !teclado && (
          <button type="button" class="enlace" onClick={() => setPartes([{ categoriaId: b.categoriaId, monto: 0 }, { categoriaId: null, monto: 0 }])}>
            <Split size={18} aria-hidden="true" /> Dividir en varias categorías
          </button>
        )}
        {completas && (
          <section class="partes" aria-label="Partes">
            {completas.map((p, i) => (
              <div class="grupo" key={i}>
                <SelectorCategoria etiqueta={`Parte ${i + 1}`} tipo={b.tipo as Categoria['tipo']} valor={p.categoriaId} categorias={categorias} onCambio={(categoriaId) => cambiarParte(i, { categoriaId })} />
                {i < completas.length - 1
                  ? <CampoMonto etiqueta="Monto" valor={p.monto} onCambio={(monto) => cambiarParte(i, { monto })} />
                  : <Campo etiqueta="El resto"><span class={`resto cifra ${p.monto > 0 ? '' : 'error'}`}>{formatearPesos(p.monto)}</span></Campo>}
              </div>
            ))}
            {errores.partes && <p class="error" role="alert">{errores.partes}</p>}
            <div class="botonera">
              <button type="button" class="boton" onClick={() => setPartes([...partes!.slice(0, -1), { categoriaId: null, monto: 0 }, partes![partes!.length - 1]!])}><Plus size={18} /> Otra parte</button>
              <button type="button" class="boton" onClick={() => { setPartes(null); setErrores({}); }}>No dividir</button>
            </div>
          </section>
        )}

        {conCategoria && !original?.cargo && !teclado && <CampoEtiquetas etiquetas={etiquetas} onCambio={setMisEtiquetas} />}

        {(conCategoria || b.tipo === 'prestamo') && (
          <div class="grupo">
            <Selector etiqueta="Cuenta" valor={b.cuentaId || null} opciones={opcionesCuenta} onCambio={alElegir('cuentaId', elegirCuenta)} error={errores.cuenta} />
            {conCategoria && (
              <Selector etiqueta="Medio" valor={b.medio} onCambio={elegirMedio} opciones={MEDIOS.map((m) => ({ valor: m, texto: NOMBRE_MEDIO[m] }))} />
            )}
            {b.tipo === 'gasto' && cuenta?.tipo === 'tarjeta' && (
              <CampoTexto etiqueta="Cuotas" inputMode="numeric" placeholder="1" maxLength={2} value={b.cuotas ? String(b.cuotas) : ''}
                error={errores.cuotas} onFocus={() => setTeclado(false)} onCambio={(t) => cambiar({ cuotas: Number(t.replace(/\D/g, '')) || null })} />
            )}
          </div>
        )}
        {b.tipo !== 'transferencia' && botonesCrear}
        {gmfCuenta > 0 && (
          <div class="ayuda con-boton">
            <span>{gmf > 0 ? <>{cuenta?.exentaGmf && 'Pasaste el tope exento del mes. '}Más el 4x1000: <strong class="cifra">{formatearPesos(gmf)}</strong></> : 'Se guarda sin 4x1000.'}</span>
            {gmf > 0
              ? <button type="button" class="boton" aria-label="Quitar 4x1000" onClick={() => cambiarGmf(0)}>Quitar</button>
              : <button type="button" class="boton" aria-label="Agregar 4x1000" onClick={() => setGmfPropio(false)}>Agregar</button>}
          </div>
        )}
        {b.tipo === 'gasto' && cuenta?.tipo === 'tarjeta' && <p class="ayuda">Queda en tu tarjeta y cuenta en tus gastos cuando la pagues.{(b.cuotas ?? 0) > 1 && ' La deuda sube completa hoy; las cuotas quedan como dato.'}</p>}

        <div class="grupo">
          <Campo etiqueta="Fecha" error={errores.fecha}>
            <div class="fecha">
              {/* La de un aviso la dice el banco: no hace falta el botón rápido. */}
              {!detectado && (b.fecha === hoy()
                ? <button type="button" onClick={() => cambiar({ fecha: sumarDias(hoy(), -1) })}>¿Fue ayer?</button>
                : <button type="button" onClick={() => cambiar({ fecha: hoy() })}>Poner hoy</button>)}
              <input type="date" aria-label="Fecha" max={hoy()} value={b.fecha} onChange={(e) => cambiar({ fecha: e.currentTarget.value })} />
            </div>
          </Campo>
          <Campo etiqueta="Hora">
            <div class="fecha">
              <input type="time" aria-label="Hora" value={b.hora} onChange={(e) => cambiar({ hora: e.currentTarget.value || SIN_HORA })} />
            </div>
          </Campo>
        </div>

        {!verMas ? (
          <button type="button" class="enlace" onClick={() => { setTeclado(false); setVerMas(true); }}>
            {b.tipo === 'gasto' ? 'Gasto fijo, nota, comisión o 4x1000' : admiteCargos(b.tipo) ? 'Agregar nota, comisión o 4x1000' : 'Agregar nota'}
          </button>
        ) : (
          <div class="grupo">
            {b.tipo === 'gasto' && (
              <label class="interruptor">
                <span><strong>Gasto fijo</strong><small>Suma al total, pero no descuenta del presupuesto</small></span>
                <input type="checkbox" role="switch" checked={b.fijo} onChange={(e) => cambiar({ fijo: e.currentTarget.checked })} />
              </label>
            )}
            <CampoTexto etiqueta="Nota" placeholder="Opcional" maxLength={300} value={b.nota} onFocus={() => setTeclado(false)} onCambio={(nota) => cambiar({ nota })} />
            {admiteCargos(b.tipo) && <CampoMonto etiqueta="Comisión" valor={b.comision} onCambio={(comision) => cambiar({ comision })} />}
            {admiteCargos(b.tipo) && sale && (
              <>
                <CampoMonto etiqueta="4x1000" valor={gmf} onCambio={cambiarGmf} error={errores.cargos} />
                {b.monto > 0 && gmf !== calcularGmf(b.monto) && (
                  <button type="button" class="enlace" onClick={() => cambiarGmf(calcularGmf(b.monto))}>
                    Calcular 4x1000: {formatearPesos(calcularGmf(b.monto))}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {recurrente && (
          <p class="ayuda">
            {original ? <>Es de tu recurrente <a href="#/recurrentes">{recurrente.contraparte}</a>.</>
              : `Al guardar, el próximo queda para el ${fechaCorta(siguienteFecha(recurrente.proxima, recurrente.frecuencia, recurrente.dia))}.`}
          </p>
        )}
        {original?.enSaldo === 0 && <p class="ayuda">Viene de un extracto: está en tu historial y en tus estadísticas, pero no cambia el saldo de la cuenta.</p>}
        {original && (original.tipo === 'gasto' || original.tipo === 'ingreso') && !original.cargo && !recurrente && (
          <button type="button" class="boton ancho" onClick={() => ir(`recurrentes?desde=${original.id}`)}><CalendarClock size={18} /> Volverlo recurrente</button>
        )}
        {original && (original.tipo === 'gasto' || original.tipo === 'ingreso' || original.tipo === 'transferencia') && !original.cargo && (
          <button type="button" class="boton ancho" onClick={() => ir(`nuevo?repetir=${original.id}`)}><Repeat size={18} /> Repetir con fecha de hoy</button>
        )}
        {original?.tipo === 'gasto' && (
          <section>
            <div class="seccion"><h2>Devoluciones</h2></div>
            {reembolsos.length > 0 && (
              <div class="grupo">{reembolsos.map((m) => <FilaMovimiento key={m.id} m={m} datos={datos} devuelto={devuelto} conFecha />)}</div>
            )}
            {(devuelto.get(original.id) ?? 0) < original.monto && (
              <button type="button" class="boton ancho" onClick={() => ir(`nuevo?gasto=${original.id}`)}><Plus size={18} /> Registrar devolución</button>
            )}
          </section>
        )}
      </div>

      <footer class="formulario-pie">
        {teclado && b.tipo !== 'ajuste' && <Teclado escrito={escrito} onCambio={(t) => { setDigitado(t); cambiar({ monto: escritoAMonto(t) }); }} onListo={() => setTeclado(false)} />}
        <button type="button" class="boton principal ancho" onClick={guardar}>{original ? 'Guardar cambios' : VERBO[b.tipo]}</button>
      </footer>

      {hoja === 'categoria' && conCategoria && (
        <FormCategoria tipo={b.tipo as Categoria['tipo']} onCerrar={() => setHoja(null)} onGuardada={(c) => { cambiar({ categoriaId: c.id }); setHoja(null); }} />
      )}
      {creando && <FormCuenta propuesta={creando.propuesta} onCreada={usarNueva} onCerrar={() => setCreando(null)} />}
      {hoja === 'gasto' && (
        <ElegirGasto datos={datos} onCerrar={() => setHoja(null)} onElegir={(m) => { cambiar({ vinculoId: m.id, cuentaId: (detectado && b.cuentaId) || m.cuentaId }); setHoja(null); }} />
      )}
      {hoja === 'eliminar' && original && (
        <Confirmar titulo="¿Eliminar este movimiento?" accion="Eliminar" peligro onSi={eliminar} onNo={() => setHoja(null)}>
          <p>{describir(original, datos).titulo} · {formatearPesos(original.monto)} · {fechaCorta(original.fecha)}</p>
          {dependientes(original.id, datos.movimientos).length > 0 && (
            <p>También se eliminarán {dependientes(original.id, datos.movimientos).length} movimientos ligados a este (comisiones, 4x1000 o devoluciones).</p>
          )}
        </Confirmar>
      )}
    </main>
  );
}

const VISIBLES = 7;

/** Rejilla para elegir categoría. */
export function ElegirCategoria({ categorias, elegida, error, completa, onElegir, onNueva }: {
  categorias: Categoria[]; elegida: string | null; error?: string; completa?: boolean; onElegir: (id: string) => void; onNueva: () => void;
}) {
  const [todas, setTodas] = useState(completa || categorias.length <= VISIBLES);
  const datos = datosActuales();
  // Mientras no las veas todas, salen las que más usas.
  const lista = useMemo(() => {
    if (todas) return categorias;
    const frecuentes = masUsadas(categorias, datos, hoy(), VISIBLES);
    const activa = categorias.find((c) => c.id === elegida);
    if (!activa || frecuentes.includes(activa)) return frecuentes;
    return [...masUsadas(categorias, datos, hoy(), VISIBLES - 1), activa].sort(porNombre);
  }, [todas, categorias, datos, elegida]);
  return (
    <div class="categorias" role="group" aria-label="Categoría">
      {error && <p class="error" role="alert">{error}</p>}
      {lista.map((c) => (
        <button key={c.id} type="button" aria-pressed={c.id === elegida} style={{ '--c': `var(--c-${c.color})` }} onClick={() => onElegir(c.id)}>
          <Ficha icono={c.icono} color={c.color} tam={40} /><span>{c.nombre}</span>
        </button>
      ))}
      {todas ? (
        <button type="button" onClick={onNueva}><span class="ficha hueca"><Plus size={20} aria-hidden="true" /></span><span>Nueva</span></button>
      ) : (
        <button type="button" onClick={() => setTodas(true)}><Ficha icono="puntos" color="gris" /><span>Ver todas</span></button>
      )}
    </div>
  );
}

function ElegirGasto({ datos, onElegir, onCerrar }: { datos: Datos; onElegir: (m: Movimiento) => void; onCerrar: () => void }) {
  const [texto, setTexto] = useState('');
  const devuelto = devueltoPorGasto(datos.movimientos);
  const lista = datos.movimientos
    .filter((m) => m.tipo === 'gasto' && (devuelto.get(m.id) ?? 0) < m.monto)
    .filter((m) => {
      const d = describir(m, datos);
      return normalizar(`${d.titulo} ${d.categoria} ${m.nota} ${montoAEscrito(m.monto)} ${formatearPesos(m.monto)}`).includes(normalizar(texto));
    })
    .sort(compararRecientes)
    .slice(0, 40);
  return (
    <Hoja titulo="¿Qué gasto te devolvieron?" onCerrar={onCerrar}>
      <div class="busqueda"><label><input type="search" placeholder="Buscar gasto" aria-label="Buscar gasto" value={texto} onInput={(e) => setTexto(e.currentTarget.value)} /></label></div>
      {lista.length === 0 && <Vacio><p>No hay gastos que coincidan. Si el gasto no está en la app, regístralo primero.</p></Vacio>}
      <div class="grupo">
        {lista.map((m) => {
          const d = describir(m, datos);
          return (
            <button key={m.id} type="button" class="fila" onClick={() => onElegir(m)}>
              <Ficha icono={d.icono} color={d.color} />
              <span class="fila-texto"><strong>{d.titulo}</strong><small>{fechaCorta(m.fecha)} · {d.categoria}</small></span>
              <span class="fila-monto cifra">{formatearPesos(m.monto - (devuelto.get(m.id) ?? 0))}</span>
            </button>
          );
        })}
      </div>
    </Hoja>
  );
}
