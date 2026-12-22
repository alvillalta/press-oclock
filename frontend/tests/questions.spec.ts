import { expect, test } from "@playwright/test"
import type { QuestionBase, QuestionPublic } from "../src/client"
import { backendUrl } from "./config.ts"
import {
  createMail,
  createQuestion,
  createRandomUser,
} from "./utils/privateApi.ts"
import { logInUser } from "./utils/user.ts"

test("Ask a question and open the cited mail", async ({ page }) => {
  const user = await createRandomUser()
  const mail = await createMail({
    userId: user.id,
    subject: "Pedido enviado",
    body: "Tu pedido llegará el lunes.",
    attachments: [{ filename: "albaran.pdf", mime_type: "application/pdf" }],
  })
  const question = "¿Cuándo llega mi pedido?"
  const answer: QuestionPublic = {
    id: crypto.randomUUID(),
    user_id: user.id,
    created_at: new Date().toISOString(),
    question,
    answer: "Tu pedido llegará el lunes.",
    citations: [
      {
        source_id: mail.source_id,
        origin: "mail",
        content: "Tu pedido llegará el lunes.",
        details: {
          mail_id: mail.id,
          subject: mail.subject ?? null,
          sender_name: mail.sender_name ?? null,
          sender_email: mail.sender_email,
          received_at: mail.received_at,
        },
      },
      {
        // El fragmento y los ids del adjunto no se consultan: la fila solo lleva al correo
        source_id: crypto.randomUUID(),
        origin: "attachment",
        content: "Entrega prevista: lunes.",
        details: {
          mail_id: mail.id,
          attachment_id: crypto.randomUUID(),
          filename: "albaran.pdf",
          mime_type: "application/pdf",
          received_at: mail.received_at,
        },
      },
    ],
  }
  // Simula la respuesta del RAG para no llamar a OpenAI: solo se intercepta la creación de la pregunta
  let sentBody: unknown = null
  await page.route(
    new URL("/api/questions/", backendUrl).href,
    async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback()
        return
      }
      sentBody = route.request().postDataJSON()
      await route.fulfill({ json: answer })
    },
  )
  await logInUser(page, user.email, user.password)

  await page
    .getByRole("textbox", { name: "Pregunta sobre tus correos" })
    .fill(question)
  await page.keyboard.press("Enter")

  const mailCitation = page.getByRole("button", {
    name: /Tu pedido llegará el lunes/,
  })
  await expect(mailCitation.getByLabel("Correo")).toBeVisible()
  await expect(mailCitation).toContainText("Remitente Prueba")
  await expect(mailCitation).toContainText("Pedido enviado")
  // La pregunta viaja en el cuerpo y no en la URL, que queda en los logs de acceso
  expect(sentBody).toEqual({ question } satisfies QuestionBase)

  // La cita de un adjunto muestra el fichero y también lleva al correo
  const attachmentCitation = page.getByRole("button", {
    name: /Entrega prevista: lunes/,
  })
  await expect(attachmentCitation).toContainText("albaran.pdf")
  // Dos iconos: el origen (adjunto) y el tipo de archivo, que sustituye al texto del mime_type
  await expect(attachmentCitation.getByLabel("Adjunto")).toBeVisible()
  await expect(attachmentCitation.getByLabel("PDF")).toBeVisible()
  await expect(attachmentCitation).not.toContainText("application/pdf")
  await attachmentCitation.click()

  await expect(page).toHaveURL(`/mails/${mail.id}`)
  await expect(
    page.getByRole("heading", { name: "Pedido enviado" }),
  ).toBeVisible()
})

test("Open a recent question from the sidebar", async ({ page }) => {
  const user = await createRandomUser()
  const question = await createQuestion({
    userId: user.id,
    question: "¿Quién envió la factura?",
    answer: "La envió el departamento de compras.",
  })
  await logInUser(page, user.email, user.password)

  await page.getByRole("link", { name: question.question }).click()

  await expect(page).toHaveURL(new RegExp(`questionId=${question.id}`))
  await expect(
    page.getByText("La envió el departamento de compras."),
  ).toBeVisible()
})

test("Delete an open question from the sidebar", async ({ page }) => {
  const user = await createRandomUser()
  const question = await createQuestion({
    userId: user.id,
    question: "¿Hay correos urgentes?",
    answer: "No hay correos urgentes.",
  })
  await logInUser(page, user.email, user.password)

  const recentQuestion = page.getByRole("link", { name: question.question })
  await recentQuestion.click()
  await expect(page.getByText("No hay correos urgentes.")).toBeVisible()

  // El botón de borrar solo aparece al pasar el ratón sobre la pregunta. Se busca dentro de su fila:
  // la cabecera de la pregunta abierta tiene otra papelera con el mismo nombre
  await recentQuestion.hover()
  await page
    .getByRole("listitem")
    .filter({ has: recentQuestion })
    .getByRole("button", { name: "Eliminar pregunta" })
    .click()
  await page.getByRole("button", { name: "Eliminar", exact: true }).click()

  await expect(
    page.getByText("La pregunta se eliminó correctamente"),
  ).toBeVisible()
  await expect(recentQuestion).not.toBeVisible()
  await expect(
    page.getByRole("heading", {
      name: "Pregunta a tus correos",
    }),
  ).toBeVisible()
})
