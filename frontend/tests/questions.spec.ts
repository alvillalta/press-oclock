import { expect, test } from "@playwright/test"
import type { QuestionPublic } from "../src/client"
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
        details: { mail_id: mail.id, subject: mail.subject },
      },
    ],
  }
  // Simula la respuesta del RAG para no llamar a OpenAI: solo se intercepta la creación de la pregunta.
  // Se compara origen y ruta porque la pregunta viaja en la query (?question_in=...)
  const questionsUrl = new URL("/api/questions/", backendUrl)
  let sentQuestion: string | null = null
  await page.route(
    (url) =>
      url.origin === questionsUrl.origin &&
      url.pathname === questionsUrl.pathname,
    async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback()
        return
      }
      sentQuestion = new URL(route.request().url()).searchParams.get(
        "question_in",
      )
      await route.fulfill({ json: answer })
    },
  )
  await logInUser(page, user.email, user.password)

  await page
    .getByPlaceholder("Escribe tu pregunta y pulsa Enter")
    .fill(question)
  await page.keyboard.press("Enter")

  const citation = page.getByRole("button", {
    name: /Tu pedido llegará el lunes/,
  })
  await expect(citation).toBeVisible()
  expect(sentQuestion).toBe(question)
  await citation.click()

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

  // El botón de borrar solo aparece al pasar el ratón sobre la pregunta
  await recentQuestion.hover()
  await page.getByRole("button", { name: "Eliminar pregunta" }).click()
  await page.getByRole("button", { name: "Eliminar", exact: true }).click()

  await expect(
    page.getByText("La pregunta se eliminó correctamente"),
  ).toBeVisible()
  await expect(recentQuestion).not.toBeVisible()
  await expect(
    page.getByRole("heading", {
      name: "Consulta lo que quieras sobre tus correos",
    }),
  ).toBeVisible()
})
