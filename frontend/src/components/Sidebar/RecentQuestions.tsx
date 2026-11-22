import { useQuery } from "@tanstack/react-query"
import { Link as RouterLink } from "@tanstack/react-router"

import { QuestionsService } from "@/client"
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

const MAX_VISIBLE_QUESTION_CHARS = 30

function truncateQuestion(text: string) {
  if (text.length <= MAX_VISIBLE_QUESTION_CHARS) {
    return text
  }

  return `${text.slice(0, MAX_VISIBLE_QUESTION_CHARS)}...`
}

function getQuestionsQueryOptions() {
  return {
    queryFn: () => QuestionsService.readQuestions({ skip: 0, limit: 50 }),
    queryKey: ["questions"],
    refetchOnWindowFocus: true,
  }
}

export function RecentQuestions() {
  const { isMobile, setOpenMobile } = useSidebar()
  const { data: questions = [] } = useQuery(getQuestionsQueryOptions())

  const handleQuestionClick = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  if (questions.length === 0) {
    return null
  }

  // El backend ya las devuelve de la más reciente a la más antigua
  return (
    <SidebarGroup>
      <SidebarGroupLabel>Recientes</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {questions.map((question) => (
            <SidebarMenuItem key={question.id}>
              <SidebarMenuButton
                tooltip={question.question}
                className="cursor-pointer"
                asChild
              >
                <RouterLink
                  to="/"
                  search={{ questionId: question.id }}
                  onClick={handleQuestionClick}
                >
                  <span>{truncateQuestion(question.question)}</span>
                </RouterLink>
              </SidebarMenuButton>
              <DeleteQuestion id={question.id} />
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

export default RecentQuestions
