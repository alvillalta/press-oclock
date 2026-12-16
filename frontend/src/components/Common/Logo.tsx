import { Link } from "@tanstack/react-router"

import { cn } from "@/lib/utils"
import pressOclockImagotipo from "/assets/images/pressoclock-imagotipo.svg"
import pressOclockIsotipo from "/assets/images/pressoclock-isotipo.svg"
import pressOclockLogotipo from "/assets/images/pressoclock-logotipo.svg"

interface LogoProps {
  variant?: "full" | "icon" | "responsive"
  className?: string
  asLink?: boolean
}

export function Logo({
  variant = "full",
  className,
  asLink = true,
}: LogoProps) {
  const fullLogo = pressOclockImagotipo
  const iconLogo = pressOclockIsotipo

  const content =
    variant === "responsive" ? (
      <>
        {/* En la sidebar solo cabe a 24px de alto: el texto del imagotipo quedaría ilegible */}
        <img
          src={pressOclockLogotipo}
          alt="Press O'Clock"
          className={cn(
            "h-3 w-auto group-data-[collapsible=icon]:hidden",
            className,
          )}
        />
        <img
          src={iconLogo}
          alt="Press O'Clock"
          className={cn(
            "size-5 hidden group-data-[collapsible=icon]:block",
            className,
          )}
        />
      </>
    ) : (
      <img
        src={variant === "full" ? fullLogo : iconLogo}
        alt="Press O'Clock"
        className={cn(variant === "full" ? "h-6 w-auto" : "size-5", className)}
      />
    )

  if (!asLink) {
    return content
  }

  return <Link to="/">{content}</Link>
}
