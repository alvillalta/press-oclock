import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { Suspense, useCallback, useDeferredValue } from "react"
import { z } from "zod"

import { type UserPublic, UsersService } from "@/client"
import AddUser from "@/components/Admin/AddUser"
import { columns, type UserTableData } from "@/components/Admin/columns"
import { DataTable } from "@/components/Common/DataTable"
import PendingUsers from "@/components/Pending/PendingUsers"
import useAuth from "@/hooks/useAuth"
import { PAGE_SIZE } from "@/utils"

const usersSearchSchema = z.object({
  page: z.number().int().positive().optional().catch(undefined),
})

function getUsersQueryOptions(page: number) {
  return {
    queryFn: () =>
      UsersService.readUsers({
        skip: (page - 1) * PAGE_SIZE,
        limit: PAGE_SIZE,
      }),
    queryKey: ["users", page],
  }
}

export const Route = createFileRoute("/_layout/admin")({
  component: Admin,
  validateSearch: usersSearchSchema,
  beforeLoad: async () => {
    const user = await UsersService.readUserMe()
    if (!user.is_superuser) {
      throw redirect({
        to: "/",
      })
    }
  },
  head: () => ({
    meta: [
      {
        title: "Administración - Press O'clock",
      },
    ],
  }),
})

function UsersTableContent() {
  const { user: currentUser } = useAuth()
  const { page = 1 } = Route.useSearch()
  // Mientras llega la página nueva sigue visible la actual en lugar del esqueleto
  const visiblePage = useDeferredValue(page)
  const { data: users } = useSuspenseQuery(getUsersQueryOptions(visiblePage))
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

  const tableData: UserTableData[] = users.data.map((user: UserPublic) => ({
    ...user,
    isCurrentUser: currentUser?.id === user.id,
  }))

  return (
    <DataTable
      columns={columns}
      data={tableData}
      pageIndex={visiblePage - 1}
      rowCount={users.count}
      onPageChange={handlePageChange}
    />
  )
}

function UsersTable() {
  return (
    <Suspense fallback={<PendingUsers />}>
      <UsersTableContent />
    </Suspense>
  )
}

function Admin() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Usuarios</h1>
          <p className="text-muted-foreground">
            Gestiona las cuentas de usuario y sus permisos
          </p>
        </div>
        <AddUser />
      </div>
      <UsersTable />
    </div>
  )
}
