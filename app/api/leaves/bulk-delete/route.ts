import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { isRosterManager, sql } from "@/lib/db"

export async function DELETE(request: Request) {
  try {
    const user = await getSession()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (user.role !== "admin" && !isRosterManager(user)) {
      return NextResponse.json({ error: "You cannot delete leave requests" }, { status: 403 })
    }

    const body = await request.json()
    const ids = body?.ids
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500) {
      return NextResponse.json({ error: "Select between 1 and 500 leave requests" }, { status: 400 })
    }
    const validIds = ids.map(Number)
    if (validIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      return NextResponse.json({ error: "Invalid leave request IDs" }, { status: 400 })
    }
    const uniqueIds = [...new Set(validIds)]
    const deleted = await sql`DELETE FROM leave_requests WHERE id = ANY(${uniqueIds}::int[]) RETURNING id`
    return NextResponse.json({ success: true, deleted: deleted.length })
  } catch (error) {
    console.error("Error bulk deleting leave requests:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
