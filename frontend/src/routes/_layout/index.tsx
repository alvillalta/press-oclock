import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Trash2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { z } from "zod"

import { MailsService, QuestionsService } from "@/client"
import { CitationRow } from "@/components/Questions/CitationRow"
import { DeleteQuestion } from "@/components/Sidebar/DeleteQuestion"
import { Button } from "@/components/ui/button"

const dashboardSearchSchema = z.object({
  questionId: z.string().optional().catch(undefined),
})

export const Route = createFileRoute("/_layout/")({
  component: Dashboard,
  validateSearch: dashboardSearchSchema,
  staticData: { headerAction: QuestionHeaderActions },
  head: () => ({
    meta: [
      {
        title: "Inicio - Press O'Clock",
      },
    ],
  }),
})

// Cabecera con una pregunta abierta: la papelera. En escritorio va a la izquierda, donde las demás páginas
// ponen su acción (como "Añadir usuario"); en móvil, a la derecha, frente al botón de la sidebar. Al
// borrarla, DeleteQuestion avisa con "question-deleted" y la vista vuelve al buscador. El margen negativo
// alinea el icono con el borde del contenido
function QuestionHeaderActions() {
  const { questionId } = Route.useSearch()
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)

  if (!questionId) {
    return null
  }

  return (
    <>
      <Button
        variant="ghost-destructive"
        size="icon"
        className="text-muted-foreground max-lg:-mr-2.5 max-lg:ml-auto lg:-ml-2.5"
        aria-label="Eliminar pregunta"
        title="Eliminar pregunta"
        onClick={() => setIsDeleteOpen(true)}
      >
        <Trash2 aria-hidden="true" />
      </Button>
      <DeleteQuestion
        id={questionId}
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
      />
    </>
  )
}

function Dashboard() {
  const { questionId } = Route.useSearch()
  const navigate = useNavigate()
  const [questionInput, setQuestionInput] = useState("")
  const [submittedQuestion, setSubmittedQuestion] = useState<string | null>(
    null,
  )
  const [dotCount, setDotCount] = useState(0)
  const queryClient = useQueryClient()

  const selectedQuestion = useQuery({
    queryKey: ["question", questionId],
    queryFn: () => QuestionsService.readQuestion({ id: questionId ?? "" }),
    enabled: Boolean(questionId),
  })

  const mutation = useMutation({
    mutationFn: (question: string) =>
      QuestionsService.createQuestion({ requestBody: { question } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["questions"] })
    },
  })

  const isProcessing = mutation.isPending || selectedQuestion.isLoading

  useEffect(() => {
    if (!isProcessing) {
      setDotCount(0)
      return
    }

    const intervalId = window.setInterval(() => {
      setDotCount((current) => (current + 1) % 4)
    }, 450)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [isProcessing])

  const displayedQuestion = selectedQuestion.data ?? mutation.data
  const displayedQuestionId = displayedQuestion?.id

  useEffect(() => {
    if (selectedQuestion.data?.question) {
      setSubmittedQuestion(selectedQuestion.data.question)
    }
  }, [selectedQuestion.data])

  const visibleCitations = (displayedQuestion?.citations ?? []).slice(0, 3)

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const trimmedQuestion = questionInput.trim()
    if (!trimmedQuestion) {
      return
    }

    setSubmittedQuestion(trimmedQuestion)
    // La pregunta respondida pasa a la URL, como las que se abren desde la sidebar: al volver atrás
    // desde una de sus citas se recupera. Callback de mutate y no de useMutation: así no salta si
    // ya se ha salido de la página mientras se respondía
    mutation.mutate(trimmedQuestion, {
      onSuccess: (question) => {
        queryClient.setQueryData(["question", question.id], question)
        void navigate({
          to: "/",
          search: { questionId: question.id },
          replace: true,
        })
      },
    })
  }

  const handleSourceClick = async (mailId: string) => {
    await queryClient.fetchQuery({
      queryKey: ["mail", mailId],
      queryFn: () => MailsService.readMail({ id: mailId }),
    })

    navigate({
      to: "/mails/$mailId",
      params: { mailId },
      state: { mailOpenedFrom: "question" },
    })
  }

  const resetToInitialLayout = useCallback(() => {
    setSubmittedQuestion(null)
    setQuestionInput("")
    setDotCount(0)
    mutation.reset()
  }, [mutation])

  useEffect(() => {
    const handleDashboardReset = () => {
      resetToInitialLayout()
    }

    window.addEventListener("dashboard-reset", handleDashboardReset)
    return () => {
      window.removeEventListener("dashboard-reset", handleDashboardReset)
    }
  }, [resetToInitialLayout])

  useEffect(() => {
    const handleQuestionDeleted = (event: Event) => {
      const deletedQuestionId = (event as CustomEvent<string>).detail
      if (
        deletedQuestionId !== displayedQuestionId &&
        deletedQuestionId !== questionId
      ) {
        return
      }

      resetToInitialLayout()
      void navigate({
        to: "/",
        search: { questionId: undefined },
        replace: true,
      })
    }

    window.addEventListener("question-deleted", handleQuestionDeleted)
    return () => {
      window.removeEventListener("question-deleted", handleQuestionDeleted)
    }
  }, [displayedQuestionId, navigate, questionId, resetToInitialLayout])

  const processingDots = ".".repeat(dotCount)
  const hasSubmittedQuestion = submittedQuestion !== null || Boolean(questionId)
  const displayedQuestionText =
    submittedQuestion ?? selectedQuestion.data?.question ?? ""

  return (
    <div className="mx-auto w-full max-w-3xl py-8">
      {!hasSubmittedQuestion ? (
        <div className="flex min-h-[70vh] flex-col items-center justify-center">
          <h1 className="mb-6 text-center text-3xl font-normal tracking-tight">
            Pregunta a tus correos
          </h1>
          <form onSubmit={handleSubmit} className="w-full max-w-2xl">
            <input
              type="text"
              value={questionInput}
              onChange={(event) => setQuestionInput(event.target.value)}
              placeholder="¿Qué quieres saber?"
              // El placeholder desaparece al escribir y no basta como etiqueta para lectores de pantalla
              aria-label="Pregunta sobre tus correos"
              className="h-12 w-full rounded-xl border border-input bg-background px-4 text-base shadow-sm lg:text-sm outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
            />
          </form>
        </div>
      ) : (
        <div className="flex min-h-[70vh] flex-col">
          <div className="mb-8 flex justify-end">
            <div className="max-w-[80%] rounded-2xl bg-muted px-4 py-3 text-base leading-relaxed text-foreground">
              {displayedQuestionText}
            </div>
          </div>

          {isProcessing ? (
            <div className="text-left text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Procesando</span>
              <span className="inline-block w-8">{processingDots}</span>
            </div>
          ) : mutation.isError || selectedQuestion.isError ? (
            <div className="text-left text-sm text-destructive-text">
              No se pudo procesar la pregunta. Intenta de nuevo.
            </div>
          ) : displayedQuestion ? (
            <div className="space-y-6 text-left">
              <div className="text-base leading-relaxed text-foreground">
                {displayedQuestion.answer}
              </div>

              {visibleCitations.length > 0 && (
                <div className="space-y-2">
                  {visibleCitations.map((citation, index) => (
                    <CitationRow
                      // Un mismo correo puede citarse con varios fragmentos
                      key={`${citation.source_id}-${index}`}
                      citation={citation}
                      onOpenMail={(mailId) => void handleSourceClick(mailId)}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
      <div className="sr-only" aria-live="polite">
        {mutation.isPending ? "Procesando pregunta" : ""}
      </div>
    </div>
  )
}
