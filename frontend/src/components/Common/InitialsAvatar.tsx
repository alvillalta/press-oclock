import type { ReactNode } from "react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

// Círculo de iniciales de las listas de correos y usuarios y del detalle de un correo.
// El del menú de usuario de la sidebar es otro, más pequeño
export function InitialsAvatar({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <Avatar className="size-10">
      <AvatarFallback
        className={cn("bg-muted-foreground text-sm text-background", className)}
      >
        {children}
      </AvatarFallback>
    </Avatar>
  )
}
