import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  type RowSelectionState,
  type Updater,
  useReactTable,
} from "@tanstack/react-table"
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { PAGE_SIZE } from "@/utils"

// Igual que las acciones de las preguntas del menú lateral: ocultas hasta pasar por la fila,
// visibles al navegar con teclado o con el menú abierto, y siempre visibles en móvil (sin hover).
// Se usa focus-visible y no focus-within: marcar la casilla con el ratón deja el foco en la fila
// y las acciones se quedarían fijas aunque el ratón ya no esté encima
export const rowActionClassName =
  "md:opacity-0 group-hover/row:opacity-100 group-has-[:focus-visible]/row:opacity-100 data-[state=open]:opacity-100"

interface PagesNavigation {
  pageIndex: number
  rowCount: number
  onPageChange: (pageIndex: number, options?: { replace: boolean }) => void
}

interface LoadMoreNavigation {
  hasMore: boolean
  isLoadingMore: boolean
  onLoadMore: () => void
}

// Por páginas, con la paginación en la cabecera, o con "Cargar más" al final (en móvil no cabe la paginación)
export type DataTableNavigation = PagesNavigation | LoadMoreNavigation

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  navigation: DataTableNavigation
  onRowClick?: (row: TData) => void
  // Con renderSelectionActions cada fila lleva una casilla y, al seleccionar, la cabecera muestra esas acciones
  renderSelectionActions?: (
    selectedRows: TData[],
    clearSelection: () => void,
  ) => ReactNode
  getRowId?: (row: TData) => string
  enableMultiRowSelection?: boolean
  // Las filas que no se pueden seleccionar no llevan casilla
  canSelectRow?: (row: TData) => boolean
}

// La selección pertenece a una página: al cambiar de página (por los botones o por la URL) se vacía.
// Con "Cargar más" todo es una misma página y la selección se mantiene al cargar más filas
interface PageSelection {
  pageIndex: number
  rows: RowSelectionState
}

interface TablePaginationProps {
  pageIndex: number
  rowCount: number
  canPrevious: boolean
  canNext: boolean
  onPageChange: (pageIndex: number) => void
}

// Como en Gmail: el rango visible y las flechas, siempre presentes aunque solo haya una página
function TablePagination({
  pageIndex,
  rowCount,
  canPrevious,
  canNext,
  onPageChange,
}: TablePaginationProps) {
  const firstRow = rowCount === 0 ? 0 : pageIndex * PAGE_SIZE + 1
  const lastRow = Math.min((pageIndex + 1) * PAGE_SIZE, rowCount)

  return (
    <div className="relative z-10 flex items-center gap-1 text-sm font-normal tracking-normal normal-case">
      <span className="mr-1 whitespace-nowrap text-muted-foreground">
        {firstRow}–{lastRow} de {rowCount}
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Página anterior"
        title="Página anterior"
        disabled={!canPrevious}
        onClick={() => onPageChange(pageIndex - 1)}
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Página siguiente"
        title="Página siguiente"
        disabled={!canNext}
        onClick={() => onPageChange(pageIndex + 1)}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
    </div>
  )
}

