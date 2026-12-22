import { Check, ChevronDown, X } from "lucide-react"
import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { useLongPress } from "@/hooks/useLongPress"
import { cn } from "@/lib/utils"
import { InitialsAvatar } from "./InitialsAvatar"

export interface LoadMoreNavigation {
  hasMore: boolean
  isLoadingMore: boolean
  onLoadMore: () => void
}

interface CardListProps<TData> {
  data: TData[]
  navigation: LoadMoreNavigation
  getRowId: (row: TData) => string
  getInitials: (row: TData) => string
  renderCard: (row: TData) => ReactNode
  onCardClick?: (row: TData) => void
  renderSelectionActions: (
    selectedRows: TData[],
    clearSelection: () => void,
  ) => ReactNode
  enableMultiRowSelection?: boolean
  // Las tarjetas que no se pueden seleccionar no responden a la pulsación larga
  canSelectRow?: (row: TData) => boolean
  // Filas que se muestran apagadas, como los usuarios inactivos
  isRowMuted?: (row: TData) => boolean
}

// La versión móvil de DataTable. Se selecciona como en Gmail: pulsación larga sobre la tarjeta o un toque
// en el avatar, que pasa a mostrar el check. Con algo seleccionado, un toque suma o quita tarjetas y las
// acciones ocupan el sitio de la cabecera de la página
export function CardList<TData>({
  data,
  navigation,
  getRowId,
  getInitials,
  renderCard,
  onCardClick,
  renderSelectionActions,
  enableMultiRowSelection = true,
  canSelectRow = () => true,
  isRowMuted = () => false,
}: CardListProps<TData>) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  // Al cargar más tarjetas la selección se mantiene; las borradas salen de data y con ello de la selección
  const selectedRows = data.filter((row) => selectedIds.includes(getRowId(row)))
  const isSelecting = selectedRows.length > 0
  const clearSelection = () => setSelectedIds([])

  const toggleSelection = (row: TData) => {
    const id = getRowId(row)
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((selectedId) => selectedId !== id))
      return
    }
    setSelectedIds(enableMultiRowSelection ? [...selectedIds, id] : [id])
  }

  // Durante la selección el toque selecciona; fuera de ella abre la tarjeta o, si no se abre, la selecciona
  const getCardAction = (row: TData) => {
    const canSelect = canSelectRow(row)
    if (isSelecting || !onCardClick) {
      return canSelect ? () => toggleSelection(row) : undefined
    }
    return () => onCardClick(row)
  }

  return (
    <div className="flex flex-col gap-4">
      {isSelecting && (
        <div
          role="toolbar"
          aria-label="Acciones de la selección"
          className="fixed inset-x-0 top-0 z-20 flex h-16 items-center gap-2 border-b bg-background px-4"
        >
          <Button
            variant="ghost"
            size="icon"
            aria-label="Quitar la selección"
            title="Quitar la selección"
            onClick={clearSelection}
          >
            <X aria-hidden="true" />
          </Button>
          <span className="text-sm font-medium">
            {selectedRows.length}
            <span className="sr-only">
              {selectedRows.length === 1 ? " seleccionado" : " seleccionados"}
            </span>
          </span>
          <div className="ml-auto flex items-center gap-1">
            {renderSelectionActions(selectedRows, clearSelection)}
          </div>
        </div>
      )}

      {data.length ? (
        // Filas pegadas en un solo bloque, como la tabla de escritorio. overflow-hidden recorta el fondo
        // de las filas seleccionadas en las esquinas redondeadas
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {data.map((row) => {
            const isSelected = selectedRows.includes(row)
            const canSelect = canSelectRow(row)
            return (
              <CardItem
                key={getRowId(row)}
                initials={getInitials(row)}
                isSelected={isSelected}
                isMuted={isRowMuted(row)}
                canSelect={canSelect}
                onToggleSelection={() => toggleSelection(row)}
                onLongPress={() => {
                  if (canSelect && !isSelected) {
                    toggleSelection(row)
                  }
                }}
                onClick={getCardAction(row)}
              >
                {renderCard(row)}
              </CardItem>
            )
          })}
        </ul>
      ) : (
        <p className="py-12 text-center text-sm text-muted-foreground">
          No hay resultados.
        </p>
      )}

      {navigation.hasMore && (
        <Button
          variant="ghost"
          className="self-center text-muted-foreground"
          disabled={navigation.isLoadingMore}
          onClick={navigation.onLoadMore}
        >
          <ChevronDown aria-hidden="true" />
          {navigation.isLoadingMore ? "Cargando..." : "Cargar más"}
        </Button>
      )}
    </div>
  )
}

interface CardItemProps {
  initials: string
  isSelected: boolean
  isMuted: boolean
  canSelect: boolean
  onToggleSelection: () => void
  onLongPress: () => void
  // Sin acción la tarjeta no es un botón
  onClick?: () => void
  children: ReactNode
}

const cardContentClassName = "flex min-w-0 flex-1 flex-col gap-1 text-left"

function CardItem({
  initials,
  isSelected,
  isMuted,
  canSelect,
  onToggleSelection,
  onLongPress,
  onClick,
  children,
}: CardItemProps) {
  const longPressHandlers = useLongPress(onLongPress)

  const avatar = (
    <InitialsAvatar
      className={cn(
        "transition-colors",
        isSelected && "bg-primary text-primary-foreground",
      )}
    >
      {isSelected ? <Check className="size-5" aria-hidden="true" /> : initials}
    </InitialsAvatar>
  )

  return (
    <li
      {...longPressHandlers}
      // Sin selección de texto ni el menú de iOS, que la pulsación larga abriría
      // Apagada se atenúa el contenido, no el fondo, y no al seleccionarla: el check tiene que verse igual
      className={cn(
        "flex items-center gap-3 bg-background px-3 py-3 transition-colors select-none [-webkit-touch-callout:none]",
        isSelected && "bg-muted",
        isMuted && !isSelected && "[&>*]:opacity-50",
      )}
    >
      {/* El avatar es también la forma de seleccionar con teclado o lector de pantalla */}
      {canSelect ? (
        <button
          type="button"
          aria-pressed={isSelected}
          aria-label={isSelected ? "Quitar de la selección" : "Seleccionar"}
          onClick={onToggleSelection}
          className="shrink-0 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {avatar}
        </button>
      ) : (
        avatar
      )}
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={cn(
            cardContentClassName,
            "rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          )}
        >
          {children}
        </button>
      ) : (
        <div className={cardContentClassName}>{children}</div>
      )}
    </li>
  )
}
