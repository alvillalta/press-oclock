import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { z } from "zod"

import ChangePassword from "@/components/UserSettings/ChangePassword"
import UserInformation from "@/components/UserSettings/UserInformation"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import useAuth from "@/hooks/useAuth"

const tabsConfig = [
  { value: "my-profile", title: "Mi perfil", component: UserInformation },
  { value: "password", title: "Contraseña", component: ChangePassword },
] as const

type SettingsTab = (typeof tabsConfig)[number]["value"]

const DEFAULT_TAB: SettingsTab = "my-profile"

const settingsSearchSchema = z.object({
  tab: z.enum(["my-profile", "password"]).optional().catch(undefined),
})

export const Route = createFileRoute("/_layout/settings")({
  component: UserSettings,
  validateSearch: settingsSearchSchema,
  staticData: { headerAction: SettingsTabs },
  head: () => ({
    meta: [
      {
        title: "Ajustes - Press O'Clock",
      },
    ],
  }),
})

function isSettingsTab(value: string): value is SettingsTab {
  return tabsConfig.some((tab) => tab.value === value)
}

// Las pestañas van en la cabecera del layout y el contenido en la página: comparten la pestaña
// activa a través de la URL
function SettingsTabs() {
  const { tab = DEFAULT_TAB } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })

  const handleTabChange = (value: string) => {
    if (!isSettingsTab(value)) {
      return
    }
    void navigate({
      search: { tab: value === DEFAULT_TAB ? undefined : value },
      replace: true,
    })
  }

  return (
    <Tabs value={tab} onValueChange={handleTabChange}>
      <TabsList>
        {tabsConfig.map((tabConfig) => (
          <TabsTrigger key={tabConfig.value} value={tabConfig.value}>
            {tabConfig.title}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

function UserSettings() {
  const { user: currentUser } = useAuth()
  const { tab = DEFAULT_TAB } = Route.useSearch()

  if (!currentUser) {
    return null
  }

  const ActiveTab =
    tabsConfig.find((tabConfig) => tabConfig.value === tab)?.component ??
    UserInformation

  return <ActiveTab />
}
