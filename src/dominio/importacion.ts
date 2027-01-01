import { COLORES, type Ajustes, type Cambio, type Categoria, type Datos, type Detectado, type Duda } from './tipos';
import { normalizar } from './calculos';
import { enBogota } from './fechas';
import { escritoAMonto, interpretarMonto } from './montos';
import { conGmf } from './gmf';
import { guardarMovimiento, nuevoId, porNombre, porOrden } from './operaciones';
import { limpiarSms, type Motivo } from './sms';
import { borradorDetectado, categoriaRespondida, clasificar, datosDeSms, esMensaje, estaCompleto } from './bandeja';

/** Respuesta de Atajos que significa "todavía no". */
export const DESPUES = 'Después';

/**
 * Opción del atajo «Nuevo movimiento»: pide el nombre y la app crea la categoría al importar. Cada lista tiene
 * la suya: el atajo busca ese texto en el archivo y escribe la nueva justo después, sin que nadie lo actualice.
 */
export const crearCategoriaDe = (tipo: Categoria['tipo']): string => `+ Crear categoría de ${tipo}`;
const pideCrear = (elegida: string): boolean => /^\+?\s*crear categoria(?: de (?:gasto|ingreso))?$/.test(normalizar(elegida));

/**
 * Contenido del archivo que usa Atajos para preguntar la categoría y la cuenta. «Gasto» e «Ingreso» son para
 * «Nuevo movimiento», que puede crear una categoría; los avisos del banco usan las mismas listas sin esa opción.
 */
export function categoriasParaAtajos(datos: Datos): string {
  const nombres = (tipo: 'gasto' | 'ingreso') => [
    DESPUES, ...datos.categorias.filter((c) => c.tipo === tipo && !c.archivada).sort(porNombre).map((c) => c.nombre),
  ];
  // El efectivo va primero: es lo que más se registra a mano.
  const cuentas = datos.cuentas.filter((c) => !c.archivada)
    .sort((a, b) => Number(b.tipo === 'efectivo') - Number(a.tipo === 'efectivo') || porOrden(a, b)).map((c) => c.nombre);
  const conCrear = (tipo: Categoria['tipo'], [despues, ...resto]: string[]) => [despues, crearCategoriaDe(tipo), ...resto];
  const [gasto, ingreso] = [nombres('gasto'), nombres('ingreso')];
  return JSON.stringify({ gasto, ingreso, Gasto: conCrear('gasto', gasto), Ingreso: conCrear('ingreso', ingreso), cuentas });
}

const leerListas = (contenido: string): Record<string, string[]> => {
  const o = comoObjeto(contenido) ?? {};
  return Object.fromEntries(['gasto', 'ingreso', 'Gasto', 'Ingreso', 'cuentas'].map((k) => [k, Array.isArray(o[k]) ? o[k].map(texto) : []]));
};

/** Categorías y cuentas de la app que Atajos todavía no puede ofrecer. Vacío si nunca se le han mandado. */
export function faltanEnAtajos(datos: Datos): string[] {
  const { categoriasEnAtajos } = datos.ajustes;
  if (categoriasEnAtajos === null) return [];
  const [tiene, hay] = [leerListas(categoriasEnAtajos), leerListas(categoriasParaAtajos(datos))];
  return ['gasto', 'ingreso', 'cuentas'].flatMap((k) => {
    const conocidos = new Set(tiene[k]!.map(normalizar));
    return hay[k]!.filter((n) => !conocidos.has(normalizar(n)));
  });
}

type Objeto = Record<string, unknown>;
/** `recuperada`: no era JSON válido, pero se reconoció por sus claves. */
type Linea = { ok: true; objeto: Objeto; original: string; recuperada?: boolean } | { ok: false; original: string };

function comoObjeto(texto: string): Objeto | null {
  try {
    const x: unknown = JSON.parse(texto);
    return typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Objeto) : null;
  } catch {
    return null;
  }
}

