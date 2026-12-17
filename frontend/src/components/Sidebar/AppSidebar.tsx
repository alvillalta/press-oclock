import { Mail, Search, Users } from "lucide-react"

import { Logo } from "@/components/Common/Logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"
import { type Item, Main, useSidebarNavigation } from "./Main"
import RecentQuestions from "./RecentQuestions"
import { User } from "./User"

const baseItems: Item[] = [
  { icon: Search, title: "Nueva búsqueda", path: "/" },
  { icon: Mail, title: "Correos", path: "/mails" },
]

// Márgenes laterales del contenido con la barra expandida: 18px a cada lado, frente a los 16px de shadcn.
// Contraída vuelve a los 16px, con los que los iconos quedan centrados en la columna estrecha; el cambio
// sigue la misma animación que el ancho de la barra para que el contenido no salte. Cabecera y pie llevan
// el margen completo; el contenido ya suma 8px en sus grupos y solo lleva lo que falta
const inset = "transition-[padding] duration-200 ease-linear"
const headerAndFooterInset = `px-2.5 group-data-[collapsible=icon]:px-2 ${inset}`
const contentInset = `px-0.5 group-data-[collapsible=icon]:px-0 ${inset}`

export function AppSidebar() {
  const { user: currentUser } = useAuth()
  const { state, isMobile, setOpen } = useSidebar()
  // En móvil la sidebar es un panel que siempre se ve expandido, aunque en escritorio se dejara contraída
  const isCollapsed = state === "collapsed" && !isMobile
  const handleNavigation = useSidebarNavigation()

  // Un clic en una zona vacía de la sidebar contraída la expande; enlaces y botones conservan su acción.
  // Se descartan también los clics en portales (como el menú del usuario): React los propaga hasta aquí
  // aunque no estén dentro de la sidebar en el DOM
  const handleCollapsedSidebarClick = (
    event: React.MouseEvent<HTMLDivElement>,
  ) => {
    const target = event.target
    if (!(target instanceof Element) || !event.currentTarget.contains(target)) {
      return
    }
    if (target.closest("a, button")) {
      return
    }
    setOpen(true)
  }

  const items = currentUser?.is_superuser
    ? [...baseItems, { icon: Users, title: "Administración", path: "/admin" }]
    : baseItems

  return (
    <Sidebar
      collapsible="icon"
      className={isCollapsed ? "cursor-pointer" : undefined}
      onClick={isCollapsed ? handleCollapsedSidebarClick : undefined}
    >
      {/* Misma altura que el header de la página, para que el logo quede centrado con él */}
      <SidebarHeader
        className={cn(
          "h-16 flex-row items-center overflow-hidden py-0",
          headerAndFooterInset,
        )}
      >
        {/* Ancho fijo, como las filas de navegación: al contraer, la barra recorta el logotipo y el botón
            en vez de desplazarlos. Logotipo e isotipo se funden, más rápido que la barra, para que no se vean los dos a la vez.
            El ancho descuenta los márgenes laterales, para que el botón respete el derecho */}
        <div className="relative flex w-[calc(var(--sidebar-width)-1.25rem)] shrink-0 items-center">
          {/* Con la barra contraída quedan recortados, pero sin inert seguirían recibiendo el foco del teclado */}
          <div
            inert={isCollapsed}
            className="flex min-w-0 flex-1 items-center justify-between pl-2 transition-opacity duration-120 ease-[cubic-bezier(0.85,0,0.15,1)] group-data-[collapsible=icon]:opacity-0"
          >
            {/* Lleva a una búsqueda nueva, igual que "Nueva búsqueda" */}
            <Logo variant="text" onClick={() => handleNavigation("/")} />
            {/* En móvil el botón se queda en el header de la página */}
            {!isMobile && <SidebarTrigger className="text-muted-foreground" />}
          </div>
          {/* En la columna de los iconos de navegación. Con la barra expandida no se ve ni recibe clics,
              para no tapar el enlace del logotipo */}
          <div className="group/logo pointer-events-none absolute left-0 flex size-8 items-center justify-center group-data-[collapsible=icon]:pointer-events-auto">
            <Logo
              variant="icon"
              asLink={false}
              // Al ocultarse por el hover también baja su opacidad: si no, al expandir desde el botón
              // reaparecería un instante mientras se desvanece antes de dar paso al logotipo
              className="opacity-0 transition-opacity duration-120 ease-[cubic-bezier(0.85,0,0.15,1)] group-data-[collapsible=icon]:opacity-100 group-data-[collapsible=icon]:group-focus-within/logo:invisible group-data-[collapsible=icon]:group-focus-within/logo:opacity-0 group-data-[collapsible=icon]:group-hover/logo:invisible group-data-[collapsible=icon]:group-hover/logo:opacity-0 pointer-coarse:invisible"
            />
            {/* Con la barra contraída, el botón de expandir ocupa el sitio del isotipo y solo se ve
                al pasar el ratón o llegar con el teclado. En pantallas táctiles, sin hover, se ve siempre */}
            <SidebarTrigger className="absolute inset-0 m-auto hidden text-muted-foreground opacity-0 group-hover/logo:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 group-data-[collapsible=icon]:flex" />
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent className={contentInset}>
        <Main items={items} />
        <RecentQuestions />
      </SidebarContent>
      {/* Altura fija: al contraer, shadcn encoge el botón del usuario y el avatar bajaría */}
      <SidebarFooter
        className={cn("h-16 justify-center", headerAndFooterInset)}
      >
        <User user={currentUser} />
      </SidebarFooter>
    </Sidebar>
  )
}

export default AppSidebar
