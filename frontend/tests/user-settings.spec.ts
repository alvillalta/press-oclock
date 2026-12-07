import { expect, test } from "@playwright/test"
import { createRandomUser } from "./utils/privateApi.ts"
import { randomPassword } from "./utils/random.ts"
import { logInUser, logOutUser } from "./utils/user.ts"

test("Update password and log in with the new one", async ({ page }) => {
  const user = await createRandomUser()
  const newPassword = randomPassword()
  await logInUser(page, user.email, user.password)

  await page.goto("/settings")
  await page.getByRole("tab", { name: "Contraseña" }).click()
  await page.getByLabel("Contraseña actual").fill(user.password)
  // "Nueva contraseña" también aparece dentro de "Confirmar nueva contraseña"
  await page.getByLabel(/^Nueva contraseña/).fill(newPassword)
  await page.getByLabel("Confirmar nueva contraseña").fill(newPassword)
  await page.getByRole("button", { name: "Actualizar contraseña" }).click()

  await expect(
    page.getByText("Contraseña actualizada correctamente"),
  ).toBeVisible()

  await logOutUser(page)
  await logInUser(page, user.email, newPassword)
})
