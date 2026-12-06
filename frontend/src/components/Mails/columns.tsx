import type { ColumnDef } from "@tanstack/react-table"
import { Paperclip } from "lucide-react"

import type { MailPublic } from "@/client"
import { cn } from "@/lib/utils"
import { formatDateTime } from "@/utils"
import { MailActionsMenu } from "./MailActionsMenu"

export const columns: ColumnDef<MailPublic>[] = [
  {
    accessorKey: "sender",
    header: "Remitente",
    cell: ({ row }) => (
      <span className="font-medium">{row.original.sender}</span>
    ),
  },
  {
    accessorKey: "subject",
    header: "Asunto",
    cell: ({ row }) => {
      const subject = row.original.subject
      return (
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "max-w-xs truncate block text-muted-foreground",
              !subject && "italic",
            )}
          >
            {subject || "Sin asunto"}
          </span>
          {row.original.has_attachments && (
            <span title="Adjuntos">
              <Paperclip
                aria-label="Adjuntos"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </span>
          )}
        </div>
      )
    },
  },
  {
    accessorKey: "received_at",
    header: "Recibido",
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        {formatDateTime(row.original.received_at)}
      </span>
    ),
  },
  {
    id: "actions",
    header: () => <span className="sr-only">Acciones</span>,
    cell: ({ row }) => (
      <div className="flex justify-end">
        <MailActionsMenu mail={row.original} />
      </div>
    ),
  },
]
