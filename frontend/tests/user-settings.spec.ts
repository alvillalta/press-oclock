import { expect, test } from "@playwright/test"
import { createUser } from "./utils/privateApi.ts"
import { randomEmail, randomPassword } from "./utils/random"
import { logInUser, logOutUser } from "./utils/user"

test.use({ storageState: { cookies: [], origins: [] } })

test("Update password and log in with the new one", async ({ page }) => {
  const email = randomEmail()
  const password = randomPassword()
  const newPassword = randomPassword()

  await createUser({ email, password })
  await logInUser(page, email, password)

  await page.goto("/settings")
  await page.getByRole("tab", { name: "Contraseña" }).click()
  await page.getByTestId("current-password-input").fill(password)
  await page.getByTestId("new-password-input").fill(newPassword)
  await page.getByTestId("confirm-password-input").fill(newPassword)
  await page.getByRole("button", { name: "Actualizar contraseña" }).click()

  await expect(
    page.getByText("Contraseña actualizada correctamente"),
  ).toBeVisible()

  await logOutUser(page)
  await logInUser(page, email, newPassword)
})
