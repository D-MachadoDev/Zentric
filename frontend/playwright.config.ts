import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

/**
 * URL de la API para pruebas E2E.
 * Se fija explicitamente para aislar la suite; sobreescribir con E2E_API_BASE_URL.
 */
const API_BASE_URL = process.env.E2E_API_BASE_URL ?? 'http://localhost:15433';

// Se propaga al proceso de test para que los helpers de soporte lo vean.
process.env.VITE_API_BASE_URL = API_BASE_URL;

/**
 * Playwright E2E + Visual Regression + Accessibility config for Zentric
 * Runs against local dev servers (backend:15433, frontend:15434)
 */
export default defineConfig({
  testDir: './tests/e2e',
  // Los E2E comparten UNA sola sesion de comprador y UNA sola base de datos
  // (la del stack local), asi que el estado del carrito, los pedidos y el
  // cataluto mutan entre tests. En paralelo, un test que agrega al carrito
  // cambia lo que ve otro que esta fotografiando: eso producia falsos
  // negativos de accesibilidad y snapshots no deterministas. Serializar es
  // el precio de compartir el estado, y es mas barato que un esquema de
  // aislamiento por test que este proyecto todavia no tiene.
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
    ['junit', { outputFile: 'test-results/junit.xml' }],
  ],
  use: {
    baseURL: 'http://localhost:15434',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 60_000,
    launchOptions: {
      slowMo: process.env.SLOWMO ? parseInt(process.env.SLOWMO, 10) : 0,
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'mobile-safari',
      use: { ...devices['iPhone 12'] },
    },
  ],
  webServer: [
    {
      // En CI usamos el binario precompilado para evitar procesos huerfanos de MSBuild/VBCSCompiler;
      // en local dotnet run compila bajo demanda cuando hace falta.
      command: process.env.CI
        ? 'dotnet backend/Zentric.Api/bin/Debug/net10.0/Zentric.Api.dll --urls http://localhost:15433'
        : 'dotnet run --project backend/Zentric.Api --urls http://localhost:15433',
      // Chequeo de puerto: /health exige token; la conexion HTTP la valida la suite.
      port: 15433,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      cwd: path.resolve(import.meta.dirname, '..'),
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // Se invoca vite.js directamente (sin wrapper pnpm) para que Playwright cierre el arbol de procesos y pipes sin colgar en Linux.
      command: 'node ./node_modules/vite/bin/vite.js --port 15434',
      url: 'http://localhost:15434',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        VITE_API_BASE_URL: API_BASE_URL,
      },
    },
  ],
  expect: {
    // Las rutas se cargan con import dinamico, de modo que una asercion puede
    // tener que esperar ademas al chunk de la pagina. 30 s deja que una
    // pagina lenta falle por comportamiento y no por tiempo.
    timeout: 30_000,
  },
});
