import { Logo } from "@/components/Common/Logo"
import { Footer } from "./Footer"

interface AuthLayoutProps {
  children: React.ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="bg-muted relative hidden lg:flex lg:items-center lg:justify-center">
        <Logo variant="full" className="h-18" asLink={false} />
      </div>
      <div className="flex flex-col gap-4 p-6 md:p-10">
        {/* Sin el panel lateral (móvil y tablet), la marca va anclada arriba: isotipo y debajo el logotipo,
            centrados. Fuera del bloque que se centra, para que no cambie de sitio con la altura de cada
            formulario. El padding inferior guarda la separación si el formulario no cabe y hay scroll */}
        <div className="flex flex-col items-center gap-4 pt-8 pb-8 lg:hidden">
          <Logo variant="icon" asLink={false} decorative className="size-14" />
          <Logo variant="text" asLink={false} className="h-5" />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-xs">{children}</div>
        </div>
        <Footer />
      </div>
    </div>
  )
}
