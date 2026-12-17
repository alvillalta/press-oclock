import { Link } from "@tanstack/react-router"
import pressOclockImagotipo from "@/assets/brand/pressoclock-imagotipo.svg"
import pressOclockIsotipo from "@/assets/brand/pressoclock-isotipo.svg"
import pressOclockLogotipo from "@/assets/brand/pressoclock-logotipo.svg"
import { cn } from "@/lib/utils"

const LOGO_VARIANTS = {
  full: { src: pressOclockImagotipo, className: "h-7 w-auto" },
  // Para la sidebar: a su altura, el texto del imagotipo quedaría ilegible
  text: { src: pressOclockLogotipo, className: "h-3.5 w-auto" },
  icon: { src: pressOclockIsotipo, className: "size-5.5" },
}

interface LogoProps {
  variant?: keyof typeof LOGO_VARIANTS
  className?: string
  asLink?: boolean
  onClick?: () => void
  // Junto a otro logo que ya lleva el nombre: sin alt, para no anunciarlo dos veces
  decorative?: boolean
}

export function Logo({
  variant = "full",
  className,
  asLink = true,
  onClick,
  decorative = false,
}: LogoProps) {
  const { src, className: variantClassName } = LOGO_VARIANTS[variant]
  const content = (
    <img
      src={src}
      alt={decorative ? "" : "Press O'Clock"}
      className={cn(variantClassName, className)}
    />
  )

  if (!asLink) {
    return content
  }

  return (
    <Link to="/" onClick={onClick}>
      {content}
    </Link>
  )
}
