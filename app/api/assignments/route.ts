
import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { sendEmail, assignmentNotificationEmail } from "@/lib/email"
import { notifyGuardAssignment } from "@/lib/notifications"

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const from = searchParams.get("from")
    const to = searchParams.get("to")

    const assignments = from && to
      ? await sql`
          SELECT
            a.*,
            g.first_name || ' ' || g.last_name AS guard_name,
            g.phone AS guard_phone,
            s.name AS site_name,
            s.province AS site_province,
            sh.name AS shift_name,
            sh.start_time AS shift_start,
            sh.end_time AS shift_end,
            sh.color AS shift_color,
            sh.shift_type,
            r.first_name || ' ' || r.last_name AS reliever_name
          FROM assignments a
          JOIN guards g ON g.id = a.guard_id
          JOIN sites s ON s.id = a.site_id
          JOIN shifts sh ON sh.id = a.shift_id
          LEFT JOIN guards r ON r.id = a.reliever_id
          WHERE a.date::date >= ${from}::date
            AND a.date::date <= ${to}::date
          ORDER BY a.date ASC, sh.start_time ASC
        `
      : await sql`
          SELECT
            a.*,
            g.first_name || ' ' || g.last_name AS guard_name,
            g.phone AS guard_phone,
            s.name AS site_name,
            s.province AS site_province,
            sh.name AS shift_name,
            sh.start_time AS shift_start,
            sh.end_time AS shift_end,
            sh.color AS shift_color,
            sh.shift_type,
            r.first_name || ' ' || r.last_name AS reliever_name
          FROM assignments a
          JOIN guards g ON g.id = a.guard_id
          JOIN sites s ON s.id = a.site_id
          JOIN shifts sh ON sh.id = a.shift_id
          LEFT JOIN guards r ON r.id = a.reliever_id
          ORDER BY a.date DESC, sh.start_time ASC
        `

    return NextResponse.json({ assignments })
  } catch (error) {
    console.error("Error fetching assignments:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { guard_id, site_id, shift_id, date, notes, position } = body

    if (!guard_id || !site_id || !shift_id || !date) {
      return NextResponse.json(
        {
          error:
            "Missing required fields: guard_id, site_id, shift_id, and date are required.",
        },
        { status: 400 }
      )
    }

    const existingAssignment = await sql`
      SELECT id
      FROM assignments
      WHERE guard_id = ${guard_id} AND date::date = ${date}::date
      LIMIT 1
    `

    if (existingAssignment.length > 0) {
      return NextResponse.json(
        { error: "This guard already has an assignment on this date." },
        { status: 409 }
      )
    }

    const result = await sql`
      INSERT INTO assignments (
        guard_id,
        site_id,
        shift_id,
        date,
        notes,
        position,
        status
      )
      VALUES (
        ${guard_id},
        ${site_id},
        ${shift_id},
        ${date},
        ${notes || null},
        ${position || null},
        'scheduled'
      )
      ON CONFLICT (guard_id, date) DO NOTHING
      RETURNING *
    `

    if (result.length === 0) {
      return NextResponse.json(
        { error: "This guard already has an assignment on this date." },
        { status: 409 }
      )
    }

    const reqUrl = new URL(request.url)
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      `${reqUrl.protocol}//${reqUrl.host}`

    try {
      const guardInfo = await sql`
        SELECT
          g.first_name,
          g.last_name,
          g.email,
          g.phone,
          s.name AS site_name,
          s.province AS site_province,
          sh.name AS shift_name,
          sh.start_time,
          sh.end_time
        FROM guards g
        JOIN sites s ON s.id = ${site_id}
        JOIN shifts sh ON sh.id = ${shift_id}
        WHERE g.id = ${guard_id}
      `

      if (guardInfo.length > 0) {
        const guard = guardInfo[0]

        if (guard.phone) {
          await notifyGuardAssignment(
            guard_id,
            guard.site_name,
            guard.shift_name,
            date
          )
        }

        if (guard.email) {
          await sendEmail({
            to: guard.email,
            subject: `New Assignment — ${guard.site_name} on ${new Date(
              `${date}T12:00:00`
            ).toLocaleDateString()}`,
            html: assignmentNotificationEmail({
              guardName: `${guard.first_name} ${guard.last_name}`,
              siteName: guard.site_name,
              shiftName: guard.shift_name,
              shiftStart: guard.start_time,
              shiftEnd: guard.end_time,
              date,
              portalUrl: `${baseUrl}/guard-portal`,
            }),
          })
        }
      }
    } catch (notifyError) {
      console.error(
        "[assignments] Notification failed:",
        notifyError
      )
    }

    return NextResponse.json(
      { assignment: result[0] },
      { status: 201 }
    )
  } catch (error) {
    console.error("Error creating assignment:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
