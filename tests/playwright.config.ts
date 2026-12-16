import { defineConfig, devices } from '@playwright/test';

// Os testes rodam contra o site estático montado como no ar: tela compilada + dados de exemplo do exportador Java.
export default defineConfig({
  testDir: './e2e',
  outputDir: './results/test-results',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3, // o mapa tem milhares de blocos; muitos navegadores juntos causam falsos timeouts
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: './results/playwright-report' }]],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: 'http://127.0.0.1:5174',
    locale: 'pt-BR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    // Sempre um site montado de novo (tela + dados de exemplo), para nunca testar uma versão antiga.
    command: 'node ../tests/e2e/build-site.mjs && npx vite preview --host 127.0.0.1 --port 5174 --strictPort',
    cwd: '../frontend',
    url: 'http://127.0.0.1:5174',
    timeout: 300_000,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
