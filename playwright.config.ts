/*
 * Tests de la web con Playwright: npm run test:e2e
 * Compila y prueba la versión compilada con «astro preview».
 * Navegador: WebKit (el de Safari). La primera vez: npx playwright install webkit
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 4433; // distinto del de desarrollo (4333), para no chocar si está abierto

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }],
  webServer: {
    command: `npm run build && npx astro preview --ignore-lock --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    // Siempre la versión recién compilada
    reuseExistingServer: false,
    // La compilación descarga antes las fotos de la galería (cientos de archivos)
    timeout: 300_000,
  },
});
