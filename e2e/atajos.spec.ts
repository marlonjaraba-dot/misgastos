import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { hoy } from '../src/dominio/fechas';
import { ENTRE_PROPIAS_DESDE } from '../src/dominio/gmf';
import { crearRespaldo } from '../src/datos/respaldo';
import { cargar, elegirArchivo, guardar, marcar } from './ayudas';
import { archivoFicticio, copiaFicticia, datosFicticios } from './ficticio';

async function preparar(page: Page, app = 'misgastos') {
  await page.goto(`/${app}/#/copias`);
  await page.getByLabel('Archivo de copia').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(copiaFicticia()) });
  await page.getByRole('button', { name: 'Reemplazar todo' }).click();
  await page.getByText('Copia restaurada.').click();
}
async function importarTodo(page: Page) {
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, archivoFicticio());
  await page.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click();
  await page.getByText('7 movimientos importados, 7 por clasificar.').click();
}
const tarjeta = (page: Page, texto: string) => page.getByRole('article').filter({ hasText: texto });
const tiquete = (page: Page) => page.getByRole('region', { name: /^Resumen de/ });

test('importar: de una vez, contador, sin contar en totales y sin repetir', async ({ page }) => {
  await preparar(page);
  await page.goto('/misgastos/#/');
  const antes = await tiquete(page).innerText();
  await page.getByRole('link', { name: /Por clasificar/ }).click();
  await elegirArchivo(page, archivoFicticio());
  const hoja = page.getByRole('dialog', { name: 'Revisa estos mensajes' });
  await expect(hoja).toContainText('No parecen movimientos (2)');
  await expect(hoja).toContainText('Código o aprobación');
  await expect(hoja).toContainText('Transacción no realizada');
  await hoja.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('article')).toHaveCount(7);
  await expect(tarjeta(page, 'Transferiste $50.000 a Ñoño Prueba. ¿A qué gasto corresponde?')).toBeVisible();
  await expect(tarjeta(page, 'Recibiste $200.000 de PERSONA PRUEBA. ¿A qué ingreso corresponde?')).toBeVisible();
  await expect(tarjeta(page, 'Una línea del archivo no se entiende.')).toContainText('Hay datos por revisar');

  await page.goto('/misgastos/#/');
  await expect(page.getByLabel('7 pendientes')).toBeVisible();
  expect(await tiquete(page).innerText()).toBe(antes);

  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, archivoFicticio());
  // La línea dañada cambia de fecha en cada archivo inventado, pero no su contenido.
  await expect(page.getByText('No hay movimientos nuevos.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(7);
  await expect(hoja).toBeHidden();

  // Un archivo equivocado no se importa.
  await page.getByLabel('Archivo de movimientos').setInputFiles({ name: 'compras.txt', mimeType: 'text/plain', buffer: Buffer.from('pan, leche') });
  await expect(page.getByText('Ese no es el archivo. Elige misgastos-movimientos.txt.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(7);
});

test('el botón de importar abre siempre lo mismo: la primera vez explica dónde está el archivo', async ({ page }) => {
  await preparar(page);
  await page.goto('/misgastos/#/pendientes');
  const importar = page.locator('main').getByRole('button', { name: 'Importar movimientos' });
  const hoja = page.getByRole('dialog');
  await importar.click();
  await hoja.getByRole('button', { name: 'Ya la vi, importar' }).click();
  await expect(hoja).toContainText('misgastos-movimientos.txt');
  await expect(hoja).toContainText('Si no ves ese archivo, tu iPhone todavía no ha guardado ningún pago.');
  // Atajos solo se ofrece a quien lo eligió en la configuración.
  await expect(hoja.getByRole('button')).toHaveText(['', 'Abrir Archivos']);
  if (process.env.CAPTURAS) { await page.waitForTimeout(500); await page.screenshot({ path: 'capturas/34-archivo.png' }); }
  const archivo = { name: 'misgastos-movimientos.txt', mimeType: 'text/plain', buffer: Buffer.from(archivoFicticio()) };
  const abrir = async (toque: () => Promise<void>) => (await Promise.all([page.waitForEvent('filechooser'), toque()]))[0];
  await (await abrir(() => hoja.getByRole('button', { name: 'Abrir Archivos' }).click())).setFiles(archivo);
  await hoja.getByRole('button', { name: 'Continuar' }).click();
  await expect(hoja).toBeHidden();
  await expect(page.getByRole('article')).toHaveCount(7);
  // Desde ahí, un toque abre Archivos sin preguntar nada, también en Inicio y al volver a abrir la app.
  await page.goto('/misgastos/#/');
  await page.reload();
  await (await abrir(() => importar.click())).setFiles(archivo);
  await expect(page.getByText('No hay movimientos nuevos.')).toBeVisible();
  await expect(page.locator('h1')).toHaveText('Por clasificar');
  await expect(hoja).toHaveCount(0);
});

test('clasificar, corregir, dividir, transferir, descartar y deshacer', async ({ page }) => {
  await preparar(page);
  await importarTodo(page);

  await tarjeta(page, 'PERSONA PRUEBA').getByRole('link').click();
  await expect(page.getByText('Un SMS no confirma que el dinero se haya movido')).toBeVisible();
  await page.getByText('Ver mensaje').click();
  await expect(page.locator('blockquote')).toContainText('Recibiste $200.000');
  await expect(page.getByLabel('Cuenta')).toHaveValue('billetera');
  await page.getByRole('button', { name: 'Ventas' }).click();
  await page.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(page.getByRole('article')).toHaveCount(6);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByRole('article')).toHaveCount(7);

  // Dividir: la última parte se calcula sola. El enlace del SMS no se puede abrir.
  await tarjeta(page, 'Ñoño Prueba').getByRole('link').click();
  await expect(page.getByText('Puede ser una estafa')).toBeVisible();
  await expect(page.locator('blockquote')).toContainText('Dudas en [enlace]');
  await expect(page.locator('blockquote a')).toHaveCount(0);
  await page.getByLabel('Cuenta').selectOption('banco');
  await page.getByRole('button', { name: 'Dividir en varias categorías' }).click();
  await page.getByLabel('Parte 1').selectOption('cat-mercado');
  await page.getByLabel('Monto', { exact: true }).fill('30000');
  await expect(page.getByLabel('Partes')).toContainText('$20.000');
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page.getByText('Elige la categoría de cada parte.')).toBeVisible();
  await page.getByLabel('Parte 2').selectOption('cat-hogar');
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page.getByRole('article')).toHaveCount(6);

  // El retiro ya viene como transferencia a Efectivo.
  await tarjeta(page, 'Retiraste').getByRole('link').click();
  await expect(page.getByText('Retiro de efectivo.')).toBeVisible();
  await expect(page.getByLabel('Entra a')).toHaveValue('cta-efectivo');
  await page.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(page.getByRole('article')).toHaveCount(5);

  // Dinero propio que llega de otra cuenta.
  await tarjeta(page, 'PERSONA PRUEBA').getByRole('link').click();
  await page.getByRole('button', { name: 'Es entre mis cuentas' }).click();
  await expect(page.getByLabel('Entra a')).toHaveValue('billetera');
  await page.getByLabel('Sale de').selectOption('banco');
  await page.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(page.getByRole('article')).toHaveCount(4);

  await tarjeta(page, 'Una línea del archivo').getByRole('link').click();
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByRole('article')).toHaveCount(3);

  await page.goto('/misgastos/#/movimientos');
  await page.getByLabel('Buscar movimientos').fill('Ñoño');
  await expect(page.getByText('2 movimientos · Gastos $50.000 · Ingresos $0')).toBeVisible();
});

