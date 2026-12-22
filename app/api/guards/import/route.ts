import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { getSession } from "@/lib/auth"
import * as XLSX from "xlsx"

export async function POST(request: Request) {
  try {
    const formData = await request.formData()
    const file = formData.get("file") as File | null
    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 })

    const fileName = file.name.toLowerCase()
    const rows: Record<string, string>[] = []

    if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
      // Parse Excel file
      const buffer = await file.arrayBuffer()
      const wb = XLSX.read(buffer, { type: "array" })
      // Use "Guards Import" sheet if it exists, otherwise first non-hidden sheet
      const sheetName = wb.SheetNames.find((n) => n === "Guards Import") ?? wb.SheetNames.find((n) => n !== "_Options") ?? wb.SheetNames[0]
      const ws = wb.Sheets[sheetName]

      // Detect if this is our structured template (row 2 contains [field_key] patterns)
      // If so: row1=labels, row2=keys, row3=notes, row4=example, row5+=data
      // Otherwise: row1=headers, row2+=data
      const raw = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "" }) as string[][]

      let headers: string[] = []
      let dataStartRow = 1

      if (raw.length > 1 && raw[1].some((v) => /^\[.+\]$/.test(String(v)))) {
        // Structured template: extract field keys from row 2 (index 1), data from row 5 (index 4)
        headers = raw[1].map((v) => String(v).replace(/^\[|\]$/g, "").trim())
        dataStartRow = 4 // skip label, key, note, example rows
      } else {
        // Single header row — normalise labels to snake_case field keys
        // e.g. "First Name *" → "first_name", "Status ⮟ (Select)" → "status"
        headers = raw[0].map((h) => normalizeHeader(String(h)))
        dataStartRow = 1
      }

      for (let r = dataStartRow; r < raw.length; r++) {
        const rowArr = raw[r]
        if (!rowArr || rowArr.every((v) => !String(v).trim())) continue
        const row: Record<string, string> = {}
        headers.forEach((h, idx) => { row[h] = String(rowArr[idx] ?? "").trim() })
        rows.push(row)
      }
    } else {
      // Parse CSV file
      const text = await file.text()
      const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"))
      if (lines.length < 2) return NextResponse.json({ error: "File must have a header row and at least one data row" }, { status: 400 })
      const headers = lines[0].split(",").map((h) => normalizeHeader(h))
      for (let i = 1; i < lines.length; i++) {
        const values = parseCSVLine(lines[i])
        if (values.every((v) => !v.trim())) continue
        const row: Record<string, string> = {}
        headers.forEach((h, idx) => { row[h] = (values[idx] || "").trim() })
        rows.push(row)
      }
    }

    if (rows.length === 0) return NextResponse.json({ error: "No data rows found" }, { status: 400 })

    // Check required columns exist — support both snake_case keys and normalised labels
    const firstRowKeys = Object.keys(rows[0])
    const hasFirst = firstRowKeys.includes("first_name") || firstRowKeys.includes("firstname")
    const hasLast  = firstRowKeys.includes("last_name")  || firstRowKeys.includes("lastname")
    if (!hasFirst || !hasLast) {
      return NextResponse.json({ error: "Missing required columns: first_name and last_name" }, { status: 400 })
    }

    const imported: string[] = []
    const skipped: { row: number; reason: string }[] = []

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const first_name = row["first_name"] || row["firstname"]
      const last_name = row["last_name"] || row["lastname"]

      if (!first_name || !last_name) {
        skipped.push({ row: i + 2, reason: "Missing first_name or last_name" })
        continue
      }

      // Skip the template's greyed-out example row so it isn't imported as a guard
      if (
        first_name === "John" &&
        last_name === "Doe" &&
        (row["email"] || "").toLowerCase() === "john.doe@example.com"
      ) {
        continue
      }

      const email = row["email"] || null
      const phone = row["phone"] || null
      const id_number = row["id_number"] || row["id"] || null
      const title = row["title"] || "Security Guard"
  const guard_title = row["guard_title"] || null
  const guard_code = row["guard_code"] || null
  const status = row["status"] || "recruitment"
      const gender = row["gender"] || null
      const education_level = row["education_level"] || null
      const discipline = row["discipline"] || "Excellent"
      const maternity_status = row["maternity_status"] || "Not Applicable"
      const bank_name = row["bank_name"] || null
      const account_number = row["account_number"] || null
            
      // Resolve date_joined as a plain YYYY-MM-DD string, with no timezone drift.
      let date_joined = String(row["date_joined"] || "").trim()
      const dateNum = Number(date_joined)
      if (date_joined !== "" && !isNaN(dateNum) && dateNum > 0) {
        // Excel stored the date as a serial number — decode it with SheetJS's
        // own parser, which returns exact y/m/d (no UTC shift / off-by-one).
        const d = XLSX.SSF.parse_date_code(dateNum)
        if (d) {
          const pad = (n: number) => String(n).padStart(2, "0")
          date_joined = `${d.y}-${pad(d.m)}-${pad(d.d)}`
        }
      } else if (date_joined !== "") {
        // Already a string like "2024-01-15" (possibly with a time) — keep the date part only
        date_joined = date_joined.slice(0, 10)
      } else {
        date_joined = new Date().toISOString().split("T")[0]
      }
      

      const annual_leave_days = Number.parseInt(row["annual_leave_days"] || "21") || 21

