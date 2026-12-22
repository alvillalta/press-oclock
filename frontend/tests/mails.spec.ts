import { expect, test } from "@playwright/test"
import { createMail, createRandomUser } from "./utils/privateApi.ts"
import { logInUser } from "./utils/user.ts"

test("Open a mail from the list", async ({ page }) => {
  const user = await createRandomUser()
  const mail = await createMail({
    userId: user.id,
    subject: "Factura de noviembre",
    body: "Adjunto la factura del mes.",
    attachments: [{ filename: "factura.pdf", mime_type: "application/pdf" }],
  })
  await logInUser(page, user.email, user.password)

  await page.goto("/mails")
  const row = page.getByRole("row").filter({ hasText: "Factura de noviembre" })
  await expect(row).toContainText("Remitente Prueba")
  await expect(row.getByLabel("Adjuntos")).toBeVisible()

  await row.click()

  await expect(page).toHaveURL(`/mails/${mail.id}`)
  await expect(
    page.getByRole("heading", { name: "Factura de noviembre" }),
  ).toBeVisible()
  // Nombre y email por separado, sin los <> alrededor del email
  await expect(
    page.getByText("Remitente Prueba", { exact: true }),
  ).toBeVisible()
  await expect(page.getByText(mail.sender_email, { exact: true })).toBeVisible()
  await expect(page.getByText("Adjunto la factura del mes.")).toBeVisible()
  await expect(page.getByText("factura.pdf")).toBeVisible()
  // El tipo de archivo se muestra como icono, no como texto
  await expect(page.getByLabel("PDF", { exact: true })).toBeVisible()
  await expect(page.getByText("application/pdf")).not.toBeVisible()
})

test("Delete a mail", async ({ page }) => {
  const user = await createRandomUser()
  await createMail({
    userId: user.id,
    subject: "Correo para borrar",
    body: "Este correo se elimina en el test.",
  })
  await logInUser(page, user.email, user.password)

  await page.goto("/mails")
  const row = page.getByRole("row").filter({ hasText: "Correo para borrar" })
  await row.getByRole("button", { name: "Eliminar correo" }).click()
  await page.getByRole("button", { name: "Eliminar", exact: true }).click()

  await expect(
    page.getByText("El correo se eliminó correctamente"),
  ).toBeVisible()
  await expect(row).not.toBeVisible()
  await expect(page.getByText("Todavía no tienes correos")).toBeVisible()
})
