import { expect, type Page } from "@playwright/test"

export async function signUpNewUser(
  page: Page,
  name: string,
  email: string,
  password: string,
) {
  await page.goto("/signup")

  await page.getByLabel("Nombre completo").fill(name)
  await page.getByLabel("Email").fill(email)
  // La etiqueta lleva un "*" que getByLabel lee, así que exact ya no sirve. Anclarla al inicio evita
  // coger también "Confirmar contraseña" y el botón "Mostrar contraseña"
  await page.getByLabel(/^Contraseña/).fill(password)
  await page.getByLabel("Confirmar contraseña").fill(password)
  await page.getByRole("button", { name: "Registrarse" }).click()
  // La app redirige a /login solo cuando el registro termina bien: navegar antes cortaría la petición
  await page.waitForURL("/login")
}

export async function logInUser(page: Page, email: string, password: string) {
  await page.goto("/login")

  await page.getByLabel("Email").fill(email)
  await page.getByLabel(/^Contraseña/).fill(password)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await page.waitForURL("/")
  await expect(
    page.getByRole("heading", {
      name: "Consulta lo que quieras sobre tus correos",
    }),
  ).toBeVisible()
}

export async function logOutUser(page: Page) {
  // El nombre accesible del botón es el nombre y el email del usuario, que cambian en cada test
  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: "Cerrar sesión" }).click()
  await page.waitForURL("/login")
}