// Languages: support split columns (language_1..language_4) AND legacy pipe-separated
const languagesFromColumns = ["language_1", "language_2", "language_3", "language_4"]
  .map((k) => (row[k] || "").trim())
  .filter(Boolean)
const languages_spoken = languagesFromColumns.length
  ? Array.from(new Set(languagesFromColumns))
  : row["languages_spoken"]
    ? Array.from(new Set(row["languages_spoken"].split("|").map((v) => v.trim()).filter(Boolean)))
    : []

// Skills: support split columns (skill_1, skill_2) AND legacy pipe-separated
const skillsFromColumns = ["skill_1", "skill_2"]
  .map((k) => (row[k] || "").trim())
  .filter(Boolean)
const special_skills = skillsFromColumns.length
  ? Array.from(new Set(skillsFromColumns))
  : row["special_skills"]
    ? Array.from(new Set(row["special_skills"].split("|").map((v) => v.trim()).filter(Boolean)))
    : []

      try {
        await sql`
          INSERT INTO guards (
            first_name, last_name, email, phone, title, guard_title, guard_code, status,
            id_number, annual_leave_days, date_joined, hire_date,
            gender, education_level, discipline, maternity_status,
            languages_spoken, special_skills, bank_name, account_number
          )
          VALUES (
            ${first_name}, ${last_name}, ${email}, ${phone}, ${title}, ${guard_title}, ${guard_code}, ${status},
            ${id_number}, ${annual_leave_days}, ${date_joined}, ${date_joined},
            ${gender}, ${education_level}, ${discipline}, ${maternity_status},
            ${languages_spoken}, ${special_skills}, ${bank_name}, ${account_number}
          )
          ON CONFLICT (id_number) DO NOTHING
        `
        imported.push(`${first_name} ${last_name}`)
      } catch (err) {
        skipped.push({ row: i + 2, reason: String(err) })
      }
    }

    return NextResponse.json({ success: true, imported: imported.length, skipped: skipped.length, details: { imported, skipped } })
  } catch (error) {
    console.error("Import guards error:", error)
    return NextResponse.json({ error: "Failed to import guards" }, { status: 500 })
  }
}

function normalizeHeader(h: string): string {
  return String(h)
    // strip the dropdown marker we add to template headers, e.g. "⮟ (Select)"
    .replace(/⮟/g, "")
    .replace(/\bselect\b/gi, "")
    // strip trailing "*" and any parenthetical hints like "(YYYY-MM-DD)" or "(pipe-sep.)"
    .replace(/\*/g, "")
    .replace(/\(.*?\)/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    // collapse repeated/trailing underscores
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
}

function parseCSVLine(line: string): string[] {
  const result: string[] = []
  let current = ""
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { inQuotes = !inQuotes }
    else if (ch === "," && !inQuotes) { result.push(current); current = "" }
    else { current += ch }
  }
  result.push(current)
  return result
}
