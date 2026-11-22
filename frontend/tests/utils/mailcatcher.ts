import { type APIRequestContext, expect } from "@playwright/test"
import { mailcatcherUrl } from "../config.ts"

type Email = {
  id: number
  recipients: string[]
}

async function fetchLastEmailTo(
  request: APIRequestContext,
  recipient: string,
): Promise<Email | undefined> {
  const response = await request.get(`${mailcatcherUrl}/messages`)
  // Sin esto, un fallo de MailCatcher acabaría en el timeout con "No email received", que oculta la causa
  if (!response.ok()) {
    throw new Error(`MailCatcher responded with status ${response.status()}`)
  }
  const emails: Email[] = await response.json()
  // MailCatcher guarda cada destinatario entre < >
  return emails
    .filter((email) => email.recipients.includes(`<${recipient}>`))
    .pop()
}

export async function findLastEmailTo(
  request: APIRequestContext,
  recipient: string,
): Promise<Email> {
  let lastEmail: Email | undefined
  await expect
    .poll(
      async () => {
        lastEmail = await fetchLastEmailTo(request, recipient)
        return lastEmail
      },
      { message: `No email received for ${recipient}` },
    )
    .toBeDefined()
  // expect.poll solo termina con lastEmail definido, pero TypeScript no puede deducirlo
  return lastEmail as Email
}
