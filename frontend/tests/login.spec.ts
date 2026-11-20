import { expect, test } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config.ts"
import { randomPassword } from "./utils/random.ts"
import { logInUser, logOutUser } from "./utils/user.ts"

test.use({ storageState: { cookies: [], origins: [] } })

test("Log in with valid email and password", async ({ page }) => {
  await logInUser(page, firstSuperuser, firstSuperuserPassword)
})

test("Log in with invalid password", async ({ page }) => {
  await page.goto("/login")
  await page.getByTestId("email-input").fill(firstSuperuser)
  await page.getByTestId("password-input").fill(randomPassword())
  await page.getByRole("button", { name: "Iniciar sesión" }).click()

  // Mensaje del backend: sus errores no se traducen
  await expect(page.getByText("Incorrect email or password")).toBeVisible()
})

test("Logged-out user cannot access protected routes", async ({ page }) => {
  await logInUser(page, firstSuperuser, firstSuperuserPassword)
  await logOutUser(page)

  await page.goto("/settings")
  await page.waitForURL("/login")
})

test("Redirects to /login when token is wrong", async ({ page }) => {
  await page.goto("/settings")
  await page.evaluate(() => {
    localStorage.setItem("access_token", "invalid_token")
  })
  await page.goto("/settings")
  await page.waitForURL("/login")
})
