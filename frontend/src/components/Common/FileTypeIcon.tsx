import {
  FileCode,
  FileIcon,
  FileText,
  ImageIcon,
  type LucideIcon,
} from "lucide-react"
import type { IconType } from "react-icons"
import {
  FaRegFileExcel,
  FaRegFilePdf,
  FaRegFilePowerpoint,
  FaRegFileWord,
} from "react-icons/fa"

import { cn } from "@/lib/utils"

interface FileTypeInfo {
  icon: IconType | LucideIcon
  label: string
}

// Se elige por mime_type y no por extensión porque el backend ya lo normaliza al guardar el adjunto.
// Cubre los tipos de SUPPORTED_ATTACHMENT_TYPES en backend/app/extraction/mime_types.py.
// Font Awesome (el mismo set del Footer) donde hacen falta siglas (PDF, W, X, P), que lucide no tiene
const FILE_TYPES: Record<string, FileTypeInfo> = {
  "application/pdf": { icon: FaRegFilePdf, label: "PDF" },
  "text/plain": { icon: FileText, label: "Texto" },
  "text/markdown": { icon: FileCode, label: "Markdown" },
  "text/x-markdown": { icon: FileCode, label: "Markdown" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    icon: FaRegFileWord,
    label: "Documento de Word",
  },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": {
    icon: FaRegFilePowerpoint,
    label: "Presentación",
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    icon: FaRegFileExcel,
    label: "Hoja de cálculo",
  },
}

const IMAGE_FILE_TYPE: FileTypeInfo = { icon: ImageIcon, label: "Imagen" }
// Para los tipos sin icono propio, incluidos los que el backend acepte en el futuro
const GENERIC_FILE_TYPE: FileTypeInfo = { icon: FileIcon, label: "Archivo" }

export function getFileType(mimeType: string): FileTypeInfo {
  const fileType = FILE_TYPES[mimeType]
  if (fileType) {
    return fileType
  }
  if (mimeType.startsWith("image/")) {
    return IMAGE_FILE_TYPE
  }
  return GENERIC_FILE_TYPE
}

interface FileTypeIconProps {
  mimeType: string
  className?: string
}

export function FileTypeIcon({ mimeType, className }: FileTypeIconProps) {
  const { icon: Icon, label } = getFileType(mimeType)
  return (
    // title muestra el tipo al pasar el ratón; aria-label lo anuncia a los lectores de pantalla
    <span title={label} className="flex shrink-0">
      <Icon
        aria-label={label}
        className={cn("size-4 text-muted-foreground", className)}
      />
    </span>
  )
}
