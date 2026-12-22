// PrivateService solo existe si el cliente se genera con ENVIRONMENT=local (ver frontend/README.md)
import {
  type AttachmentCitation,
  type MailCitation,
  OpenAPI,
  type PrivateAttachmentCreate,
  PrivateService,
} from "../../src/client"
import { backendUrl } from "../config.ts"
import { randomEmail, randomPassword } from "./random.ts"

// Estas peticiones salen del proceso Node de Playwright, no del navegador: main.tsx no configura aquí el cliente
OpenAPI.BASE = backendUrl

// Usuario propio por test: un usuario normal solo ve sus correos y preguntas, así los tests en paralelo no se ven entre sí.
// Devuelve también la contraseña, que la API no incluye en la respuesta
export const createRandomUser = async () => {
  const password = randomPassword()
  const user = await PrivateService.createUser({
    requestBody: {
      email: randomEmail(),
      password,
      first_name: "Test",
      last_name: "User",
    },
  })
  return { ...user, password }
}

export const createMail = async ({
  userId,
  subject,
  body,
  attachments = [],
}: {
  userId: string
  subject: string
  body: string
  attachments?: PrivateAttachmentCreate[]
}) => {
  return await PrivateService.createMail({
    requestBody: {
      user_id: userId,
      sender_email: "remitente@example.com",
      sender_name: "Remitente Prueba",
      subject,
      body,
      received_at: new Date().toISOString(),
      attachments,
    },
  })
}

export const createQuestion = async ({
  userId,
  question,
  answer,
  citations = [],
}: {
  userId: string
  question: string
  answer: string
  citations?: (MailCitation | AttachmentCitation)[]
}) => {
  return await PrivateService.createQuestion({
    requestBody: { user_id: userId, question, answer, citations },
  })
}
