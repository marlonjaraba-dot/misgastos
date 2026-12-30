import { useMemo, useRef, useState } from 'preact/hooks';
import { ArrowDownToLine, ChevronRight, CirclePlus, ClipboardPaste, ExternalLink, FlaskConical, ListChecks, MessageSquareText, Nfc, Plus, Smartphone, Tags, Trash2, WandSparkles } from 'lucide-preact';
import { releerPendientes } from '../dominio/bandeja';
import { etiquetaDia, horaCorta } from '../dominio/fechas';
import { categoriasParaAtajos } from '../dominio/importacion';
import { formatearPesos } from '../dominio/montos';
import { NOMBRE_DUDA, NOMBRE_OPERACION } from '../dominio/nombres';
import { nombreRepetido, nuevoId, porOrden } from '../dominio/operaciones';
import { ARCHIVO_CATEGORIAS, ARCHIVO_MOVIMIENTOS, CREAR_ATAJO, ENLACES, textoAtajo, type ClaseAtajo } from '../dominio/textosAtajos';
import { compilarFrase, EJEMPLOS_FICTICIOS, leerSms, NOMBRE_MOTIVO_IGNORAR, proponerFrase, reglaPara, type Lectura } from '../dominio/sms';
import { OPERACIONES, type Cambio, type Datos, type Frase, type ReglaBanco } from '../dominio/tipos';
import { aplicar, datosActuales, useDatos } from '../datos/tienda';
import { abrirAtajo } from '../ui/abrirAtajo';
import { avisar } from '../ui/avisos';
import { CampoTexto, Encabezado, Hoja, Segmentado, Selector } from '../ui/basicos';
import { Entregar } from '../ui/entregar';
import { ir } from '../ui/ruta';
import { recordarModo } from './Importar';

const GUIA = 'https://github.com/marlonjaraba-dot/misgastos/blob/main/docs/atajos.md';
/** Las categorías cambiaron desde la última vez que se guardó el archivo para Atajos. */
export const categoriasDesactualizadas = (datos: Datos): boolean =>
  datos.ajustes.categoriasEnAtajos !== null && datos.ajustes.categoriasEnAtajos !== categoriasParaAtajos(datos);

const guardarRegla = (antes: ReglaBanco | null, despues: ReglaBanco | null, mensaje: string): Promise<boolean> => {
  const datos = datosActuales();
  const id = (despues ?? antes)!.id;
  const reglas = [...datos.reglas.filter((r) => r.id !== id), ...(despues ? [despues] : [])];
  return aplicar([{ almacen: 'reglas', antes, despues } as Cambio, ...releerPendientes(datos, reglas)], mensaje);
};

