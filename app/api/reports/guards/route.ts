import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { getReportAccessResponse } from "@/lib/auth"

export async function GET() {
  const accessResponse = await getReportAccessResponse()
  if (accessResponse) return accessResponse

  try {
    const guards = await sql`
      SELECT 
        ROW_NUMBER() OVER (ORDER BY g.first_name, g.last_name) AS "#",
        g.guard_code,
        g.first_name,
        g.last_name,
        g.email,
        g.phone,
        g.address,
        gp.province,
        g.gender,
        g.id_number,
        g.title,
        g.guard_title,
        g.status,
        g.employment_status,
        g.date_joined,
        g.education_level,
        g.discipline,
        g.languages_spoken,
        g.special_skills,
        g.maternity_status,
        g.annual_leave_days,
        g.leave_days_used,
        g.created_at,
        g.updated_at
      FROM guards g
      LEFT JOIN LATERAL (
        SELECT s.province
        FROM assignments a
        JOIN sites s ON s.id = a.site_id
        WHERE a.guard_id = g.id
        ORDER BY ABS(a.date - CURRENT_DATE), a.date DESC
        LIMIT 1
      ) gp ON true
      ORDER BY g.first_name, g.last_name
    `

    const headers = [
      "#",
      "Guard Code",
      "First Name",
      "Last Name",
      "Email",
      "Phone",
      "Address",
      "Province",
      "Gender",
      "ID Number",
      "Job Title",
      "Guard Title",
      "Status",
      "Employment Status",
      "Date Joined",
      "Education Level",
      "Discipline Level",
      "Languages Spoken",
      "Special Skills",
      "Maternity Status",
      "Annual Leave Days",
      "Leave Days Used",
      "Created At",
      "Updated At",
    ]

    const rows = guards.map(g => [
      g["#"],
      g.guard_code || "",
      g.first_name,
      g.last_name,
      g.email || "",
      g.phone || "",
      g.address || "",
      g.province || "",
      g.gender || "",
      g.id_number || "",
      g.title || "",
      g.guard_title || "",
      g.status || "",
      g.employment_status || "",
      g.date_joined ? String(g.date_joined instanceof Date ? g.date_joined.toISOString() : g.date_joined).slice(0, 10) : "",
      g.education_level || "",
      g.discipline || "",
      Array.isArray(g.languages_spoken) ? g.languages_spoken.join(", ") : g.languages_spoken || "",
      Array.isArray(g.special_skills) ? g.special_skills.join(", ") : g.special_skills || "",
      g.maternity_status || "",
      g.annual_leave_days ?? "",
      g.leave_days_used ?? "",
      g.created_at || "",
      g.updated_at || "",
    ])

    const csv = [
      headers.join(","),
      ...rows.map(row =>
        row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(",")
      )
    ].join("\n")

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename=guards-report-${new Date().toISOString().split("T")[0]}.csv`
      }
    })
  } catch (error) {
    console.error("Error generating guards report:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
