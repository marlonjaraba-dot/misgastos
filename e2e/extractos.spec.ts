import { expect, test, type Page } from '@playwright/test';
import { cargar } from './ayudas';

// PDF inventados: los crea herramientas/extractos-ficticios.py.
const pdf = (...nombres: string[]) => nombres.map((n) => `e2e/extractos/${n}.pdf`);
const elegirPdf = (page: Page, ...nombres: string[]) => page.getByLabel('Extractos en PDF').setInputFiles(pdf(...nombres));
const foto = async (page: Page, nombre: string) => { if (process.env.CAPTURAS) { await page.waitForTimeout(350); await page.screenshot({ path: `capturas/${nombre}.png` }); } };

const importarTodo = async (page: Page) => {
  await elegirPdf(page, 'bancolombia-noviembre', 'bancolombia-octubre', 'nequi-octubre');
  const clave = page.getByRole('dialog', { name: 'El PDF tiene clave' });
  await expect(clave).toContainText('nequi-octubre.pdf');
  await clave.getByLabel('Clave').fill('123');
  await clave.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(clave.getByRole('alert')).toHaveText('Esa clave no abre el PDF.');
  await foto(page, '70-clave');
  await clave.getByLabel('Clave').fill('1000000000');
  await clave.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(page.locator('.extracto')).toHaveCount(3);
};

test('importa extractos en PDF, los cuadra y no cambia los saldos', async ({ page }) => {
  await cargar(page);
  await page.goto('/misgastos/#/cuentas');
  const nequi = page.getByRole('link', { name: /^Nequi/ });
  const saldoNequi = await nequi.locator('.fila-monto').innerText();
  await page.goto('/misgastos/#/extractos');
  await importarTodo(page);

  // El de Nequi encuentra su cuenta; la de Bancolombia hay que crearla.
  await expect(page.getByText(/Cuadra: terminó en/)).toHaveCount(3);
  const importar = page.getByRole('button', { name: /^Importar/ });
  await expect(importar).toBeDisabled();
  const primera = page.locator('.extracto').filter({ hasText: 'bancolombia-octubre' });
  await primera.getByLabel('Cuenta').selectOption({ label: 'Crear cuenta…' });
  const crear = page.getByRole('dialog', { name: 'Nueva cuenta' });
  await expect(crear.getByLabel('Nombre')).toHaveValue('Bancolombia');
  await crear.getByRole('button', { name: 'Crear cuenta' }).click();
  await page.locator('.extracto').filter({ hasText: 'bancolombia-noviembre' }).getByLabel('Cuenta').selectOption({ label: 'Bancolombia' });

  // Lo que salió de Bancolombia y entró a Nequi es una sola transferencia propia.
  const tarjetaNequi = page.locator('.extracto').filter({ hasText: 'nequi-octubre' });
  await expect(tarjetaNequi).toContainText('3 nuevos · 1 entre tus cuentas');
  await foto(page, '71-extractos');
  await tarjetaNequi.getByRole('button', { name: /^Ver movimientos/ }).click();
  const detalle = page.getByRole('dialog');
  await expect(detalle).toContainText('Viene de Bancolombia');
  await foto(page, '72-extracto-detalle');
  await detalle.getByRole('button', { name: 'Cerrar' }).click();
  await importar.click();
  await expect(page.getByText('25 movimientos importados.')).toBeVisible();

  // Clasificar por comercio.
  await expect(page.locator('h1')).toHaveText('Sin clasificar');
  await page.getByText('25 movimientos importados.').click();
  await expect(page.getByRole('button', { name: /^Amazon/ })).toContainText('2 veces');
  await foto(page, '73-sin-clasificar');
  await expect(page.getByRole('button', { name: /^Nomina Empresa Inventad/ })).toContainText('¿Salario?');
  await page.getByRole('button', { name: /^Aceptar las/ }).click();
  await page.getByRole('button', { name: /^Amazon/ }).click();
  await foto(page, '74-elegir-categoria');
  await page.getByRole('dialog').getByRole('button', { name: 'Hogar' }).click();
  await expect(page.getByRole('button', { name: /^Amazon/ })).toBeHidden();

  // Los saldos siguen igual y no aparece ningún ajuste.
  await page.goto('/misgastos/#/cuentas');
  await expect(nequi.locator('.fila-monto')).toHaveText(saldoNequi);
  await expect(page.getByRole('link', { name: /^Bancolombia/ }).locator('.fila-monto')).toHaveText('$0');
  await page.goto('/misgastos/#/extractos');
  await page.getByRole('link', { name: /Octubre de 2025.*Bancolombia/ }).click();
  await expect(page.locator('main')).toContainText('Amazon');
  await expect(page.locator('main')).not.toContainText('Ajuste');
  await page.reload();
  await expect(page.locator('main')).toContainText('$129.990,99');
});

