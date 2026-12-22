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
  // open: "never" porque al fallar el informe bloquearía la terminal y retrasaría la limpieza de test-e2e.sh
  reporter: process.env.CI ? "blob" : [["html", { open: "never" }]],
  use: {
    baseURL: frontendUrl,
    // En local no hay reintentos, así que "on-first-retry" nunca guardaría la traza de un fallo
    trace: "retain-on-failure",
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
      // Reutilizar un servidor ajeno saltaría prestart-e2e.sh, con el guard de la base de pruebas y las migraciones
      reuseExistingServer: false,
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
      reuseExistingServer: false,
      // Prioridad sobre frontend/.env, que apunta al backend de desarrollo
      env: { VITE_API_URL: backendUrl },
    },
  ],
})
