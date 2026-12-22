import { Link as RouterLink, useRouterState } from "@tanstack/react-router"
import type { LucideIcon } from "lucide-react"

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

export type Item = {
  icon: LucideIcon
  title: string
  path: string
}

interface MainProps {
  items: Item[]
}

// Lo que hace cualquier enlace de la sidebar además de navegar. Ir a "/" no desmonta la vista de inicio
// si ya se está en ella (con una pregunta abierta, solo cambia la URL), así que hay que pedirle que se vacíe
export function useSidebarNavigation() {
  const { isMobile, setOpenMobile } = useSidebar()

  return (path: string) => {
    if (path === "/") {
      window.dispatchEvent(new Event("dashboard-reset"))
    }

    if (isMobile) {
      setOpenMobile(false)
    }
  }
}

export function Main({ items }: MainProps) {
  const handleMenuClick = useSidebarNavigation()
  const router = useRouterState()
  const currentPath = router.location.pathname
  // Con una pregunta abierta, la fila marcada es la de la pregunta y no "Nueva búsqueda"
  const hasOpenQuestion =
    "questionId" in router.location.search &&
    Boolean(router.location.search.questionId)

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const isActive =
              currentPath === item.path &&
              !(item.path === "/" && hasOpenQuestion)

            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton isActive={isActive} asChild>
                  <RouterLink
                    to={item.path}
                    onClick={() => handleMenuClick(item.path)}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </RouterLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
