import { expect, test } from "@playwright/test"
import { createRandomUser } from "./utils/privateApi.ts"
import { randomEmail, randomPassword } from "./utils/random.ts"
import { logInUser, signUpNewUser } from "./utils/user.ts"

test("Sign up and log in with the new account", async ({ page }) => {
  const email = randomEmail()
  const password = randomPassword()

  await signUpNewUser(page, "Test", "User", email, password)
  await expect(
    page.getByText("Te has registrado correctamente. Ya puedes iniciar sesión"),
  ).toBeVisible()
  await logInUser(page, email, password)

  await expect(page.getByTestId("user-menu")).toContainText(email)
})

test("Sign up with existing email", async ({ page }) => {
  const user = await createRandomUser()

  await page.goto("/signup")
  await page.getByLabel("Nombre", { exact: true }).fill("Test")
  await page.getByLabel("Apellidos").fill("User")
  await page.getByLabel("Email").fill(user.email)
  // La etiqueta lleva un "*" que getByLabel lee, así que exact ya no sirve. Anclarla al inicio evita
  // coger también "Confirmar contraseña" y el botón "Mostrar contraseña"
  await page.getByLabel(/^Contraseña/).fill(user.password)
  await page.getByLabel("Confirmar contraseña").fill(user.password)
  await page.getByRole("button", { name: "Registrarse" }).click()

  // Mensaje del backend: sus errores no se traducen
  await expect(
    page.getByText("Ya existe un usuario con este email"),
  ).toBeVisible()
})
