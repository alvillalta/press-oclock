import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { getFullName } from "@/utils"
import { RoleBadge, type UserTableData } from "./columns"

// Contenido de la tarjeta de un usuario en móvil: nombre arriba y email debajo. Solo se señala lo que
// se sale de lo normal: el rol únicamente si es superusuario, y la inactividad apagando la fila
// (CardList), con el texto para lectores de pantalla, que no perciben la atenuación
export function UserCard({ user }: { user: UserTableData }) {
  const fullName = getFullName(user)

  return (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            "min-w-0 truncate text-sm font-medium",
            !fullName && "text-muted-foreground",
          )}
        >
          {fullName || "Sin nombre"}
        </span>
        {user.isCurrentUser && (
          <Badge variant="outline" className="shrink-0 text-xs">
            Tú
          </Badge>
        )}
        {user.is_superuser && (
          <span className="ml-auto shrink-0">
            <RoleBadge isSuperuser />
          </span>
        )}
      </span>
      <span className="truncate text-sm text-muted-foreground">
        {user.email}
        {!user.is_active && <span className="sr-only"> (inactivo)</span>}
      </span>
    </>
  )
}
