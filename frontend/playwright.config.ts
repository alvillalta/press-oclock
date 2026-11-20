import { defineConfig, devices } from '@playwright/test';
import {
  backendPort,
  backendTestEnvFile,
  backendUrl,
  frontendPort,
  frontendUrl,
  mailcatcherSmtpPort,
} from './tests/config.ts'

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: process.env.CI ? 'blob' : 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: frontendUrl,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },

    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },

    // {
    //   name: 'firefox',
    //   use: {
    //     ...devices['Desktop Firefox'],
    //     storageState: 'playwright/.auth/user.json',
    //   },
    //   dependencies: ['setup'],
    // },

    // {
    //   name: 'webkit',
    //   use: {
    //     ...devices['Desktop Safari'],
    //     storageState: 'playwright/.auth/user.json',
    //   },
    //   dependencies: ['setup'],
    // },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* Run your local dev server before starting the tests */
  // La base y MailCatcher los levanta scripts/test-e2e.sh con compose.test.yml
  webServer: [
    {
      command: `uv run bash scripts/prestart-e2e.sh && uv run fastapi run app/main.py --host 127.0.0.1 --port ${backendPort}`,
      cwd: '../backend',
      url: `${backendUrl}/api/utils/health-check/`,
      reuseExistingServer: !process.env.CI,
      env: {
        TEST_ENV_FILE: backendTestEnvFile,
        // El CLI de fastapi imprime un emoji pero Python no puede representarlo, por eso se sustituye por un PYTHONUTF8=1
        PYTHONUTF8: '1',
        // Las variables del proceso tienen prioridad sobre test.env; vacía se ignora y anula una exportada en la terminal
        SUPABASE_DATABASE_URL: '',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(mailcatcherSmtpPort),
        SMTP_TLS: 'false',
        // Genera los enlaces de los correos y el origen permitido por CORS
        FRONTEND_HOST: frontendUrl,
      },
    },
    {
      command: `bun run dev --port ${frontendPort} --strictPort --host 127.0.0.1`,
      url: frontendUrl,
      reuseExistingServer: !process.env.CI,
      // Prioridad sobre frontend/.env, que apunta al backend de desarrollo
      env: { VITE_API_URL: backendUrl },
    },
  ],
});