export function DataTable<TData, TValue>({
  columns,
  data,
  navigation,
  onRowClick,
  renderSelectionActions,
  getRowId,
  enableMultiRowSelection = true,
  canSelectRow,
}: DataTableProps<TData, TValue>) {
  const pages = "pageIndex" in navigation ? navigation : undefined
  const loadMore = "onLoadMore" in navigation ? navigation : undefined
  const pageIndex = pages?.pageIndex ?? 0
  const onPageChange = pages?.onPageChange
  const [selection, setSelection] = useState<PageSelection>({
    pageIndex,
    rows: {},
  })
  const rowSelection = selection.pageIndex === pageIndex ? selection.rows : {}
  const clearSelection = () => setSelection({ pageIndex, rows: {} })
  const handleRowSelectionChange = (updater: Updater<RowSelectionState>) => {
    setSelection({
      pageIndex,
      rows: typeof updater === "function" ? updater(rowSelection) : updater,
    })
  }

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    rowCount: pages?.rowCount ?? data.length,
    getRowId,
    enableRowSelection: canSelectRow
      ? (row) => canSelectRow(row.original)
      : true,
    enableMultiRowSelection,
    onRowSelectionChange: handleRowSelectionChange,
    state: {
      pagination: { pageIndex, pageSize: pages ? PAGE_SIZE : data.length },
      rowSelection,
    },
  })
  const lastPageIndex = Math.max(table.getPageCount() - 1, 0)
  const isSelectable = renderSelectionActions !== undefined
  const selectedRows = table
    .getSelectedRowModel()
    .rows.map((row) => row.original)
  const hasSelection = selectedRows.length > 0

  // Al borrar la última fila de la última página, o con una URL antigua, la página pedida ya no existe
  useEffect(() => {
    if (onPageChange && pageIndex > lastPageIndex) {
      onPageChange(lastPageIndex, { replace: true })
    }
  }, [pageIndex, lastPageIndex, onPageChange])

  return (
    <div className="flex flex-col gap-4">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow
              key={headerGroup.id}
              className="relative hover:bg-transparent"
            >
              {isSelectable && (
                <TableHead className="w-10">
                  {(enableMultiRowSelection || hasSelection) && (
                    <Checkbox
                      aria-label={
                        hasSelection
                          ? "Quitar la selección"
                          : "Seleccionar todas las filas"
                      }
                      checked={
                        table.getIsAllRowsSelected()
                          ? true
                          : hasSelection
                            ? "indeterminate"
                            : false
                      }
                      // Como en Gmail: con algo seleccionado la casilla general deselecciona todo
                      onCheckedChange={() =>
                        hasSelection
                          ? clearSelection()
                          : table.toggleAllRowsSelected(true)
                      }
                    />
                  )}
                  {hasSelection && (
                    // Se superpone a los nombres de columna sin quitarlos, para que las columnas no cambien de ancho
                    <div className="absolute inset-y-0 right-0 left-10 flex items-center gap-1 bg-muted/50 pl-4 text-sm font-normal tracking-normal text-foreground normal-case">
                      {/* Solo se ven los iconos; el recuento queda para lectores de pantalla */}
                      <span className="sr-only">
                        {selectedRows.length === 1
                          ? "1 seleccionado"
                          : `${selectedRows.length} seleccionados`}
                      </span>
                      {renderSelectionActions(selectedRows, clearSelection)}
                    </div>
                  )}
                </TableHead>
              )}
              {headerGroup.headers.map((header, index) => {
                // Con selección la barra de acciones tapa los nombres de columna, pero no la paginación
                const content = (
                  <span className={cn(hasSelection && "invisible")}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </span>
                )
                const isLastColumn = index === headerGroup.headers.length - 1
                return (
                  <TableHead key={header.id}>
                    {pages && isLastColumn ? (
                      // La última columna es la de acciones, sin título visible: la paginación va en su
                      // celda para que la columna se ensanche lo necesario en lugar de tapar otros títulos
                      <div className="flex items-center justify-end gap-2">
                        {content}
                        <TablePagination
                          pageIndex={pageIndex}
                          rowCount={pages.rowCount}
                          canPrevious={table.getCanPreviousPage()}
                          canNext={table.getCanNextPage()}
                          onPageChange={pages.onPageChange}
                        />
                      </div>
                    ) : (
                      content
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() ? "selected" : undefined}
                onClick={
                  onRowClick ? () => onRowClick(row.original) : undefined
                }
                className={cn("group/row", onRowClick && "cursor-pointer")}
              >
                {isSelectable && (
                  <TableCell
                    className="w-10"
                    // La casilla no debe disparar el clic de la fila, que abre el detalle
                    onClick={(event) => event.stopPropagation()}
                  >
                    {row.getCanSelect() && (
                      <Checkbox
                        aria-label="Seleccionar fila"
                        checked={row.getIsSelected()}
                        onCheckedChange={(checked) =>
                          row.toggleSelected(checked === true)
                        }
                      />
                    )}
                  </TableCell>
                )}
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columns.length + (isSelectable ? 1 : 0)}
                className="h-32 text-center text-muted-foreground"
              >
                No hay resultados.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {loadMore?.hasMore && (
        <Button
          variant="ghost"
          className="self-center text-muted-foreground"
          disabled={loadMore.isLoadingMore}
          onClick={loadMore.onLoadMore}
        >
          <ChevronDown aria-hidden="true" />
          {loadMore.isLoadingMore ? "Cargando..." : "Cargar más"}
        </Button>
      )}
    </div>
  )
}
