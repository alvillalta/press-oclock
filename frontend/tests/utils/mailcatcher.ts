import { type APIRequestContext, expect } from "@playwright/test"
import { mailcatcherUrl } from "../config.ts"

type Email = {
  id: number
  recipients: string[]
  subject: string
}

async function fetchLastEmailTo(
  request: APIRequestContext,
  recipient: string,
): Promise<Email | undefined> {
  const response = await request.get(`${mailcatcherUrl}/messages`)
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
