import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { limpiarSms } from '../src/dominio/sms';
import { categoriasParaAtajos, crearCategoriaDe, prepararImportacion } from '../src/dominio/importacion';
import { datosPrueba } from './ayudas';
import { ATAJO_COPIAR, ejecutarAtajo, pasarAlAtajo, textoAtajo, textoTodo, type ClaseAtajo } from '../src/dominio/textosAtajos';

const CLASES: ClaseAtajo[] = ['gasto', 'sms', 'applepay', 'nequi', 'bbva', 'copiar'];

describe('textos para crear los atajos', () => {
  it('la guía trae los mismos textos que copia la app', () => {
    const guia = readFileSync('docs/atajos.md', 'utf8');
    for (const clase of CLASES) expect(guia, clase).toContain(`\`\`\`text\n${textoAtajo(clase, true)}\n\`\`\``);
    expect(guia).toContain(`\`\`\`text\n${textoTodo(['sms', 'nequi', 'bbva', 'applepay'])}\n\`\`\``);
  });

  it('numera los pasos y solo pregunta si lo pides', () => {
    for (const clase of CLASES) {
      for (const pregunta of [true, false]) {
        const texto = textoAtajo(clase, pregunta);
        const numeros = [...texto.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
        expect(numeros, clase).toEqual(numeros.map((_, i) => i + 1));
        expect(texto.includes('¿A qué corresponde?'), clase).toBe(pregunta && clase !== 'copiar' && clase !== 'gasto');
        expect(texto).toContain('misgastos-movimientos.txt');
      }
    }
    expect(textoAtajo('sms')).toContain('No muestres nada más ni pidas confirmación.');
    expect(ejecutarAtajo(ATAJO_COPIAR)).toBe('shortcuts://run-shortcut?name=Copiar%20movimientos');
    expect(pasarAlAtajo('Nuevo movimiento', '{"a":["Ñ & Co"]}')).toBe('shortcuts://run-shortcut?name=Nuevo%20movimiento&input=text&text=%7B%22a%22%3A%5B%22%C3%91%20%26%20Co%22%5D%7D');
  });

  it('el atajo único solo trae las automatizaciones y los pasos de quien lo pide', () => {
    const completo = textoTodo(['sms', 'nequi', 'bbva', 'applepay']);
    expect(completo.match(/^- Cuando /gm)).toHaveLength(11);
    expect(completo).toContain('Crea un solo atajo llamado "MisGastos"');
    expect(completo).toContain('Si la Entrada del atajo no tiene ningún valor');
    // Quien lo estrena todavía no tiene el archivo: no debe ver «El archivo no existe».
    for (const t of [completo, textoAtajo('copiar')]) expect(t).toContain('mostrar un error si no se encuentra desactivada');
    const deSms = textoTodo(['sms']);
    expect(deSms).toContain('con esta automatización:');
    expect(deSms).not.toMatch(/una notificación|Apple Pay|BBVA|Nequi/);
    expect(textoTodo(['nequi'])).not.toMatch(/contenido del mensaje|BBVA|Apple Pay/);
    expect(textoTodo(['applepay'])).not.toContain('AVISO');
    // El aviso va después de escribir en el archivo: si no sale, no se guardó.
    for (const t of [completo, deSms, ...(['sms', 'applepay', 'nequi', 'bbva'] as ClaseAtajo[]).map((c) => textoAtajo(c, true))]) {
      const partes = t.split('Muestra la notificación "Guardado en MisGastos".');
      expect(partes.length).toBe(t === completo ? 3 : 2);
      for (const antes of partes.slice(0, -1)) expect(antes.trimEnd()).toMatch(/sin borrar lo que ya tenga\.(\n\d+\.)?$/);
    }
    // Con un filtro vacío, la automatización de una notificación no se activa.
    for (const t of [completo, textoTodo(['bbva']), textoAtajo('nequi'), textoAtajo('bbva')]) expect(t).toContain('no dejes Título, Subtítulo ni Mensaje vacíos');
    // Cada automatización de notificación dice en qué campo va su único filtro.
    for (const l of completo.split('\n').filter((x) => x.includes('una notificación de la app'))) expect(l).toMatch(/con un solo filtro: (Título|Mensaje) contiene "[^"]+"\.$/);
    expect(textoAtajo('sms')).not.toContain('Subtítulo');
    for (const t of [completo, deSms]) {
      const numeros = [...t.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
      expect(numeros).toEqual(numeros.map((_, i) => i + 1));
    }
  });

  it('la app lee la línea que arma el atajo, aunque el aviso traiga comillas o saltos', () => {
    const armar = (texto: string, valores: Record<string, string>): string[] =>
      [...texto.matchAll(/(\{"v":"1".*?"\})/g)].map((m) => m[1]!.replace(/"(\w+)":"\[[^\]]*\]"/g, (_, k: string) => `"${k}":"${valores[k]}"`));
    const datos = datosPrueba();
    const leer = (lineas: string[]) => prepararImportacion(lineas.join('\n'), datos, new Date('2026-03-10T20:00:00-05:00'));
    const base = { fecha: '2026-03-10T12:32:00-05:00' };
    const avisos = [
      'Banco Ficticio: Recibiste una transferencia por $1,000.00 de PERSONA PRUEBA en tu cuenta **0000, el 10/03/26 a las 12:31. Siempre a tu lado.',
      'Banco Ficticio: Recibiste $1.000 de PERSONA "PRUEBA" ÑANDÚ 🎉.\nSi tienes dudas, escríbenos: "ayuda"',
      'Banco Ficticio: Recibiste $1.000 de PERSONA PRUEBA.\n\n{Mensaje automático}\\ fin "',
    ];
    const lineas = avisos.flatMap((texto, i) => {
      const [linea, ...resto] = armar(textoAtajo('sms'), { ...base, id: `s${i}`, texto });
      expect(resto).toEqual([]);
      return [linea!];
    });
    const previa = leer(lineas);
    expect([...previa.nuevos, ...previa.ignorados.map((x) => x.detectado)].map((d) => [d.id, d.monto, d.operacion, d.dudas.includes('linea')]))
      .toEqual(avisos.map((_, i) => [`s${i}`, 1_000_00, 'recibo', false]));
    expect(previa.nuevos[0]).toMatchObject({ contraparte: 'PERSONA PRUEBA', fecha: '2026-03-10', hora: '12:31' });

    const pago = armar(textoAtajo('applepay'), { ...base, id: 'p1', monto: '$25.900', comercio: 'CAFÉ "EL FALSO"', tarjeta: 'Visa' });
    expect(leer(pago).nuevos).toMatchObject([{ id: 'p1', monto: 25_900_00, contraparte: 'CAFÉ "EL FALSO"' }]);
    for (const [operacion, categoria, nueva, leida] of [['Gasto', 'Mercado', '', 'compra'], ['Ingreso', 'Ventas', '', 'recibo'], ['Gasto', '+ Crear categoría de gasto', 'Mascotas "Ñ"', 'compra'], ['Ingreso', '+ Crear categoría de ingreso', 'Arriendos', 'recibo']] as const) {
      const manual = armar(textoAtajo('gasto'), { ...base, id: 'm1', operacion, monto: '12500', categoria, nueva, cuenta: datos.cuentas[0]!.nombre, comercio: '' });
      expect(manual).toHaveLength(1);
      const { listos, nuevos, categorias } = leer(manual);
      expect(categorias.map((c) => c.despues.nombre)).toEqual(nueva ? [nueva] : []);
      expect([...listos.map((l) => l.detectado), ...nuevos]).toMatchObject([{ id: 'm1', monto: 12_500_00, operacion: leida }]);
    }
    // Las palabras que pide elegir son las mismas claves del archivo de categorías.
    const claves = Object.keys(JSON.parse(categoriasParaAtajos(datos)));
    for (const clave of ['Gasto', 'Ingreso', 'cuentas']) expect(claves).toContain(clave);
    expect(textoAtajo('gasto')).toContain('dos elementos, Gasto e Ingreso, con mayúscula inicial');
    // El reemplazo que se le pide al atajo deja la categoría nueva en su lista, y el archivo sigue sirviendo.
    expect(textoAtajo('gasto')).toContain('por este texto, con sus comillas y su coma, cambiando cada parte entre corchetes por su valor: [la categoría que elegí]","[el texto NUEVA].');
    const elegida = crearCategoriaDe('gasto');
    const despues = JSON.parse(categoriasParaAtajos(datos).replaceAll(elegida, `${elegida}","Mascotas`));
    expect(despues.Gasto.slice(0, 3)).toEqual(['Después', elegida, 'Mascotas']);
    expect({ ...despues, Gasto: despues.Gasto.filter((n: string) => n !== 'Mascotas') }).toEqual(JSON.parse(categoriasParaAtajos(datos)));
    // Con la pregunta activada, la respuesta va en otra línea con el mismo ID.
    const [mensaje, respuesta] = armar(textoAtajo('sms', true), { ...base, id: 'r1', texto: 'Banco Ficticio: Pagaste $9.000 a TIENDA FALSA', categoria: 'Mercado' });
    const r = leer([mensaje!, respuesta!]);
    expect([...r.listos.map((l) => l.detectado), ...r.nuevos]).toMatchObject([{ id: 'r1', respuesta: 'Mercado' }]);
    // La acción que hacía fallar el atajo no se pide para armar ninguna línea.
    for (const c of ['gasto', 'sms', 'applepay', 'nequi', 'bbva'] as const) expect(textoAtajo(c, true)).not.toMatch(/acción Diccionario|crea otro diccionario/i);
  });

  it('cada aviso conocido de Nequi activa una sola automatización', () => {
    const filtros = [...textoAtajo('nequi').matchAll(/Mensaje contiene "([^"]+)"/g)].map((m) => m[1]!.toLowerCase());
    for (const mensaje of [
      'PERSONA PRUEBA te envió 100, ¡lo mejor!', 'Te contamos que el envío de plata por $4.000 fue exitoso.',
      'Envío exitoso, la plata ya está en el Nequi destino.✈️ Recuerda que no se puede cancelar. Avísale a tu amigo que ya le llegó. ✨',
      'Recibiste $200.000 de PERSONA PRUEBA', 'Pagaste $9.000 en TIENDA FALSA',
    ]) expect(filtros.filter((f) => mensaje.toLowerCase().includes(f)), mensaje).toHaveLength(1);
  });

  it('la expresión del texto oculta cuentas y respeta montos', () => {
    const fuente = /regular (\S.*) por \*\*\*/.exec(textoAtajo('sms'))![1]!;
    const oculto = 'Pagaste $1.250.000 y COP 1250000 desde 12345678901'.replace(new RegExp(fuente, 'g'), '***');
    expect(oculto).toBe('Pagaste $1.250.000 y COP 1250000 desde ***');
    expect(limpiarSms(oculto)).toBe(oculto);
    // El celular de la otra persona dice a quién le pagaste; una cuenta que empieza por 3 no lo es.
    const pasar = (t: string) => t.replace(new RegExp(fuente, 'g'), '***');
    for (const t of ['Enviaste $20.000 a la llave 3001234567 el 10/03/26', 'Enviaste $20.000 al +573001234567.']) expect(pasar(t)).toBe(t);
    expect(pasar('cuenta 30012345678, tarjeta 4111111111111111, llave 900123456')).toBe('cuenta ***, tarjeta ***, llave ***');
  });
});
