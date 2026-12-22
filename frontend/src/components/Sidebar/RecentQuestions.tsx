import { useInfiniteQuery } from "@tanstack/react-query"
import { Link as RouterLink, useRouterState } from "@tanstack/react-router"
import { ChevronDown, Trash2 } from "lucide-react"
import { useRef, useState } from "react"

import { type QuestionPublic, QuestionsService } from "@/client"
import { DeleteQuestion } from "@/components/Sidebar/DeleteQuestion"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { useLongPress } from "@/hooks/useLongPress"
import { cn } from "@/lib/utils"
import { flattenUniqueById, getNextPageSkip } from "@/utils"

const QUESTIONS_PAGE_SIZE = 25
function getQuestionsQueryOptions() {
  return {
    queryFn: ({ pageParam }: { pageParam: number }) =>
      QuestionsService.readQuestions({
        skip: pageParam,
        limit: QUESTIONS_PAGE_SIZE,
      }),
    queryKey: ["questions"],
    initialPageParam: 0,
    getNextPageParam: getNextPageSkip,
    refetchOnWindowFocus: true,
  }
}

export function RecentQuestions() {
  const { isMobile, setOpenMobile } = useSidebar()
  const openQuestionId = useRouterState({
    select: (state) =>
      "questionId" in state.location.search
        ? state.location.search.questionId
        : undefined,
  })
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery(getQuestionsQueryOptions())

  const questions = flattenUniqueById(data?.pages ?? [])

  const handleQuestionClick = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  if (questions.length === 0) {
    return null
  }

  // El backend ya las devuelve de la más reciente a la más antigua.
  // Con el menú contraído solo quedan los iconos de navegación
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Recientes</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {questions.map((question) => (
            <RecentQuestionItem
              key={question.id}
              question={question}
              isActive={question.id === openQuestionId}
              isMobile={isMobile}
              onNavigate={handleQuestionClick}
            />
          ))}
          {hasNextPage && (
            <SidebarMenuItem>
              <SidebarMenuButton
                className="cursor-pointer text-muted-foreground"
                disabled={isFetchingNextPage}
                onClick={() => fetchNextPage()}
              >
                <ChevronDown aria-hidden="true" />
                <span>{isFetchingNextPage ? "Cargando..." : "Cargar más"}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

interface RecentQuestionItemProps {
  question: QuestionPublic
  isActive: boolean
  isMobile: boolean
  onNavigate: () => void
}

// En escritorio la papelera aparece al pasar el ratón. En móvil no se muestra: una pulsación larga sobre
// la pregunta abre un menú flotante con la opción de eliminar
function RecentQuestionItem({
  question,
  isActive,
  isMobile,
  onNavigate,
}: RecentQuestionItemProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  // "Eliminar" elegido en el menú, a la espera de que este se cierre para abrir el diálogo
  const isDeleteRequestedRef = useRef(false)
  const longPressHandlers = useLongPress(() => setIsMenuOpen(true))

  return (
    <SidebarMenuItem
      {...(isMobile ? longPressHandlers : {})}
      // Sin selección de texto ni el menú de iOS sobre el enlace, que la pulsación larga abriría
      className={cn(isMobile && "select-none [-webkit-touch-callout:none]")}
    >
      <SidebarMenuButton
        isActive={isActive}
        // Con el menú de la pulsación abierto, la fila sigue marcada como en hover: se ve a qué pregunta afecta
        className={cn(
          "cursor-pointer",
          isMenuOpen && "bg-sidebar-accent text-sidebar-accent-foreground",
        )}
        asChild
      >
        <RouterLink
          to="/"
          search={{ questionId: question.id }}
          onClick={onNavigate}
          // Si no, en Android la pulsación larga empieza a arrastrar el enlace
          draggable={isMobile ? false : undefined}
        >
          {/* SidebarMenuButton recorta con "…" según el ancho y reserva a la derecha
              el hueco de la papelera más un pequeño margen */}
          <span>{question.question}</span>
        </RouterLink>
      </SidebarMenuButton>
      {isMobile ? (
        // Modal (el valor por defecto): mientras está abierto, un toque fuera solo lo cierra y no llega a lo
        // que hay debajo, así que no abre otra pregunta ni cierra la sidebar
        <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
          {/* El menú se abre con la pulsación larga, no con un clic: el disparador solo marca la
              posición, bajo la pregunta, y no recibe toques que le quitarían el suyo al enlace */}
          <DropdownMenuTrigger asChild>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            // El diálogo se abre cuando el menú ya ha terminado de cerrarse: si se abrieran a la vez, los
            // dos tocan el bloqueo de clics de la página y puede quedarse puesto al cerrar el diálogo.
            // Se anula además la vuelta del foco, porque el disparador es solo un ancla sin foco
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              if (isDeleteRequestedRef.current) {
                isDeleteRequestedRef.current = false
                setIsDeleteOpen(true)
              }
            }}
          >
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => {
                isDeleteRequestedRef.current = true
              }}
            >
              <Trash2 aria-hidden="true" />
              Eliminar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <SidebarMenuAction
          type="button"
          showOnHover
          // Fondo magenta en el hover, como las demás papeleras (variante ghost-destructive del botón).
          // El trazo mantiene el tono oscuro del hover de la sidebar
          className="hover:bg-destructive/10"
          aria-label="Eliminar pregunta"
          title="Eliminar pregunta"
          onClick={() => setIsDeleteOpen(true)}
        >
          <Trash2 aria-hidden="true" />
        </SidebarMenuAction>
      )}
      <DeleteQuestion
        id={question.id}
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
      />
    </SidebarMenuItem>
  )
}

export default RecentQuestions
