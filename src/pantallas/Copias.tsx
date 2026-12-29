import { useRef, useState } from 'preact/hooks';
import { FileSpreadsheet, FileUp, LockKeyhole, Save } from 'lucide-preact';
import { cifrar, CLAVE_MINIMA, ClaveIncorrecta, descifrar, type Sobre } from '../datos/cifrado';
import { crearCsv } from '../datos/csv';
import { crearRespaldo, DIAS_AVISO_COPIA, diasSinCopia, leerRespaldo, RespaldoInvalido, type Respaldo } from '../datos/respaldo';
import { datosActuales, marcarCopia, restaurar, useDatos } from '../datos/tienda';
import { enBogota, fechaLarga } from '../dominio/fechas';
import type { Datos } from '../dominio/tipos';
import { entregarArchivo } from '../pwa/instalacion';
import { avisar } from '../ui/avisos';
import { CampoTexto, Encabezado, Hoja } from '../ui/basicos';

interface Listo { archivo: File; esCopia: boolean }

export function Copias() {
  const datos = useDatos();
  const [protegida, setProtegida] = useState(false);
  const [clave, setClave] = useState('');
  const [repetida, setRepetida] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [listo, setListo] = useState<Listo | null>(null);
  const [cifrada, setCifrada] = useState<Sobre | null>(null);
  const [leida, setLeida] = useState<Respaldo | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const { ultimaCopia } = datos.ajustes;
  const dias = diasSinCopia(datos.ajustes);

  const preparar = async () => {
    if (protegida) {
      if (clave.length < CLAVE_MINIMA) return setError(`Usa al menos ${CLAVE_MINIMA} caracteres.`);
      if (clave !== repetida) return setError('Las contraseñas no coinciden.');
    }
    setOcupado(true);
    try {
      const texto = JSON.stringify(crearRespaldo(datosActuales()));
      const contenido = protegida ? JSON.stringify(await cifrar(texto, clave)) : texto;
      const nombre = `misgastos-${enBogota().fecha}${protegida ? '-cifrada' : ''}.json`;
      setListo({ archivo: new File([contenido], nombre, { type: 'application/json' }), esCopia: true });
      setClave('');
      setRepetida('');
    } catch (e) {
      console.error(e);
      avisar('No se pudo crear la copia.', { tono: 'error' });
    } finally {
      setOcupado(false);
    }
  };

  const leer = async (archivo: File) => {
    try {
      const contenido = leerRespaldo(await archivo.text());
      if (contenido.tipo === 'cifrado') setCifrada(contenido.sobre);
      else setLeida(contenido.respaldo);
    } catch (e) {
      avisar(e instanceof RespaldoInvalido ? e.message : 'No se pudo leer el archivo.', { tono: 'error' });
    }
  };

  return (
    <main class="pantalla">
      <Encabezado titulo="Copias de seguridad" atras="mas" />
      <p class={`estado ${dias > DIAS_AVISO_COPIA ? 'alerta' : ''}`}>
        {ultimaCopia
          ? <><strong>Última copia: {fechaLarga(enBogota(new Date(ultimaCopia)).fecha)}</strong><span>{dias === 0 ? 'Hoy' : dias === 1 ? 'Hace 1 día' : `Hace ${dias} días`}</span></>
          : <><strong>Todavía no tienes copias</strong><span>Tus datos solo están en este iPhone.</span></>}
      </p>

      <section>
        <div class="seccion"><h2>Guardar una copia</h2></div>
        <div class="grupo">
          <label class="interruptor">
            <span><strong>Proteger con contraseña</strong><small>Cifra el archivo antes de guardarlo</small></span>
            <input type="checkbox" role="switch" checked={protegida} onChange={(e) => { setProtegida(e.currentTarget.checked); setError(''); }} />
          </label>
          {protegida && (
            <>
              <CampoTexto etiqueta="Contraseña" type="password" autocomplete="new-password" value={clave} onCambio={(v) => { setClave(v); setError(''); }} />
              <CampoTexto etiqueta="Repetir" type="password" autocomplete="new-password" value={repetida} error={error} onCambio={(v) => { setRepetida(v); setError(''); }} />
            </>
          )}
        </div>
        {protegida && <p class="ayuda alerta">Si olvidas la contraseña, nadie podrá abrir esta copia. No hay forma de recuperarla.</p>}
        <button type="button" class="boton principal ancho" disabled={ocupado} onClick={preparar}>
          {protegida ? <LockKeyhole size={18} /> : <Save size={18} />} {ocupado ? 'Cifrando…' : 'Preparar copia'}
        </button>
        <p class="ayuda">Guárdala en iCloud Drive para no perderla si cambias de iPhone.</p>
      </section>

      <section>
        <div class="seccion"><h2>Restaurar</h2></div>
        <button type="button" class="boton ancho" onClick={() => entrada.current!.click()}><FileUp size={18} /> Elegir archivo de copia</button>
        <input ref={entrada} type="file" accept=".json,application/json" hidden aria-label="Archivo de copia"
          onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void leer(f); }} />
        <p class="ayuda">Verás qué cambia antes de reemplazar algo.</p>
      </section>

      <section>
        <div class="seccion"><h2>Hoja de cálculo</h2></div>
        <button type="button" class="boton ancho"
          onClick={() => setListo({ archivo: new File([crearCsv(datosActuales())], `misgastos-${enBogota().fecha}.csv`, { type: 'text/csv' }), esCopia: false })}>
          <FileSpreadsheet size={18} /> Preparar CSV
        </button>
        <p class="ayuda">Se abre en Numbers o Excel. No sirve para restaurar la app.</p>
      </section>

      {listo && <Entregar {...listo} onCerrar={() => setListo(null)} />}
      {cifrada && <Desbloquear sobre={cifrada} onCerrar={() => setCifrada(null)} onAbierta={(r) => { setCifrada(null); setLeida(r); }} />}
      {leida && <Reemplazar actual={datos} copia={leida} onCerrar={() => setLeida(null)} />}
    </main>
  );
}

