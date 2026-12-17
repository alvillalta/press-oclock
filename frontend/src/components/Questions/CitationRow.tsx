import { Mail, Paperclip } from "lucide-react"

import type { AttachmentCitation, MailCitation } from "@/client"
import { FileTypeIcon } from "@/components/Common/FileTypeIcon"
import { cn } from "@/lib/utils"
import { formatMailListDate } from "@/utils"

type Citation = MailCitation | AttachmentCitation

interface CitationRowProps {
  citation: Citation
  onOpenMail: (mailId: string) => void
}

// Icono de origen: de dónde viene la cita. Un origen nuevo (p. ej. Drive) añade aquí su icono
const ORIGIN_ICONS = {
  mail: { icon: Mail, label: "Correo" },
  attachment: { icon: Paperclip, label: "Adjunto" },
} satisfies Record<Citation["origin"], unknown>

function CitationTitle({ citation }: { citation: Citation }) {
  if (citation.origin === "attachment") {
    return (
      <span
        className="min-w-0 truncate font-medium max-lg:flex-1 max-lg:basis-0"
        title={citation.details.filename}
      >
        {citation.details.filename}
      </span>
    )
  }

  const subject = citation.details.subject
  return (
    <>
      {/* Igual que en la bandeja: el nombre si existe y el email al pasar el ratón */}
      <span
        // Ancho máximo para que un remitente largo se recorte y deje sitio al asunto. En móvil no caben
        // los dos en una línea: el remitente baja a la segunda, alineado con el asunto (pl-14 son los
        // dos huecos de iconos y sus separaciones)
        className="max-w-[45%] shrink-0 truncate font-medium max-lg:order-last max-lg:max-w-none max-lg:basis-full max-lg:pl-14"
        title={citation.details.sender_email}
      >
        {citation.details.sender_name || citation.details.sender_email}
      </span>
      <span
        className={cn(
          // En móvil ocupa el hueco que deja la fecha en vez de empujar la línea a otra
          "min-w-0 truncate text-muted-foreground max-lg:flex-1 max-lg:basis-0",
          !subject && "italic",
        )}
      >
        {subject || "Sin asunto"}
      </span>
    </>
  )
}

export function CitationRow({ citation, onOpenMail }: CitationRowProps) {
  const { icon: OriginIcon, label: originLabel } = ORIGIN_ICONS[citation.origin]

  return (
    <button
      type="button"
      // Correos y adjuntos se abren desde la vista del correo
      onClick={() => onOpenMail(citation.details.mail_id)}
      className="w-full rounded-xl border border-border bg-background px-4 py-3 text-left transition-colors hover:bg-muted/40"
    >
      <div className="flex min-w-0 items-center gap-x-3 gap-y-1 text-sm max-lg:flex-wrap">
        {/* Columna de ancho fijo, como el hueco del clip en la bandeja, para que todas las filas queden alineadas */}
        <span title={originLabel} className="flex w-4 shrink-0">
          <OriginIcon
            aria-label={originLabel}
            className="size-4 text-muted-foreground"
          />
        </span>
        {/* Hueco del tipo de archivo: existe también en las citas de correo para que los textos queden alineados */}
        <span className="flex w-4 shrink-0">
          {citation.origin === "attachment" && (
            <FileTypeIcon mimeType={citation.details.mime_type} />
          )}
        </span>
        <CitationTitle citation={citation} />
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
          {formatMailListDate(citation.details.received_at)}
        </span>
      </div>
      <p className="mt-2 line-clamp-2 text-base leading-relaxed text-foreground">
        {citation.content}
      </p>
    </button>
  )
}
