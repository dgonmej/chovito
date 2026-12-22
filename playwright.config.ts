/*
 * Site tests with Playwright: npm run test:e2e
 * Builds and tests the built version with «astro preview».
 * Browser: WebKit (Safari's). The first time: npx playwright install webkit
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 4433; // different from the dev one (4333), so they do not clash if it is running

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
    // Always the freshly built version
    reuseExistingServer: false,
    // The build first downloads the gallery photos (hundreds of files)
    timeout: 300_000,
  },
});
