import { Mail, Search, Users } from "lucide-react"

import { Logo } from "@/components/Common/Logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar"
import useAuth from "@/hooks/useAuth"
import { type Item, Main } from "./Main"
import RecentQuestions from "./RecentQuestions"
import { User } from "./User"

const baseItems: Item[] = [
  { icon: Search, title: "Nueva búsqueda", path: "/" },
  { icon: Mail, title: "Correos", path: "/mails" },
]

export function AppSidebar() {
  const { user: currentUser } = useAuth()

  const items = currentUser?.is_superuser
    ? [...baseItems, { icon: Users, title: "Administración", path: "/admin" }]
    : baseItems

  return (
    <Sidebar collapsible="icon">
      {/* Altura fija: al contraer, el logo encoge y la navegación subiría */}
      <SidebarHeader className="h-18 justify-center px-4 py-6 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <Logo variant="responsive" />
      </SidebarHeader>
      <SidebarContent>
        <Main items={items} />
        <RecentQuestions />
      </SidebarContent>
      {/* Altura fija: al contraer, shadcn encoge el botón del usuario y el avatar bajaría */}
      <SidebarFooter className="h-16 justify-center">
        <User user={currentUser} />
      </SidebarFooter>
    </Sidebar>
  )
}

export default AppSidebar