test('pregunta por el posible duplicado y luego guarda con un toque', async ({ page }) => {
  await preparar(page);
  await importarTodo(page);
  await expect(page.getByText('Puede estar repetido')).toHaveCount(2);
  await page.getByRole('article').filter({ hasText: /SUPERMERCADO FICT\b/ }).getByRole('link').click();
  await expect(page.getByLabel('Posible duplicado')).toContainText('Pagaste $45.900 en Supermercado Ficticio.');
  await page.getByRole('button', { name: 'Sí, dejar uno' }).click();
  await expect(page.getByRole('article')).toHaveCount(6);
  await expect(page.getByText('Puede estar repetido')).toHaveCount(0);

  // Primera vez con esa tarjeta: sugiere la categoría, pero pide la cuenta.
  await page.getByRole('article').filter({ hasText: /Supermercado Ficticio/ }).getByRole('link').click();
  await page.getByRole('button', { name: /¿Mercado\?/ }).click();
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page.getByText('Elige una cuenta.')).toBeVisible();
  await page.getByLabel('Cuenta').selectOption('credito');
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page.getByRole('article')).toHaveCount(5);

  const linea = (id: string, extra: object) => JSON.stringify({ v: '1', tipo: 'applepay', id, fecha: new Date().toISOString(), monto: '$ 12.000,00', comercio: 'Supermercado Ficticio', tarjeta: 'Visa de Mentira', ...extra });
  await elegirArchivo(page, [linea('otro-1', {}), linea('otro-2', { monto: '$ 9.000,00', comercio: 'Lugar Nuevo' }), '{"v":"1","tipo":"respuesta","id":"otro-2","categoria":"Salidas"}'].join('\n'));
  await tarjeta(page, '$12.000').getByRole('button', { name: 'Mercado' }).click();
  await expect(page.getByText('Guardado en Mercado.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(5);
  await page.goto('/misgastos/#/movimientos');
  await expect(page.getByRole('link', { name: /Lugar Nuevo.*Salidas.*Tarjeta Ejemplo.*9\.000/ })).toBeVisible();
});

