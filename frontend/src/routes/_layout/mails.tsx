import { createFileRoute, Outlet } from "@tanstack/react-router"

export const Route = createFileRoute("/_layout/mails")({
  component: Mails,
  head: () => ({
    meta: [
      {
        title: "Correos - Press O'Clock",
      },
    ],
  }),
})

function Mails() {
  return <Outlet />
}
