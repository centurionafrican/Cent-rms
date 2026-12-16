  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { guard_id, site_id, shift_id, date, notes, position } = body

    if (!guard_id || !site_id || !shift_id || !date) {
      return NextResponse.json(
        { error: "Missing required fields: guard_id, site_id, shift_id, and date are required." },
        { status: 400 }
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
      RETURNING *
    `

    const reqUrl = new URL(request.url)
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || `${reqUrl.protocol}//${reqUrl.host}`

    // Notifications must not cause a successfully created assignment to fail.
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
            subject: `New Assignment — ${guard.site_name} on ${new Date(`${date}T12:00:00`).toLocaleDateString()}`,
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
      console.error("[assignments] Notification failed:", notifyError)
    }

    return NextResponse.json({ assignment: result[0] }, { status: 201 })
  } catch (error) {
    console.error("Error creating assignment:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
