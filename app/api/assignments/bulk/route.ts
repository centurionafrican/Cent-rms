import { sql } from "@/lib/db"
import { getSession } from "@/lib/auth"
import { NextResponse } from "next/server"

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      site_id,
      shift_id,
      date_from,
      date_to,
      guard_ids,
      auto_assign,
      guards_needed,
      position,
    } = body

    const from = String(date_from || "")
    const to = String(date_to || date_from || "")
    const siteId = Number(site_id)
    const shiftId = Number(shift_id)

    if (!Number.isInteger(siteId) || !Number.isInteger(shiftId) || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      return NextResponse.json({ error: "A valid site, shift, and date range are required" }, { status: 400 })
    }

    // Generate all dates in the range
    const dates: string[] = []
    const start = new Date(`${from}T00:00:00Z`)
    const end = new Date(`${to}T00:00:00Z`)
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dates.push(d.toISOString().split("T")[0])
    }

    let selectedGuardIds: number[] = guard_ids || []

    // Auto-assign: pick available guards who are "active" status and not already assigned on those dates
    if (auto_assign) {
      const needed = guards_needed || 1

      // Get active guards not on leave and not already assigned to this site+shift on any of those dates
      const availableGuards = await sql`
        SELECT g.id FROM guards g
        WHERE g.status = 'active'
          AND g.id NOT IN (
            SELECT lr.guard_id FROM leave_requests lr
            WHERE lr.status = 'approved'
              AND lr.start_date <= ${to}
              AND lr.end_date >= ${from}
          )
        ORDER BY (
          SELECT COUNT(*) FROM assignments a
          WHERE a.guard_id = g.id AND a.date >= ${from} AND a.date <= ${to}
        ) ASC, RANDOM()
        LIMIT ${needed}
      `

      selectedGuardIds = (availableGuards as unknown as Array<{ id: number }>).map((g) => g.id)

      if (selectedGuardIds.length === 0) {
        return NextResponse.json({ error: "No available guards found for the selected date range" }, { status: 400 })
      }
    }

    if (selectedGuardIds.length === 0) {
      return NextResponse.json({ error: "No guards selected" }, { status: 400 })
    }

    // Create assignments for each guard on each date
    let created = 0
    let skipped = 0

    for (const date of dates) {
      for (const guardId of new Set(selectedGuardIds)) {
        const existing = await sql`
          SELECT id
          FROM assignments
          WHERE guard_id = ${guardId} AND date::date = ${date}::date
          LIMIT 1
        `

        if (existing.length > 0) {
          skipped++
          continue
        }

        const inserted = await sql`
          INSERT INTO assignments (guard_id, site_id, shift_id, date, status, position)
          VALUES (${guardId}, ${siteId}, ${shiftId}, ${date}, 'scheduled', ${position || null})
          ON CONFLICT (guard_id, date) DO NOTHING
          RETURNING id
        `

        if (inserted.length === 0) {
          skipped++
        } else {
          created++
        }
      }
    }

    return NextResponse.json({
      success: true,
      created,
      skipped,
      guards: selectedGuardIds.length,
      days: dates.length,
      message: `Created ${created} assignments. Skipped ${skipped} because those guards already have an assignment on that date.`,
    })
  } catch (error) {
    console.error("Error bulk assigning:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
