import * as React from "react"

// Teléfono y tablet comparten la versión móvil. Es el corte lg de Tailwind: las clases que separan
// móvil y escritorio tienen que usar lg para coincidir con este hook
const MOBILE_QUERY = "(max-width: 1023px)"

// Se calcula ya en el primer render: las tablas eligen con este valor qué consulta lanzar y,
// si empezara en false, en móvil se pediría primero la versión paginada para descartarla
function subscribe(onChange: () => void) {
  const mediaQueryList = window.matchMedia(MOBILE_QUERY)
  mediaQueryList.addEventListener("change", onChange)
  return () => mediaQueryList.removeEventListener("change", onChange)
}

export function useIsMobile() {
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE_QUERY).matches,
  )
}
