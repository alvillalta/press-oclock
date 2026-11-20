import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Search } from "lucide-react"
import { Suspense } from "react"

import { type MailPublic, MailsService } from "@/client"
import { DataTable } from "@/components/Common/DataTable"
import { columns } from "@/components/Items/columns"
import PendingItems from "@/components/Pending/PendingItems"

function getItemsQueryOptions() {
  return {
    queryFn: () => MailsService.readMails({ skip: 0, limit: 100 }),
    queryKey: ["mails"],
    /* refetchInterval: 5000,
    refetchOnWindowFocus: true, */
  }
}

export const Route = createFileRoute("/_layout/items/")({
  component: ItemsIndex,
})

function ItemsTableContent() {
  const { data: items } = useSuspenseQuery(getItemsQueryOptions())
  const navigate = useNavigate()

  const handleRowClick = (mail: MailPublic) => {
    if (!mail.id) {
      return
    }

    navigate({ to: "/items/$mailId", params: { mailId: mail.id } })
  }

  if (items.length === 0) {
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
    <DataTable columns={columns} data={items} onRowClick={handleRowClick} />
  )
}

function ItemsTable() {
  return (
    <Suspense fallback={<PendingItems />}>
      <ItemsTableContent />
    </Suspense>
  )
}

function ItemsIndex() {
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
      <ItemsTable />
    </div>
  )
}
