import { AxiosError } from "axios"
import type { ApiError } from "./client"

// Filas por página de las tablas; el backend no admite más de 50
export const PAGE_SIZE = 50

// Una página de cualquier listado paginado del backend (correos, usuarios, preguntas)
interface ListPage<T> {
  data: T[]
  count: number
}

// Listas con "Cargar más": el skip de la siguiente carga, o undefined si ya está todo cargado
export const getNextPageSkip = <T>(
  lastPage: ListPage<T>,
  pages: ListPage<T>[],
): number | undefined => {
  const loadedCount = pages.reduce((total, page) => total + page.data.length, 0)
  return lastPage.data.length > 0 && loadedCount < lastPage.count
    ? loadedCount
    : undefined
}

// Un elemento creado entre dos cargas desplaza los demás y puede repetir alguno entre páginas
export const flattenUniqueById = <T extends { id: string }>(
  pages: ListPage<T>[],
): T[] =>
  Array.from(
    new Map(
      pages.flatMap((page) => page.data).map((item) => [item.id, item]),
    ).values(),
  )

function extractErrorMessage(err: ApiError): string {
  if (err instanceof AxiosError) {
    return err.message
  }

  // detail es un texto en los HTTPException y una lista de errores en las validaciones (422)
  const errDetail =
    typeof err.body === "object" && err.body !== null && "detail" in err.body
      ? err.body.detail
      : undefined
  if (Array.isArray(errDetail) && errDetail.length > 0) {
    const firstError: unknown = errDetail[0]
    if (
      typeof firstError === "object" &&
      firstError !== null &&
      "msg" in firstError &&
      typeof firstError.msg === "string"
    ) {
      return firstError.msg
    }
  }
  if (typeof errDetail === "string" && errDetail) {
    return errDetail
  }
  return "Ha ocurrido un error inesperado."
}

export const handleError = function (
  this: (msg: string) => void,
  err: ApiError,
) {
  const errorMessage = extractErrorMessage(err)
  this(errorMessage)
}

// Fecha y hora local como DD/MM/AAAA HH:MM, sin segundos
export const formatDateTime = (value: string): string => {
  const date = new Date(value)
  const pad = (number: number) => String(number).padStart(2, "0")
  const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export const getInitials = (name: string): string => {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
}
