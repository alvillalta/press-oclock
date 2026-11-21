import { defineConfig, devices } from "@playwright/test"
import {
  backendPort,
  backendTestEnvFile,
  backendUrl,
  frontendPort,
  frontendUrl,
  mailcatcherSmtpPort,
} from "./tests/config.ts"

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "blob" : "html",
  use: {
    baseURL: frontendUrl,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // La base y MailCatcher los levanta scripts/test-e2e.sh con compose.test.yml
  webServer: [
    {
      command: `uv run bash scripts/prestart-e2e.sh && uv run fastapi run app/main.py --host 127.0.0.1 --port ${backendPort}`,
      cwd: "../backend",
      url: `${backendUrl}/api/utils/health-check/`,
      reuseExistingServer: !process.env.CI,
      env: {
        TEST_ENV_FILE: backendTestEnvFile,
        // El CLI de fastapi imprime un emoji pero Python no puede representarlo, por eso se sustituye por un PYTHONUTF8=1
        PYTHONUTF8: "1",
        // Las variables del proceso tienen prioridad sobre test.env; vacía se ignora y anula una exportada en la terminal
        SUPABASE_DATABASE_URL: "",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(mailcatcherSmtpPort),
        SMTP_TLS: "false",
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
})
