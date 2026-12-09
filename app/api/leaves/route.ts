import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { getSession } from "@/lib/auth"
import { notifyApprovalRequest } from "@/lib/notifications"

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const from = searchParams.get("from")
    const to = searchParams.get("to")
    
    let leaves
    if (from && to) {
      leaves = await sql`
        SELECT 
          lr.*,
          g.first_name || ' ' || g.last_name as guard_name,
          g.guard_code as guard_code,
          g.phone as guard_phone,
          u.first_name || ' ' || u.last_name as reviewed_by_name,
          om.first_name || ' ' || om.last_name as ops_manager_name,
          hr.first_name || ' ' || hr.last_name as hr_name,
          cc.first_name || ' ' || cc.last_name as coceo_name,
          loc.province as guard_province
        FROM leave_requests lr
        JOIN guards g ON g.id = lr.guard_id
        LEFT JOIN LATERAL (SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id WHERE a.guard_id = g.id ORDER BY ABS(a.date - lr.start_date) LIMIT 1) loc ON true
        LEFT JOIN users u ON u.id = lr.reviewed_by
        LEFT JOIN users om ON om.id = lr.ops_manager_approved_by
        LEFT JOIN users hr ON hr.id = lr.hr_approved_by
        LEFT JOIN users cc ON cc.id = lr.coceo_approved_by
        WHERE lr.start_date >= ${from}::date AND lr.end_date <= ${to}::date
        ORDER BY lr.created_at DESC
      `
    } else {
      leaves = await sql`
        SELECT 
          lr.*,
          g.first_name || ' ' || g.last_name as guard_name,
          g.guard_code as guard_code,
          g.phone as guard_phone,
          u.first_name || ' ' || u.last_name as reviewed_by_name,
          om.first_name || ' ' || om.last_name as ops_manager_name,
          hr.first_name || ' ' || hr.last_name as hr_name,
          cc.first_name || ' ' || cc.last_name as coceo_name,
          loc.province as guard_province
        FROM leave_requests lr
        JOIN guards g ON g.id = lr.guard_id
        LEFT JOIN LATERAL (SELECT s.province FROM assignments a JOIN sites s ON s.id = a.site_id WHERE a.guard_id = g.id ORDER BY ABS(a.date - lr.start_date) LIMIT 1) loc ON true
        LEFT JOIN users u ON u.id = lr.reviewed_by
        LEFT JOIN users om ON om.id = lr.ops_manager_approved_by
        LEFT JOIN users hr ON hr.id = lr.hr_approved_by
        LEFT JOIN users cc ON cc.id = lr.coceo_approved_by
        ORDER BY lr.created_at DESC
      `
    }
    return NextResponse.json({ leaves })
  } catch (error) {
    console.error("Error fetching leaves:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { guard_id, leave_type, start_date, end_date, reason } = body

    if (!guard_id || !leave_type || !start_date || !end_date) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    const result = await sql`
      INSERT INTO leave_requests (guard_id, leave_type, start_date, end_date, reason, status)
      VALUES (${guard_id}, ${leave_type}, ${start_date}, ${end_date}, ${reason || null}, 'pending')
      RETURNING *
    `

    // Notify Roster Manager about new leave request
    try {
      const guardInfo = await sql`SELECT first_name || ' ' || last_name as name FROM guards WHERE id = ${guard_id}`
      if (guardInfo.length > 0) {
        await notifyApprovalRequest(
          "leave",
          result[0].id,
          "roster_manager",
          guardInfo[0].name,
          `${leave_type} leave from ${new Date(start_date).toLocaleDateString()} to ${new Date(end_date).toLocaleDateString()}`
        )
      }
    } catch (notifyErr) {
      console.error("[leaves] Notification failed:", notifyErr)
    }

    return NextResponse.json({ leave: result[0] }, { status: 201 })
  } catch (error) {
    console.error("Error creating leave request:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
