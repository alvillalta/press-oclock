import { useInfiniteQuery } from "@tanstack/react-query"
import { Link as RouterLink, useRouterState } from "@tanstack/react-router"
import { ChevronDown } from "lucide-react"

import { type QuestionsPublic, QuestionsService } from "@/client"
import { DeleteQuestion } from "@/components/Sidebar/DeleteQuestion"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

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
    getNextPageParam: (lastPage: QuestionsPublic, pages: QuestionsPublic[]) => {
      const loadedCount = pages.reduce(
        (total, page) => total + page.data.length,
        0,
      )
      return lastPage.data.length > 0 && loadedCount < lastPage.count
        ? loadedCount
        : undefined
    },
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

  // Una pregunta creada entre dos cargas desplaza las demás y puede repetir alguna entre páginas
  const questions = Array.from(
    new Map(
      data?.pages
        .flatMap((page) => page.data)
        .map((question) => [question.id, question]),
    ).values(),
  )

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
            <SidebarMenuItem key={question.id}>
              <SidebarMenuButton
                tooltip={question.question}
                isActive={question.id === openQuestionId}
                className="cursor-pointer"
                asChild
              >
                <RouterLink
                  to="/"
                  search={{ questionId: question.id }}
                  onClick={handleQuestionClick}
                >
                  {/* SidebarMenuButton recorta con "…" según el ancho y reserva a la derecha
                      el hueco de la papelera más un pequeño margen */}
                  <span>{question.question}</span>
                </RouterLink>
              </SidebarMenuButton>
              <DeleteQuestion id={question.id} />
            </SidebarMenuItem>
          ))}
          {hasNextPage && (
            <SidebarMenuItem>
              <SidebarMenuButton
                className="cursor-pointer text-muted-foreground"
                tooltip="Cargar más"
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

export default RecentQuestions