test('probar un SMS, enseñar una frase y releer los pendientes', async ({ page }) => {
  await preparar(page);
  await importarTodo(page);
  await expect(tarjeta(page, 'No entendí este mensaje.')).toHaveCount(1);
  await page.goto('/misgastos/#/probar-sms');
  await page.getByRole('button', { name: 'Ejemplo inventado' }).click();
  await expect(page.getByLabel('Resultado')).toContainText('Compra');
  await expect(page.getByLabel('Resultado')).toContainText('$45.900');

  await page.getByLabel('Mensaje').fill('BancoInventado informa: mov. débito VR 77.000 saldo 5.000.000 comercio TIENDA FALSA ref 90');
  await expect(page.getByLabel('Resultado')).toContainText('No se entiende');
  await page.getByRole('button', { name: 'Ajustar la frase' }).click();
  const frase = page.getByLabel('Frase', { exact: true });
  await frase.fill('débito VR 77.000 saldo 5.000.000 comercio TIENDA FALSA ref');
  const poner = async (texto: string, boton: string) => {
    await frase.evaluate((el: HTMLTextAreaElement, t) => { const i = el.value.indexOf(t); el.focus(); el.setSelectionRange(i, i + t.length); }, texto);
    await page.getByRole('button', { name: boton, exact: true }).click();
  };
  await poner('5.000.000', 'Lo que cambia');
  await expect(page.getByText('La frase necesita un solo {monto}.')).toBeVisible();
  await poner('77.000', 'Monto');
  await poner('TIENDA FALSA', 'Persona o comercio');
  await expect(frase).toHaveValue('débito VR {monto} saldo {...} comercio {persona} ref');
  await expect(page.getByText('Coincide: Compra · $77.000 · TIENDA FALSA')).toBeVisible();
  await page.getByLabel('Nombre').fill('Banco Inventado');
  await page.getByLabel('Palabra clave').fill('no aparece');
  await page.getByRole('button', { name: 'Guardar frase' }).click();
  await expect(page.getByText('El mensaje no tiene esa palabra.')).toBeVisible();
  await page.getByLabel('Palabra clave').fill('BancoInventado');
  await page.getByRole('button', { name: 'Guardar frase' }).click();
  await expect(page.getByText('Frase guardada.')).toBeVisible();

  await page.goto('/misgastos/#/pendientes');
  await expect(tarjeta(page, 'Pagaste $32.500 en PANADERIA DE MENTIRA.')).not.toContainText('Hay datos por revisar');
  await page.goto('/misgastos/#/atajos');
  await page.getByRole('button', { name: /Banco Inventado/ }).click();
  await page.getByLabel('Cuenta').selectOption('banco');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('button', { name: /Banco Inventado/ })).toContainText('Banco Ficticio · 1 frase propia');
});

test('quien arma sus atajos a mano guarda el archivo, y la app dice qué le falta', async ({ page }) => {
  await page.goto('/misgastos/#/atajos');
  await expect(page.getByText('Atajos todavía no las tiene')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar el archivo a mano' }).click();
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar archivo' }).click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toBe('misgastos-listas.txt');
  const lista = JSON.parse(await readFile(await archivo.path(), 'utf8'));
  expect(lista.gasto.slice(0, 2)).toEqual(['Después', 'Comidas']);
  await expect(page.getByText('Atajos está al día')).toBeVisible();
  await page.goto('/misgastos/#/categorias');
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await page.getByLabel('Nombre').fill('Víveres');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('A tu atajo le falta: Víveres')).toBeVisible();
  await page.getByRole('link', { name: 'Ver cómo' }).click();
  await expect(page.getByRole('heading', { name: 'Anotar sin abrir la app' })).toBeVisible();
});

