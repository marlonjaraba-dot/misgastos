import { expect, test, type Page } from '@playwright/test';

const abrir = (page: Page, ruta: string) => page.goto(`/misgastos/#/${ruta}`);
const linea = (id: string, extra: object) => JSON.stringify({ v: '1', id, fecha: new Date(Date.now() - 3_600_000).toISOString(), ...extra });

test('un pago de Amazon queda con su etiqueta, y desde ella se ven todos', async ({ page }) => {
  await abrir(page, 'pendientes');
  const texto = [
    linea('a1', { tipo: 'applepay', monto: '$ 45.900,00', comercio: 'AMZN Mktp US*1A2B', tarjeta: 'Tarjeta Prueba' }),
    linea('s1', { tipo: 'sms', texto: 'Banco Ficticio: Compraste $80.000 en AMAZON.COM*99 con tu tarjeta *0000' }),
  ].join('\n');
  await page.getByLabel('Archivo de movimientos').setInputFiles({ name: 'm.txt', mimeType: 'text/plain', buffer: Buffer.from(texto) });
  await page.getByRole('button', { name: 'Importar 2 movimientos' }).click();
  const etiquetas = page.getByRole('group', { name: 'Etiquetas' });
  const clasificar = async (id: string) => {
    await abrir(page, `pendiente/${id}`);
    await expect(etiquetas.getByRole('button', { name: 'Quitar etiqueta Amazon' })).toBeVisible();
    await page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: 'Mercado' }).click();
    await page.getByLabel('Cuenta').selectOption({ index: 1 });
  };
  // Al guardar la app vuelve atrás: hay que esperar a que termine antes de abrir otra pantalla.
  const guardar = async () => {
    const formulario = page.url();
    await page.getByRole('button', { name: 'Guardar gasto' }).click();
    await expect(page).not.toHaveURL(formulario);
  };
  await clasificar('a1');
  // Además de la automática, una propia.
  await etiquetas.getByRole('button', { name: 'Etiqueta', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Nueva').fill('  #Regalo de mamá ');
  await page.getByRole('button', { name: 'Agregar Regalo de mamá' }).click();
  await expect(etiquetas.getByRole('button', { name: 'Quitar etiqueta Regalo de mamá' })).toBeVisible();
  await guardar();
  await clasificar('s1');
  await guardar();

  // A mano, la misma cadena también se reconoce, y se puede quitar.
  await abrir(page, 'nuevo');
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: '000', exact: true }).click();
  await page.getByLabel('Dónde o a quién').fill('amazon');
  await etiquetas.getByRole('button', { name: 'Quitar etiqueta Amazon' }).click();
  await expect(etiquetas.getByRole('button', { name: 'Quitar etiqueta Amazon' })).toBeHidden();
  await page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: 'Mercado' }).click();
  await guardar();

  await abrir(page, 'etiquetas');
  await page.getByRole('link', { name: /^Amazon/ }).click();
  await expect(page.locator('h1')).toHaveText('Amazon');
  await expect(page.getByText('2 movimientos · Gastos $125.900')).toBeVisible();
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(page.locator('h1')).toHaveText('Etiquetas');

  // Renombrar cambia todos, y se deshace.
  await page.getByRole('button', { name: 'Editar etiqueta Amazon' }).click();
  await page.getByLabel('Nombre').fill('regalo de mama');
  await expect(page.getByText('Ya existe Regalo de mamá: quedarán como una sola.')).toBeVisible();
  await page.getByRole('button', { name: 'Unir etiquetas' }).click();
  await expect(page.getByRole('link', { name: /^Regalo de mamá.*2 movimientos/ })).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByRole('link', { name: /^Amazon.*2 movimientos/ })).toBeVisible();

  await abrir(page, 'estadisticas');
  await page.getByRole('button', { name: 'Etiqueta', exact: true }).click();
  await page.getByRole('link', { name: /^Regalo de mamá/ }).click();
  await expect(page.getByText('1 movimiento · Gastos $45.900')).toBeVisible();
  await abrir(page, 'movimientos');
  await page.getByRole('button', { name: 'Filtros' }).click();
  await page.getByLabel('Etiqueta').selectOption('Amazon');
  await page.getByLabel('Monto mínimo').fill('50000');
  await page.getByRole('button', { name: 'Ver 1 movimiento' }).click();
  await expect(page.getByText('1 movimiento · Gastos $80.000')).toBeVisible();
});
