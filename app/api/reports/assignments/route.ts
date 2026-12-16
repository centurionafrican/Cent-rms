
import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { getReportAccessResponse } from "@/lib/auth"

export async function GET(request: Request) {
  const accessResponse = await getReportAccessResponse()
  if (accessResponse) return accessResponse

  try {
    const { searchParams } = new URL(request.url)
    const from = searchParams.get("from")
    const to = searchParams.get("to")

    // Both dates must be provided together
    if ((from && !to) || (!from && to)) {
      return NextResponse.json(
        { error: "Both from and to dates are required." },
        { status: 400 }
      )
    }

    // Validate YYYY-MM-DD dates
    const isValidDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false

      const date = new Date(`${value}T00:00:00.000Z`)
      return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    }

    if (from && to) {
      if (!isValidDate(from) || !isValidDate(to)) {
        return NextResponse.json(
          { error: "Invalid date format. Use YYYY-MM-DD." },
          { status: 400 }
        )
      }

      if (from > to) {
        return NextResponse.json(
          { error: "The end date cannot be before the start date." },
          { status: 400 }
        )
      }
    }

    let assignments

    if (from && to) {
      assignments = await sql`
        SELECT
          a.id,
          a.guard_id,
          a.site_id,
          a.shift_id,
          a.reliever_id,
          a.date,
          a.status,
          a.notes,
          g.first_name || ' ' || g.last_name AS guard_name,
          s.name AS site_name,
          s.province AS site_province,
          sh.name AS shift_name,
          sh.start_time,
          sh.end_time,
          r.first_name || ' ' || r.last_name AS reliever_name
        FROM assignments a
        JOIN guards g ON g.id = a.guard_id
        JOIN sites s ON s.id = a.site_id
        JOIN shifts sh ON sh.id = a.shift_id
        LEFT JOIN guards r ON r.id = a.reliever_id
        WHERE a.date >= ${from} AND a.date <= ${to}
        ORDER BY a.date ASC, sh.start_time ASC, a.id ASC
      `
    } else {
      assignments = await sql`
        SELECT
          a.id,
          a.guard_id,
          a.site_id,
          a.shift_id,
          a.reliever_id,
          a.date,
          a.status,
          a.notes,
          g.first_name || ' ' || g.last_name AS guard_name,
          s.name AS site_name,
          s.province AS site_province,
          sh.name AS shift_name,
          sh.start_time,
          sh.end_time,
          r.first_name || ' ' || r.last_name AS reliever_name
        FROM assignments a
        JOIN guards g ON g.id = a.guard_id
        JOIN sites s ON s.id = a.site_id
        JOIN shifts sh ON sh.id = a.shift_id
        LEFT JOIN guards r ON r.id = a.reliever_id
        ORDER BY a.date DESC, sh.start_time ASC, a.id DESC
      `
    }

    return NextResponse.json({ assignments })
  } catch (error) {
    console.error("Error fetching assignments:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
