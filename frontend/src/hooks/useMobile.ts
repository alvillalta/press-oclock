import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile() {
  // Se calcula ya en el primer render: las tablas eligen con este valor qué consulta lanzar y,
  // si empezara en false, en móvil se pediría primero la versión paginada para descartarla
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(
    () => window.innerWidth < MOBILE_BREAKPOINT,
  )

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    }
    mql.addEventListener("change", onChange)
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return !!isMobile
}
