import { defineConfig, devices } from '@playwright/test';

const { defaultBrowserType: _, ...iphone } = devices['iPhone 15'];

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 20_000,
  use: { baseURL: 'http://localhost:4179', locale: 'es-CO', timezoneId: 'America/Bogota', ...iphone, trace: 'off' },
  // Con SITIO se prueba la app ya publicada y no hace falta servidor local.
  webServer: process.env.SITIO ? undefined : { command: 'node e2e/servidor.mjs', port: 4179, reuseExistingServer: !process.env.CI },
  // WebKit es el motor del iPhone; en GitHub Actions se instala y se prueba también.
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    ...(process.env.CON_WEBKIT ? [{ name: 'webkit', use: { browserName: 'webkit' as const } }] : []),
  ],
});
