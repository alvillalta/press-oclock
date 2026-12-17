import {
  createFileRoute,
  Outlet,
  redirect,
  useMatches,
} from "@tanstack/react-router"

import AppSidebar from "@/components/Sidebar/AppSidebar"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { isLoggedIn } from "@/hooks/useAuth"

export const Route = createFileRoute("/_layout")({
  component: Layout,
  beforeLoad: async () => {
    if (!isLoggedIn()) {
      throw redirect({
        to: "/login",
      })
    }
  },
})

function Layout() {
  // Cada página declara en staticData la acción de su cabecera; vale la de la ruta más profunda que tenga una
  const HeaderAction = useMatches({
    select: (matches) => {
      const pagesWithAction = matches.filter(
        (match) => match.staticData.headerAction,
      )
      return pagesWithAction[pagesWithAction.length - 1]?.staticData
        .headerAction
    },
  })
  const hidesSidebarTrigger = useMatches({
    select: (matches) =>
      matches.some((match) => match.staticData.hideSidebarTrigger),
  })

  return (
    <SidebarProvider
      // Algo más ancho que los 16rem por defecto de shadcn. La barra contraída se deja en sus 3rem:
      // con 2rem de botón y 0.5rem de padding a cada lado, los iconos quedan centrados sin ajustes.
      // El cast hace falta porque CSSProperties no admite variables CSS personalizadas
      style={{ "--sidebar-width": "18rem" } as React.CSSProperties}
    >
      <AppSidebar />
      <SidebarInset>
        {/* Mismo padding y ancho máximo que el main, para que su contenido empiece alineado con el de la página */}
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center border-b bg-background px-4 md:px-8">
          <div className="mx-auto flex w-full max-w-7xl items-center gap-2">
            {/* En escritorio el botón está dentro de la sidebar; en móvil la sidebar está oculta y hace falta aquí para abrirla */}
            {!hidesSidebarTrigger && (
              <SidebarTrigger className="-ml-1 text-muted-foreground lg:hidden" />
            )}
            {HeaderAction && <HeaderAction />}
          </div>
        </header>
        <main className="flex-1 p-4 md:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

export default Layout