export function Atajos() {
  const datos = useDatos();
  const [archivo, setArchivo] = useState<{ archivo: File; contenido: string } | null>(null);
  const [regla, setRegla] = useState<ReglaBanco | 'nueva' | null>(null);
  const [creando, setCreando] = useState(false);
  const reglas = [...datos.reglas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const { categoriasEnAtajos } = datos.ajustes;
  const cambio = categoriasDesactualizadas(datos);
  const preparar = () => {
    const contenido = categoriasParaAtajos(datosActuales());
    setArchivo({ archivo: new File([contenido], ARCHIVO_CATEGORIAS, { type: 'application/json' }), contenido });
  };
  return (
    <main class="pantalla">
      <Encabezado titulo="Atajos y SMS" atras="mas" />
      <p class="ayuda">Atajos guarda tus pagos de Apple Pay, los avisos del banco y lo que anotes desde el Centro de control en un archivo de tu iCloud Drive. MisGastos los trae cuando tocas Importar movimientos.</p>
      <div class="grupo">
        <a class="fila menu" href="#/empezar">
          <ListChecks size={22} aria-hidden="true" />
          <span class="fila-texto"><strong>Configurar paso a paso</strong><small>Un solo atajo para todos tus bancos</small></span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
        <button type="button" class="fila menu" onClick={() => setCreando(true)}>
          <WandSparkles size={22} aria-hidden="true" />
          <span class="fila-texto"><strong>Crear los atajos</strong><small>Por separado, uno por uno</small></span>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
        <a class="fila menu" href={GUIA} target="_blank" rel="noreferrer">
          <ExternalLink size={22} aria-hidden="true" />
          <span class="fila-texto"><strong>Guía de las automatizaciones</strong><small>Se abre en Safari, con internet</small></span>
          <ChevronRight size={20} aria-hidden="true" />
        </a>
      </div>

      <section>
        <div class="seccion"><h2>Al importar movimientos</h2></div>
        <Segmentado etiqueta="Al importar movimientos" valor={datos.ajustes.importar ?? 'archivo'} onCambio={recordarModo}
          opciones={[{ valor: 'archivo', texto: 'Tocar el archivo' }, { valor: 'atajo', texto: 'Copiar y pegar' }]} />
        <p class="ayuda">{datos.ajustes.importar === 'atajo'
          ? 'Se abre Atajos, copia los movimientos y vuelves a pegarlos. El iPhone pide permiso con un globo que dice Pegar.'
          : 'Se abre Archivos y tocas el tuyo. No sales de MisGastos ni aparece el globo de Pegar.'}</p>
      </section>

      <section>
        <div class="seccion"><h2>Categorías y cuentas para Atajos</h2></div>
        <p class={`estado ${cambio ? 'alerta' : ''}`}>
          <strong>{categoriasEnAtajos === null ? 'Todavía no has guardado el archivo' : cambio ? 'La lista cambió' : 'La lista está al día'}</strong>
          <span>{categoriasEnAtajos === null ? 'Atajos lo necesita para preguntarte la categoría y la cuenta.' : cambio ? 'Vuelve a guardar el archivo para que Atajos use tus categorías y cuentas actuales.' : 'Atajos pregunta con las mismas categorías y cuentas de la app.'}</span>
        </p>
        <button type="button" class="boton ancho" onClick={preparar}><Tags size={18} /> Preparar archivo de categorías</button>
      </section>

      <section>
        <div class="seccion"><h2>Reglas por banco</h2></div>
        <p class="ayuda">La app ya entiende frases comunes como «Compraste», «Transferiste» o «Recibiste». Agrega tu banco para fijar la cuenta o enseñarle una frase distinta.</p>
        <div class="grupo">
          {reglas.map((r) => (
            <button key={r.id} type="button" class="fila menu" onClick={() => setRegla(r)}>
              <span class="fila-texto">
                <strong>{r.nombre}</strong>
                <small>{[datos.cuentas.find((c) => c.id === r.cuentaId)?.nombre ?? 'Sin cuenta fija', r.frases.length === 1 ? '1 frase propia' : `${r.frases.length} frases propias`].join(' · ')}</small>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          ))}
          <a class="fila menu" href="#/probar-sms">
            <FlaskConical size={22} aria-hidden="true" />
            <span class="fila-texto"><strong>Probar un SMS</strong><small>Mira cómo se lee y ajusta la frase</small></span>
            <ChevronRight size={20} aria-hidden="true" />
          </a>
        </div>
        <button type="button" class="boton ancho" onClick={() => setRegla('nueva')}><Plus size={18} /> Agregar banco</button>
      </section>

      <section>
        <div class="seccion"><h2>Vaciar el archivo de movimientos</h2></div>
        <p class="ayuda">Hazlo de vez en cuando para que importar siga siendo rápido. Repetir una importación no duplica nada.</p>
        <ol class="pasos">
          <li>En <a href="#/pendientes">Por clasificar</a>, importa el archivo.</li>
          <li>Haz una <a href="#/copias">copia de seguridad</a>.</li>
          <li>Importa otra vez. Debe decir que no hay movimientos nuevos.</li>
          <li><span>En la app <strong>Archivos</strong>, abre iCloud Drive → Atajos, mantén presionado <strong>{ARCHIVO_MOVIMIENTOS}</strong> y toca <strong>Eliminar</strong>.</span></li>
        </ol>
        <p class="ayuda">Atajos crea uno nuevo con el siguiente movimiento.</p>
      </section>

      {archivo && (
        <Entregar archivo={archivo.archivo} titulo="Categorías para Atajos" onCerrar={() => setArchivo(null)}
          onGuardado={async () => {
            const { ajustes } = datosActuales();
            await aplicar([{ almacen: 'ajustes', antes: ajustes, despues: { ...ajustes, categoriasEnAtajos: archivo.contenido } }]);
            avisar('Archivo guardado.');
          }}>
          <p>Toca el botón, elige «Guardar en Archivos» y guárdalo en <strong>iCloud Drive → Atajos</strong>. Si ya existe, elige <strong>Reemplazar</strong> y no cambies el nombre.</p>
        </Entregar>
      )}
      {creando && <CrearAtajos sinCategorias={categoriasEnAtajos === null} onCerrar={() => setCreando(false)} />}
      {regla && <FormRegla regla={regla === 'nueva' ? null : regla} onCerrar={() => setRegla(null)} />}
    </main>
  );
}

const ATAJOS: Array<{ clase: ClaseAtajo; nombre: string; detalle: string; Icono: typeof Nfc }> = [
  { clase: 'gasto', nombre: 'Nuevo gasto', detalle: 'Para el Centro de control', Icono: CirclePlus },
  { clase: 'sms', nombre: 'SMS del banco', detalle: 'Recibiste, transferiste, pagaste…', Icono: MessageSquareText },
  { clase: 'applepay', nombre: 'Apple Pay', detalle: 'Monto, comercio y tarjeta', Icono: Nfc },
  { clase: 'copiar', nombre: 'Copiar movimientos', detalle: 'Para importar sin elegir el archivo', Icono: ArrowDownToLine },
  { clase: 'bbva', nombre: 'Avisos de BBVA', detalle: 'Las notificaciones de su app', Icono: Smartphone },
  { clase: 'nequi', nombre: 'Avisos de Nequi', detalle: 'Las notificaciones de su app', Icono: Smartphone },
];

function CrearAtajos({ sinCategorias, onCerrar }: { sinCategorias: boolean; onCerrar: () => void }) {
  const [preguntar, setPreguntar] = useState(false);
  const conTexto = preguntar || ATAJOS.some((a) => !ENLACES[a.clase]);
  return (
    <Hoja titulo="Crear los atajos" onCerrar={onCerrar}>
      <p class="ayuda">{conTexto
        ? 'El iPhone no deja que una app instale automatizaciones. Al tocar uno se abre Atajos: si no aparece «Agregar atajo», pega el texto que quedó copiado. Eso necesita iOS 27 con Apple Intelligence.'
        : 'Toca uno, elige «Agregar atajo» y enciende su automatización.'}</p>
      <div class="grupo">
        {ATAJOS.map(({ clase, nombre, detalle, Icono }) => (
          <a key={clase} class="fila menu" {...(clase === 'gasto' && sinCategorias
            ? { href: CREAR_ATAJO, onClick: (e: Event) => { e.preventDefault(); avisar('Primero toca «Preparar archivo de categorías».', { tono: 'error' }); } }
            : abrirAtajo(preguntar ? null : clase, textoAtajo(clase, preguntar)))}>
            <Icono size={22} aria-hidden="true" />
            <span class="fila-texto"><strong>{nombre}</strong><small>{detalle}</small></span>
            <ExternalLink size={20} aria-hidden="true" />
          </a>
        ))}
        <label class="interruptor">
          <span><strong>Preguntar la categoría</strong><small>{sinCategorias ? 'Antes, guarda el archivo de categorías' : 'Atajos la pide al llegar cada aviso'}</small></span>
          <input type="checkbox" role="switch" checked={preguntar} disabled={sinCategorias} onChange={(e) => setPreguntar(e.currentTarget.checked)} />
        </label>
      </div>
      <h3>En Atajos</h3>
      <ol class="pasos">
        <li><span>Pega el texto donde te pide describir el atajo. Si no ves dónde, toca <strong>+</strong>.</span></li>
        <li><span>Revisa que cada automatización quede <strong>activada</strong>. Si dice <strong>Configura «Título»</strong> o <strong>«Subtítulo»</strong>, no funciona: quita cada línea vacía con el botón <strong>−</strong>. Si la vacía no lo tiene, toca la palabra <strong>Título</strong>, cámbiala por <strong>Mensaje</strong> y pon ahí el texto.</span></li>
        <li><span>Para <strong>Nuevo gasto</strong>, abre el Centro de control y toca <strong>+ → Agregar control → Atajo</strong>.</span></li>
        <li><span>En <strong>ⓘ → Privacidad</strong>, permite ejecutarlo con el dispositivo bloqueado.</span></li>
        <li><span>Si ya tenías uno igual, prueba el nuevo y borra el anterior. Con los dos, cada aviso llega dos veces.</span></li>
      </ol>
    </Hoja>
  );
}

const separar = (texto: string): string[] => [...new Set(texto.split(',').map((p) => p.trim()).filter(Boolean))];

function FormRegla({ regla, onCerrar }: { regla: ReglaBanco | null; onCerrar: () => void }) {
  const datos = datosActuales();
  const [nombre, setNombre] = useState(regla?.nombre ?? '');
  const [palabras, setPalabras] = useState(regla?.palabras.join(', ') ?? '');
  const [cuentaId, setCuentaId] = useState<string>(regla?.cuentaId ?? '');
  const [frases, setFrases] = useState<Frase[]>(regla?.frases ?? []);
  const [error, setError] = useState('');
  const cuentas = datos.cuentas.filter((c) => !c.archivada || c.id === cuentaId).sort(porOrden);
  const guardar = async () => {
    const limpio = nombre.trim();
    if (!limpio) return setError('Escribe el nombre del banco.');
    if (nombreRepetido(datos.reglas, limpio, regla?.id)) return setError('Ya tienes una regla para ese banco.');
    const lista = separar(palabras);
    const despues: ReglaBanco = {
      id: nuevoId(), creado: new Date().toISOString(), ...regla,
      nombre: limpio, palabras: lista.length ? lista : [limpio], cuentaId: cuentaId || null, frases,
    };
    if (await guardarRegla(regla, despues, 'Regla guardada.')) onCerrar();
  };
  return (
    <Hoja titulo={regla ? regla.nombre : 'Agregar banco'} onCerrar={onCerrar}>
      <div class="grupo">
        <CampoTexto etiqueta="Nombre" placeholder="Mi banco" maxLength={40} value={nombre} error={error} onCambio={(v) => { setNombre(v); setError(''); }} />
        <CampoTexto etiqueta="Palabras" placeholder={nombre || 'Como firma sus SMS'} maxLength={120} value={palabras} onCambio={setPalabras} />
        <Selector etiqueta="Cuenta" valor={cuentaId} vacio="Preguntarme" opciones={cuentas.map((c) => ({ valor: c.id, texto: c.nombre }))} onCambio={setCuentaId} />
      </div>
      <p class="ayuda">«Palabras» son las que identifican al banco dentro del mensaje. Si hay varias, sepáralas con comas.</p>
      {frases.length > 0 && (
        <>
          <h3>Frases propias</h3>
          <div class="grupo">
            {frases.map((f, i) => (
              <div class="fila-orden" key={f.plantilla}>
                <span class="fila"><span class="fila-texto libre"><strong>{NOMBRE_OPERACION[f.operacion]}</strong><small>{f.plantilla}</small></span></span>
                <button type="button" class="icono peligro" aria-label={`Quitar frase ${i + 1}`} onClick={() => setFrases(frases.filter((_, j) => j !== i))}><Trash2 size={20} /></button>
              </div>
            ))}
          </div>
        </>
      )}
      <div class="acciones">
        <button type="button" class="boton principal" onClick={guardar}>Guardar</button>
        {regla && (
          <div class="par">
            <button type="button" class="boton" onClick={() => { onCerrar(); ir('probar-sms'); }}>Agregar frase</button>
            <button type="button" class="boton peligro" onClick={async () => { if (await guardarRegla(regla, null, 'Regla eliminada.')) onCerrar(); }}>Eliminar</button>
          </div>
        )}
      </div>
    </Hoja>
  );
}

function Resultado({ l }: { l: Lectura }) {
  const filas: Array<[string, string]> = [
    ['Qué pasó', l.operacion ? NOMBRE_OPERACION[l.operacion] : 'No se entiende'],
    ['Monto', l.monto === null ? 'No se entiende' : formatearPesos(l.monto)],
    [l.operacion === 'compra' || l.operacion === 'devolucion' ? 'Comercio' : 'Persona', l.contraparte || 'No aparece'],
    ['Banco o cuenta', l.fuente || 'No aparece'],
    ...(l.tarjeta ? [['Tarjeta pagada', l.tarjeta] as [string, string]] : []),
    ['Fecha', `${etiquetaDia(l.fecha)}, ${horaCorta(l.hora)}`],
  ];
  return (
    <>
      <dl class="totales lectura" aria-label="Resultado">
        {filas.map(([nombre, valor]) => <div key={nombre}><dt>{nombre}</dt><dd>{valor}</dd></div>)}
      </dl>
      {l.ignorar && <p class="ayuda alerta">Se omitiría al importar: {NOMBRE_MOTIVO_IGNORAR[l.ignorar].toLowerCase()}. En la vista previa puedes incluirlo.</p>}
      {l.dudas.length > 0 && <ul class="dudas">{l.dudas.map((d) => <li key={d}>{NOMBRE_DUDA[d]}</li>)}</ul>}
    </>
  );
}

const HUECOS = [['{monto}', 'Monto'], ['{persona}', 'Persona o comercio'], ['{fecha}', 'Fecha'], ['{hora}', 'Hora'], ['{...}', 'Lo que cambia']] as const;
let ejemplo = 0;

export function ProbarSms() {
  const datos = useDatos();
  const [texto, setTexto] = useState('');
  const [frase, setFrase] = useState<Frase | null>(null);
  const [reglaId, setReglaId] = useState('');
  const [nombre, setNombre] = useState('');
  const [palabra, setPalabra] = useState('');
  const [error, setError] = useState('');
  const editor = useRef<HTMLTextAreaElement>(null);
  const lectura = useMemo(() => (texto.trim() ? leerSms(texto, datos.reglas) : null), [texto, datos.reglas]);
  const problema = frase && compilarFrase(frase.plantilla);
  const prueba = frase && typeof problema !== 'string' ? leerSms(texto, [], undefined, frase) : null;
  const elegida = datos.reglas.find((r) => r.id === reglaId) ?? null;
  const reconocido = elegida !== null && reglaPara(texto, [elegida]) !== null;

  const poner = (t: string) => { setTexto(t); setFrase(null); setError(''); };
  const pegar = async () => {
    try { poner(await navigator.clipboard.readText()); } catch { avisar('Mantén presionado el cuadro y toca «Pegar».'); }
  };
  const ajustar = () => {
    if (!lectura) return;
    setFrase(proponerFrase(lectura));
    const actual = reglaPara(texto, datos.reglas);
    setReglaId(actual?.id ?? '');
    setNombre(lectura.banco);
    setPalabra(lectura.banco);
    setError('');
  };
  const insertar = (hueco: string) => {
    const el = editor.current!;
    el.setRangeText(hueco, el.selectionStart, el.selectionEnd, 'end');
    setFrase({ ...frase!, plantilla: el.value });
    el.focus();
  };
  const guardar = async () => {
    if (!frase) return;
    if (typeof problema === 'string') return setError(problema);
    if (!prueba?.frase) return setError('La frase no coincide con el mensaje. Revisa las palabras fijas.');
    const limpio = nombre.trim();
    if (!elegida && !limpio) return setError('Escribe el nombre del banco.');
    if (!elegida && nombreRepetido(datos.reglas, limpio)) return setError('Ese banco ya existe. Elígelo en la lista.');
    const nuevas = reconocido ? [] : separar(palabra || limpio);
    const base: ReglaBanco = elegida ?? { id: nuevoId(), nombre: limpio, palabras: [], cuentaId: null, frases: [], creado: new Date().toISOString() };
    const despues: ReglaBanco = {
      ...base, palabras: [...new Set([...base.palabras, ...nuevas])],
      frases: [frase, ...base.frases.filter((f) => f.plantilla !== frase.plantilla)],
    };
    if (!reglaPara(texto, [despues])) return setError('El mensaje no tiene esa palabra. Escribe una que aparezca siempre en los SMS del banco.');
    if (await guardarRegla(elegida, despues, 'Frase guardada.')) setFrase(null);
  };

  return (
    <main class="pantalla">
      <Encabezado titulo="Probar un SMS" atras="atajos" />
      <textarea class="cuadro" rows={5} aria-label="Mensaje" placeholder="Pega aquí el mensaje del banco" value={texto} onInput={(e) => poner(e.currentTarget.value)} />
      <div class="botonera">
        <button type="button" class="boton" onClick={pegar}><ClipboardPaste size={18} /> Pegar</button>
        <button type="button" class="boton" onClick={() => poner(EJEMPLOS_FICTICIOS[ejemplo++ % EJEMPLOS_FICTICIOS.length]!)}>Ejemplo inventado</button>
      </div>
      <p class="ayuda">El mensaje se lee aquí mismo y no se guarda.</p>

      {lectura && (
        <section>
          <div class="seccion"><h2>Así se lee</h2></div>
          <Resultado l={lectura} />
          {!frase && <button type="button" class="boton ancho" onClick={ajustar}>Ajustar la frase</button>}
        </section>
      )}

      {frase && (
        <section>
          <div class="seccion"><h2>Frase del banco</h2></div>
          <p class="ayuda">Deja las palabras que siempre se repiten. Selecciona un dato y toca lo que representa.</p>
          <textarea ref={editor} class="cuadro" rows={4} aria-label="Frase" value={frase.plantilla} autocapitalize="off" autocorrect="off" spellcheck={false}
            onInput={(e) => { setFrase({ ...frase, plantilla: e.currentTarget.value }); setError(''); }} />
          <div class="fichas" role="group" aria-label="Poner un dato">
            {HUECOS.map(([hueco, texto]) => <button key={hueco} type="button" onClick={() => insertar(hueco)}>{texto}</button>)}
          </div>
          {typeof problema === 'string' ? <p class="ayuda alerta">{problema}</p>
            : prueba?.frase ? <p class="ayuda bien">Coincide: {[NOMBRE_OPERACION[frase.operacion], prueba.monto === null ? 'monto sin leer' : formatearPesos(prueba.monto), prueba.contraparte].filter(Boolean).join(' · ')}</p>
              : <p class="ayuda alerta">Todavía no coincide con el mensaje.</p>}
          <div class="grupo">
            <Selector etiqueta="Qué pasó" valor={frase.operacion} opciones={OPERACIONES.map((o) => ({ valor: o, texto: NOMBRE_OPERACION[o] }))} onCambio={(operacion) => setFrase({ ...frase, operacion })} />
            <Selector etiqueta="Banco" valor={reglaId} vacio="Banco nuevo" opciones={datos.reglas.map((r) => ({ valor: r.id, texto: r.nombre }))} onCambio={(v) => { setReglaId(v); setError(''); }} />
            {!elegida && <CampoTexto etiqueta="Nombre" placeholder="Mi banco" maxLength={40} value={nombre} onCambio={(v) => { setNombre(v); setError(''); }} />}
            {!reconocido && <CampoTexto etiqueta="Palabra clave" placeholder="Como firma sus SMS" maxLength={60} value={palabra} onCambio={(v) => { setPalabra(v); setError(''); }} />}
          </div>
          {error && <p class="error" role="alert">{error}</p>}
          <button type="button" class="boton principal ancho" onClick={guardar}>Guardar frase</button>
        </section>
      )}
    </main>
  );
}