test('quien prefiere copiar y pegar también tiene siempre los mismos pasos', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Solo Chromium permite dar permiso al portapapeles en la prueba');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const copiar = (texto: string) => page.evaluate((t) => navigator.clipboard.writeText(t), texto);
  const importar = page.locator('main').getByRole('button', { name: 'Importar movimientos' });
  const hoja = page.getByRole('dialog');
  const pegar = hoja.getByRole('button', { name: 'Pegar movimientos' });
  const yaGuardo = hoja.getByRole('button', { name: 'Ya la vi, importar' });
  await page.goto('/misgastos/#/atajos');
  await page.getByRole('button', { name: 'Copiar y pegar' }).click();
  await expect(page.getByText('El iPhone pide permiso con un globo que dice Pegar.')).toBeVisible();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/35-modo.png' });

  // Si lo copiado es otra cosa, no se importa nada y se explica qué hacer.
  await page.goto('/misgastos/#/pendientes');
  await copiar('Lista de compras: pan, leche');
  // La primera vez el archivo puede no existir: se explica antes de que el iPhone muestre un error.
  await importar.click();
  await expect(hoja).toContainText('Si todavía no la has visto, no hay nada que importar.');
  if (process.env.CAPTURAS) { await page.waitForTimeout(500); await page.screenshot({ path: 'capturas/36-primera.png' }); }
  await hoja.getByRole('button', { name: 'Todavía no' }).click();
  await expect(hoja).toBeHidden();
  // La primera vez ofrece el archivo, aunque esté elegido Atajos: así nadie queda en otra app sin saber qué hacer.
  await importar.click();
  await yaGuardo.click();
  await expect(hoja.getByRole('heading', { name: 'Toca tu archivo' })).toBeVisible();
  await expect(pegar).toHaveCount(0);
  await hoja.getByRole('button', { name: 'Copiar y pegar con Atajos' }).click();
  await expect(hoja).toContainText('el atajo Copiar movimientos termine');
  if (process.env.CAPTURAS) { await page.waitForTimeout(500); await page.screenshot({ path: 'capturas/33-pegar.png' }); }
  await pegar.click();
  await expect(hoja.getByRole('alert')).toContainText('Todavía no hay movimientos guardados.');
  await expect(page.locator('.tarjeta')).toHaveCount(0);

  // Al volver de Atajos se importa de una vez; solo se muestra lo que no parece un movimiento.
  await copiar(archivoFicticio());
  await pegar.click();
  await expect(page.getByText(/^7 movimientos importados, 7 por clasificar\.$/)).toBeVisible();
  await expect(hoja).toContainText('No parecen movimientos (2)');
  await hoja.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.locator('.tarjeta')).toHaveCount(7);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.locator('.tarjeta')).toHaveCount(0);
  await importar.click();
  await pegar.click();
  await expect(page.locator('.tarjeta')).toHaveCount(7);
  await expect(hoja).toBeHidden();

  // Con algo ya importado no vuelve a preguntar, y el mensaje habla de lo copiado.
  await copiar('Otra cosa');
  await importar.click();
  await pegar.click();
  await expect(hoja.getByRole('alert')).toContainText('Lo copiado no son movimientos');

  // Desde Inicio lleva a las preguntas, también si no había nada nuevo.
  await page.goto('/misgastos/#/');
  await copiar(JSON.stringify({ v: '1', tipo: 'sms', id: 'otro-1', fecha: new Date().toISOString(), texto: 'Banco Ficticio: Compraste $12.000 en TIENDA NUEVA con tu tarjeta *0000' }));
  await importar.click();
  await pegar.click();
  await expect(page.locator('h1')).toHaveText('Por clasificar');
  await expect(page.getByText('1 movimiento importado, 1 por clasificar.')).toBeVisible();
  await expect(page.getByText('Pagaste $12.000 en TIENDA NUEVA')).toBeVisible();
  await page.goto('/misgastos/#/');
  await importar.click();
  await pegar.click();
  await expect(page.getByText('No hay movimientos nuevos.')).toBeVisible();
  await expect(page.locator('h1')).toHaveText('Por clasificar');
});

test('crear los atajos: copia la descripción y abre Atajos', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Solo Chromium permite dar permiso al portapapeles en la prueba');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const hoja = page.getByRole('dialog');
  // Solo está en la configuración, no en las pantallas de uso diario.
  for (const ruta of ['', 'pendientes']) {
    await page.goto(`/misgastos/#/${ruta}`);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByText('Crear los atajos')).toHaveCount(0);
  }
  await page.goto('/misgastos/#/atajos');
  await page.getByRole('button', { name: 'Crear los atajos' }).click();
  await expect(hoja.getByRole('switch')).toBeDisabled();
  await expect(hoja.getByRole('link', { name: /Nuevo movimiento/ })).toHaveAttribute('href', '#/rapido');
  if (process.env.CAPTURAS) { await page.waitForTimeout(500); await page.screenshot({ path: 'capturas/32-crear-atajos.png' }); }
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await hoja.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  for (const [nombre, contiene] of [['SMS del banco', '"transferiste"'], ['Apple Pay', '"tipo":"applepay"'], ['Copiar movimientos', 'portapapeles'], ['Avisos de Nequi', 'app Nequi'], ['Avisos de BBVA', 'app BBVA']] as const) {
    const enlace = hoja.getByRole('link', { name: nombre });
    await expect(enlace).toHaveAttribute('href', 'shortcuts://create-shortcut');
    await enlace.click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(contiene);
  }
  await expect(page.getByText('Texto copiado. Pégalo en Atajos.')).toBeVisible();
});

test('entiende las líneas que el atajo escribió como texto', async ({ page }) => {
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, '{{"v": 1, "tipo": "sms", "id": "texto-1", "fecha": "2026-01-15T16:49:48-05:00", "texto": "PRUEBA MISGASTOS: Recibiste $50.000 de "María Ñáñez" en tu cuenta ***"}}\n');
  await expect(tarjeta(page, 'Recibiste $50.000 de María Ñáñez. ¿A qué ingreso corresponde?')).not.toContainText('Hay datos por revisar');
});

