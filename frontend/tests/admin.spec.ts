import { expect, test } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config.ts"
import { createRandomUser } from "./utils/privateApi.ts"
import { randomEmail, randomPassword } from "./utils/random.ts"
import { logInUser } from "./utils/user.ts"

test("Superuser creates a new user", async ({ page }) => {
  const email = randomEmail()
  const password = randomPassword()

  await logInUser(page, firstSuperuser, firstSuperuserPassword)
  await page.goto("/admin")
  await page.getByRole("button", { name: "Añadir usuario" }).click()

  // Las etiquetas llevan un "*" decorativo que getByLabel sí lee; getByRole usa el nombre accesible, sin él
  await page.getByRole("textbox", { name: "Email" }).fill(email)
  await page.getByRole("textbox", { name: "Nombre", exact: true }).fill("Test")
  await page.getByRole("textbox", { name: "Apellidos" }).fill("User Admin")
  // exact: sin él "Contraseña" también encontraría "Confirmar contraseña"
  await page
    .getByRole("textbox", { name: "Contraseña", exact: true })
    .fill(password)
  await page
    .getByRole("textbox", { name: "Confirmar contraseña" })
    .fill(password)
  await page.getByRole("button", { name: "Guardar" }).click()

  await expect(page.getByText("Usuario creado correctamente")).toBeVisible()
  await expect(page.getByRole("dialog")).not.toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: email })).toBeVisible()
})

test("Non-superuser is redirected from admin page to home", async ({
  page,
}) => {
  const user = await createRandomUser()
  await logInUser(page, user.email, user.password)

  await page.goto("/admin")

  await expect(page).toHaveURL("/")
  await expect(
    page.getByRole("heading", {
      name: "Pregunta a tus correos",
    }),
  ).toBeVisible()
})
