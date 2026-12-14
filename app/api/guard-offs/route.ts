import { NextResponse } from "next/server"
import { isRosterManager, sql } from "@/lib/db"
import { getSession } from "@/lib/auth"
import { notifyOffDayRequest } from "@/lib/notifications"

const PLANNING_ROLES = ["coordinator", "roster_manager", "admin"]

// GET — staff see every off day with its approval status; a guard sees only their approved offs
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const guardId = searchParams.get("guard_id")
    const from    = searchParams.get("from")
    const to      = searchParams.get("to")
    const user = await getSession()

    if (user && String(user.role) === "guard") {
      const guard = await sql`SELECT id FROM guards WHERE user_id = ${user.id} LIMIT 1`
      if (!guard.length) return NextResponse.json([])
      const rows = await sql`
        SELECT go.*, g.first_name || ' ' || g.last_name AS guard_name, loc.province AS guard_province
        FROM guard_offs go JOIN guards g ON g.id = go.guard_id
        LEFT JOIN LATERAL (SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id WHERE a.guard_id = g.id ORDER BY ABS(a.date - go.date) LIMIT 1) loc ON true
        WHERE go.guard_id = ${guard[0].id} AND go.status = 'approved'
        ORDER BY go.date DESC
      `
      return NextResponse.json(rows)
    }

    let rows
    if (guardId && from && to) {
      rows = await sql`
        SELECT go.*, g.first_name || ' ' || g.last_name AS guard_name, loc.province AS guard_province
        FROM guard_offs go JOIN guards g ON g.id = go.guard_id
        LEFT JOIN LATERAL (SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id WHERE a.guard_id = g.id ORDER BY ABS(a.date - go.date) LIMIT 1) loc ON true
        WHERE go.guard_id = ${guardId} AND go.date >= ${from}::date AND go.date <= ${to}::date
        ORDER BY go.date
      `
    } else if (guardId) {
      rows = await sql`
        SELECT go.*, g.first_name || ' ' || g.last_name AS guard_name, loc.province AS guard_province
        FROM guard_offs go JOIN guards g ON g.id = go.guard_id
        LEFT JOIN LATERAL (SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id WHERE a.guard_id = g.id ORDER BY ABS(a.date - go.date) LIMIT 1) loc ON true
        WHERE go.guard_id = ${guardId}
        ORDER BY go.date DESC
      `
    } else if (from && to) {
      rows = await sql`
        SELECT go.*, g.first_name || ' ' || g.last_name AS guard_name, loc.province AS guard_province
        FROM guard_offs go JOIN guards g ON g.id = go.guard_id
        LEFT JOIN LATERAL (SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id WHERE a.guard_id = g.id ORDER BY ABS(a.date - go.date) LIMIT 1) loc ON true
        WHERE go.date >= ${from}::date AND go.date <= ${to}::date
        ORDER BY go.date, g.first_name
      `
    } else {
      rows = await sql`
        SELECT go.*, g.first_name || ' ' || g.last_name AS guard_name, loc.province AS guard_province
        FROM guard_offs go JOIN guards g ON g.id = go.guard_id
        LEFT JOIN LATERAL (SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id WHERE a.guard_id = g.id ORDER BY ABS(a.date - go.date) LIMIT 1) loc ON true
        ORDER BY go.date DESC
        LIMIT 500
      `
    }

    return NextResponse.json(rows)
  } catch (error) {
    console.error("[guard-offs GET]", error)
    return NextResponse.json({ error: "Failed to fetch offs" }, { status: 500 })
  }
}

// POST — coordinators, roster managers and admins plan off day(s); each starts as pending verification
export async function POST(request: Request) {
  try {
    const user = await getSession()
    if (!user || !(PLANNING_ROLES.includes(user.role) || isRosterManager(user))) {
      return NextResponse.json({ error: "Only coordinators and Roster Managers can plan offs" }, { status: 403 })
    }

    const body = await request.json()
    const { guard_id, dates, date, start_date, end_date, reason, notes } = body

    let datesArray: string[] = []

    if (start_date && end_date) {
  const start = new Date(`${start_date}T00:00:00.000Z`)
  const finish = new Date(`${end_date}T00:00:00.000Z`)

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(finish.getTime()) ||
    start > finish
  ) {
    return NextResponse.json(
      { error: "Invalid date range. End date must not be before start date." },
      { status: 400 }
    )
  }

  const current = new Date(start)

  while (current <= finish) {
    datesArray.push(current.toISOString().split("T")[0])
    current.setUTCDate(current.getUTCDate() + 1)
  }
} else {
  datesArray = dates ?? (date ? [date] : [])
}

    if (!guard_id || datesArray.length === 0 || !reason?.trim()) {
      return NextResponse.json({ error: "guard_id, at least one date, and reason are required" }, { status: 400 })
    }

    const [guard] = await sql`SELECT id, first_name, last_name FROM guards WHERE id = ${guard_id}`
    if (!guard) return NextResponse.json({ error: "Guard not found" }, { status: 404 })

    const created = []
    for (const d of datesArray) {
      try {
        const [row] = await sql`
          INSERT INTO guard_offs (guard_id, date, start_date, end_date, reason, notes, created_by, status, submitted_by)
          VALUES (${guard_id}, ${d}::date, ${start_date || null}, ${end_date || null}, ${reason.trim()}, ${notes ?? null}, ${user.id}, 'pending_verification', ${user.id})
          ON CONFLICT (guard_id, date) DO UPDATE SET
            reason = EXCLUDED.reason,
            notes = EXCLUDED.notes,
            start_date = EXCLUDED.start_date,
            end_date = EXCLUDED.end_date,
            status = 'pending_verification',
            submitted_by = EXCLUDED.submitted_by,
            verified_by = NULL,
            verified_at = NULL,
            approved_by = NULL,
            approved_at = NULL,
            rejection_reason = NULL
          RETURNING *
        `
        created.push(row)
      } catch { /* skip duplicates */ }
    }

    if (created.length > 0) {
      try {
        const [requester] = await sql`SELECT first_name FROM users WHERE id = ${user.id}`
        await notifyOffDayRequest({
          stage: "verify",
          requestId: created[0].id,
          requesterName: requester?.first_name ?? "A coordinator",
          guardName: `${guard.first_name} ${guard.last_name}`,
          reason: reason.trim(),
          dates: datesArray,
        })
      } catch (error) {
        console.error("[guard-offs POST] roster manager notification failed", error)
      }
    }

    return NextResponse.json({ created: created.length, offs: created }, { status: 201 })
  } catch (error) {
    console.error("[guard-offs POST]", error)
    return NextResponse.json({ error: "Failed to create offs" }, { status: 500 })
  }
}

// DELETE — roster managers and admins remove any off day; anyone else only removes off days they planned
export async function DELETE(request: Request) {
  try {
    const user = await getSession()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })
    const [off] = await sql`SELECT submitted_by FROM guard_offs WHERE id = ${Number(id)}`
    if (!off) return NextResponse.json({ error: "Off day not found" }, { status: 404 })
    const canRemoveAny = isRosterManager(user) || user.role === "admin"
    const isOwnPlan = Number(off.submitted_by) === Number(user.id)
    if (!canRemoveAny && !isOwnPlan) {
      return NextResponse.json({ error: "You can only remove off days you planned" }, { status: 403 })
    }
    await sql`DELETE FROM guard_offs WHERE id = ${Number(id)}`
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[guard-offs DELETE]", error)
    return NextResponse.json({ error: "Failed to delete off" }, { status: 500 })
  }
}
