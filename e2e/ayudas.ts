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
/** Abre la app recién estrenada y se salta la instalación y la puesta en marcha. */
export const entrar = async (page: Page, app = 'misgastos') => {
  await page.goto(`/${app}/`);
  await saltarGuia(page);
};
export const saltarGuia = async (page: Page) => {
  await page.getByRole('link', { name: 'Seguir sin instalar' }).click();
  await page.getByRole('button', { name: 'Ahora no' }).click();
  await expect(page.getByText('Llevas gastado')).toBeVisible();
};
/** Al guardar la app vuelve atrás: hay que esperar a que termine antes de recargar o abrir otra pantalla. */
export const guardar = async (page: Page, boton: string) => {
  const formulario = page.url();
  await page.getByRole('button', { name: boton }).click();
  await expect(page).not.toHaveURL(formulario);
};
export const registrarGasto = async (page: Page, teclas: string[], donde: string, categoria: string) => {
  await page.getByRole('link', { name: 'Registrar movimiento' }).click();
  await marcar(page, teclas);
  if (donde) await page.getByLabel('Dónde o a quién').fill(donde);
  await page.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: categoria }).click();
  await guardar(page, 'Guardar gasto');
  await expect(page.getByText('Gasto guardado.')).toBeVisible();
};
export const tiquete = (page: Page) => page.getByRole('region', { name: /^Resumen de/ });

/** El selector también está en Inicio: hay que esperar a que se vea «Por clasificar». */
export const elegirArchivo = (page: Page, texto: string): Promise<void> =>
  page.locator('main').filter({ has: page.getByRole('heading', { name: 'Por clasificar', level: 1 }) }).getByLabel('Archivo de movimientos')
    .setInputFiles({ name: 'misgastos-movimientos.txt', mimeType: 'text/plain', buffer: Buffer.from(texto) });
