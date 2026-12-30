import { expect, type Page } from '@playwright/test';
import { copiaFicticia } from './ficticio';

export const marcar = async (page: Page, teclas: string[]) => {
  for (const t of teclas) await page.getByRole('button', { name: t, exact: true }).click();
};
export const cargar = async (page: Page, app = 'misgastos', copia = copiaFicticia()) => {
  await page.goto(`/${app}/#/copias`);
  await page.getByLabel('Archivo de copia').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(copia) });
  await page.getByRole('button', { name: 'Reemplazar todo' }).click();
  await page.getByText('Copia restaurada.').click();
};
export const registrarGasto = async (page: Page, teclas: string[], donde: string, categoria: string) => {
  await page.getByRole('link', { name: 'Registrar movimiento' }).click();
  await marcar(page, teclas);
  if (donde) await page.getByLabel('Dónde o a quién').fill(donde);
  await page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: categoria }).click();
  await page.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(page.getByText('Gasto guardado.')).toBeVisible();
};
export const tiquete = (page: Page) => page.getByRole('region', { name: /^Resumen de/ });
