import { expect, test } from "@playwright/test"
import { createUser } from "./utils/privateApi"
import { randomEmail, randomPassword } from "./utils/random"
import { logInUser } from "./utils/user"

// Usa la sesión del superusuario que guarda auth.setup.ts
test("Superuser creates a new user", async ({ page }) => {
  const email = randomEmail()
  const password = randomPassword()

  await page.goto("/admin")
  await page.getByRole("button", { name: "Añadir usuario" }).click()

  await page.getByPlaceholder("Email").fill(email)
  await page.getByPlaceholder("Nombre completo").fill("Test User Admin")
  // exact: sin él "Contraseña" también encontraría "Confirmar contraseña"
  await page.getByPlaceholder("Contraseña", { exact: true }).fill(password)
  await page.getByPlaceholder("Confirmar contraseña").fill(password)
  await page.getByRole("button", { name: "Guardar" }).click()

  await expect(page.getByText("Usuario creado correctamente")).toBeVisible()
  await expect(page.getByRole("dialog")).not.toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: email })).toBeVisible()
})

test.describe("Admin page access control", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("Non-superuser cannot access admin page", async ({ page }) => {
    const email = randomEmail()
    const password = randomPassword()

    await createUser({ email, password })
    await logInUser(page, email, password)

    await page.goto("/admin")

    await expect(page).not.toHaveURL(/\/admin/)
    await expect(
      page.getByRole("heading", { name: "Usuarios" }),
    ).not.toBeVisible()
  })
})
