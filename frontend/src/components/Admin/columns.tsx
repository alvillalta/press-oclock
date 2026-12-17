import type { ColumnDef } from "@tanstack/react-table"

import type { UserPublic } from "@/client"
import { rowActionClassName } from "@/components/Common/DataTable"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { getFullName } from "@/utils"
import DeleteUser from "./DeleteUser"
import EditUser from "./EditUser"

export type UserTableData = UserPublic & {
  isCurrentUser: boolean
}

// Rol y estado se muestran igual en la tabla y en las tarjetas de móvil
// Opcionales como en UserPublic; sin valor cuentan como false
export function RoleBadge({ isSuperuser }: { isSuperuser?: boolean }) {
  return (
    <Badge variant={isSuperuser ? "default" : "secondary"}>
      {isSuperuser ? "Superusuario" : "Usuario"}
    </Badge>
  )
}

export function ActiveStatus({ isActive }: { isActive?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span
        className={cn(
          "size-2 rounded-full",
          isActive ? "bg-success" : "bg-destructive",
        )}
      />
      <span>{isActive ? "Activo" : "Inactivo"}</span>
    </span>
  )
}

export const columns: ColumnDef<UserTableData>[] = [
  {
    id: "name",
    header: "Nombre",
    cell: ({ row }) => {
      const fullName = getFullName(row.original)
      return (
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "min-w-0 truncate font-medium",
              !fullName && "text-muted-foreground",
            )}
            title={fullName || undefined}
          >
            {fullName || "Sin nombre"}
          </span>
          {row.original.isCurrentUser && (
            <Badge variant="outline" className="shrink-0 text-xs">
              Tú
            </Badge>
          )}
        </div>
      )
    },
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => (
      <span
        className="block truncate text-muted-foreground"
        title={row.original.email}
      >
        {row.original.email}
      </span>
    ),
  },
  {
    accessorKey: "is_superuser",
    header: "Rol",
    // Anchos para el texto más largo de cada columna ("Superusuario", "Inactivo")
    meta: { width: "w-40" },
    cell: ({ row }) => <RoleBadge isSuperuser={row.original.is_superuser} />,
  },
  {
    accessorKey: "is_active",
    header: "Estado",
    meta: { width: "w-32" },
    cell: ({ row }) => <ActiveStatus isActive={row.original.is_active} />,
  },
  {
    id: "actions",
    header: () => <span className="sr-only">Acciones</span>,
    // Cabe la paginación de la cabecera ("51–100 de 120" y sus dos botones)
    meta: { width: "w-56" },
    cell: ({ row }) => {
      // Nadie puede editarse ni borrarse a sí mismo desde la administración
      if (row.original.isCurrentUser) {
        return null
      }

      return (
        <div className="flex justify-end">
          <EditUser user={row.original} triggerClassName={rowActionClassName} />
          <DeleteUser
            id={row.original.id}
            triggerClassName={rowActionClassName}
          />
        </div>
      )
    },
  },
]
