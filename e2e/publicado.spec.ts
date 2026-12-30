import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

/** Prueba la app en su dirección pública: SITIO=https://usuario.github.io/misgastos/ npx playwright test publicado */
const sitio = process.env.SITIO?.replace(/\/*$/, '/');
test.skip(!sitio, 'Solo después de publicar');

test('la app publicada es la versión nueva y abre sin conexión', async ({ page, context, request }) => {
  test.setTimeout(120_000);
  const esperado = await readFile('dist/sw.js', 'utf8');
  await expect.poll(async () => (await request.get(`${sitio}sw.js?${Date.now()}`)).text(), {
    message: 'GitHub Pages todavía sirve otra versión', timeout: 90_000, intervals: [2_000],
  }).toBe(esperado);

  const fallos: string[] = [];
  page.on('response', (r) => { if (!r.ok()) fallos.push(`${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => fallos.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()); });
  await page.goto(sitio!);
  await expect(page.getByRole('heading', { name: 'Instala MisGastos' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const manifiesto = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json());
  expect(new URL(manifiesto.start_url, sitio).href).toBe(sitio);
  expect(fallos).toEqual([]);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Instala MisGastos' })).toBeVisible();
});
