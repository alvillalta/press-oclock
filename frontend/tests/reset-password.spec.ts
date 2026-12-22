import { expect, test } from "@playwright/test"
import { mailcatcherUrl } from "./config.ts"
import { findLastEmailTo } from "./utils/mailcatcher.ts"
import { createRandomUser } from "./utils/privateApi.ts"
import { randomPassword } from "./utils/random.ts"
import { logInUser } from "./utils/user.ts"

test("User can reset password successfully using the link", async ({
  page,
  request,
}) => {
  const user = await createRandomUser()
  const newPassword = randomPassword()

  await page.goto("/recover-password")
  await page.getByLabel("Email").fill(user.email)
  await page.getByRole("button", { name: "Continuar" }).click()

  const recoveryEmail = await findLastEmailTo(request, user.email)

  await page.goto(`${mailcatcherUrl}/messages/${recoveryEmail.id}.html`)

  const url = await page
    .getByRole("link", { name: "Restablecer contraseña" })
    .getAttribute("href")
  if (!url) {
    throw new Error("Reset password link not found in the email")
  }

  await page.goto(url)
  // Anclada al inicio: getByLabel busca sin distinguir mayúsculas y "Confirmar nueva contraseña" también coincidiría
  await page.getByLabel(/^Nueva contraseña/).fill(newPassword)
  await page.getByLabel("Confirmar nueva contraseña").fill(newPassword)
  await page.getByRole("button", { name: "Continuar" }).click()
  await expect(
    page.getByText("Contraseña actualizada correctamente"),
  ).toBeVisible()

  await logInUser(page, user.email, newPassword)
})

test("Expired or invalid reset link", async ({ page }) => {
  const password = randomPassword()

  await page.goto("/reset-password?token=invalidtoken")
  await page.getByLabel(/^Nueva contraseña/).fill(password)
  await page.getByLabel("Confirmar nueva contraseña").fill(password)
  await page.getByRole("button", { name: "Continuar" }).click()

  // Mensaje del backend: sus errores no se traducen
  await expect(page.getByText("Token no válido")).toBeVisible()
})
