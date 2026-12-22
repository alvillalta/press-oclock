import { toast } from "sonner"

const useCustomToast = () => {
  const showSuccessToast = (description: string) => {
    toast.success("¡Hecho!", {
      description,
    })
  }

  const showErrorToast = (description: string) => {
    toast.error("Algo ha salido mal", {
      description,
    })
  }

  return { showSuccessToast, showErrorToast }
}

export default useCustomToast
