import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { getReportAccessResponse } from "@/lib/auth"

export async function GET() {
  const accessResponse = await getReportAccessResponse()
  if (accessResponse) return accessResponse

  try {
    const sites = await sql`
      SELECT 
        ROW_NUMBER() OVER (ORDER BY s.name) AS row_num,
        s.name, s.province, s.district, s.sector, s.contact_person, s.contact_phone, s.guards_needed, s.is_active, s.created_at,
        COUNT(DISTINCT a.guard_id) as assigned_guards,
        (SELECT STRING_AGG(p.name, ', ') FROM posts p WHERE p.site_id = s.id) as posts
      FROM sites s
      LEFT JOIN assignments a ON a.site_id = s.id AND a.date = CURRENT_DATE
      GROUP BY s.id
      ORDER BY s.name
    `

    const headers = ["#", "Name", "Province", "District", "Sector", "Contact Person", "Contact Phone", "Guards Needed", "Active", "Assigned Guards", "Posts", "Created At"]
    const rows = sites.map(s => [
      s.row_num,
      s.name,
      s.province || "",
      s.district,
      s.sector,
      s.contact_person,
      s.contact_phone,
      s.guards_needed ?? "",
      s.is_active ? "Yes" : "No",
      s.assigned_guards,
      s.posts || "None",
      s.created_at
    ])

    const csv = [
      headers.join(","),
      ...rows.map(row => row.map(cell => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    ].join("\n")

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": "attachment; filename=sites-report.csv"
      }
    })
  } catch (error) {
    console.error("Error generating sites report:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
