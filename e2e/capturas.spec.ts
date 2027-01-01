import { expect, test, type Page } from '@playwright/test';
import { elegirArchivo } from './ayudas';
import { archivoFicticio, copiaConHistoria, copiaFicticia } from './ficticio';

/** Solo para revisar el diseño: CAPTURAS=1 npx playwright test capturas */
test.skip(!process.env.CAPTURAS, 'Se ejecuta a pedido');

export async function cargarFicticios(page: Page, copia = copiaFicticia()) {
  await page.goto('/misgastos/#/copias');
  await page.getByLabel('Archivo de copia').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(copia) });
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
    await page.getByRole('button', { name: 'Ahora no' }).click();
    await expect(page.getByText('Llevas gastado')).toBeVisible();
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
    await page.getByRole('button', { name: 'Tarjetas de crédito' }).click();
    await foto('09-tarjetas');
    await page.getByRole('button', { name: 'Mis cuentas' }).click();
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
    await page.goto('/misgastos/#/configuracion');
    await foto('15b-configuracion');
    await page.goto('/misgastos/#/instalar');
    await foto('16-instalar');
  });
}

for (const tema of ['light', 'dark'] as const) {
  test(`capturas de Atajos ${tema}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await page.setViewportSize({ width: 393, height: 852 });
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    const foto = async (n: string) => { await page.waitForTimeout(250); await page.screenshot({ path: `capturas/${n}-${tema}.png` }); };
    await cargarFicticios(page);
    await page.goto('/misgastos/#/pendientes');
    await foto('20-bandeja-vacia');
    await page.getByRole('button', { name: 'Importar movimientos' }).click();
    await foto('20a-primera-vez');
    await page.getByRole('button', { name: 'Ya la vi, importar' }).click();
    await foto('20b-toca-tu-archivo');
    await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
    await elegirArchivo(page, archivoFicticio());
    await foto('21-revisar');
    await page.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click();
    await page.getByText('7 movimientos importados, 7 por clasificar.').click();
    await foto('22-bandeja');
    await page.goto('/misgastos/#/');
    await foto('23-inicio');
    await page.goto('/misgastos/#/pendiente/prueba-1');
    await foto('24-duplicado');
    await page.goto('/misgastos/#/pendiente/prueba-3');
    await foto('25-clasificar');
    await page.getByLabel('Cuenta').selectOption('banco');
    await page.getByRole('button', { name: 'Dividir en varias categorías' }).click();
    await page.getByLabel('Parte 1').selectOption('cat-mercado');
    await page.getByLabel('Monto', { exact: true }).fill('30000');
    await foto('26-dividir');
    await page.goto('/misgastos/#/pendiente/prueba-6');
    await foto('27-dudoso');
    await page.goto('/misgastos/#/probar-sms');
    await page.getByRole('button', { name: 'Ejemplo inventado' }).click();
    await foto('28-probar');
    await page.getByRole('button', { name: 'Ajustar la frase' }).click();
    await page.getByRole('button', { name: 'Guardar frase' }).scrollIntoViewIfNeeded();
    await foto('29-frase');
    await page.goto('/misgastos/#/atajos');
    await foto('30-atajos');
    await page.getByRole('button', { name: 'Agregar banco' }).click();
    await foto('31-regla');
    await page.keyboard.press('Escape');
    await page.goto('/misgastos/#/mas');
    await foto('32-mas');
  });
}

for (const tema of ['light', 'dark'] as const) {
  test(`capturas de la fase 3 ${tema}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await page.setViewportSize({ width: 393, height: 852 });
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    const foto = async (n: string, completa = false) => { await page.waitForTimeout(250); await page.screenshot({ path: `capturas/${n}-${tema}.png`, fullPage: completa }); };
    await cargarFicticios(page, copiaConHistoria());
    await page.goto('/misgastos/#/');
    await foto('40-inicio', true);
    await page.getByRole('region', { name: 'Presupuesto' }).getByRole('button').click();
    await page.getByRole('region', { name: 'Presupuesto' }).scrollIntoViewIfNeeded();
    await foto('40b-presupuesto-abierto', true);
    await page.goto('/misgastos/#/presupuesto');
    await foto('41-presupuesto');
    await page.getByRole('button', { name: 'Cambiar el presupuesto general' }).click();
    await foto('42-presupuesto-editar');
    await page.keyboard.press('Escape');
    await page.goto('/misgastos/#/recurrentes');
    await foto('43-recurrentes', true);
    await page.getByRole('button', { name: /^Arriendo/ }).click();
    await foto('44-recurrente-editar');
    await page.keyboard.press('Escape');
    await page.goto('/misgastos/#/estadisticas');
    await foto('45-estadisticas');
    await page.getByRole('button', { name: 'Comercio' }).click();
    await foto('46-comercios');
    await page.getByRole('button', { name: 'Meses' }).click();
    await page.getByRole('button', { name: 'Mes anterior' }).click();
    await foto('47-mes-a-mes');
    await page.goto('/misgastos/#/mas');
    await foto('48-mas');
    await page.goto('/misgastos/#/etiquetas');
    await foto('49-etiquetas');
    await page.goto('/misgastos/#/movimientos');
    await page.getByRole('link', { name: /Supermercado Ficticio/ }).first().click();
    await foto('50-movimiento');
    await page.getByRole('button', { name: 'Etiqueta', exact: true }).click();
    await foto('51-elegir-etiqueta');
  });
}
