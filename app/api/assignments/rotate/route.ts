import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { getSession } from "@/lib/auth"

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { date, site_id, province } = body
    const siteId = site_id ? Number(site_id) : null
    const provinceName = province ? String(province).toUpperCase() : null

    if (site_id !== null && site_id !== undefined && !Number.isInteger(siteId)) {
      return NextResponse.json({ error: "Invalid site" }, { status: 400 })
    }

    if (!date) {
      return NextResponse.json({ error: "Date is required" }, { status: 400 })
    }

    // Get all shifts with their types
    const shifts = await sql`
      SELECT id, name, shift_type FROM shifts WHERE is_active = true
    ` as unknown as Array<{ id: number; name: string; shift_type: string }>


    const dayShift = shifts.find(s => s.shift_type === 'day' || s.name.toLowerCase().includes('day'))
    const nightShift = shifts.find(s => s.shift_type === 'night' || s.name.toLowerCase().includes('night'))

    if (!dayShift || !nightShift) {
      return NextResponse.json({ error: "Day and Night shifts must be configured" }, { status: 400 })
    }

    // First check if there are existing assignments for the rotation date
    const existingAssignments = await sql`
      SELECT id, guard_id, site_id, shift_id
      FROM assignments 
      WHERE date = ${date}
      ${siteId ? sql`AND site_id = ${siteId}` : sql``}
      ${provinceName ? sql`AND site_id IN (SELECT id FROM sites WHERE UPPER(province) = ${provinceName})` : sql``}
    ` as unknown as Array<{ id: number; guard_id: number; site_id: number; shift_id: number }>

    let rotatedCount = 0

    if (existingAssignments.length > 0) {
      // Rotate existing assignments for the selected date
      for (const assignment of existingAssignments) {
        // Swap shifts: day becomes night, night becomes day
        const newShiftId = assignment.shift_id === dayShift.id ? nightShift.id : dayShift.id

        await sql`
          UPDATE assignments 
          SET shift_id = ${newShiftId}
          WHERE id = ${assignment.id}
        `
        rotatedCount++
      }
    } else {
      // No assignments for the date - get most recent assignments and create rotated ones
      const recentAssignments = await sql`
        SELECT DISTINCT ON (guard_id, site_id) 
          guard_id, site_id, shift_id
        FROM assignments 
        WHERE date < ${date}
        ${siteId ? sql`AND site_id = ${siteId}` : sql``}
        ${provinceName ? sql`AND site_id IN (SELECT id FROM sites WHERE UPPER(province) = ${provinceName})` : sql``}
        ORDER BY guard_id, site_id, date DESC
      ` as unknown as Array<{ guard_id: number; site_id: number; shift_id: number }>

      if (recentAssignments.length === 0) {
        return NextResponse.json({ error: "No assignments found to rotate" }, { status: 400 })
      }

      for (const assignment of recentAssignments) {
        // Swap shifts: day becomes night, night becomes day
        const newShiftId = assignment.shift_id === dayShift.id ? nightShift.id : dayShift.id

        const inserted = await sql`
          INSERT INTO assignments (guard_id, site_id, shift_id, date, status)
          VALUES (${assignment.guard_id}, ${assignment.site_id}, ${newShiftId}, ${date}, 'scheduled')
          ON CONFLICT (guard_id, date) DO NOTHING
          RETURNING id
        `
        if (inserted.length > 0) rotatedCount++
      }
    }

    return NextResponse.json({ 
      success: true, 
      message: `Successfully rotated ${rotatedCount} assignments for ${date}`,
      rotatedCount 
    })
  } catch (error) {
    console.error("Error rotating assignments:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
