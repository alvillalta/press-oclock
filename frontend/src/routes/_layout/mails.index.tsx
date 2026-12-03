import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Search } from "lucide-react"
import { Suspense, useCallback, useDeferredValue } from "react"
import { z } from "zod"

import { type MailPublic, MailsService } from "@/client"
import { DataTable } from "@/components/Common/DataTable"
import { columns } from "@/components/Mails/columns"
import PendingMails from "@/components/Pending/PendingMails"
import { PAGE_SIZE } from "@/utils"

const mailsSearchSchema = z.object({
  page: z.number().int().positive().optional().catch(undefined),
})

function getMailsQueryOptions(page: number) {
  return {
    queryFn: () =>
      MailsService.readMails({
        skip: (page - 1) * PAGE_SIZE,
        limit: PAGE_SIZE,
      }),
    queryKey: ["mails", page],
    /* refetchInterval: 5000,
    refetchOnWindowFocus: true, */
  }
}

export const Route = createFileRoute("/_layout/mails/")({
  component: MailsIndex,
  validateSearch: mailsSearchSchema,
})

function MailsTableContent() {
  const { page = 1 } = Route.useSearch()
  // Mientras llega la página nueva sigue visible la actual en lugar del esqueleto
  const visiblePage = useDeferredValue(page)
  const { data: mails } = useSuspenseQuery(getMailsQueryOptions(visiblePage))
  const navigate = useNavigate({ from: Route.fullPath })

  const handlePageChange = useCallback(
    (pageIndex: number, options?: { replace: boolean }) => {
      void navigate({
        search: { page: pageIndex === 0 ? undefined : pageIndex + 1 },
        replace: options?.replace,
      })
    },
    [navigate],
  )

  const handleRowClick = (mail: MailPublic) => {
    navigate({ to: "/mails/$mailId", params: { mailId: mail.id } })
  }

  if (mails.count === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <div className="mb-4 rounded-full bg-muted p-4">
          <Search className="h-8 w-8 text-muted-foreground" />
        </div>
        <h3 className="text-lg font-semibold">Todavía no tienes correos</h3>
        <p className="text-muted-foreground">
          Aparecerán aquí en cuanto recibas el primero
        </p>
      </div>
    )
  }

  return (
    <DataTable
      columns={columns}
      data={mails.data}
      pageIndex={visiblePage - 1}
      rowCount={mails.count}
      onPageChange={handlePageChange}
      onRowClick={handleRowClick}
    />
  )
}

function MailsTable() {
  return (
    <Suspense fallback={<PendingMails />}>
      <MailsTableContent />
    </Suspense>
  )
}

function MailsIndex() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Correos</h1>
          <p className="text-muted-foreground">
            Gestiona tu bandeja de entrada
          </p>
        </div>
      </div>
      <MailsTable />
    </div>
  )
}
