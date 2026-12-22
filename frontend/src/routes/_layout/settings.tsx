import { createFileRoute } from "@tanstack/react-router"
import { type ReactNode, useId } from "react"

import ChangePassword from "@/components/UserSettings/ChangePassword"
import DeleteConfirmation from "@/components/UserSettings/DeleteConfirmation"
import UserInformation from "@/components/UserSettings/UserInformation"
import useAuth from "@/hooks/useAuth"

export const Route = createFileRoute("/_layout/settings")({
  component: UserSettings,
  head: () => ({
    meta: [
      {
        title: "Ajustes - Press O'Clock",
      },
    ],
  }),
})

interface SettingsSectionProps {
  title: string
  description: ReactNode
  children: ReactNode
}

function SettingsSection({
  title,
  description,
  children,
}: SettingsSectionProps) {
  const titleId = useId()

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-6 py-8">
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-lg font-medium">
          {title}
        </h2>
        {/* break-words: un email largo no tiene espacios por los que partirse */}
        <p className="break-words text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      {/* Los campos no necesitan todo el ancho de la columna */}
      <div className="max-w-md">{children}</div>
    </section>
  )
}

// Una sola página con todas las secciones, en la misma columna centrada que una pregunta o un correo
function UserSettings() {
  const { user: currentUser } = useAuth()

  if (!currentUser) {
    return null
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <h1 className="text-2xl font-medium">Ajustes</h1>
      <div className="divide-y divide-border">
        {/* El email no se puede cambiar: se muestra como texto, no como campo */}
        <SettingsSection title="Perfil" description={currentUser.email}>
          <UserInformation />
        </SettingsSection>
        <SettingsSection
          title="Contraseña"
          description="Introduce tu contraseña actual para continuar."
        >
          <ChangePassword />
        </SettingsSection>
        {/* El backend no permite que un superusuario elimine su propia cuenta */}
        {!currentUser.is_superuser && (
          <SettingsSection
            title="Eliminar cuenta"
            description="Se eliminarán tu cuenta y todos sus datos."
          >
            <DeleteConfirmation />
          </SettingsSection>
        )}
      </div>
    </div>
  )
}
