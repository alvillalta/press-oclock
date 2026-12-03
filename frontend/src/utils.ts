import { AxiosError } from "axios"
import type { ApiError } from "./client"

// Filas por página de las tablas; el backend no admite más de 50
export const PAGE_SIZE = 50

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

export const getInitials = (name: string): string => {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
}