/** Paso aparte: iOS solo abre la hoja de compartir justo después de un toque. */
function Entregar({ archivo, esCopia, onCerrar }: Listo & { onCerrar: () => void }) {
  const guardar = async () => {
    if (await entregarArchivo(archivo) === 'cancelado') return;
    if (esCopia) await marcarCopia();
    avisar(esCopia ? 'Copia guardada.' : 'CSV guardado.');
    onCerrar();
  };
  return (
    <Hoja titulo={esCopia ? 'Tu copia está lista' : 'Tu CSV está listo'} onCerrar={onCerrar}>
      <div class="texto">
        <p><strong>{archivo.name}</strong><br />{Math.max(1, Math.round(archivo.size / 1024))} KB</p>
        <p>Toca el botón y elige «Guardar en Archivos».</p>
      </div>
      <div class="acciones"><button type="button" class="boton principal" onClick={guardar}>Guardar archivo</button></div>
    </Hoja>
  );
}

function Desbloquear({ sobre, onAbierta, onCerrar }: { sobre: Sobre; onAbierta: (r: Respaldo) => void; onCerrar: () => void }) {
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const abrir = async () => {
    setOcupado(true);
    try {
      const contenido = leerRespaldo(await descifrar(sobre, clave));
      if (contenido.tipo === 'plano') onAbierta(contenido.respaldo);
    } catch (e) {
      setError(e instanceof ClaveIncorrecta || e instanceof RespaldoInvalido ? e.message : 'No se pudo abrir la copia.');
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Hoja titulo="Copia protegida" onCerrar={onCerrar}>
      <form onSubmit={(e) => { e.preventDefault(); void abrir(); }}>
        <div class="grupo">
          <CampoTexto etiqueta="Contraseña" type="password" autocomplete="current-password" value={clave} error={error} onCambio={(v) => { setClave(v); setError(''); }} />
        </div>
        <div class="acciones"><button type="submit" class="boton principal" disabled={!clave || ocupado}>{ocupado ? 'Abriendo…' : 'Abrir copia'}</button></div>
      </form>
    </Hoja>
  );
}

function Reemplazar({ actual, copia, onCerrar }: { actual: Datos; copia: Respaldo; onCerrar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const contar = (d: Datos) => [d.movimientos.length, d.cuentas.length, d.categorias.length];
  const antes = contar(actual);
  const despues = contar(copia.datos);
  const ultimo = (d: Datos) => d.movimientos.reduce((max, m) => (m.fecha > max ? m.fecha : max), '');
  const enCopia = new Set(copia.datos.movimientos.map((m) => m.id));
  const sePierden = actual.movimientos.filter((m) => !enCopia.has(m.id)).length;
  const reemplazar = async () => {
    setOcupado(true);
    try {
      // El archivo que se acaba de abrir ya es una copia de estos datos.
      const ultimaCopia = copia.exportado || copia.datos.ajustes.ultimaCopia;
      await restaurar({ ...copia.datos, ajustes: { ...copia.datos.ajustes, ultimaCopia } });
      onCerrar();
    } catch (e) {
      console.error(e);
      setOcupado(false);
      avisar('No se pudo restaurar. Tus datos siguen como estaban.', { tono: 'error' });
    }
  };
  return (
    <Hoja titulo="¿Reemplazar todos los datos?" onCerrar={onCerrar}>
      <table class="comparar">
        <thead><tr><td /><th scope="col">Ahora</th><th scope="col">En la copia</th></tr></thead>
        <tbody>
          {['Movimientos', 'Cuentas', 'Categorías'].map((n, i) => <tr key={n}><th scope="row">{n}</th><td class="cifra">{antes[i]}</td><td class="cifra">{despues[i]}</td></tr>)}
          <tr><th scope="row">Último registro</th>{[actual, copia.datos].map((d, i) => <td key={i}>{ultimo(d) ? fechaLarga(ultimo(d)) : 'Ninguno'}</td>)}</tr>
        </tbody>
      </table>
      <div class="texto">
        {copia.exportado && <p>La copia es del {fechaLarga(enBogota(new Date(copia.exportado)).fecha)}.</p>}
        {sePierden > 0 && <p class="alerta">{sePierden === 1 ? '1 movimiento de este iPhone no está' : `${sePierden} movimientos de este iPhone no están`} en la copia y se {sePierden === 1 ? 'borrará' : 'borrarán'}.</p>}
      </div>
      <div class="acciones">
        <button type="button" class="boton peligro" disabled={ocupado} onClick={reemplazar}>Reemplazar todo</button>
        <button type="button" class="boton" onClick={onCerrar}>Cancelar</button>
      </div>
    </Hoja>
  );
}
