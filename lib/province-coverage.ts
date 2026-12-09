import { sql } from "@/lib/db"

export interface ProvinceCoverageRow {
  province: string
  active_sites: number
  guards_needed: number
  assigned_today: number
  assignments_in_range: number
}

function toIsoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

export function getMonthRange(now: Date = new Date()) {
  return {
    from: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: toIsoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  }
}

export async function getProvinceCoverage(from: string, to: string): Promise<ProvinceCoverageRow[]> {
  const rows = await sql`
    WITH active_sites AS (
      SELECT id, guards_needed, COALESCE(NULLIF(TRIM(province), ''), 'Unassigned') AS province
      FROM sites
      WHERE is_active = true
    )
    SELECT
      sp.province,
      COUNT(*)::int AS active_sites,
      COALESCE(SUM(sp.guards_needed), 0)::int AS guards_needed,
      (
        SELECT COUNT(DISTINCT a.guard_id)::int
        FROM assignments a
        JOIN active_sites x ON x.id = a.site_id
        WHERE x.province = sp.province AND a.date = CURRENT_DATE
      ) AS assigned_today,
      (
        SELECT COUNT(a.id)::int
        FROM assignments a
        JOIN active_sites x ON x.id = a.site_id
        WHERE x.province = sp.province
          AND a.date >= ${from}::date
          AND a.date <= ${to}::date
      ) AS assignments_in_range
    FROM active_sites sp
    GROUP BY sp.province
    ORDER BY sp.province
  `
  return rows as ProvinceCoverageRow[]
}
