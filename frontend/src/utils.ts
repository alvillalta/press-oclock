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

const pad = (number: number) => String(number).padStart(2, "0")

// Fecha local como DD/MM/AAAA
const formatDate = (date: Date): string =>
  `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`

// Hora local como HH:MM, sin segundos
const formatTime = (date: Date): string =>
  `${pad(date.getHours())}:${pad(date.getMinutes())}`

// Fecha y hora local como DD/MM/AAAA HH:MM, sin segundos
export const formatDateTime = (value: string): string => {
  const date = new Date(value)
  return `${formatDate(date)} ${formatTime(date)}`
}

// "7 dic": día y mes abreviado en español
const dayAndShortMonth = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
})

// La hora si es de hoy, día y mes si es de este año y la fecha si es de otro.
// La fecha y hora completas quedan para el detalle del correo
export const formatMailListDate = (
  value: string,
  now: Date = new Date(),
): string => {
  const date = new Date(value)
  if (date.getFullYear() !== now.getFullYear()) {
    return formatDate(date)
  }
  const isToday =
    date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  return isToday ? formatTime(date) : dayAndShortMonth.format(date)
}

// El backend guarda nombre y apellidos por separado; para mostrarlos se unen ignorando los vacíos
export const getFullName = (user: {
  first_name?: string | null
  last_name?: string | null
}): string =>
  [user.first_name, user.last_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ")

export const getInitials = (name: string): string => {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
}

// Para los avatares: sin nombre, la inicial del email
export const getAvatarInitials = (
  name: string | null | undefined,
  email: string,
): string => {
  const trimmedName = name?.trim()
  return trimmedName ? getInitials(trimmedName) : email.charAt(0).toUpperCase()
}
