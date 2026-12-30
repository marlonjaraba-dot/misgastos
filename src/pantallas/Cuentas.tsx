import { useMemo, useState } from 'preact/hooks';
import { ArrowDown, ArrowUp, Plus } from 'lucide-preact';
import { calcularSaldos, compararRecientes, devueltoPorGasto, dineroEnCuentas, plegarCargos, saldosPrestamos } from '../dominio/calculos';
import { enBogota, hoy } from '../dominio/fechas';
import { compartenTope, topeExento, usoExento, UVT_BAJO_MONTO, UVT_MARCADA } from '../dominio/gmf';
import { formatearConSigno, formatearPesos } from '../dominio/montos';
import { NOMBRE_CUENTA } from '../dominio/nombres';
import { ajustarSaldo, mover, nombreRepetido, nuevoId, porOrden, usaCuenta } from '../dominio/operaciones';
import { COLORES, TIPOS_CUENTA, type Cambio, type Color, type Cuenta, type TipoCuenta } from '../dominio/tipos';
import { aplicar, useDatos } from '../datos/tienda';
import { CampoSaldo, CampoTexto, Confirmar, Encabezado, Hoja, Segmentado, Vacio } from '../ui/basicos';
import { FilaMovimiento } from '../ui/fila';
import { Ficha, IconoCuenta } from '../ui/iconos';
import { volver } from '../ui/ruta';

