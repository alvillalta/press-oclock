import { expect, test } from "@playwright/test"
import { mailcatcherUrl } from "./config.ts"
import { findLastEmail } from "./utils/mailcatcher"
import { randomEmail, randomPassword } from "./utils/random"
import { logInUser, signUpNewUser } from "./utils/user"

test.use({ storageState: { cookies: [], origins: [] } })

test("User can reset password successfully using the link", async ({
  page,
  request,
}) => {
  const email = randomEmail()
  const password = randomPassword()
  const newPassword = randomPassword()

  await signUpNewUser(page, "Test User", email, password)

  await page.goto("/recover-password")
  await page.getByTestId("email-input").fill(email)
  await page.getByRole("button", { name: "Continuar" }).click()

  const emailData = await findLastEmail({
    request,
    filter: (e) => e.recipients.includes(`<${email}>`),
    timeout: 5000,
  })

  await page.goto(`${mailcatcherUrl}/messages/${emailData.id}.html`)

  const url = await page.getAttribute(
    'a[href*="/reset-password?token="]',
    "href",
  )
  if (!url) {
    throw new Error("Reset password link not found in the email")
  }

  await page.goto(url)
  await page.getByTestId("new-password-input").fill(newPassword)
  await page.getByTestId("confirm-password-input").fill(newPassword)
  await page.getByRole("button", { name: "Restablecer contraseña" }).click()
  await expect(
    page.getByText("Contraseña actualizada correctamente"),
  ).toBeVisible()

  await logInUser(page, email, newPassword)
})

test("Expired or invalid reset link", async ({ page }) => {
  const password = randomPassword()

  await page.goto("/reset-password?token=invalidtoken")
  await page.getByTestId("new-password-input").fill(password)
  await page.getByTestId("confirm-password-input").fill(password)
  await page.getByRole("button", { name: "Restablecer contraseña" }).click()

  // Mensaje del backend: sus errores no se traducen
  await expect(page.getByText("Invalid token")).toBeVisible()
})