test('un aviso sin texto se explica, y los que vienen con separadores vacíos se leen bien', async ({ page }) => {
  await page.goto('/misgastos/#/pendientes');
  const linea = (id: string, texto: string) => JSON.stringify({ v: '1', tipo: 'sms', id, fecha: new Date().toISOString(), texto });
  await elegirArchivo(page, [linea('sin-texto', ': .'), linea('con-separadores', ': . . Recibiste 2000 de prueba')].join('\n'));
  await expect(tarjeta(page, 'Recibiste $2.000 de prueba.')).not.toContainText('Hay datos por revisar');
  await tarjeta(page, 'Llegó un aviso, pero sin texto.').getByRole('link').first().click();
  await expect(page.getByText('El atajo se ejecutó, pero no guardó el mensaje.')).toBeVisible();
  await expect(page.getByText('Ninguna frase conocida')).toHaveCount(0);
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/36-sin-texto.png' });
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByText('Llegó un aviso, pero sin texto.')).toHaveCount(0);
});

test('un pago de Apple Pay sin datos se explica y se puede completar', async ({ page }) => {
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, JSON.stringify({ v: '1', tipo: 'applepay', id: 'vacio-1', fecha: new Date().toISOString(), monto: '', comercio: '', tarjeta: '' }));
  await tarjeta(page, 'Apple Pay avisó de un pago, pero sin datos.').getByRole('link').first().click();
  await expect(page.getByText('No llegó el monto, el comercio ni la tarjeta.')).toBeVisible();
  await page.getByText('Ver lo que llegó').click();
  await expect(page.getByText(/^Línea recibida: \{/)).toBeVisible();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/29-sin-datos.png' });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByText('No queda nada por clasificar.')).toBeVisible();
});

test('transferencia propia sin tener las cuentas: se crean sin salir y después se recuerda', async ({ page }) => {
  const sms = (id: string, monto: string) => JSON.stringify({
    v: '1', tipo: 'sms', id, fecha: new Date().toISOString(),
    texto: `Bancolombia: PEPITA, recibiste una transferencia de PEPITA PRUEBA FALSA por ${monto} en tu cuenta *0000 conectada a la llave ***. Dudas al ***`,
  });
  const hoja = page.getByRole('dialog');
  const importar = async (linea: string) => {
    await page.goto('/misgastos/#/pendientes');
    await elegirArchivo(page, linea);
    await page.getByRole('article').getByRole('link').first().click();
  };
  await importar(sms('p1', '$1,000.00'));
  await expect(page.getByText('PEPITA PRUEBA FALSA se llama como tú.')).toBeVisible();
  // Un aviso ya trae su fecha.
  await expect(page.getByRole('button', { name: '¿Fue ayer?' })).toBeHidden();
  await page.getByRole('button', { name: 'Sí, es mío' }).click();
  await expect(page.getByText('Tienes solo Efectivo.')).toBeVisible();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/30-propia.png' });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Crear cuenta Bancolombia' }).click();
  await expect(hoja.getByLabel('Nombre')).toHaveValue('Bancolombia');
  await hoja.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByLabel('Entra a').locator('option:checked')).toHaveText('Bancolombia ($0)');
  await page.getByLabel('Sale de').selectOption('Nueva cuenta…');
  await hoja.getByRole('button', { name: 'Billetera' }).click();
  await hoja.getByLabel('Nombre').fill('Nequi');
  await hoja.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByLabel('Sale de').locator('option:checked')).toHaveText('Nequi ($0)');
  await expect(page.getByLabel('Entra a').locator('option:checked')).toHaveText('Bancolombia ($0)');
  await guardar(page, 'Guardar transferencia');

  await importar(sms('p2', '$7,000.00'));
  await expect(page.getByText('La última vez con PEPITA PRUEBA FALSA fue así.')).toBeVisible();
  await page.getByRole('button', { name: 'Sí, es mío' }).click();
  await guardar(page, 'Guardar transferencia');
  await page.goto('/misgastos/#/cuentas');
  await expect(page.getByRole('link', { name: /Bancolombia/ })).toContainText('$8.000');
  // Salieron $8.000 y, hasta 2026, el 4x1000 de las dos transferencias.
  await expect(page.getByRole('link', { name: /Nequi/ })).toContainText(hoy() < ENTRE_PROPIAS_DESDE ? '−$8.032' : '−$8.000');
});

test('pasar dinero a otro banco propio por llave: propone el destino y ofrece crearlo', async ({ page }) => {
  const hoja = page.getByRole('dialog');
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, JSON.stringify({
    v: '1', tipo: 'sms', id: 'll1', fecha: new Date().toISOString(),
    texto: 'Bancolombia: PEPITA, transferiste $27,800.00 a la llave @bbva*** desde tu cuenta *0000 a PEPITA PRUEBA FALSA. Con Bre-b es de una y gratis.',
  }));
  await page.getByRole('article').getByRole('link').first().click();
  await page.getByRole('button', { name: 'Sí, es mío' }).click();
  for (const nombre of ['Bancolombia', 'BBVA']) {
    await page.getByRole('button', { name: `Crear cuenta ${nombre}` }).click();
    await hoja.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(hoja).toBeHidden();
  }
  await expect(page.getByLabel('Sale de').locator('option:checked')).toHaveText('Bancolombia ($0)');
  await expect(page.getByLabel('Entra a').locator('option:checked')).toHaveText('BBVA ($0)');
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/31-llave.png' });
  await guardar(page, 'Guardar transferencia');
});

