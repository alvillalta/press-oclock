import { useMutation, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { ChevronDown, Download, Paperclip } from "lucide-react"
import { useId, useState } from "react"

import {
  type AttachmentPublic,
  type MailResponse,
  MailsService,
} from "@/client"
import { FileTypeIcon } from "@/components/Common/FileTypeIcon"
import { InitialsAvatar } from "@/components/Common/InitialsAvatar"
import DeleteMail from "@/components/Mails/DeleteMail"
import { MailBackButton } from "@/components/Mails/MailBackButton"
import { Button } from "@/components/ui/button"
import useCustomToast from "@/hooks/useCustomToast"
import { useIsMobile } from "@/hooks/useMobile"
import { cn } from "@/lib/utils"
import {
  formatDateTime,
  formatMailListDate,
  getAvatarInitials,
  handleError,
} from "@/utils"

export const Route = createFileRoute("/_layout/mails/$mailId")({
  component: MailDetailPage,
  staticData: { headerAction: MailDetailHeader, hideSidebarTrigger: true },
  head: () => ({
    meta: [
      {
        title: "Detalle del correo - Press O'Clock",
      },
    ],
  }),
})

// Cabecera del detalle: la flecha de volver y el borrado, junto a ella en escritorio y a la derecha
// en móvil. Ahí el margen alinea la papelera con el borde derecho del contenido
function MailDetailHeader() {
  const { mailId } = Route.useParams()
  const navigate = useNavigate()

  return (
    <>
      <MailBackButton />
      <DeleteMail
        id={mailId}
        triggerClassName="text-muted-foreground max-lg:-mr-2.5 max-lg:ml-auto"
        onDeleted={() => void navigate({ to: "/mails" })}
      />
    </>
  )
}

function MailDetailPage() {
  const { mailId } = Route.useParams()

  const { data: mail } = useSuspenseQuery({
    queryKey: ["mail", mailId],
    queryFn: () => MailsService.readMail({ id: mailId }),
  })
  const attachments = mail.attachments ?? []
  const isMobile = useIsMobile()

  return (
    // El texto ocupa el mismo ancho que la vista de una pregunta (max-w-3xl); el marco queda por fuera,
    // así que su ancho máximo suma el padding de ambos lados
    <article className="mx-auto w-full max-w-[calc(var(--container-3xl)+3rem)] rounded-2xl border border-border bg-card px-6 py-6 text-card-foreground sm:max-w-[calc(var(--container-3xl)+4rem)] sm:px-8 sm:py-8">
      <h1 className="text-lg font-medium">{mail.subject || "Sin asunto"}</h1>

      {isMobile ? (
        <MobileSenderInfo mail={mail} />
      ) : (
        <div className="mt-6 flex items-center gap-3">
          <SenderAvatar mail={mail} />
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
          {/* El clip va pegado a la fecha */}
          <div className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground">
            <span>{formatDateTime(mail.received_at)}</span>
            <AttachmentsClip attachmentCount={attachments.length} />
          </div>
        </div>
      )}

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

      <div className="mt-6 whitespace-pre-wrap break-words text-base leading-7">
        {mail.body || "(Sin contenido)"}
      </div>
    </article>
  )
}

function SenderAvatar({ mail }: { mail: MailResponse }) {
  return (
    <InitialsAvatar>
      {getAvatarInitials(mail.sender_name, mail.sender_email)}
    </InitialsAvatar>
  )
}

function AttachmentsClip({ attachmentCount }: { attachmentCount: number }) {
  if (attachmentCount === 0) {
    return null
  }
  return (
    <span title="Adjuntos">
      <Paperclip aria-label="Adjuntos" className="size-4" />
    </span>
  )
}

// En móvil, como en Gmail: una línea con el remitente recortado y la fecha corta de la bandeja, y debajo
// un desplegable con los datos completos, sin recortar
function MobileSenderInfo({ mail }: { mail: MailResponse }) {
  const [isExpanded, setIsExpanded] = useState(false)
  const detailsId = useId()
  const attachmentCount = mail.attachments?.length ?? 0

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3">
        <SenderAvatar mail={mail} />
        <div className="min-w-0 flex-1">
          {/* Fecha y clip forman un bloque que no encoge ni parte línea: el remitente se recorta con
              lo que queda (min-w-0 le permite bajar de su ancho natural) */}
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {mail.sender_name || mail.sender_email}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
              {formatMailListDate(mail.received_at)}
              <AttachmentsClip attachmentCount={attachmentCount} />
            </span>
          </div>
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-controls={detailsId}
            onClick={() => setIsExpanded(!isExpanded)}
            className="-ml-1 flex items-center gap-0.5 rounded-sm px-1 text-xs text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Detalles
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3.5 transition-transform",
                isExpanded && "rotate-180",
              )}
            />
          </button>
        </div>
      </div>

      {isExpanded && (
        <dl
          id={detailsId}
          className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-lg border border-border p-3 text-xs"
        >
          {mail.sender_name && (
            <>
              <dt className="text-muted-foreground">Nombre</dt>
              <dd className="break-words">{mail.sender_name}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Email</dt>
          {/* Un email no tiene espacios por donde partir la línea */}
          <dd className="break-all">{mail.sender_email}</dd>
          <dt className="text-muted-foreground">Fecha</dt>
          <dd>{formatDateTime(mail.received_at)}</dd>
        </dl>
      )}
    </div>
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
          y siempre visible en pantallas táctiles, donde no hay hover */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 shrink-0 text-muted-foreground group-hover/attachment:opacity-100 focus-visible:opacity-100 pointer-fine:opacity-0"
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
