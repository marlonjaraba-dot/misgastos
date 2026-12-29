import { test, type Page } from '@playwright/test';
import { copiaFicticia } from './ficticio';

/** Solo para revisar el diseño: CAPTURAS=1 npx playwright test capturas */
test.skip(!process.env.CAPTURAS, 'Se ejecuta a pedido');

export async function cargarFicticios(page: Page) {
  await page.goto('/misgastos/#/copias');
  await page.getByLabel('Archivo de copia').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(copiaFicticia()) });
  await page.getByRole('button', { name: 'Reemplazar todo' }).click();
  await page.getByText('Copia restaurada.').click();
}

for (const tema of ['light', 'dark'] as const) {
  test(`capturas ${tema}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await page.setViewportSize({ width: 393, height: 852 });
    // Se ve como instalada: sin el aviso de Safari.
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    const foto = (n: string, completa = false) => page.screenshot({ path: `capturas/${n}-${tema}.png`, fullPage: completa });
    await page.goto('/misgastos/');
    await foto('00-vacio');
    await cargarFicticios(page);
    await page.goto('/misgastos/#/');
    await foto('01-inicio');
    await page.goto('/misgastos/#/nuevo');
    for (const t of ['4', '7', '000']) await page.getByRole('button', { name: t, exact: true }).click();
    await foto('02-registrar');
    await page.getByLabel('Dónde o a quién').fill('super');
    await page.getByRole('button', { name: 'Supermercado Ficticio' }).click();
    await foto('03-sugerencia');
    await page.getByRole('button', { name: /¿Mercado\?/ }).click();
    await page.getByRole('button', { name: 'Ver todas' }).click();
    await foto('04-todas');
    await page.getByRole('button', { name: 'Transferir' }).click();
    await page.getByLabel('Entra a').selectOption({ index: 1 });
    await foto('05-transferir');
    await page.getByRole('button', { name: 'Otro', exact: true }).click();
    await foto('06-otro');
    await page.goto('/misgastos/#/movimientos');
    await foto('07-movimientos');
    await page.getByRole('button', { name: 'Filtros' }).click();
    await page.waitForTimeout(300);
    await foto('08-filtros');
    await page.keyboard.press('Escape');
    await page.goto('/misgastos/#/cuentas');
    await foto('09-cuentas');
    await page.getByRole('button', { name: 'Agregar cuenta' }).click();
    await page.waitForTimeout(300);
    await foto('10-cuenta-nueva');
    await page.keyboard.press('Escape');
    await page.goto('/misgastos/#/cuenta/credito');
    await foto('11-cuenta');
    await page.goto('/misgastos/#/categorias');
    await foto('12-categorias');
    await page.getByRole('button', { name: 'Nueva categoría' }).click();
    await page.waitForTimeout(300);
    await foto('13-categoria-nueva');
    await page.keyboard.press('Escape');
    await page.goto('/misgastos/#/copias');
    await page.getByRole('switch').check();
    await foto('14-copias');
    await page.goto('/misgastos/#/mas');
    await foto('15-mas');
    await page.goto('/misgastos/#/instalar');
    await foto('16-instalar');
  });
}
