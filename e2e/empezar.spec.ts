import { expect, test, type Page } from '@playwright/test';
import { cargar, elegirArchivo } from './ayudas';

const foto = async (page: Page, n: string) => { if (process.env.CAPTURAS) await page.screenshot({ path: `capturas/${n}.png` }); };
const comoInstalada = (page: Page) => page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
/** Un portapapeles de mentira: WebKit no deja darle permiso al de verdad en una prueba. */
const portapapeles = (page: Page) => page.addInitScript(() => {
  let texto = '';
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { texto = t; }, readText: async () => texto } });
});

test('quien abre el enlace en Safari solo ve cómo instalarla', async ({ page }) => {
  await page.goto('/misgastos/');
  await expect(page.getByRole('heading', { name: 'Instala MisGastos' })).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await foto(page, '70-instalar');
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('desde el navegador de otra app pide abrirla en Safari', async ({ browser }) => {
  const contexto = await browser.newContext({
    baseURL: 'http://localhost:4179',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/24B1 Instagram 400.0',
  });
  const page = await contexto.newPage();
  await portapapeles(page);
  await page.goto('/misgastos/');
  await expect(page.getByText('Primero hay que abrirla en Safari')).toBeVisible();
  await page.getByRole('button', { name: 'Copiar enlace' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('http://localhost:4179/misgastos/');
  await contexto.close();
});

test('puesta en marcha completa: bancos, saldos, los dos atajos y a usarla', async ({ page }) => {
  await portapapeles(page);
  await comoInstalada(page);
  await page.goto('/misgastos/');
  await expect(page.getByRole('heading', { name: '¿Dónde tienes tu plata?' })).toBeVisible();
  const bancos = page.getByRole('group', { name: 'Bancos y billeteras' });
  await bancos.getByRole('button', { name: 'Nequi' }).click();
  await bancos.getByRole('button', { name: 'Bancolombia' }).click();
  await expect(bancos.getByRole('button', { name: 'Nequi' })).toHaveAttribute('aria-pressed', 'true');
  await foto(page, '71-bancos');
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.getByRole('button', { name: 'Ver más bancos' }).click();
  await expect(bancos.getByRole('button')).toHaveCount(26);
  await page.getByRole('button', { name: 'Seguir' }).click();

  await expect(page.getByRole('heading', { name: '¿Cuánto tienes hoy?' })).toBeVisible();
  await page.getByLabel('Efectivo').fill('20000');
  await page.getByLabel('Bancolombia').fill('150000');
  await foto(page, '72-saldos');
  await page.getByRole('button', { name: 'Seguir' }).click();

  await expect(page.getByRole('heading', { name: 'Que los pagos se anoten solos' })).toBeVisible();
  // El iPhone puede cerrar la app al ir a Atajos: al volver sigue en el mismo paso.
  await page.reload();
  const agregar = page.getByRole('link', { name: 'Agregar', exact: true });
  await expect(agregar).toHaveAttribute('href', 'shortcuts://create-shortcut');
  await foto(page, '73-atajo');
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.getByRole('switch', { name: /Pago acercando el iPhone/ }).check();
  await agregar.click();
  await expect(page.getByRole('link', { name: 'Volver a agregarlo' })).toBeVisible();
  const texto = await page.evaluate(() => navigator.clipboard.readText());
  expect(texto).toContain('Crea un solo atajo llamado "MisGastos"');
  expect(texto).toContain('reciba un mensaje que contenga');
  expect(texto).toContain('app Nequi');
  expect(texto).toContain('Apple Pay');
  expect(texto).toContain('Muestra la notificación "Guardado en MisGastos"');
  expect(texto).not.toContain('BBVA');
  await foto(page, '74-agregado');
  await page.getByRole('button', { name: 'Ya terminé' }).click();

  // Sigue el segundo atajo, para anotar a mano. Primero las listas: sin ellas no tendría qué preguntar.
  await expect(page.getByRole('heading', { name: 'Anotar sin abrir la app' })).toBeVisible();
  await expect(page.getByLabel('Paso 4 de 4')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  await expect(page.getByText('3. Ponlo en el Centro de control')).toHaveCount(0);
  await foto(page, '74b-rapido');
  await page.getByRole('button', { name: 'Guardar listas' }).click();
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar archivo' }).click()]);
  await agregar.click();
  await expect(page.getByText('3. Ponlo en el Centro de control')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Crea un atajo llamado "Nuevo movimiento"');
  // Si el iPhone cerró la app en Atajos, vuelve a este paso con lo hecho marcado.
  await page.reload();
  await expect(page.getByRole('link', { name: 'Volver a agregarlo' })).toBeVisible();
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/74c-rapido-listo.png', fullPage: true });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.getByRole('button', { name: 'Ya terminé' }).click();
  await expect(page.getByRole('heading', { name: '¡Listo!' })).toBeVisible();
  await foto(page, '75-listo');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByText('Llevas gastado')).toBeVisible();

  await expect(page.getByRole('region', { name: /^Resumen de/ })).toContainText('$170.000');
  await expect(page.getByRole('link', { name: /Nequi/ })).toBeVisible();
  // El botón ya está en Inicio y explica dónde está el archivo, que solo existe después del primer aviso.
  await page.getByRole('button', { name: 'Importar movimientos' }).click();
  await expect(page.getByRole('dialog')).toContainText('«Guardado en MisGastos»');
  await page.getByRole('button', { name: 'Ya la vi, importar' }).click();
  await expect(page.getByRole('dialog')).toContainText('misgastos-movimientos.txt');
  await page.reload();
  await expect(page.getByText('Llevas gastado')).toBeVisible();
});

test('se puede saltar todo y volver a abrirla desde Más', async ({ page }) => {
  await comoInstalada(page);
  await page.goto('/misgastos/');
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('button', { name: 'Seguir' }).click();
  // Solo con efectivo no hay avisos que guardar, pero sí sirve anotar a mano sin abrir la app.
  await expect(page.getByRole('heading', { name: 'Anotar sin abrir la app' })).toBeVisible();
  await page.getByRole('button', { name: 'Seguir sin esto' }).click();
  await expect(page.getByRole('heading', { name: '¡Listo!' })).toBeVisible();
  await expect(page.getByText('Importar movimientos')).toHaveCount(0);
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByText('Llevas gastado')).toBeVisible();
  await page.goto('/misgastos/#/mas');
  await page.getByRole('link', { name: /^Configuración/ }).click();
  await foto(page, '76-configuracion');
  await page.getByRole('link', { name: /Configurar paso a paso/ }).click();
  await page.getByRole('button', { name: 'BBVA' }).click();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await expect(page.getByRole('heading', { name: 'Que los pagos se anoten solos' })).toBeVisible();
  await page.getByRole('button', { name: 'Seguir sin esto' }).click();
  await expect(page.getByRole('heading', { name: 'Anotar sin abrir la app' })).toBeVisible();
  await page.getByRole('button', { name: 'Seguir sin esto' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByRole('link', { name: /BBVA/ })).toBeVisible();
});

test('quien ya usa la app no la ve, y si la abre no repite cuentas', async ({ page }) => {
  await comoInstalada(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await cargar(page);
  await page.goto('/misgastos/#/');
  await expect(page.getByText('Llevas gastado')).toBeVisible();
  await page.goto('/misgastos/#/empezar');
  await expect(page.getByRole('button', { name: 'Nequi' })).toBeDisabled();
  await foto(page, '77-oscuro');
  await page.getByRole('button', { name: 'Ahora no' }).click();
  await expect(page.getByText('Llevas gastado')).toBeVisible();
});

test('el aviso de BBVA entra aunque la app se llame «BBVA Colombia»', async ({ page }) => {
  await page.goto('/misgastos/#/pendientes');
  await elegirArchivo(page, JSON.stringify({ v: '1', tipo: 'sms', id: 'todo-1', fecha: new Date().toISOString(), texto: 'BBVA Colombia: Compra Exitosa. Tu compra por $12,500 en TIENDA FICTICIA con tu tarjeta *0000 fue exitosa' }));
  await expect(page.getByRole('article').first()).toContainText('$12.500');
});

test('compartir manda solo el enlace', async ({ page }) => {
  await page.addInitScript(() => { navigator.share = async (d) => { (window as { enviado?: ShareData }).enviado = d; }; });
  await page.goto('/misgastos/#/mas');
  await page.getByRole('button', { name: /Compartir MisGastos/ }).click();
  expect(await page.evaluate(() => (window as { enviado?: ShareData }).enviado?.url)).toBe('http://localhost:4179/misgastos/');
});

test('reportar un problema: se escribe, se revisa qué va y se manda por el menú de compartir', async ({ page }) => {
  await comoInstalada(page);
  await page.addInitScript(() => {
    const w = window as { enviado?: ShareData; cancelar?: boolean };
    navigator.share = async (d) => { if (w.cancelar) throw new DOMException('', 'AbortError'); w.enviado = d; };
  });
  await page.goto('/misgastos/#/mas');
  await page.getByRole('link', { name: /Reportar un problema o idea/ }).click();
  await expect(page.locator('h1')).toHaveText('Reportar');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Escribe qué pasó.');
  const mensaje = page.getByLabel('Mensaje');
  await mensaje.fill('Toqué importar y no pasó nada');
  if (process.env.CAPTURAS) await page.screenshot({ path: 'capturas/76-reportar.png' });
  // Si se arrepiente en el menú de compartir, no pierde lo escrito.
  await page.evaluate(() => { (window as { cancelar?: boolean }).cancelar = true; });
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(mensaje).toHaveValue('Toqué importar y no pasó nada');
  await page.evaluate(() => { (window as { cancelar?: boolean }).cancelar = false; });
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByText('Si tienes una captura, mándala en el mismo chat.')).toBeVisible();
  await expect(page.locator('h1')).toHaveText('Más');
  const enviado = await page.evaluate(() => (window as { enviado?: ShareData }).enviado);
  expect(Object.keys(enviado!)).toEqual(['text']);
  expect(enviado!.text).toMatch(/^Problema en MisGastos\n\nToqué importar y no pasó nada\n\nVersión \d+\.\d+\.\d+, instalada\n/);
});
