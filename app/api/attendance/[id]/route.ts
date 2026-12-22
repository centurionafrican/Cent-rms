import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { isRosterManager, sql } from "@/lib/db"

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSession()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (user.role !== "admin" && !isRosterManager(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  if (!/^\d+$/.test(id) || Number(id) <= 0) {
    return NextResponse.json({ error: "Invalid attendance ID" }, { status: 400 })
  }

  try {
    const deleted = await sql`
      DELETE FROM attendance
      WHERE id = ${Number(id)}
      RETURNING id
    `
    if (deleted.length === 0) {
      return NextResponse.json({ error: "Attendance not found" }, { status: 404 })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting attendance:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    const { action, time_out } = body

    // Handle direct time_out update or action-based clock out
    if (time_out || action === "clock_out") {
      const result = await sql`
        UPDATE attendance SET
          time_out = ${time_out || new Date().toISOString()},
          status = 'present'
        WHERE id = ${id}
        RETURNING *
      `

      if (result.length === 0) {
        return NextResponse.json({ error: "Attendance not found" }, { status: 404 })
      }

      return NextResponse.json({ attendance: result[0] })
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 })
  } catch (error) {
    console.error("Error updating attendance:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
