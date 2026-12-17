import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import { createRouter, RouterProvider } from "@tanstack/react-router"
import { type ComponentType, StrictMode } from "react"
import ReactDOM from "react-dom/client"
import { ApiError, OpenAPI } from "./client"
import { Toaster } from "./components/ui/sonner"
import "./index.css"
import { routeTree } from "./routeTree.gen"

OpenAPI.BASE = import.meta.env.VITE_API_URL
OpenAPI.TOKEN = async () => {
  return localStorage.getItem("access_token") || ""
}

const handleApiError = (error: Error) => {
  // Solo 401 (sesión no válida) cierra la sesión: el backend usa 403 para la falta de permisos
  if (error instanceof ApiError && error.status === 401) {
    localStorage.removeItem("access_token")
    window.location.href = "/login"
  }
}
const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: handleApiError,
  }),
  mutationCache: new MutationCache({
    onError: handleApiError,
  }),
  defaultOptions: {
    queries: {
      // Un 401 no se arregla reintentando: sin esto, la sesión caducada tarda unos 7 s en cerrarse
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status === 401) &&
        failureCount < 3,
    },
  },
})

// Al volver atrás, la página recupera su scroll: la lista de correos queda donde se dejó al abrir uno
const router = createRouter({ routeTree, scrollRestoration: true })
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
  // Lo que cada página muestra en la cabecera del layout
  interface StaticDataRouteOption {
    headerAction?: ComponentType
    // Páginas de detalle: en móvil su cabecera solo lleva la flecha de volver, sin el botón de la sidebar
    hideSidebarTrigger?: boolean
  }
}
// HistoryState se declara en @tanstack/history, el paquete de historial que usa el router
declare module "@tanstack/history" {
  interface HistoryState {
    // Desde dónde se abrió un correo, para que su cabecera vuelva allí con el historial
    mailOpenedFrom?: "mails" | "question"
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster richColors closeButton />
    </QueryClientProvider>
  </StrictMode>,
)