const CLAVE = /(?:^|,)\s*["“”](v|tipo|id|fecha|operacion|texto|monto|comercio|tarjeta|categoria|nueva|cuenta)["“”]\s*:\s*/g;

/** El valor tal como venía escrito, sin sus comillas de los extremos. */
function valorEscrito(t: string): string {
  if (t.startsWith('"')) {
    try { return String(JSON.parse(t)); } catch { /* tiene comillas o saltos sin proteger */ }
  }
  return t.replace(/^["“”]|["“”]$/g, '').replace(/\\n/g, '\n').replace(/\\(["\\/])/g, '$1');
}

/**
 * Un atajo puede armar la línea como texto en lugar de usar un diccionario:
 * quedan llaves dobles y comillas sin proteger. Cada dato se reconoce por su clave.
 */
function recuperar(texto: string): Objeto | null {
  const cuerpo = /^\{+([\s\S]+?)\}+$/.exec(texto.trim())?.[1]?.trim();
  if (!cuerpo) return null;
  const claves = [...cuerpo.matchAll(CLAVE)];
  const nombres = claves.map((c) => c[1]!);
  // Sin tipo o con claves repetidas no se puede saber qué es cada parte.
  if (claves[0]?.index !== 0 || !nombres.includes('tipo') || new Set(nombres).size !== nombres.length) return null;
  return Object.fromEntries(claves.map((c, i) =>
    [nombres[i]!, valorEscrito(cuerpo.slice(c.index + c[0].length, claves[i + 1]?.index).trim())]));
}

/**
 * Separa el archivo en eventos. Lo normal es un JSON por línea, pero también
 * acepta uno repartido en varias líneas o dos pegados en la misma. Lo que no se
 * entiende se devuelve aparte y no arrastra a las líneas siguientes.
 */
export function leerLineas(texto: string): Linea[] {
  const lineas = texto.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const eventos: Linea[] = [];
  // Un archivo muy dañado no debe congelar la app: cada línea se prueba sola una vez, y hay un tope para unirlas.
  const solas = new Map<number, Objeto | null>();
  const sola = (n: number): Objeto | null => {
    if (!solas.has(n)) solas.set(n, comoObjeto(lineas[n]!.trim()) ?? recuperar(lineas[n]!));
    return solas.get(n)!;
  };
  let porUnir = 1_000_000;
  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i]!.trim();
    if (!linea) continue;
    const objeto = comoObjeto(linea);
    if (objeto) {
      eventos.push({ ok: true, objeto, original: linea });
      continue;
    }
    const pegados = linea.replace(/\}\s*(?=\{+\s*")/g, '}\n').split('\n');
    if (pegados.length > 1 && pegados.every((p) => comoObjeto(p) ?? recuperar(p))) {
      for (const p of pegados) eventos.push({ ok: true, objeto: (comoObjeto(p) ?? recuperar(p))!, original: p, recuperada: !comoObjeto(p) });
      continue;
    }
    const recuperado = recuperar(linea);
    if (recuperado) {
      eventos.push({ ok: true, objeto: recuperado, original: linea, recuperada: true });
      continue;
    }
    let completo = false;
    if (linea.startsWith('{')) {
      for (let j = i + 1; j < Math.min(lineas.length, i + 40); j++) {
        // Otra línea completa significa que esta quedó cortada.
        if (sola(j)) break;
        if (!lineas[j]!.trimEnd().endsWith('}')) continue;
        const bloque = lineas.slice(i, j + 1);
        porUnir -= bloque.reduce((s, l) => s + l.length, 0);
        if (porUnir < 0) break;
        const unido = comoObjeto(bloque.join('\n')) ?? comoObjeto(bloque.map((l) => l.trimEnd()).join('\\n'));
        const objeto = unido ?? recuperar(bloque.join('\n'));
        if (objeto) {
          eventos.push({ ok: true, objeto, original: bloque.join('\n'), recuperada: !unido });
          i = j;
          completo = true;
          break;
        }
      }
    }
    if (!completo) eventos.push({ ok: false, original: linea });
  }
  return eventos;
}

/** Huella corta y estable, para reconocer una línea sin ID si se vuelve a importar. */
export function huella(texto: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `linea-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** Momento del evento: la fecha ISO, o la que va dentro del ID. */
function momento(fecha: unknown, id: string, ahora: Date): { iso: string; segura: boolean } {
  if (typeof fecha === 'string') {
    const t = fecha.trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
    const conZona = /T\d{2}:\d{2}/.test(t) ? (/(?:Z|[+-]\d{2}:\d{2})$/i.test(t) ? t : `${t}-05:00`) : '';
    const ms = Date.parse(conZona);
    if (!Number.isNaN(ms)) return { iso: new Date(ms).toISOString(), segura: true };
  }
  const p = /^(20\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(id);
  const deId = p ? Date.parse(`${p[1]}-${p[2]}-${p[3]}T${p[4]}:${p[5]}:${p[6]}-05:00`) : NaN;
  return { iso: (Number.isNaN(deId) ? ahora : new Date(deId)).toISOString(), segura: false };
}

const texto = (x: unknown): string => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '').trim();

/** Un dato del pago. Atajos puede mandarlo como lista o como diccionario: se juntan sus valores. */
const dato = (x: unknown): string => (typeof x === 'object' && x !== null
  ? Object.values(x).map(dato).filter(Boolean).join(' ') : texto(x)).replace(/\s+/g, ' ').slice(0, 80);

function crearDetectado(linea: Linea, ahora: Date): Detectado {
  const o = linea.ok ? linea.objeto : {};
  const tipo = texto(o.tipo).toLowerCase();
  const conocido = linea.ok && (tipo === 'sms' || tipo === 'correo' || tipo === 'applepay' || tipo === 'manual');
  const id = texto(o.id).slice(0, 80);
  const cuando = momento(o.fecha, id, ahora);
  const dudas = new Set<Duda>();
  if (!conocido || !id || texto(o.v) !== '1') dudas.add('linea');
  if (!cuando.segura) dudas.add('fecha');

  let base: Detectado = {
    id: conocido && id ? id : huella(linea.original), origen: 'otro', estado: 'pendiente', operacion: null, monto: null,
    ...enBogota(new Date(cuando.iso)), contraparte: '', banco: '', fuente: '', texto: '', dudas: [], respuesta: null,
    distintoDe: [], duplicadoDe: null, movimientoIds: [], recibido: cuando.iso,
  };
  if (conocido && (tipo === 'sms' || tipo === 'correo')) {
    base.origen = tipo;
  } else if (conocido && tipo === 'manual') {
    // Lo escribiste tú en el atajo «Nuevo movimiento»: un solo decimal no es una duda.
    // El atajo anterior, «Nuevo gasto», no decía la clase: todo era gasto.
    const clase = normalizar(dato(o.operacion));
    if (clase && clase !== 'gasto' && clase !== 'ingreso') dudas.add('linea');
    const elegida = dato(o.categoria);
    const monto = dato(o.monto);
    const leido = interpretarMonto(monto);
    const escrito = /^\d+[.,]\d{1,2}$/.test(monto) ? escritoAMonto(monto.replace('.', ',')) : leido.estado === 'seguro' ? leido.valor : null;
    if (!escrito) dudas.add('monto');
    base = {
      ...base, origen: 'manual', operacion: clase === 'ingreso' ? 'recibo' : 'compra', monto: escrito || leido.valor, contraparte: dato(o.comercio), fuente: dato(o.cuenta),
      respuesta: (pideCrear(elegida) ? dato(o.nueva).slice(0, 30).trim() : elegida) || null, texto: escrito ? '' : `Monto recibido: ${monto || 'vacío'}`,
    };
    if (normalizar(base.respuesta ?? '') === normalizar(DESPUES)) base.respuesta = null;
  } else if (conocido) {
    // Un número sin comillas perdería los ceros: 100.000 se leería como 100. Se usa como venía escrito.
    const escrito = typeof o.monto === 'number' ? /"monto"\s*:\s*([\d.]+)/.exec(linea.original)?.[1] : undefined;
    const monto = dato(o.monto);
    const contraparte = dato(o.comercio);
    const fuente = dato(o.tarjeta);
    const leido = interpretarMonto(escrito ?? monto);
    const extranjera = /usd|us\$|eur|€|dólar|dolar/i.test(monto);
    const seguro = leido.estado === 'seguro' && !!leido.valor;
    if (!seguro) dudas.add(extranjera ? 'moneda' : 'monto');
    base = {
      ...base, origen: 'applepay', operacion: 'compra', monto: leido.valor || null, contraparte, fuente,
      // Solo hace falta el texto original si el monto no se pudo leer bien.
      texto: seguro ? '' : monto || contraparte || fuente ? `Monto recibido: ${monto || 'vacío'}` : `Línea recibida: ${limpiarSms(linea.original)}`,
    };
  } else {
    base.texto = limpiarSms(linea.original);
  }
  // Una fecha futura solo puede ser un reloj mal puesto o una línea dañada.
  if (base.fecha > enBogota(ahora).fecha) {
    Object.assign(base, enBogota(ahora));
    dudas.add('fecha');
  }
  return { ...base, dudas: [...dudas] };
}

export interface Previa {
  /** Traen categoría de Atajos y cuenta conocida, sin dudas: se guardan de una vez. */
  listos: Array<{ detectado: Detectado; categoria: string; cambios: Cambio[] }>;
  /** Quedan en "Por clasificar". */
  nuevos: Detectado[];
  /** Categorías que pediste crear desde el atajo. */
  categorias: Array<{ antes: Categoria | null; despues: Categoria }>;
  ignorados: Array<{ detectado: Detectado; motivo: Motivo }>;
  /** Pendientes que ya estaban en la app y ahora traen respuesta. */
  respondidos: Array<{ antes: Detectado; despues: Detectado }>;
  repetidos: number;
  /** Pendientes que se guardaron con algo oculto que el archivo sí dice, como a quién le pagaste. */
  completados: Array<{ antes: Detectado; despues: Detectado }>;
  /** Líneas que antes no se entendían y ahora sí: las reemplaza su movimiento. */
  arreglados: Detectado[];
  /** El atajo ya agregó a su archivo las categorías que creó: la app lo anota para no pedir que se actualice. */
  listas?: { antes: Ajustes; despues: Ajustes };
}

const ocultos = (t: string): number => t.split('***').length;

export function prepararImportacion(contenido: string, datos: Datos, ahora: Date = new Date()): Previa {
  const previa: Previa = { listos: [], nuevos: [], categorias: [], ignorados: [], respondidos: [], completados: [], repetidos: 0, arreglados: [] };
  const guardados = new Map(datos.detectados.map((d) => [d.id, d]));
  /** La que ya tenga ese nombre se usa tal cual; si estaba archivada, vuelve a la lista. */
  const crearCategoria = (nombre: string, tipo: Categoria['tipo']) => {
    const hermanas = datos.categorias.filter((c) => c.tipo === tipo);
    const antes = hermanas.find((c) => normalizar(c.nombre) === normalizar(nombre)) ?? null;
    if (antes && !antes.archivada) return;
    const despues: Categoria = antes ? { ...antes, archivada: false } : {
      id: nuevoId(), tipo, nombre, icono: 'puntos', color: COLORES[hermanas.length % COLORES.length]!,
      orden: Math.max(-1, ...hermanas.map((c) => c.orden)) + 1, archivada: false, creado: ahora.toISOString(),
    };
    previa.categorias.push({ antes, despues });
    datos = { ...datos, categorias: [...datos.categorias.filter((c) => c !== antes), despues] };
  };
  const leidos = new Map<string, { detectado: Detectado; ignorar: Motivo | null; original: string; crear?: boolean }>();
  const respuestas = new Map<string, { categoria: string; linea: Linea }>();

  for (const linea of leerLineas(contenido)) {
    if (linea.ok && texto(linea.objeto.tipo).toLowerCase() === 'respuesta' && texto(linea.objeto.id)) {
      respuestas.set(texto(linea.objeto.id).slice(0, 80), { categoria: texto(linea.objeto.categoria), linea });
      continue;
    }
    let final = crearDetectado(linea, ahora);
    const previo = leidos.get(final.id);
    const antes = guardados.get(final.id);
    if (antes?.estado === 'pendiente' && antes.texto.includes('***') && esMensaje(antes) && linea.ok) {
      const { lectura } = datosDeSms(texto(linea.objeto.texto), datos.reglas, antes.recibido);
      if (ocultos(lectura.texto) < ocultos(antes.texto)) {
        const despues = { ...antes, texto: lectura.texto, contraparte: lectura.contraparte || antes.contraparte };
        previa.completados.push({ antes, despues });
        guardados.set(antes.id, despues);
      }
    }
    if (guardados.has(final.id) || previo?.original === linea.original) {
      previa.repetidos++;
      continue;
    }
    if (linea.ok && linea.recuperada) {
      const antes = [...new Set([linea.original, ...linea.original.split('\n')].map((l) => huella(l.trim())))]
        .flatMap((id) => guardados.get(id) ?? []);
      if (antes.some((d) => d.estado !== 'pendiente')) {
        previa.repetidos++;
        continue;
      }
      previa.arreglados.push(...antes);
    }
    let ignorar: Motivo | null = null;
    if (esMensaje(final) && linea.ok) {
      const leido = datosDeSms(texto(linea.objeto.texto), datos.reglas, final.recibido);
      ignorar = leido.ignorar;
      final = { ...final, ...leido.lectura, dudas: [...new Set([...final.dudas, ...leido.lectura.dudas])] };
    }
    // Mismo ID con otros datos: se guardan los dos, pero el segundo queda señalado.
    if (previo) {
      final = { ...final, id: huella(linea.original), dudas: [...new Set<Duda>([...final.dudas, 'linea'])] };
      if (guardados.has(final.id)) {
        previa.repetidos++;
        continue;
      }
    }
    const crear = linea.ok && final.origen === 'manual' && !final.dudas.includes('linea') && pideCrear(dato(linea.objeto.categoria));
    leidos.set(final.id, { detectado: final, ignorar, original: linea.original, crear });
  }

  for (const [id, { categoria, linea }] of respuestas) {
    const respondida = normalizar(categoria) !== normalizar(DESPUES) && !pideCrear(categoria) && categoria ? categoria : null;
    const nuevo = leidos.get(id);
    const guardado = guardados.get(id);
    if (nuevo) {
      nuevo.detectado.respuesta = respondida;
      if (respondida) nuevo.ignorar = null;
    } else if (guardado) {
      if (guardado.estado === 'pendiente' && respondida && guardado.respuesta !== respondida) {
        previa.respondidos.push({ antes: guardado, despues: { ...guardado, respuesta: respondida } });
      }
    } else {
      // Respuesta sin su movimiento: la primera línea se perdió.
      const detectado = crearDetectado({ ok: false, original: linea.original }, ahora);
      if (guardados.has(detectado.id)) previa.repetidos++;
      else leidos.set(detectado.id, { detectado: { ...detectado, respuesta: respondida }, ignorar: null, original: linea.original });
    }
  }

  const todos = [...leidos.values()];
  for (const { detectado: d, crear } of todos) if (crear && d.respuesta) crearCategoria(d.respuesta, d.operacion === 'recibo' ? 'ingreso' : 'gasto');
  const { ajustes } = datos;
  if (previa.categorias.length && ajustes.categoriasEnAtajos !== null && ajustes.guia?.atajos.includes('listas')) {
    const listas = leerListas(ajustes.categoriasEnAtajos);
    for (const { despues: c } of previa.categorias) listas[c.tipo]!.push(c.nombre);
    previa.listas = { antes: ajustes, despues: { ...ajustes, categoriasEnAtajos: JSON.stringify(listas) } };
  }
  const conNuevos: Datos = { ...datos, detectados: [...datos.detectados, ...todos.filter((x) => !x.ignorar).map((x) => x.detectado)] };
  /** Los de esta misma importación también gastan el tope exento de 4x1000. */
  const movimientos = [...datos.movimientos];
  for (const { detectado, ignorar } of todos) {
    if (ignorar) {
      previa.ignorados.push({ detectado, motivo: ignorar });
      continue;
    }
    const categoria = categoriaRespondida(detectado, datos);
    if (categoria && estaCompleto(detectado, conNuevos)) {
      const borrador = conGmf(borradorDetectado(detectado, datos), { ...datos, movimientos });
      const r = borrador.tipo === categoria.tipo ? clasificar(detectado, guardarMovimiento(borrador, datos)) : null;
      if (r?.ok) {
        // El detectado aún no existe en la base: se crea ya clasificado.
        const cambios = r.cambios.map((c): Cambio => (c.almacen === 'detectados' ? { ...c, antes: null } : c));
        previa.listos.push({ detectado, categoria: categoria.nombre, cambios });
        for (const c of cambios) if (c.almacen === 'movimientos' && c.despues) movimientos.push(c.despues);
        continue;
      }
    }
    previa.nuevos.push(detectado);
  }
  return previa;
}

/** Si hay algo escrito por los atajos. Evita importar cualquier otra cosa que estuviera copiada. */
export const traeMovimientos = (contenido: string): boolean =>
  leerLineas(contenido).some((l) => l.ok && /^(sms|correo|applepay|manual|respuesta)$/i.test(texto(l.objeto.tipo)));

export function resumenImportacion({ listos, nuevos, categorias, respondidos, completados }: Previa): string {
  const total = listos.length + nuevos.length;
  const nombres = categorias.map((c) => c.despues.nombre).join(', ');
  const creadas = nombres && ` ${categorias.length === 1 ? 'Categoría nueva' : 'Categorías nuevas'}: ${nombres}.`;
  if (total) return `${total === 1 ? '1 movimiento importado' : `${total} movimientos importados`}${nuevos.length ? `, ${nuevos.length} por clasificar` : ''}.${creadas}`;
  if (completados.length) return 'Los pendientes ya muestran a quién fue.';
  return respondidos.length ? 'Tus respuestas de Atajos ya están en los pendientes.' : 'No hay movimientos nuevos.';
}

/** `rescatados`: mensajes ignorados que sí quieres clasificar. */
export function cambiosImportacion(previa: Previa, rescatados: ReadonlySet<string> = new Set()): Cambio[] {
  const crear = (despues: Detectado): Cambio => ({ almacen: 'detectados', antes: null, despues });
  return [
    ...previa.categorias.map((c): Cambio => ({ almacen: 'categorias', ...c })),
    ...(previa.listas ? [{ almacen: 'ajustes', ...previa.listas } as Cambio] : []),
    ...previa.listos.flatMap((l) => l.cambios),
    ...previa.nuevos.map(crear),
    // De un código o una publicidad no se guarda el texto, solo que ya se revisó.
    ...previa.ignorados.map(({ detectado: d }) =>
      crear(rescatados.has(d.id) ? d : { ...d, estado: 'ignorado', texto: '', contraparte: '', monto: null })),
    ...previa.completados.map((r): Cambio => ({ almacen: 'detectados', ...r })),
    ...previa.respondidos.map((r): Cambio => ({ almacen: 'detectados', ...r })),
    ...previa.arreglados.map((antes): Cambio => ({ almacen: 'detectados', antes, despues: null })),
  ];
}
