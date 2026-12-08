import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { isLoggedIn } from "@/hooks/useAuth"

// Mismos tamaños y espaciados que las pantallas de acceso (h1 de login) y los apartados de Ajustes
const ErrorComponent = () => {
  // Sin sesión, el inicio redirigiría a login de todos modos: se enlaza directamente
  const loggedIn = isLoggedIn()

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-4 text-center">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">Error</h1>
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
