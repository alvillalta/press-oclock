import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Search } from "lucide-react"
import { Suspense, useCallback, useDeferredValue } from "react"
import { z } from "zod"

import { type MailPublic, MailsService } from "@/client"
import {
  DataTable,
  type DataTableNavigation,
} from "@/components/Common/DataTable"
import { columns } from "@/components/Mails/columns"
import DeleteMails from "@/components/Mails/DeleteMails"
import PendingMails from "@/components/Pending/PendingMails"
import { useIsMobile } from "@/hooks/useMobile"
import { flattenUniqueById, getNextPageSkip, PAGE_SIZE } from "@/utils"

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

function getMailsInfiniteQueryOptions() {
  return {
    queryFn: ({ pageParam }: { pageParam: number }) =>
      MailsService.readMails({ skip: pageParam, limit: PAGE_SIZE }),
    queryKey: ["mails", "infinite"],
    initialPageParam: 0,
    getNextPageParam: getNextPageSkip,
  }
}

export const Route = createFileRoute("/_layout/mails/")({
  component: MailsIndex,
  validateSearch: mailsSearchSchema,
  staticData: { title: "Correos" },
})

// En móvil no cabe la paginación de la cabecera: la tabla carga más filas al final
function MailsTableContent() {
  const isMobile = useIsMobile()
  return isMobile ? <LoadMoreMailsTable /> : <PagedMailsTable />
}

function PagedMailsTable() {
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

  return (
    <MailsDataTable
      mails={mails.data}
      count={mails.count}
      navigation={{
        pageIndex: visiblePage - 1,
        rowCount: mails.count,
        onPageChange: handlePageChange,
      }}
    />
  )
}

function LoadMoreMailsTable() {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(getMailsInfiniteQueryOptions())

  return (
    <MailsDataTable
      mails={flattenUniqueById(data.pages)}
      count={data.pages[data.pages.length - 1].count}
      navigation={{
        hasMore: hasNextPage,
        isLoadingMore: isFetchingNextPage,
        onLoadMore: () => void fetchNextPage(),
      }}
    />
  )
}

interface MailsDataTableProps {
  mails: MailPublic[]
  // Total del backend: una página vacía con correos en otras no es "todavía no tienes correos"
  count: number
  navigation: DataTableNavigation
}

function MailsDataTable({ mails, count, navigation }: MailsDataTableProps) {
  const navigate = useNavigate()

  const handleRowClick = (mail: MailPublic) => {
    navigate({ to: "/mails/$mailId", params: { mailId: mail.id } })
  }

  if (count === 0) {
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
      data={mails}
      navigation={navigation}
      onRowClick={handleRowClick}
      getRowId={(mail) => mail.id}
      renderSelectionActions={(selectedMails, clearSelection) => (
        <DeleteMails
          ids={selectedMails.map((mail) => mail.id)}
          onSuccess={clearSelection}
        />
      )}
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
  return <MailsTable />
}
