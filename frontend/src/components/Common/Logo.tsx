import { Link } from "@tanstack/react-router"

import { cn } from "@/lib/utils"
import pressOclockLogo from "/assets/images/press-oclock.png"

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
  const fullLogo = pressOclockLogo
  const iconLogo = pressOclockLogo

  const content =
    variant === "responsive" ? (
      <>
        <img
          src={fullLogo}
          alt="Press O'Clock"
          className={cn(
            "h-6 w-auto group-data-[collapsible=icon]:hidden",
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
