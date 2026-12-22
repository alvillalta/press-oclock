import path from "node:path"
import { fileURLToPath } from "node:url"
import dotenv from "dotenv"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// Mismo fichero que los tests del backend: los e2e nunca deben leer el .env real
export const backendTestEnvFile = path.join(
  __dirname,
  "../../backend/tests/test.env",
)

dotenv.config({ path: backendTestEnvFile, quiet: true })

function getEnvVar(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Environment variable ${name} is undefined`)
  }
  return value
}

export const firstSuperuser = getEnvVar("FIRST_SUPERUSER")
export const firstSuperuserPassword = getEnvVar("FIRST_SUPERUSER_PASSWORD")

// Puertos propios para no reutilizar por error el backend o el Vite de desarrollo.
// 127.0.0.1 y no localhost: en Windows localhost prueba antes ::1
export const backendPort = 8001
export const frontendPort = 5174
export const backendUrl = `http://127.0.0.1:${backendPort}`
export const frontendUrl = `http://127.0.0.1:${frontendPort}`

// Deben coincidir con los puertos publicados por el servicio mailcatcher de compose.test.yml
export const mailcatcherSmtpPort = 1026
export const mailcatcherUrl = "http://127.0.0.1:1081"
