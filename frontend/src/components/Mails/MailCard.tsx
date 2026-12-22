import { Paperclip } from "lucide-react"

import type { MailPublic } from "@/client"
import { formatMailListDate } from "@/utils"

// Contenido de la tarjeta de un correo en móvil: remitente y fecha arriba, asunto y clip debajo.
// El asunto ocupa hasta dos líneas antes de recortarse; la tarjeta crece lo que haga falta
export function MailCard({ mail }: { mail: MailPublic }) {
  return (
    <>
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {mail.sender_name || mail.sender_email}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {formatMailListDate(mail.received_at)}
        </span>
      </span>
      {/* El clip queda arriba, a la altura de la primera línea del asunto */}
      <span className="flex min-w-0 items-start gap-2">
        {/* break-words: una palabra más larga que la línea se parte en vez de desbordar */}
        <span className="line-clamp-2 min-w-0 flex-1 break-words text-sm text-muted-foreground">
          {mail.subject || "Sin asunto"}
        </span>
        {mail.has_attachments && (
          <Paperclip
            aria-label="Adjuntos"
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          />
        )}
      </span>
    </>
  )
}
