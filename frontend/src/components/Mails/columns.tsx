import type { ColumnDef } from "@tanstack/react-table"
import { Paperclip } from "lucide-react"

import type { MailPublic } from "@/client"
import { rowActionClassName } from "@/components/Common/DataTable"
import { cn } from "@/lib/utils"
import { formatMailListDate } from "@/utils"
import DeleteMail from "./DeleteMail"

export const columns: ColumnDef<MailPublic>[] = [
  {
    accessorKey: "sender_email",
    // Se desplaza lo mismo que el hueco del clip para quedar alineado con el remitente
    header: () => <span className="pl-6">Remitente</span>,
    cell: ({ row }) => (
      <div className="flex min-w-0 items-center gap-4">
        {/* El hueco existe aunque no haya adjuntos, para que los remitentes queden alineados.
            El margen negativo lo acerca a la casilla, que está en la celda anterior */}
        <span className="-ml-2 flex w-4 shrink-0">
          {row.original.has_attachments && (
            <span title="Adjuntos">
              <Paperclip
                aria-label="Adjuntos"
                className="size-4 text-muted-foreground"
              />
            </span>
          )}
        </span>
        {/* Muestra el nombre si existe; el email queda visible al pasar el ratón */}
        <span className="font-medium" title={row.original.sender_email}>
          {row.original.sender_name || row.original.sender_email}
        </span>
      </div>
    ),
  },
  {
    accessorKey: "subject",
    header: "Asunto",
    cell: ({ row }) => {
      const subject = row.original.subject
      return (
        <span
          className={cn(
            "max-w-xs truncate block text-muted-foreground",
            !subject && "italic",
          )}
        >
          {subject || "Sin asunto"}
        </span>
      )
    },
  },
  {
    accessorKey: "received_at",
    header: "Recibido",
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        {formatMailListDate(row.original.received_at)}
      </span>
    ),
  },
  {
    id: "actions",
    header: () => <span className="sr-only">Acciones</span>,
    cell: ({ row }) => (
      <div className="flex justify-end">
        <DeleteMail
          id={row.original.id}
          triggerClassName={rowActionClassName}
        />
      </div>
    ),
  },
]
