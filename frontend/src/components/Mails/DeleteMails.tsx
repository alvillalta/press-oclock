import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Trash2 } from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"

import { MailsService } from "@/client"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { LoadingButton } from "@/components/ui/loading-button"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError, PAGE_SIZE } from "@/utils"

interface DeleteMailsProps {
  ids: string[]
  onSuccess: () => void
}

const DeleteMails = ({ ids, onSuccess }: DeleteMailsProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()
  const { handleSubmit } = useForm()

  // El endpoint admite como mucho una página de ids por petición; con "Cargar más" (móvil)
  // la selección puede ser mayor y se envía en lotes
  const deleteInBatches = async (mailIds: string[]) => {
    for (let start = 0; start < mailIds.length; start += PAGE_SIZE) {
      await MailsService.deleteMails({
        requestBody: { ids: mailIds.slice(start, start + PAGE_SIZE) },
      })
    }
  }

  const mutation = useMutation({
    mutationFn: deleteInBatches,
    onSuccess: (_, mailIds) => {
      showSuccessToast(
        mailIds.length === 1
          ? "El correo se eliminó correctamente"
          : `${mailIds.length} correos eliminados correctamente`,
      )
      setIsOpen(false)
      onSuccess()
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["mails"] })
    },
  })

  const onSubmit = () => {
    mutation.mutate(ids)
  }

  const isSingle = ids.length === 1

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost-destructive"
          size="icon"
          aria-label="Eliminar seleccionados"
          title="Eliminar seleccionados"
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit(onSubmit)}>
          <DialogHeader>
            <DialogTitle>
              {isSingle
                ? "¿Eliminar correo?"
                : `¿Eliminar ${ids.length} correos?`}
            </DialogTitle>
            <DialogDescription>
              {isSingle
                ? "Este correo se eliminará permanentemente."
                : "Estos correos se eliminarán permanentemente."}{" "}
              No podrás deshacer esta acción.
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

export default DeleteMails
