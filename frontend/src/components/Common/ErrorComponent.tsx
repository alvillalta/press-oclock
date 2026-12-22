import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { isLoggedIn } from "@/hooks/useAuth"

// Título y texto con el mismo estilo que el estado vacío de Correos; se mantiene h1 porque es el título de la página
const ErrorComponent = () => {
  // Sin sesión, el inicio redirigiría a login de todos modos: se enlaza directamente
  const loggedIn = isLoggedIn()

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-4 text-center">
      <div>
        <h1 className="text-lg font-medium">Error</h1>
        <p className="text-sm text-muted-foreground">
          ¡Vaya! Algo ha salido mal. Inténtalo de nuevo.
        </p>
      </div>
      {/* asChild: el enlace toma el aspecto del botón, sin anidar un botón dentro de un enlace */}
      <Button asChild>
        {loggedIn ? (
          <Link to="/">Ir a Inicio</Link>
        ) : (
          <Link to="/login">Ir a Inicio de sesión</Link>
        )}
      </Button>
    </div>
  )
}

export default ErrorComponent
