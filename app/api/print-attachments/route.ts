import { put } from "@vercel/blob"
import { type NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { sql } from "@/lib/db"
import {
  canUsePrintAttachments,
  isPrintAttachmentScope,
  MAX_PRINT_ATTACHMENT_BYTES,
  PRINT_ATTACHMENT_SCOPES,
  type PrintAttachmentScope,
} from "@/lib/print-attachments"

const ALLOWED_TYPES = ["application/pdf"]
const ALLOWED_IMAGE_PREFIX = "image/"
const DATE_PARAM_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function isValidDateParam(value: string | null): boolean {
  if (!value) return true
  if (!DATE_PARAM_PATTERN.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}
const ALL_SCOPES = Object.keys(PRINT_ATTACHMENT_SCOPES) as PrintAttachmentScope[]

export async function GET(request: NextRequest) {
  const user = await getSession()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = request.nextUrl
  const scopeParam = searchParams.get("scope")
  if (scopeParam !== null && !isPrintAttachmentScope(scopeParam)) {
    return NextResponse.json({ error: "Invalid scope" }, { status: 400 })
  }
  const scopes = (scopeParam === null ? ALL_SCOPES : [scopeParam]).filter((scope) =>
    canUsePrintAttachments(user, scope)
  )
  if (scopes.length === 0) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const from = searchParams.get("from") || null
  const to = searchParams.get("to") || null
  const guardIdParam = searchParams.get("guard_id")
  const guardId = guardIdParam === null ? null : Number(guardIdParam)
  if (!isValidDateParam(from) || !isValidDateParam(to)) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 })
  }
  if (guardIdParam !== null && (!Number.isSafeInteger(guardId) || (guardId as number) <= 0)) {
    return NextResponse.json({ error: "Invalid guard" }, { status: 400 })
  }

  const rowsByScope = await Promise.all(
    scopes.map((scope) => sql`
      SELECT
        pa.id, pa.scope, pa.guard_id, pa.file_name, pa.file_url, pa.created_at,
        pa.uploaded_by AS uploaded_by_id,
        TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS uploaded_by_name,
        TRIM(CONCAT(g.first_name, ' ', g.last_name)) AS guard_name
      FROM print_attachments pa
      LEFT JOIN users u ON u.id = pa.uploaded_by
      LEFT JOIN guards g ON g.id = pa.guard_id
      WHERE pa.scope = ${scope}
        AND (${from}::date IS NULL OR pa.created_at::date >= ${from}::date)
        AND (${to}::date IS NULL OR pa.created_at::date <= ${to}::date)
        AND (${guardId}::integer IS NULL OR pa.guard_id = ${guardId}::integer)
      ORDER BY pa.created_at DESC
    `)
  )
  const rows = rowsByScope.flat().sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  return NextResponse.json(rows)
}

export async function POST(request: NextRequest) {
  const user = await getSession()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const formData = await request.formData()
  const scope = formData.get("scope")
  const file = formData.get("file")
  const guardIdValue = formData.get("guard_id")
  const guardId = typeof guardIdValue === "string" ? Number(guardIdValue) : NaN

  if (typeof scope !== "string" || !isPrintAttachmentScope(scope)) {
    return NextResponse.json({ error: "Invalid scope" }, { status: 400 })
  }
  if (!canUsePrintAttachments(user, scope)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  if (!Number.isSafeInteger(guardId) || guardId <= 0) {
    return NextResponse.json({ error: "Choose a guard for this attachment" }, { status: 400 })
  }
  const [guard] = await sql`SELECT id FROM guards WHERE id = ${guardId}`
  if (!guard) return NextResponse.json({ error: "Guard not found" }, { status: 404 })

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose a file to upload" }, { status: 400 })
  }
  if (file.size > MAX_PRINT_ATTACHMENT_BYTES) {
    return NextResponse.json({ error: "File too large. Max 10MB." }, { status: 400 })
  }
  if (file.name.length > 255) {
    return NextResponse.json({ error: "File name must be 255 characters or fewer" }, { status: 400 })
  }
  if (!ALLOWED_TYPES.includes(file.type) && !file.type.startsWith(ALLOWED_IMAGE_PREFIX)) {
    return NextResponse.json({ error: "Upload a PDF or an image" }, { status: 400 })
  }

  const safeName = file.name.replace(/[^\w.-]+/g, "_")
  const blob = await put(`print-attachments/${scope}/${guardId}/${safeName}`, file, {
    access: "public",
    addRandomSuffix: true,
  })
  const [created] = await sql`
    INSERT INTO print_attachments (scope, guard_id, file_name, file_url, uploaded_by)
    VALUES (${scope}, ${guardId}, ${file.name}, ${blob.url}, ${user.id})
    RETURNING id, scope, guard_id, file_name, file_url, created_at
  `
  return NextResponse.json(created, { status: 201 })
}
