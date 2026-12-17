import { useMutation, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Download, Paperclip } from "lucide-react"

import { type AttachmentPublic, type MailPublic, MailsService } from "@/client"
import { FileTypeIcon } from "@/components/Common/FileTypeIcon"
import DeleteMail from "@/components/Mails/DeleteMail"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import useCustomToast from "@/hooks/useCustomToast"
import { cn } from "@/lib/utils"
import { formatDateTime, getInitials, handleError } from "@/utils"

export const Route = createFileRoute("/_layout/mails/$mailId")({
  component: MailDetailPage,
  head: () => ({
    meta: [
      {
        title: "Detalle del correo - Press O'Clock",
      },
    ],
  }),
})

// Sin nombre, la inicial del email
const getSenderInitials = (mail: MailPublic): string => {
  const senderName = mail.sender_name?.trim()
  return senderName
    ? getInitials(senderName)
    : mail.sender_email.charAt(0).toUpperCase()
}

function MailDetailPage() {
  const { mailId } = Route.useParams()
  const navigate = useNavigate()

  const { data: mail } = useSuspenseQuery({
    queryKey: ["mail", mailId],
    queryFn: () => MailsService.readMail({ id: mailId }),
  })
  const attachments = mail.attachments ?? []

  return (
    // El texto ocupa el mismo ancho que la vista de una pregunta (max-w-3xl); el marco queda por fuera,
    // así que su ancho máximo suma el padding de ambos lados
    <article className="mx-auto w-full max-w-[calc(var(--container-3xl)+3rem)] rounded-2xl border border-border bg-card px-6 py-6 text-card-foreground sm:max-w-[calc(var(--container-3xl)+4rem)] sm:px-8 sm:py-8">
      <h1 className="text-lg font-medium">{mail.subject || "Sin asunto"}</h1>

      <div className="mt-6 flex items-center gap-3">
        <Avatar className="size-8">
          <AvatarFallback className="bg-muted-foreground text-background">
            {getSenderInitials(mail)}
          </AvatarFallback>
        </Avatar>
        <p className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="shrink-0 truncate text-sm font-medium">
            {mail.sender_name || mail.sender_email}
          </span>
          {mail.sender_name && (
            <span className="min-w-0 truncate text-sm text-muted-foreground">
              {mail.sender_email}
            </span>
          )}
        </p>
        {/* El clip va pegado a la fecha y las acciones algo más separadas, como un bloque aparte */}
        <div className="flex shrink-0 items-center gap-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-1.5">
            {attachments.length > 0 && (
              <span title="Adjuntos">
                <Paperclip aria-label="Adjuntos" className="size-4" />
              </span>
            )}
            <span>{formatDateTime(mail.received_at)}</span>
          </div>
          <DeleteMail
            id={mail.id}
            onDeleted={() => void navigate({ to: "/mails" })}
          />
        </div>
      </div>

      {attachments.length > 0 && (
        <section
          aria-label="Archivos adjuntos"
          className="mt-6 grid gap-3 sm:grid-cols-3"
        >
          {attachments.map((attachment) => (
            <AttachmentCard
              key={attachment.id}
              mailId={mail.id}
              attachment={attachment}
            />
          ))}
        </section>
      )}

      <div className="mt-6 whitespace-pre-wrap break-words text-[15px] leading-7">
        {mail.body || "(Sin contenido)"}
      </div>
    </article>
  )
}

const attachmentFileClassName =
  "flex h-full min-w-0 flex-1 items-center gap-3 pl-3 text-left"

function AttachmentCard({
  mailId,
  attachment,
}: {
  mailId: string
  attachment: AttachmentPublic
}) {
  const { showErrorToast } = useCustomToast()
  const isPdf = attachment.mime_type === "application/pdf"

  // Mutación y no una llamada suelta para que un 401 pase por el manejador global de main.tsx
  const signedUrlMutation = useMutation({
    mutationFn: (download: boolean) =>
      MailsService.readAttachmentSignedUrl({
        mailId,
        attachmentId: attachment.id,
        download,
      }),
    onError: handleError.bind(showErrorToast),
  })

  // La URL de descarga responde con Content-Disposition: attachment, así que el navegador baja el fichero
  // sin salir de la página. Abrirla en una pestaña nueva la dejaría en blanco
  const downloadStoredFile = () => {
    signedUrlMutation.mutate(true, {
      onSuccess: (signedUrl) => {
        window.location.assign(signedUrl.url)
      },
    })
  }

  const openStoredFileInNewTab = () => {
    // La pestaña se abre ya, dentro del clic: si se abriera tras la petición, el navegador la bloquearía
    const newWindow = window.open("about:blank", "_blank")
    signedUrlMutation.mutate(false, {
      onSuccess: (signedUrl) => {
        if (newWindow) {
          newWindow.opener = null
          newWindow.location.href = signedUrl.url
        } else {
          window.location.assign(signedUrl.url)
        }
      },
      onError: () => {
        newWindow?.close()
      },
    })
  }

  const fileInfo = (
    <>
      <FileTypeIcon mimeType={attachment.mime_type} />
      <span
        className="min-w-0 truncate text-sm font-medium"
        title={attachment.filename}
      >
        {attachment.filename}
      </span>
    </>
  )

  return (
    <div className="group/attachment flex h-12 min-w-0 items-center gap-1 rounded-lg border border-border pr-2 transition-colors hover:bg-muted/50">
      {/* Solo los PDF se abren en el navegador; el resto únicamente se descarga */}
      {isPdf ? (
        <button
          type="button"
          onClick={openStoredFileInNewTab}
          className={cn(
            attachmentFileClassName,
            "cursor-pointer rounded-l-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          )}
        >
          {fileInfo}
        </button>
      ) : (
        <div className={attachmentFileClassName}>{fileInfo}</div>
      )}
      {/* Como las acciones de las filas de las tablas: oculto hasta pasar el ratón o llegar con el teclado,
          y siempre visible en móvil, donde no hay hover */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 shrink-0 text-muted-foreground group-hover/attachment:opacity-100 focus-visible:opacity-100 md:opacity-0"
        aria-label={`Descargar ${attachment.filename}`}
        title="Descargar"
        disabled={signedUrlMutation.isPending}
        onClick={downloadStoredFile}
      >
        <Download aria-hidden="true" />
      </Button>
    </div>
  )
}
