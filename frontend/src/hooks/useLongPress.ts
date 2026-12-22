import { useEffect, useRef } from "react"

const LONG_PRESS_MS = 500
// Un dedo que se desplaza más que esto está haciendo scroll, no una pulsación
const MOVE_TOLERANCE_PX = 10

// Pulsación larga, como en Gmail. El clic que el navegador lanza al soltar se descarta para que
// la pulsación no haga también la acción del toque normal
export function useLongPress(onLongPress: () => void) {
  const timerRef = useRef<number | undefined>(undefined)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const firedRef = useRef(false)

  const cancel = () => {
    window.clearTimeout(timerRef.current)
    startRef.current = null
  }

  // Si la tarjeta desaparece a mitad de pulsación, el temporizador no debe saltar
  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  return {
    onPointerDown: (event: React.PointerEvent) => {
      // Solo el botón principal: el derecho del ratón abre el menú contextual
      if (event.button !== 0) {
        return
      }
      firedRef.current = false
      startRef.current = { x: event.clientX, y: event.clientY }
      timerRef.current = window.setTimeout(() => {
        firedRef.current = true
        startRef.current = null
        onLongPress()
      }, LONG_PRESS_MS)
    },
    onPointerMove: (event: React.PointerEvent) => {
      const start = startRef.current
      if (
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) >
          MOVE_TOLERANCE_PX
      ) {
        cancel()
      }
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    // El navegador la cancela al empezar el scroll
    onPointerCancel: cancel,
    // Al levantar el dedo el navegador emula el ratón: un mousedown que pasa el foco al elemento pulsado
    // (y el foco fuera cierra al instante un menú que la pulsación acabe de abrir) y luego un clic.
    // Cancelar el touchend evita los dos
    onTouchEnd: (event: React.TouchEvent) => {
      if (firedRef.current) {
        firedRef.current = false
        event.preventDefault()
      }
    },
    // Con ratón o lápiz no hay touchend: el clic que sigue a la pulsación se descarta aquí
    onClickCapture: (event: React.MouseEvent) => {
      if (firedRef.current) {
        firedRef.current = false
        event.preventDefault()
        event.stopPropagation()
      }
    },
    // En Android la pulsación larga abre además el menú contextual
    onContextMenu: (event: React.MouseEvent) => {
      if (firedRef.current || startRef.current) {
        event.preventDefault()
      }
    },
  }
}
