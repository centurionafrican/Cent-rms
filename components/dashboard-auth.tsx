
"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

export function DashboardAuth({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const router = useRouter()

useEffect(() => {
  const token = sessionStorage.getItem("auth_token")

  if (!token) {
    router.replace("/login")
    return
  }

  const frameId = requestAnimationFrame(() => {
    setIsAuthenticated(true)
  })

  return () => cancelAnimationFrame(frameId)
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
