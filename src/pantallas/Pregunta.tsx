import { ArrowDownUp, CopyCheck } from 'lucide-preact';
import { describirDetectado, esMensaje, faltaMonto, llegoVacio, pregunta, sonDistintos, sonElMismo, type Parecido } from '../dominio/bandeja';
import { etiquetaDia, fechaCorta, horaCorta } from '../dominio/fechas';
import { formatearPesos } from '../dominio/montos';
import { NOMBRE_DUDA } from '../dominio/nombres';
import type { Datos, Detectado } from '../dominio/tipos';
import { aplicar } from '../datos/tienda';
import { describir } from '../ui/fila';

const ORIGEN: Record<Detectado['origen'], string> = { applepay: 'Apple Pay', sms: 'SMS', correo: 'Correo', manual: 'Nuevo movimiento', otro: 'Línea del archivo' };

export function detalleDetectado(d: Detectado): string {
  const dia = etiquetaDia(d.fecha);
  return [ORIGEN[d.origen], d.tarjeta || d.fuente || d.banco, `${dia === 'Hoy' || dia === 'Ayer' ? dia : fechaCorta(d.fecha)} ${horaCorta(d.hora)}`].filter(Boolean).join(' · ');
}

/** Lo que se detectó, lo que se duda y el mensaje original como texto sin enlaces. */
export function Pregunta({ d, respuestaPerdida }: { d: Detectado; respuestaPerdida: boolean }) {
  const vacio = llegoVacio(d);
  // Sin datos, el texto ya dice que falta el monto.
  const dudas = vacio || faltaMonto(d) ? d.dudas.filter((x) => x !== 'monto' && !(vacio && x === 'interpretacion')) : d.dudas;
  const dudoso = dudas.length > 0;
  return (
    <section class="pregunta" aria-label="Movimiento detectado">
      <p class="pregunta-texto"><strong>{describirDetectado(d)}</strong> {pregunta(d)}</p>
      <small>{detalleDetectado(d)}</small>
      {dudoso && <ul class="dudas">{dudas.map((x) => <li key={x}>{NOMBRE_DUDA[x]}</li>)}</ul>}
      {respuestaPerdida && <p>En Atajos elegiste «{d.respuesta}», que no sirve para este movimiento o ya no existe.</p>}
      {d.texto && (dudoso
        ? <blockquote>{d.texto}</blockquote>
        : <details><summary>{vacio ? 'Ver lo que llegó' : 'Ver mensaje'}</summary><blockquote>{d.texto}</blockquote></details>)}
      {esMensaje(d) && !vacio && <small>Un {d.origen === 'sms' ? 'SMS' : 'correo'} no confirma que el dinero se haya movido. Revisa tu saldo en el banco.</small>}
      {vacio && d.origen !== 'applepay' ? (
        <>
          <p>El atajo se ejecutó, pero no guardó el mensaje. Busca ese aviso del banco a la misma hora y completa los datos, o descártalo.</p>
          <p>Si te pasa siempre, vuelve a agregar el atajo en <a href="#/empezar">Configurar paso a paso</a> y borra el anterior.</p>
        </>
      ) : vacio ? (
        <>
          <p>No llegó el monto, el comercio ni la tarjeta. Pasa si ejecutas el atajo a mano: en ese caso, descártalo.</p>
          <p>Si fue un pago real, complétalo aquí y revisa en el atajo que <strong>monto</strong>, <strong>comercio</strong> y <strong>tarjeta</strong> salgan de <strong>Entrada del atajo</strong>.</p>
        </>
      ) : d.origen === 'applepay' && <small>Atajos también avisa de pagos rechazados. Si fue tu caso, descártalo.</small>}
    </section>
  );
}

export function PreguntaPropia({ d, motivo, onSi }: { d: Detectado; motivo: 'antes' | 'nombre'; onSi: () => void }) {
  return (
    <section class="parecido" aria-label="Posible transferencia propia">
      <p><ArrowDownUp size={20} aria-hidden="true" /> <strong>¿Pasaste este dinero entre tus cuentas?</strong></p>
      <p>{motivo === 'antes' ? `La última vez con ${d.contraparte} fue así.` : `${d.contraparte} se llama como tú.`} Si es tuyo, no cuenta como {d.operacion === 'recibo' ? 'ingreso' : 'gasto'}.</p>
      <div class="botonera"><button type="button" class="boton" onClick={onSi}>Sí, es mío</button></div>
    </section>
  );
}

export function PreguntaPareja({ d, otro, onSi }: { d: Detectado; otro: Detectado; onSi: () => void }) {
  return (
    <section class="parecido" aria-label="Posible transferencia propia">
      <p><ArrowDownUp size={20} aria-hidden="true" /> <strong>¿Pasaste este dinero entre tus cuentas?</strong></p>
      <p>Casi al mismo tiempo llegó otro aviso por el mismo monto: {describirDetectado(otro)}</p>
      <small>{detalleDetectado(otro)}</small>
      <div class="botonera">
        <button type="button" class="boton" onClick={onSi}>Sí, es mío</button>
        <button type="button" class="boton" onClick={() => aplicar(sonDistintos(d, otro.id))}>No, son dos</button>
      </div>
    </section>
  );
}

export function PreguntaParecido({ d, parecido, datos, onResuelto }: {
  d: Detectado; parecido: Parecido; datos: Datos; onResuelto: (queda: string) => void;
}) {
  const { otro } = parecido;
  const texto = parecido.tipo === 'detectado'
    ? describirDetectado(parecido.otro)
    : parecido.otro.monto === d.monto
      ? `Ya registraste «${describir(parecido.otro, datos).titulo}» por el mismo monto.`
      : `Tu recurrente «${describir(parecido.otro, datos).titulo}» ya se registró por ${formatearPesos(parecido.otro.monto)}. Si es el mismo, queda con el monto de este aviso.`;
  const detalle = parecido.tipo === 'detectado' ? detalleDetectado(parecido.otro) : `${etiquetaDia(otro.fecha)}${parecido.otro.recurrenteId ? '' : ` ${horaCorta(otro.hora)}`}`;
  const mismo = async () => {
    const r = sonElMismo(d, parecido, datos);
    if (await aplicar(r.cambios, 'Quedó uno solo.')) onResuelto(r.queda);
  };
  return (
    <section class="parecido" aria-label="Posible duplicado">
      <p><CopyCheck size={20} aria-hidden="true" /> <strong>¿Es el mismo movimiento?</strong></p>
      <p>{texto}</p>
      <small>{detalle}</small>
      <div class="botonera">
        <button type="button" class="boton" onClick={mismo}>Sí, dejar uno</button>
        <button type="button" class="boton" onClick={() => aplicar(sonDistintos(d, otro.id))}>No, son dos</button>
      </div>
    </section>
  );
}
