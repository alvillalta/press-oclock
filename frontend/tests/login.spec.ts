import { expect, test } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config.ts"
import { randomPassword } from "./utils/random.ts"
import { logInUser, logOutUser } from "./utils/user.ts"

test("Log in with valid email and password", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Email").fill(firstSuperuser)
  // exact: sin él "Contraseña" también encontraría el botón "Mostrar contraseña"
  await page
    .getByLabel("Contraseña", { exact: true })
    .fill(firstSuperuserPassword)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()

  await expect(page).toHaveURL("/")
  await expect(
    page.getByRole("heading", {
      name: "Consulta lo que quieras sobre tus correos",
    }),
  ).toBeVisible()
})

test("Log in with invalid password", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Email").fill(firstSuperuser)
  await page.getByLabel("Contraseña", { exact: true }).fill(randomPassword())
  await page.getByRole("button", { name: "Iniciar sesión" }).click()

  // Mensaje del backend: sus errores no se traducen
  await expect(page.getByText("Email o contraseña incorrectos")).toBeVisible()
})

test("Logged-out user cannot access protected routes", async ({ page }) => {
  await logInUser(page, firstSuperuser, firstSuperuserPassword)
  await logOutUser(page)

  await page.goto("/settings")

  await expect(page).toHaveURL("/login")
})

test("Redirects to /login when token is wrong", async ({ page }) => {
  // localStorage solo se puede escribir desde una página del origen de la app
  await page.goto("/login")
  await page.evaluate(() => {
    localStorage.setItem("access_token", "invalid_token")
  })
  await page.goto("/settings")

  await expect(page).toHaveURL("/login")
})
