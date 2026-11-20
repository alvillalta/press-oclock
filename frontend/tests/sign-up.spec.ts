import { expect, test } from "@playwright/test"

import { randomEmail, randomPassword } from "./utils/random"
import { logInUser, signUpNewUser } from "./utils/user"

test.use({ storageState: { cookies: [], origins: [] } })

test("Sign up and log in with the new account", async ({ page }) => {
  const email = randomEmail()
  const password = randomPassword()

  await signUpNewUser(page, "Test User", email, password)
  await logInUser(page, email, password)
})

test("Sign up with existing email", async ({ page }) => {
  const email = randomEmail()
  const password = randomPassword()

  await signUpNewUser(page, "Test User", email, password)

  await page.goto("/signup")
  await page.getByTestId("full-name-input").fill("Test User")
  await page.getByTestId("email-input").fill(email)
  await page.getByTestId("password-input").fill(password)
  await page.getByTestId("confirm-password-input").fill(password)
  await page.getByRole("button", { name: "Registrarse" }).click()

  // Mensaje del backend: sus errores no se traducen
  await expect(
    page.getByText("The user with this email already exists in the system"),
  ).toBeVisible()
})
