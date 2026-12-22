
"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

export function DashboardAuth({ children }: { children: React.ReactNode }) {
  const [isAuthenticated] = useState(() => {
    if (typeof window === "undefined") return false
    return !!sessionStorage.getItem("auth_token")
  })

  const router = useRouter()

useEffect(() => {
  const token = sessionStorage.getItem("auth_token")

  if (!token) {
    router.replace("/login")
  } else {
    setIsAuthenticated(true)
  }
}, [router])

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    )
  }

  return <>{children}</>
}