export function Cuentas({ crear }: { crear?: boolean }) {
  const datos = useDatos();
  const [creando, setCreando] = useState(!!crear);
  const [ordenando, setOrdenando] = useState(false);
  const saldos = calcularSaldos(datos.cuentas, datos.movimientos);
  const activas = datos.cuentas.filter((c) => !c.archivada).sort(porOrden);
  const archivadas = datos.cuentas.filter((c) => c.archivada).sort(porOrden);
  const { disponible, tarjetas, tieneTarjetas } = dineroEnCuentas(datos.cuentas, saldos);
  const prestamos = saldosPrestamos(datos.movimientos);
  const fila = (c: Cuenta) => (
    <a class="fila" href={`#/cuenta/${c.id}`}>
      <IconoCuenta cuenta={c} ficha />
      <span class="fila-texto"><strong>{c.nombre}</strong><small>{NOMBRE_CUENTA[c.tipo]}</small></span>
      <span class="fila-monto cifra">{formatearPesos(saldos.get(c.id) ?? 0)}</span>
    </a>
  );
  return (
    <main class="pantalla">
      <Encabezado titulo="Cuentas">
        {activas.length > 1 && <button type="button" class="enlace" onClick={() => setOrdenando(!ordenando)}>{ordenando ? 'Listo' : 'Ordenar'}</button>}
      </Encabezado>
      <dl class="totales">
        <div><dt>Disponible</dt><dd class="cifra">{formatearPesos(disponible)}</dd></div>
        {tieneTarjetas && (
          <>
            <div><dt>Tarjetas de crédito</dt><dd class="cifra">{formatearPesos(tarjetas)}</dd></div>
            <div><dt>Después de pagarlas</dt><dd class="cifra">{formatearPesos(disponible + tarjetas)}</dd></div>
          </>
        )}
      </dl>
      <div class="grupo">
        {activas.map((c, i) => ordenando ? (
          <div key={c.id} class="fila-orden">
            <div class="fila"><IconoCuenta cuenta={c} ficha /><span class="fila-texto"><strong>{c.nombre}</strong></span></div>
            {([-1, 1] as const).map((paso) => (
              <button key={paso} type="button" class="icono" aria-label={`${paso < 0 ? 'Subir' : 'Bajar'} ${c.nombre}`}
                disabled={paso < 0 ? i === 0 : i === activas.length - 1}
                onClick={() => aplicar(mover(activas, c.id, paso).map((x): Cambio => ({ almacen: 'cuentas', ...x })))}>
                {paso < 0 ? <ArrowUp size={20} /> : <ArrowDown size={20} />}
              </button>
            ))}
          </div>
        ) : <div key={c.id}>{fila(c)}</div>)}
      </div>
      <button type="button" class="boton ancho" onClick={() => setCreando(true)}><Plus size={18} /> Agregar cuenta</button>

      {prestamos.length > 0 && (
        <section>
          <div class="seccion"><h2>Préstamos</h2></div>
          <div class="grupo">
            {prestamos.map((p) => (
              <div key={p.persona} class="fila">
                <Ficha icono="familia" color="mostaza" />
                <span class="fila-texto"><strong>{p.persona}</strong><small>{p.saldo > 0 ? 'Te debe' : 'Le debes'}</small></span>
                <span class="fila-monto cifra">{formatearPesos(Math.abs(p.saldo))}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {archivadas.length > 0 && (
        <section>
          <div class="seccion"><h2>Archivadas</h2></div>
          <div class="grupo atenuado">{archivadas.map((c) => <div key={c.id}>{fila(c)}</div>)}</div>
          <p class="ayuda">Su saldo no se suma en los totales.</p>
        </section>
      )}
      {creando && <FormCuenta onCerrar={() => { setCreando(false); if (crear) volver('cuentas'); }} />}
    </main>
  );
}

/** `propuesta` y `onCreada` sirven para crearla sin salir del movimiento que la necesita. */
export function FormCuenta({ cuenta = null, propuesta, onCreada, onCerrar }: {
  cuenta?: Cuenta | null; propuesta?: Partial<Pick<Cuenta, 'nombre' | 'tipo'>>; onCreada?: (c: Cuenta) => void; onCerrar: () => void;
}) {
  const datos = useDatos();
  const [nombre, setNombre] = useState(cuenta?.nombre ?? propuesta?.nombre ?? '');
  const [tipo, setTipo] = useState<TipoCuenta>(cuenta?.tipo ?? propuesta?.tipo ?? 'banco');
  const [saldoInicial, setSaldoInicial] = useState(cuenta?.saldoInicial ?? 0);
  const [color, setColor] = useState<Color>(cuenta?.color ?? COLORES[datos.cuentas.length % COLORES.length]!);
  const [exentaGmf, setExentaGmf] = useState(cuenta?.exentaGmf ?? false);
  const [bajoMonto, setBajoMonto] = useState(cuenta?.bajoMonto ?? false);
  const [error, setError] = useState('');
  const conGmf = tipo === 'banco' || tipo === 'billetera';
  const esBajoMonto = tipo === 'billetera' && bajoMonto;
  /** La norma da un solo tope por persona a las cuentas marcadas. */
  const otraMarcada = esBajoMonto ? undefined : datos.cuentas.find((c) => c.exentaGmf && !c.bajoMonto && !c.archivada && c.id !== cuenta?.id);

  const guardar = async () => {
    const limpio = nombre.trim();
    if (!limpio) return setError('Escribe un nombre.');
    if (nombreRepetido(datos.cuentas, limpio, cuenta?.id)) return setError('Ya tienes una cuenta con ese nombre.');
    const despues: Cuenta = {
      id: nuevoId(), archivada: false, creado: new Date().toISOString(),
      orden: Math.max(-1, ...datos.cuentas.map((c) => c.orden)) + 1,
      ...cuenta, nombre: limpio, tipo, saldoInicial, color, exentaGmf: conGmf && exentaGmf, bajoMonto: tipo === 'billetera' && exentaGmf && bajoMonto,
    };
    if (!await aplicar([{ almacen: 'cuentas', antes: cuenta, despues }], cuenta ? 'Cuenta actualizada.' : 'Cuenta creada.')) return;
    onCreada?.(despues);
    onCerrar();
  };
  return (
    <Hoja titulo={cuenta ? 'Editar cuenta' : 'Nueva cuenta'} onCerrar={onCerrar}>
      <Segmentado etiqueta="Tipo de cuenta" valor={tipo}
        onCambio={(t) => { setTipo(t); setSaldoInicial(0); }}
        opciones={TIPOS_CUENTA.map((t) => ({ valor: t, texto: t === 'tarjeta' ? 'T. crédito' : NOMBRE_CUENTA[t] }))} />
      <div class="grupo">
        <CampoTexto etiqueta="Nombre" placeholder={tipo === 'tarjeta' ? 'Mi tarjeta' : tipo === 'billetera' ? 'Mi billetera' : 'Mi cuenta'}
          maxLength={30} value={nombre} error={error} onCambio={(v) => { setNombre(v); setError(''); }} />
      </div>
      <CampoSaldo key={tipo} etiqueta={tipo === 'tarjeta' ? 'Deuda al empezar' : 'Saldo al empezar'} valor={saldoInicial} onCambio={setSaldoInicial} esTarjeta={tipo === 'tarjeta'} />
      <p class="ayuda">Es lo que {tipo === 'tarjeta' ? 'debías' : 'había'} antes {onCreada ? 'de este movimiento. Si no lo sabes, déjalo así y ajústalo después en Cuentas.' : 'del primer movimiento que registres en la app.'}</p>
      {conGmf && (
        <div class="grupo">
          <label class="interruptor">
            <span><strong>Exenta de 4x1000</strong><small>{exentaGmf ? `Hasta ${formatearPesos(topeExento({ bajoMonto: esBajoMonto }, hoy()))} al mes. Después se cobra solo sobre lo que pase` : 'La app lo suma a lo que salga de aquí. Desde 2027, no a lo que pases entre tus cuentas'}</small></span>
            <input type="checkbox" role="switch" checked={exentaGmf} onChange={(e) => setExentaGmf(e.currentTarget.checked)} />
          </label>
        </div>
      )}
      {conGmf && exentaGmf && tipo === 'billetera' && (
        <Segmentado etiqueta="Tope exento" valor={bajoMonto ? 'bajo' : 'marcada'} onCambio={(v) => setBajoMonto(v === 'bajo')}
          opciones={[{ valor: 'marcada', texto: `Marcada · ${UVT_MARCADA} UVT` }, { valor: 'bajo', texto: `Bajo monto · ${UVT_BAJO_MONTO} UVT` }]} />
      )}
      {conGmf && exentaGmf && otraMarcada && (
        <p class="ayuda">También marcaste {otraMarcada.nombre}. El tope es uno solo por persona, así que la app lo reparte entre las dos.</p>
      )}
      <h3>Color</h3>
      <div class="paleta" role="group" aria-label="Color">
        {COLORES.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={c === color} style={{ '--c': `var(--c-${c})` }} onClick={() => setColor(c)} />)}
      </div>
      <div class="acciones"><button type="button" class="boton principal" onClick={guardar}>{cuenta ? 'Guardar cambios' : 'Crear cuenta'}</button></div>
    </Hoja>
  );
}

export function DetalleCuenta({ id }: { id: string }) {
  const datos = useDatos();
  const [hoja, setHoja] = useState<'editar' | 'ajustar' | 'eliminar' | null>(null);
  const cuenta = datos.cuentas.find((c) => c.id === id);
  const devuelto = useMemo(() => devueltoPorGasto(datos.movimientos), [datos]);
  const lista = useMemo(() => plegarCargos(datos.movimientos.filter((m) => m.cuentaId === id || m.cuentaDestinoId === id)).sort(compararRecientes), [datos, id]);
  const [limite, setLimite] = useState(40);
  if (!cuenta) return <main class="pantalla"><Encabezado titulo="Cuenta" atras="cuentas" /><Vacio><p>Esta cuenta ya no existe.</p></Vacio></main>;

  const saldo = calcularSaldos(datos.cuentas, datos.movimientos).get(id) ?? 0;
  const enUso = usaCuenta(id, datos);
  const archivar = () => {
    setHoja(null);
    return aplicar([{ almacen: 'cuentas', antes: cuenta, despues: { ...cuenta, archivada: !cuenta.archivada } }], cuenta.archivada ? 'Cuenta restaurada.' : 'Cuenta archivada.');
  };
  const eliminar = async () => {
    setHoja(null);
    if (await aplicar([{ almacen: 'cuentas', antes: cuenta, despues: null }], 'Cuenta eliminada.')) volver('cuentas');
  };
  const unica = datos.cuentas.filter((c) => !c.archivada).length === 1 && !cuenta.archivada;
  return (
    <main class="pantalla">
      <Encabezado titulo={cuenta.nombre} atras="cuentas" />
      <div class="saldo">
        <small>{cuenta.tipo === 'tarjeta' ? (saldo < 0 ? 'Debes' : 'A tu favor') : 'Saldo'}</small>
        <span class="cifra">{formatearPesos(cuenta.tipo === 'tarjeta' ? Math.abs(saldo) : saldo)}</span>
        <small>{NOMBRE_CUENTA[cuenta.tipo]}{cuenta.exentaGmf ? ' · Exenta de 4x1000' : ''}{cuenta.archivada ? ' · Archivada' : ''}</small>
      </div>
      <div class="botonera">
        <button type="button" class="boton" onClick={() => setHoja('ajustar')}>Ajustar saldo</button>
        <button type="button" class="boton" onClick={() => setHoja('editar')}>Editar</button>
        {(!unica || cuenta.archivada) && (
          <button type="button" class="boton" onClick={() => (enUso || cuenta.archivada ? archivar() : setHoja('eliminar'))}>
            {cuenta.archivada ? 'Restaurar' : enUso ? 'Archivar' : 'Eliminar'}
          </button>
        )}
      </div>
      {cuenta.exentaGmf && <TopeExento cuenta={cuenta} />}
      <div class="seccion"><h2>Movimientos</h2></div>
      {lista.length === 0
        ? <Vacio><p>Todavía no hay movimientos en esta cuenta.</p>{!cuenta.archivada && <a class="boton" href={`#/nuevo?cuenta=${id}`}>Registrar uno</a>}</Vacio>
        : <div class="grupo">{lista.slice(0, limite).map((m) => <FilaMovimiento key={m.id} m={m} datos={datos} devuelto={devuelto} conFecha verDesde={id} />)}</div>}
      {lista.length > limite && <button type="button" class="boton ancho" onClick={() => setLimite(limite + 40)}>Mostrar más</button>}

      {hoja === 'editar' && <FormCuenta cuenta={cuenta} onCerrar={() => setHoja(null)} />}
      {hoja === 'ajustar' && <AjustarSaldo cuenta={cuenta} saldo={saldo} onCerrar={() => setHoja(null)} />}
      {hoja === 'eliminar' && (
        <Confirmar titulo={`¿Eliminar ${cuenta.nombre}?`} accion="Eliminar cuenta" peligro onSi={eliminar} onNo={() => setHoja(null)}>
          <p>No tiene movimientos, así que no se pierde ningún registro.</p>
        </Confirmar>
      )}
    </main>
  );
}

/** Cuánto queda este mes sin 4x1000. */
function TopeExento({ cuenta }: { cuenta: Cuenta }) {
  const datos = useDatos();
  const tope = topeExento(cuenta, hoy());
  const uso = usoExento(cuenta, hoy(), datos);
  const porcentaje = Math.floor((uso / tope) * 100);
  const otras = compartenTope(cuenta, datos.cuentas).filter((c) => c.id !== cuenta.id);
  return (
    <div class="grupo tope">
      <p>{uso <= tope
        ? <>Este mes te quedan <strong class="cifra">{formatearPesos(tope - uso)}</strong> sin 4x1000</>
        : <>Pasaste el tope por <strong class="cifra">{formatearPesos(uso - tope)}</strong>: a eso se le cobra el 4x1000</>}</p>
      <span class={`medidor nivel-${porcentaje >= 100 ? 100 : porcentaje >= 80 ? 80 : 0}`} role="img" aria-label={`${porcentaje} % usado`}>
        <i style={{ width: `${Math.min(100, porcentaje)}%` }} />
      </span>
      <small>Han salido {formatearPesos(uso)} de {formatearPesos(tope)}{otras.length > 0 && `, contando ${otras.map((c) => c.nombre).join(' y ')}`}</small>
    </div>
  );
}

function AjustarSaldo({ cuenta, saldo, onCerrar }: { cuenta: Cuenta; saldo: number; onCerrar: () => void }) {
  const [real, setReal] = useState(saldo);
  const diferencia = real - saldo;
  const guardar = async () => {
    const cambio = ajustarSaldo(cuenta, saldo, real, enBogota());
    if (!cambio || await aplicar([cambio], 'Saldo ajustado.')) onCerrar();
  };
  return (
    <Hoja titulo="Ajustar saldo" onCerrar={onCerrar}>
      <p class="texto">Escribe {cuenta.tipo === 'tarjeta' ? 'lo que debes' : 'lo que hay'} de verdad en {cuenta.nombre}. En la app aparece {formatearPesos(saldo)}.</p>
      <CampoSaldo etiqueta="Saldo real" valor={real} onCambio={setReal} esTarjeta={cuenta.tipo === 'tarjeta'} />
      <p class="ayuda">
        {diferencia ? `Se guardará un ajuste de ${formatearConSigno(diferencia)}. No cuenta como gasto ni ingreso.` : 'El saldo ya coincide.'}
      </p>
      <div class="acciones"><button type="button" class="boton principal" disabled={!diferencia} onClick={guardar}>Ajustar saldo</button></div>
    </Hoja>
  );
}