test('un envío de Nequi sin valor pregunta cuánto fue', async ({ page }) => {
  await preparar(page);
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, JSON.stringify({
    v: '1', tipo: 'sms', id: 'nq1', fecha: new Date().toISOString(),
    texto: 'Nequi: Tu plata llegó con éxito 💜. Envío exitoso, la plata ya está en el Nequi destino.✈️ Recuerda que no se puede cancelar. Avísale a tu amigo que ya le llegó. ✨',
  }));
  const aviso = page.getByRole('article').filter({ hasText: 'Transferiste dinero, pero el aviso no dice cuánto.' });
  await expect(aviso).toContainText('Falta el valor');
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/80-sin-valor.png' });
  await aviso.getByRole('link').first().click();
  // El teclado ya está abierto y se ve lo que se escribe: solo falta el valor.
  await marcar(page, ['3', '0', '000']);
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/81-sin-valor.png' });
  await expect(page.getByRole('button', { name: 'Monto $30.000. Cambiar' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('Cuenta', { exact: true }).locator('option:checked')).toHaveText(/^Nequi/);
  await page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: 'Comidas' }).click();
  await guardar(page, 'Guardar gasto');
  await page.goto('/misgastos/#/movimientos');
  await expect(page.getByRole('link', { name: /Comidas.*30\.000/ }).first()).toBeVisible();
});

test('el pago de la tarjeta de crédito entra como transferencia a la tarjeta', async ({ page }) => {
  await preparar(page);
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, JSON.stringify({
    v: '1', tipo: 'sms', id: 'tc1', fecha: new Date().toISOString(),
    texto: 'BBVA: ¡Gracias por tu pago!. Realizaste con éxito el pago de tu tarjeta de crédito terminada en *1111 por valor de $80,000.00 el 2026-03-10 a las 17:27',
  }));
  const aviso = page.getByRole('article').filter({ hasText: 'Pagaste $80.000 a tu tarjeta de crédito.' });
  await expect(aviso).toContainText('BBVA *1111');
  await aviso.getByRole('link').first().click();
  await expect(page.getByLabel('Entra a').locator('option:checked')).toHaveText(/^Tarjeta Ejemplo/);
  await page.getByRole('button', { name: 'Crear cuenta BBVA' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByLabel('Sale de').locator('option:checked')).toHaveText(/^BBVA/);
  await expect(page.getByLabel('Entra a').locator('option:checked')).toHaveText(/^Tarjeta Ejemplo/);
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/78-pago-tarjeta.png' });
  await guardar(page, 'Guardar transferencia');
});

test('dinero entre bancos propios: dos avisos, una transferencia, y repetir un gasto', async ({ page }) => {
  await preparar(page);
  await page.goto('/misgastos/#/');
  const ingresos = tiquete(page).locator('div', { hasText: /^Ingresos/ }).last();
  const antes = await ingresos.innerText();
  await page.goto('/misgastos/#/pendientes');
  const sms = (id: string, texto: string) => JSON.stringify({ v: '1', tipo: 'sms', id, fecha: new Date().toISOString(), texto });
  await elegirArchivo(page, [
    sms('par-1', 'Banco Ficticio: Transferiste $70.000 desde tu cuenta *0000 a la cuenta *1111'),
    sms('par-2', 'Nequi: Recibiste $70.000 de PERSONA PRUEBA'),
  ].join('\n'));
  await expect(page.getByText('Puede ser entre tus cuentas')).toHaveCount(2);
  await tarjeta(page, 'PERSONA PRUEBA').getByRole('link').click();
  await page.setViewportSize({ width: 320, height: 640 });
  const cuadro = page.getByLabel('Posible transferencia propia');
  await expect(cuadro).toContainText('Transferiste $70.000 a Cuenta *1111.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Sí, es mío' }).click();
  await expect(page.getByLabel('Sale de')).toHaveValue('banco');
  await expect(page.getByLabel('Entra a')).toHaveValue('billetera');
  await page.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(page.getByText('No queda nada por clasificar.')).toBeVisible();
  await page.goto('/misgastos/#/');
  // La transferencia no cuenta como ingreso ni gasto. Hasta 2026 pagaba 4x1000, que sí es un gasto.
  expect(await ingresos.innerText()).toBe(antes);
  await page.goto('/misgastos/#/movimientos');
  const pasada = expect(page.getByRole('link', { name: /70\.000/ }).first());
  await (hoy() < ENTRE_PROPIAS_DESDE ? pasada : pasada.not).toContainText('4x1000 $280');
  await page.goto('/misgastos/#/');
  await expect(page.getByText('Último aviso importado: hoy')).toBeVisible();

  await page.getByRole('link', { name: /Café de Prueba/ }).click();
  await page.getByRole('button', { name: 'Repetir con fecha de hoy' }).click();
  await expect(page.getByRole('heading', { name: 'Nuevo movimiento' })).toBeVisible();
  await expect(page.getByLabel('Dónde o a quién')).toHaveValue('Café de Prueba');
  await guardar(page, 'Guardar gasto');
  await page.goto('/misgastos/#/movimientos');
  await expect(page.getByRole('link', { name: /Café de Prueba/ })).toHaveCount(2);
});