test('importar el mismo extracto otra vez no duplica nada y se puede deshacer', async ({ page }) => {
  await cargar(page);
  await page.goto('/misgastos/#/extractos');
  const subir = async () => {
    await elegirPdf(page, 'nequi-octubre');
    await page.getByLabel('Clave', { exact: true }).fill('1000000000');
    await page.getByRole('button', { name: 'Abrir', exact: true }).click();
    await expect(page.locator('.extracto')).toHaveCount(1);
  };
  await subir();
  await page.getByRole('button', { name: 'Importar 4 movimientos' }).click();
  await expect(page.getByText('4 movimientos importados.')).toBeVisible();
  await page.goto('/misgastos/#/extractos');
  await subir();
  await expect(page.locator('.extracto')).toContainText('Ya lo habías importado');
  await page.getByRole('button', { name: 'Quitar nequi-octubre.pdf' }).click();
  await expect(page.getByRole('heading', { name: 'Ya importados' })).toBeVisible();

  await subir();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByText('Listo, quedó como estaba.')).toBeVisible();
});

test('un PDF que no entiende se explica y ofrece una muestra sin datos', async ({ page }) => {
  await cargar(page);
  await page.goto('/misgastos/#/extractos');
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { (window as unknown as { copiado: string }).copiado = t; }; });
  await elegirPdf(page, 'sin-movimientos');
  await expect(page.getByText('No encontré movimientos en este PDF.')).toBeVisible();
  await foto(page, '75-no-entiende');
  await page.getByRole('button', { name: 'Copiar muestra sin datos' }).click();
  const copiado = await page.evaluate(() => (window as unknown as { copiado: string }).copiado);
  expect(copiado).toContain('00.000');
  expect(copiado).not.toMatch(/Inventada|45|2019/);

  await page.getByLabel('Extractos en PDF').setInputFiles({ name: 'roto.pdf', mimeType: 'application/pdf', buffer: Buffer.from('esto no es un PDF') });
  await expect(page.getByText('El archivo está dañado o no es un PDF.')).toBeVisible();
});

test('BBVA se reconoce solo, y uno que no cuadra no se importa sin querer', async ({ page }) => {
  await cargar(page);
  await page.goto('/misgastos/#/extractos');
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { (window as unknown as { copiado: string }).copiado = t; }; });
  await elegirPdf(page, 'bbva-noviembre', 'bbva-incompleto');
  const bueno = page.locator('.extracto').filter({ hasText: 'bbva-noviembre' });
  const malo = page.locator('.extracto').filter({ hasText: 'bbva-incompleto' });
  await expect(bueno).toContainText('Cuadra: terminó en $817.959,72');
  await expect(malo).toContainText('No cuadra por $118.404,60: la app no entendió todo.');
  await bueno.getByLabel('Cuenta').selectOption({ label: 'Crear cuenta…' });
  const crear = page.getByRole('dialog', { name: 'Nueva cuenta' });
  await expect(crear.getByLabel('Nombre')).toHaveValue('BBVA');
  await crear.getByRole('button', { name: 'Crear cuenta' }).click();
  await foto(page, '76-no-cuadra');

  await malo.getByRole('button', { name: 'Copiar muestra sin datos' }).click();
  const copiado = await page.evaluate(() => (window as unknown as { copiado: string }).copiado);
  expect(copiado).toContain('SALDO');
  expect(copiado).not.toMatch(/INVENTADA|2025|61,350/);

  // Solo entra el que cuadra; el otro se queda esperando.
  await page.getByRole('button', { name: 'Importar 6 movimientos' }).click();
  await expect(page.getByText('6 movimientos importados.')).toBeVisible();
  await expect(page.locator('.extracto')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Importar', exact: true })).toBeDisabled();
  await expect(malo.getByLabel('Cuenta')).toHaveValue(/.+/);
  await malo.getByLabel(/Importar aunque no cuadre/).check();
  await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toBeEnabled();
});

test('lee extractos sin conexión', async ({ page, context, request, browserName }, info) => {
  const app = `pdf-${info.project.name}-${info.workerIndex}-${Date.now()}`;
  await cargar(page, app);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await request.post(`/__version?app=${app}&carpeta=caida`);
  if (browserName === 'chromium') await context.setOffline(true);
  await page.reload();
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByRole('link', { name: /^Extractos/ }).click();
  await elegirPdf(page, 'bancolombia-octubre');
  await expect(page.getByText('Cuadra: terminó en $2.185.046,87')).toBeVisible();
});
