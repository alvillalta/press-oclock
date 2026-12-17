import { Skeleton } from "@/components/ui/skeleton"

// Esqueleto de CardList: avatar y dos líneas, como las tarjetas de correos y usuarios
const PendingCards = () => (
  <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
    {Array.from({ length: 5 }).map((_, index) => (
      <li key={index} className="flex items-center gap-3 px-3 py-3">
        <Skeleton className="size-10 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center justify-between gap-4">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-10" />
          </div>
          <Skeleton className="h-4 w-3/4" />
        </div>
      </li>
    ))}
  </ul>
)

export default PendingCards
