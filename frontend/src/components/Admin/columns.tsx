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

export const columns: ColumnDef<UserTableData>[] = [
  {
    id: "name",
    header: "Nombre",
    cell: ({ row }) => {
      const fullName = getFullName(row.original)
      return (
        <div className="flex items-center gap-2">
          <span
            className={cn("font-medium", !fullName && "text-muted-foreground")}
          >
            {fullName || "Sin nombre"}
          </span>
          {row.original.isCurrentUser && (
            <Badge variant="outline" className="text-xs">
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
      <span className="text-muted-foreground">{row.original.email}</span>
    ),
  },
  {
    accessorKey: "is_superuser",
    header: "Rol",
    cell: ({ row }) => (
      <Badge variant={row.original.is_superuser ? "default" : "secondary"}>
        {row.original.is_superuser ? "Superusuario" : "Usuario"}
      </Badge>
    ),
  },
  {
    accessorKey: "is_active",
    header: "Estado",
    cell: ({ row }) => (
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "size-2 rounded-full",
            row.original.is_active ? "bg-green-500" : "bg-gray-400",
          )}
        />
        <span className={row.original.is_active ? "" : "text-muted-foreground"}>
          {row.original.is_active ? "Activo" : "Inactivo"}
        </span>
      </div>
    ),
  },
  {
    id: "actions",
    header: () => <span className="sr-only">Acciones</span>,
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
