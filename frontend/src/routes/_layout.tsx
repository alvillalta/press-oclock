import {
  createFileRoute,
  Outlet,
  redirect,
  useMatches,
} from "@tanstack/react-router"

import AppSidebar from "@/components/Sidebar/AppSidebar"
import { Separator } from "@/components/ui/separator"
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
  // Cada página declara su cabecera en staticData; vale la de la ruta más profunda que tenga título
  const pageHeader = useMatches({
    select: (matches) => {
      const pagesWithTitle = matches.filter((match) => match.staticData.title)
      return pagesWithTitle[pagesWithTitle.length - 1]?.staticData
    },
  })
  const HeaderAction = pageHeader?.headerAction

  return (
    <SidebarProvider
      // Algo más ancho que los 16rem por defecto de shadcn. La barra contraída se deja en sus 3rem:
      // con 2rem de botón y 0.5rem de padding a cada lado, los iconos quedan centrados sin ajustes.
      // El cast hace falta porque CSSProperties no admite variables CSS personalizadas
      style={{ "--sidebar-width": "18rem" } as React.CSSProperties}
    >
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b bg-background px-4">
          <SidebarTrigger className="-ml-1 text-muted-foreground" />
          {pageHeader?.title && (
            <>
              <Separator
                orientation="vertical"
                className="mr-2 data-[orientation=vertical]:h-4"
              />
              <h1 className="text-base font-semibold">{pageHeader.title}</h1>
            </>
          )}
          {HeaderAction && (
            <div className="ml-auto">
              <HeaderAction />
            </div>
          )}
        </header>
        <main className="flex-1 p-6 md:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

export default Layout
