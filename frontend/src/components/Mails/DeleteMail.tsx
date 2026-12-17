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
import { handleError } from "@/utils"

interface DeleteMailProps {
  id?: string
  triggerClassName?: string
  // Desde el detalle hay que salir del correo borrado; en la lista basta con refrescarla
  onDeleted?: () => void
}

const DeleteMail = ({ id, triggerClassName, onDeleted }: DeleteMailProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()
  const { handleSubmit } = useForm()

  const deleteMail = async (mailId: string) => {
    await MailsService.deleteMail({ id: mailId })
  }

  const mutation = useMutation({
    mutationFn: deleteMail,
    onSuccess: () => {
      showSuccessToast("El correo se eliminó correctamente")
      setIsOpen(false)
      onDeleted?.()
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["mails"] })
    },
  })

  const onSubmit = async () => {
    if (!id) return
    mutation.mutate(id)
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost-destructive"
          size="icon"
          className={triggerClassName}
          aria-label="Eliminar correo"
          title="Eliminar correo"
          disabled={!id}
          // La fila del correo abre el detalle al hacer clic: se corta aquí para no navegar
          onClick={(event) => event.stopPropagation()}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </DialogTrigger>
      {/* Los eventos de React atraviesan el portal del diálogo y llegarían también a la fila */}
      <DialogContent
        className="sm:max-w-md"
        onClick={(event) => event.stopPropagation()}
      >
        <form onSubmit={handleSubmit(onSubmit)}>
          <DialogHeader>
            <DialogTitle>¿Eliminar correo?</DialogTitle>
            <DialogDescription>
              Este correo se eliminará permanentemente. No podrás deshacer esta
              acción.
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

export default DeleteMail
