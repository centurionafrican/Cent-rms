import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { isRosterManager, sql } from "@/lib/db"
import { notifyApprovalRequest } from "@/lib/notifications"

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const LEAVE_TYPES = new Set(["annual", "sick", "emergency", "maternity"])

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export async function GET(request: Request) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const canViewLeaves = ["admin", "ceo", "coceo", "operations_manager", "hr", "roster_manager", "coordinator"].includes(session.role) || isRosterManager(session)
    if (!canViewLeaves) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

    const { searchParams } = new URL(request.url)
    const from = searchParams.get("from")
    const to = searchParams.get("to")
    if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
      return NextResponse.json({ error: "Invalid date range" }, { status: 400 })
    }

    const leaves = from && to
      ? await sql`
          SELECT lr.*, g.first_name || ' ' || g.last_name AS guard_name, g.guard_code,
            g.phone AS guard_phone, u.first_name || ' ' || u.last_name AS reviewed_by_name,
            rm.first_name || ' ' || rm.last_name AS roster_manager_name,
            om.first_name || ' ' || om.last_name AS ops_manager_name,
            hr.first_name || ' ' || hr.last_name AS hr_name,
            cc.first_name || ' ' || cc.last_name AS coceo_name, loc.province AS guard_province
          FROM leave_requests lr
          JOIN guards g ON g.id = lr.guard_id
          LEFT JOIN LATERAL (
            SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id
            WHERE a.guard_id = g.id ORDER BY ABS(a.date - lr.start_date) LIMIT 1
          ) loc ON true
          LEFT JOIN users u ON u.id = lr.reviewed_by
          LEFT JOIN users rm ON rm.id = lr.roster_manager_id
          LEFT JOIN users om ON om.id = lr.ops_manager_approved_by
          LEFT JOIN users hr ON hr.id = lr.hr_approved_by
          LEFT JOIN users cc ON cc.id = lr.coceo_approved_by
          WHERE lr.start_date >= ${from}::date AND lr.end_date <= ${to}::date
          ORDER BY lr.created_at DESC
        `
      : await sql`
          SELECT lr.*, g.first_name || ' ' || g.last_name AS guard_name, g.guard_code,
            g.phone AS guard_phone, u.first_name || ' ' || u.last_name AS reviewed_by_name,
            rm.first_name || ' ' || rm.last_name AS roster_manager_name,
            om.first_name || ' ' || om.last_name AS ops_manager_name,
            hr.first_name || ' ' || hr.last_name AS hr_name,
            cc.first_name || ' ' || cc.last_name AS coceo_name, loc.province AS guard_province
          FROM leave_requests lr
          JOIN guards g ON g.id = lr.guard_id
          LEFT JOIN LATERAL (
            SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id
            WHERE a.guard_id = g.id ORDER BY ABS(a.date - lr.start_date) LIMIT 1
          ) loc ON true
          LEFT JOIN users u ON u.id = lr.reviewed_by
          LEFT JOIN users rm ON rm.id = lr.roster_manager_id
          LEFT JOIN users om ON om.id = lr.ops_manager_approved_by
          LEFT JOIN users hr ON hr.id = lr.hr_approved_by
          LEFT JOIN users cc ON cc.id = lr.coceo_approved_by
          ORDER BY lr.created_at DESC
        `
    return NextResponse.json({ leaves })
  } catch (error) {
    console.error("Error fetching leaves:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSession()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (!(user.role === "admin" || user.role === "coordinator" || isRosterManager(user))) {
      return NextResponse.json({ error: "You cannot create leave requests" }, { status: 403 })
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
    }
    const { guard_id, leave_type, start_date, end_date } = body
    const reason = typeof body.reason === "string" ? body.reason.trim() : ""
    const guardId = Number(guard_id)
    if (!Number.isSafeInteger(guardId) || guardId <= 0 || !LEAVE_TYPES.has(leave_type)) {
      return NextResponse.json({ error: "Choose a valid guard and leave type" }, { status: 400 })
    }
    if (!isValidDate(start_date) || !isValidDate(end_date) || end_date < start_date) {
      return NextResponse.json({ error: "Enter a valid date range" }, { status: 400 })
    }
    if (reason.length > 2000) return NextResponse.json({ error: "Reason must be 2,000 characters or fewer" }, { status: 400 })

    const [guard] = await sql`SELECT id, first_name, last_name FROM guards WHERE id = ${guardId}`
    if (!guard) return NextResponse.json({ error: "Guard not found" }, { status: 404 })
    const [created] = await sql`
      INSERT INTO leave_requests (guard_id, leave_type, start_date, end_date, reason, status)
      VALUES (${guardId}, ${leave_type}, ${start_date}::date, ${end_date}::date, ${reason || null}, 'pending')
      RETURNING *
    `

    try {
      await notifyApprovalRequest(
        "leave",
        created.id,
        "roster_manager",
        `${guard.first_name} ${guard.last_name}`,
        `${leave_type} leave from ${new Date(`${start_date}T00:00:00Z`).toLocaleDateString()} to ${new Date(`${end_date}T00:00:00Z`).toLocaleDateString()}`
      )
    } catch (notifyError) {
      console.error("[leaves] Notification failed:", notifyError)
    }
    return NextResponse.json({ leave: created }, { status: 201 })
  } catch (error) {
    console.error("Error creating leave request:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
