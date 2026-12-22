import {
  Link as RouterLink,
  useRouter,
  useRouterState,
} from "@tanstack/react-router"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"

// Es lo primero de la cabecera: el margen alinea la flecha con el contenido de la página
const backButtonClassName = "-ml-2.5 text-muted-foreground"

// Acción de la cabecera en el detalle de un correo. Abierto desde la bandeja o desde una pregunta,
// vuelve atrás en el historial: la bandeja recupera su página y su scroll, y la pregunta se vuelve a ver.
// Sin origen (un enlace directo o una pestaña nueva) no hay historial propio al que volver: lleva
// al principio de la bandeja
export function MailBackButton() {
  const router = useRouter()
  const openedFrom = useRouterState({
    select: (state) => state.location.state.mailOpenedFrom,
  })

  if (!openedFrom) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className={backButtonClassName}
        title="Volver"
        asChild
      >
        <RouterLink to="/mails" aria-label="Volver">
          <ArrowLeft aria-hidden="true" />
        </RouterLink>
      </Button>
    )
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className={backButtonClassName}
      aria-label="Volver"
      title="Volver"
      onClick={() => router.history.back()}
    >
      <ArrowLeft aria-hidden="true" />
    </Button>
  )
}