test('el atajo del Centro de control se configura en una sola pantalla', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Solo Chromium permite dar permiso al portapapeles en la prueba');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const foto = async (n: string) => { if (process.env.CAPTURAS) { await page.waitForTimeout(400); await page.screenshot({ path: `capturas/${n}.png`, fullPage: true }); } };
  await page.goto('/misgastos/#/atajos');
  await page.getByRole('button', { name: 'Crear los atajos' }).click();
  await page.getByRole('link', { name: /Nuevo movimiento/ }).click();
  await expect(page.getByRole('heading', { name: 'Anotar sin abrir la app' })).toBeVisible();
  // Las categorías se le mandan al atajo: antes hay que tenerlo.
  await expect(page.getByRole('button', { name: 'Mandar' })).toBeDisabled();
  // La barra de abajo no tapa el último botón.
  await page.getByRole('button', { name: 'Ir a Inicio' }).click({ trial: true });
  await foto('76-rapido');
  const agregar = page.getByRole('link', { name: 'Agregar', exact: true });
  await expect(agregar).toHaveAttribute('href', 'shortcuts://create-shortcut');
  await agregar.click();
  await expect(page.getByRole('link', { name: 'Volver a agregarlo' })).toBeVisible();
  const texto = await page.evaluate(() => navigator.clipboard.readText());
  expect(texto).toContain('Crea un atajo llamado "Nuevo movimiento"');
  expect(texto).toContain('¿Gasto o ingreso?');
  expect(texto).toContain('¿Cómo se llama la categoría nueva?');
  // Un toque: la dirección lleva las listas, y el atajo las guarda.
  const listasDe = async (nombre: string) => {
    const url = new URL((await page.getByRole('link', { name: nombre, exact: true }).getAttribute('href'))!);
    expect([url.searchParams.get('name'), url.searchParams.get('input')]).toEqual(['Nuevo movimiento', 'text']);
    return JSON.parse(url.searchParams.get('text')!);
  };
  expect((await listasDe('Mandar')).Gasto.slice(0, 3)).toEqual(['Después', '+ Crear categoría de gasto', 'Comidas']);
  await page.getByRole('link', { name: 'Mandar', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Mandar otra vez' })).toBeVisible();
  await foto('77-rapido-listo');
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  // El iPhone puede cerrar la app al ir a Atajos: al volver recuerda lo hecho, y si cambia una lista lo dice.
  await page.reload();
  await expect(page.getByRole('link', { name: 'Volver a agregarlo' })).toBeVisible();
  await page.goto('/misgastos/#/categorias');
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await page.getByLabel('Nombre').fill('Víveres');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  // Lo ofrece al importar, aunque todo entre completo, sin abrir Atajos por su cuenta. Desaparece al tocarlo.
  await page.goto('/misgastos/#/');
  const completo = JSON.stringify({ v: '1', tipo: 'manual', id: 'cc-12', fecha: new Date().toISOString(), operacion: 'Gasto', monto: '8000', categoria: 'Comidas', cuenta: 'Efectivo', comercio: 'Panadería Inventada' });
  await expect(page.getByText('Llevas gastado')).toBeVisible();
  await page.getByLabel('Archivo de movimientos').setInputFiles({ name: 'misgastos-movimientos.txt', mimeType: 'text/plain', buffer: Buffer.from(completo) });
  await expect(page.getByRole('heading', { name: 'Por clasificar' })).toBeVisible();
  await expect(page.getByText('A tu atajo le falta: Víveres')).toBeVisible();
  await foto('78-poner-al-dia');
  expect((await listasDe('Poner al día')).gasto).toContain('Víveres');
  await page.getByRole('link', { name: 'Poner al día' }).click();
  await expect(page.getByText('A tu atajo le falta')).toBeHidden();
  // La que se crea desde el atajo ya quedó en su lista: no pide nada.
  await elegirArchivo(page, JSON.stringify({ v: '1', tipo: 'manual', id: 'cc-11', fecha: new Date().toISOString(), operacion: 'Gasto', monto: '35000', categoria: '+ Crear categoría de gasto', nueva: 'Mascotas', cuenta: 'Efectivo', comercio: 'Veterinaria Inventada' }));
  await expect(page.getByText('1 movimiento importado. Categoría nueva: Mascotas.')).toBeVisible();
  await expect(page.getByText('A tu atajo le falta')).toBeHidden();
  await page.goto('/misgastos/#/rapido');
  await expect(page.getByRole('link', { name: 'Mandar otra vez' })).toBeVisible();
  await page.getByRole('button', { name: 'Ir a Inicio' }).click();
  await expect(page.getByText('Llevas gastado')).toBeVisible();
});

test('un ingreso en efectivo del Centro de control entra completo', async ({ page }) => {
  await preparar(page);
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, JSON.stringify({ v: '1', tipo: 'manual', id: 'cc-9', fecha: new Date().toISOString(), operacion: 'ingreso', monto: '200000', categoria: 'Ventas', cuenta: 'Efectivo', comercio: 'Cliente Ejemplo' }));
  await page.goto('/misgastos/#/movimientos');
  const fila = page.getByRole('link', { name: /Cliente Ejemplo/ });
  await expect(fila).toContainText('+$200.000');
  await expect(fila).toContainText('Ventas · Efectivo');
  await expect(fila).not.toContainText('4x1000');

  // Una categoría nueva, creada desde el mismo atajo.
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, JSON.stringify({ v: '1', tipo: 'manual', id: 'cc-10', fecha: new Date().toISOString(), operacion: 'Gasto', monto: '35000', categoria: '+ Crear categoría', nueva: 'Mascotas', cuenta: 'Efectivo', comercio: 'Veterinaria Inventada' }));
  await expect(page.getByText('1 movimiento importado. Categoría nueva: Mascotas.')).toBeVisible();
  await page.goto('/misgastos/#/movimientos');
  await expect(page.getByRole('link', { name: /Veterinaria Inventada/ })).toContainText('Mascotas · Efectivo');
  await page.goto('/misgastos/#/categorias');
  await expect(page.getByRole('button', { name: 'Mascotas', exact: true })).toBeVisible();
});

