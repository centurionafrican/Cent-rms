import { NextResponse } from "next/server"
import { getReportAccessResponse } from "@/lib/auth"
import { getMonthRange, getProvinceCoverage } from "@/lib/province-coverage"

export async function GET(request: Request) {
  const accessResponse = await getReportAccessResponse()
  if (accessResponse) return accessResponse

  try {
    const { searchParams } = new URL(request.url)
    const from = searchParams.get("from")
    const to = searchParams.get("to")
    const range = from && to ? { from, to } : getMonthRange()

    const coverage = await getProvinceCoverage(range.from, range.to)

    const headers = ["Province", "Active Sites", "Guards Needed", "Assigned Today", "Shortfall", "Assignments in Range"]
    const rows = coverage.map(row => [
      row.province,
      row.active_sites,
      row.guards_needed,
      row.assigned_today,
      Math.max(row.guards_needed - row.assigned_today, 0),
      row.assignments_in_range,
    ])

    const csv = [
      headers.join(","),
      ...rows.map(row => row.map(cell => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    ].join("\n")

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename=provinces-coverage-report-${range.from}-to-${range.to}.csv`
      }
    })
  } catch (error) {
    console.error("Error generating provinces report:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
