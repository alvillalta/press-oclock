import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { Fragment, Suspense, useCallback, useDeferredValue } from "react"
import { z } from "zod"

import { type UserPublic, UsersService } from "@/client"
import AddUser from "@/components/Admin/AddUser"
import { columns, type UserTableData } from "@/components/Admin/columns"
import DeleteUser from "@/components/Admin/DeleteUser"
import EditUser from "@/components/Admin/EditUser"
import { UserCard } from "@/components/Admin/UserCard"
import { CardList, type LoadMoreNavigation } from "@/components/Common/CardList"
import { DataTable, type PagesNavigation } from "@/components/Common/DataTable"
import PendingUsers from "@/components/Pending/PendingUsers"
import useAuth from "@/hooks/useAuth"
import { useIsMobile } from "@/hooks/useMobile"
import {
  flattenUniqueById,
  getAvatarInitials,
  getFullName,
  getNextPageSkip,
  PAGE_SIZE,
} from "@/utils"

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

function getUsersInfiniteQueryOptions() {
  return {
    queryFn: ({ pageParam }: { pageParam: number }) =>
      UsersService.readUsers({ skip: pageParam, limit: PAGE_SIZE }),
    queryKey: ["users", "infinite"],
    initialPageParam: 0,
    getNextPageParam: getNextPageSkip,
  }
}

export const Route = createFileRoute("/_layout/admin")({
  component: Admin,
  validateSearch: usersSearchSchema,
  staticData: { headerAction: AddUser },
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
        title: "Administración - Press O'Clock",
      },
    ],
  }),
})

// En móvil no cabe la tabla: los usuarios son tarjetas que cargan más al final
function UsersTableContent() {
  const isMobile = useIsMobile()
  return isMobile ? <LoadMoreUsersTable /> : <PagedUsersTable />
}

function PagedUsersTable() {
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

  return (
    <UsersDataTable
      users={users.data}
      navigation={{
        pageIndex: visiblePage - 1,
        rowCount: users.count,
        onPageChange: handlePageChange,
      }}
    />
  )
}

function LoadMoreUsersTable() {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfiniteQuery(getUsersInfiniteQueryOptions())

  return (
    <UsersDataTable
      users={flattenUniqueById(data.pages)}
      navigation={{
        hasMore: hasNextPage,
        isLoadingMore: isFetchingNextPage,
        onLoadMore: () => void fetchNextPage(),
      }}
    />
  )
}

interface UsersDataTableProps {
  users: UserPublic[]
  navigation: PagesNavigation | LoadMoreNavigation
}

function UsersDataTable({ users, navigation }: UsersDataTableProps) {
  const { user: currentUser } = useAuth()
  const tableData: UserTableData[] = users.map((user) => ({
    ...user,
    isCurrentUser: currentUser?.id === user.id,
  }))

  const selectionProps = {
    getRowId: (user: UserTableData) => user.id,
    // Las acciones de administración se aplican a un usuario cada vez
    enableMultiRowSelection: false,
    canSelectRow: (user: UserTableData) => !user.isCurrentUser,
    renderSelectionActions: (
      [selectedUser]: UserTableData[],
      clearSelection: () => void,
    ) => (
      // La key renueva el formulario de edición al cambiar de usuario seleccionado
      <Fragment key={selectedUser.id}>
        <EditUser user={selectedUser} onSuccess={clearSelection} />
        <DeleteUser id={selectedUser.id} onSuccess={clearSelection} />
      </Fragment>
    ),
  }

  if ("onLoadMore" in navigation) {
    return (
      <CardList
        data={tableData}
        navigation={navigation}
        getInitials={(user) => getAvatarInitials(getFullName(user), user.email)}
        renderCard={(user) => <UserCard user={user} />}
        isRowMuted={(user) => !user.is_active}
        {...selectionProps}
      />
    )
  }

  return (
    <DataTable
      columns={columns}
      data={tableData}
      navigation={navigation}
      {...selectionProps}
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
  return <UsersTable />
}