test('a quien tiene un atajo anterior la app le dice sola cómo cambiarlo', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Solo Chromium permite dar permiso al portapapeles en la prueba');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const foto = async (n: string) => { if (process.env.CAPTURAS) { await page.waitForTimeout(400); await page.screenshot({ path: `capturas/${n}.png`, fullPage: true }); } };
  const datos = datosFicticios();
  datos.ajustes.guia = { paso: 'lista', atajos: ['todo', 'gasto'] };
  await cargar(page, 'misgastos', JSON.stringify(crearRespaldo(datos)));
  await page.goto('/misgastos/#/');
  await page.getByRole('link', { name: /Cambia el atajo «Nuevo movimiento»/ }).click();
  await expect(page.getByRole('heading', { name: '1. Borra el anterior' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrir Atajos' })).toHaveAttribute('href', 'shortcuts://');
  await page.getByRole('link', { name: 'Agregar', exact: true }).click();
  // Los números no cambian a mitad de camino.
  await expect(page.getByRole('heading', { name: '3. Mándale tus categorías' })).toBeVisible();
  await page.getByRole('link', { name: 'Mandar', exact: true }).click();
  await foto('79-cambiar-rapido');
  await page.getByRole('button', { name: 'Ir a Inicio' }).click();

  // Sigue el otro, de a uno.
  await expect(page.getByText('Cambia el atajo «Nuevo movimiento»')).toBeHidden();
  await foto('80-inicio-cambiar');
  await page.getByRole('link', { name: /Cambia el atajo «MisGastos»/ }).click();
  await foto('81-cambiar-automatico');
  await page.getByRole('link', { name: 'Agregar', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('te envió');
  await page.getByRole('button', { name: 'Ya terminé' }).click();
  await expect(page.getByText('Llevas gastado')).toBeVisible();
  await expect(page.getByText('Cambia el atajo')).toBeHidden();
  await page.reload();
  await expect(page.getByText('Llevas gastado')).toBeVisible();
  await expect(page.getByText('Cambia el atajo')).toBeHidden();
});

test('un gasto del Centro de control entra completo, con su cuenta y su 4x1000', async ({ page }) => {
  await preparar(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/misgastos/#/pendientes');
  const linea = (id: string, extra: object) => JSON.stringify({ v: '1', tipo: 'manual', id, fecha: new Date().toISOString(), monto: '12500,5', categoria: 'Mercado', cuenta: 'Nequi', comercio: 'Tienda del Centro', ...extra });
  await elegirArchivo(page, [linea('cc-1', {}), linea('cc-2', { categoria: 'Después', comercio: 'Otra Tienda' })].join('\n'));
  await expect(tarjeta(page, 'Otra Tienda')).toContainText('$12.500,50');
  await page.goto('/misgastos/#/movimientos');
  const fila = page.getByRole('link', { name: /Tienda del Centro/ });
  await expect(fila).toContainText('−$12.500,50');
  await expect(fila).toContainText('4x1000 $50');
  await expect(fila).toContainText('Mercado · Nequi');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.goto('/misgastos/#/cuentas');
  await expect(page.getByRole('link', { name: /Nequi/ }).locator('img.logo')).toHaveJSProperty('naturalWidth', 132);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
