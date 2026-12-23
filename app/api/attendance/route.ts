import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { getSession } from "@/lib/auth"

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const date = searchParams.get("date")
    const from = searchParams.get("from") || date || new Date().toISOString().split("T")[0]
    const to = searchParams.get("to") || date || from
    const limitParam = Number(searchParams.get("limit"))
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 10000) : 2000

    // Keep one row per guard per date (the most complete clock-in) so repeated
    // clock-ins and legacy rows linked to other assignment dates never surface
    // twice. The site comes from the guard's assignment on the attendance date.
    const records = await sql`
      SELECT
        id,
        assignment_id,
        guard_id,
        site_id,
        site_province,
        guard_name,
        site_name,
        time_in,
        time_out,
        status,
        date
      FROM (
        SELECT DISTINCT ON (ast.guard_id, a.date::date)
          a.id,
          a.assignment_id,
          ast.guard_id,
          COALESCE(day_ast.site_id, ast.site_id) as site_id,
          COALESCE(day_site.province, s.province) as site_province,
          g.first_name || ' ' || g.last_name as guard_name,
          COALESCE(day_site.name, s.name) as site_name,
          a.time_in,
          a.time_out,
          a.status,
          a.date
        FROM attendance a
        JOIN assignments ast ON a.assignment_id = ast.id
        JOIN guards g ON ast.guard_id = g.id
        JOIN sites s ON ast.site_id = s.id
        LEFT JOIN assignments day_ast
          ON day_ast.guard_id = ast.guard_id
          AND day_ast.date::date = a.date::date
        LEFT JOIN sites day_site ON day_site.id = day_ast.site_id
        WHERE a.date::date >= ${from}::date
          AND a.date::date <= ${to}::date
        ORDER BY
          ast.guard_id,
          a.date::date,
          (a.time_out IS NOT NULL) DESC,
          a.time_in DESC NULLS LAST,
          a.id DESC
      ) latest_records
      ORDER BY date DESC, guard_name ASC
      LIMIT ${limit}
    `

    return NextResponse.json(records)
  } catch (error) {
    console.error("Error fetching attendance:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { assignment_id, action } = body
    const assignmentId = Number(assignment_id)

    // Accept both the explicit action payload and the legacy clock-in payload
    // used by the dashboard controls.
    if (!Number.isInteger(assignmentId) || assignmentId <= 0 || (action && action !== "clock_in")) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 })
    }

    const assignmentRows = await sql`
      SELECT id
      FROM assignments
      WHERE id = ${assignmentId}
      LIMIT 1
    `
    if (assignmentRows.length === 0) {
      return NextResponse.json({ error: "Assignment not found" }, { status: 404 })
    }

    // Record the attendance on the assignment's own date and skip the insert
    // when this guard already has a record for that date.
    const result = await sql`
      INSERT INTO attendance (guard_id, assignment_id, date, time_in, status)
      SELECT ast.guard_id, ast.id, ast.date, NOW(), 'present'
      FROM assignments ast
      WHERE ast.id = ${assignmentId}
        AND NOT EXISTS (
          SELECT 1
          FROM attendance a
          JOIN assignments a_ast ON a_ast.id = a.assignment_id
          WHERE a.date::date = ast.date::date
            AND a_ast.guard_id = ast.guard_id
        )
      RETURNING *
    `

    if (result.length === 0) {
      return NextResponse.json(
        { error: "This guard already has an attendance record for this date." },
        { status: 409 }
      )
    }

    return NextResponse.json({ attendance: result[0] }, { status: 201 })
  } catch (error) {
    console.error("Error creating attendance:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
