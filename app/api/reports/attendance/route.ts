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

    let attendance
    if (from && to) {
      attendance = await sql`
        SELECT 
          att.id, att.time_in, att.time_out, att.status, att.notes,
          a.date,
          g.first_name || ' ' || g.last_name as guard_name,
          s.name as site_name,
          s.province as site_province,
          sh.name as shift_name
        FROM attendance att
        JOIN assignments a ON a.id = att.assignment_id
        JOIN guards g ON g.id = a.guard_id
        JOIN sites s ON s.id = a.site_id
        JOIN shifts sh ON sh.id = a.shift_id
        WHERE a.date >= ${from} AND a.date <= ${to}
        ORDER BY a.date DESC, att.time_in DESC, att.id DESC
      `
    } else {
      attendance = await sql`
        SELECT 
          att.id, att.time_in, att.time_out, att.status, att.notes,
          a.date,
          g.first_name || ' ' || g.last_name as guard_name,
          s.name as site_name,
          s.province as site_province,
          sh.name as shift_name
        FROM attendance att
        JOIN assignments a ON a.id = att.assignment_id
        JOIN guards g ON g.id = a.guard_id
        JOIN sites s ON s.id = a.site_id
        JOIN shifts sh ON sh.id = a.shift_id
        ORDER BY a.date DESC, att.time_in DESC, att.id DESC
      `
    }

    const headers = ["ID", "Date", "Guard", "Site", "Province", "Shift", "Time In", "Time Out", "Status", "Notes"]
    const rows = attendance.map(a => [
      a.id,
      a.date,
      a.guard_name,
      a.site_name,
      a.site_province || "",
      a.shift_name,
      a.time_in ? new Date(a.time_in).toLocaleTimeString() : "",
      a.time_out ? new Date(a.time_out).toLocaleTimeString() : "",
      a.status,
      a.notes || ""
    ])

    const csv = [
      headers.join(","),
      ...rows.map(row => row.map(cell => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    ].join("\n")

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename=attendance-report-${from}-to-${to}.csv`
      }
    })
  } catch (error) {
    console.error("Error generating attendance report:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
