import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useForm } from "react-hook-form"

import { QuestionsService } from "@/client"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { LoadingButton } from "@/components/ui/loading-button"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"

interface DeleteQuestionProps {
  id: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

// Solo el diálogo de confirmación: se abre desde la papelera de la fila en escritorio o desde el menú
// de la pulsación larga en móvil (RecentQuestions)
export function DeleteQuestion({
  id,
  open,
  onOpenChange,
}: DeleteQuestionProps) {
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()
  const { handleSubmit } = useForm()

  const mutation = useMutation({
    mutationFn: () => QuestionsService.deleteQuestion({ id }),
    onSuccess: () => {
      showSuccessToast("La pregunta se eliminó correctamente")
      onOpenChange(false)
      window.dispatchEvent(new CustomEvent("question-deleted", { detail: id }))
      queryClient.removeQueries({ queryKey: ["question", id], exact: true })
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["questions"] })
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={handleSubmit(() => {
            mutation.mutate()
          })}
        >
          <DialogHeader>
            <DialogTitle>¿Eliminar pregunta?</DialogTitle>
            <DialogDescription>
              Esta pregunta se eliminará permanentemente. No podrás deshacer
              esta acción.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="mt-4">
            <DialogClose asChild>
              <Button variant="outline" disabled={mutation.isPending}>
                Cancelar
              </Button>
            </DialogClose>
            <LoadingButton
              variant="destructive"
              type="submit"
              loading={mutation.isPending}
            >
              Eliminar
            </LoadingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
