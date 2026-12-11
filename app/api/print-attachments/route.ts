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
const ALL_SCOPES = Object.keys(PRINT_ATTACHMENT_SCOPES) as PrintAttachmentScope[]

// Optional `from` / `to` (YYYY-MM-DD) filter on upload date. Without `scope`, lists every module the user can open.
export async function GET(request: NextRequest) {
  const user = await getSession()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = request.nextUrl
  const scopeParam = searchParams.get("scope")
  if (scopeParam !== null && !isPrintAttachmentScope(scopeParam)) {
    return NextResponse.json({ error: "Invalid scope" }, { status: 400 })
  }

  const scopes = (scopeParam === null ? ALL_SCOPES : [scopeParam]).filter((item) =>
    canUsePrintAttachments(user, item)
  )
  if (scopes.length === 0) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const from = searchParams.get("from") || null
  const to = searchParams.get("to") || null
  if ((from && !DATE_PARAM_PATTERN.test(from)) || (to && !DATE_PARAM_PATTERN.test(to))) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 })
  }

  const rowsByScope = await Promise.all(
    scopes.map((scope) => sql`
      SELECT
        pa.id,
        pa.scope,
        pa.file_name,
        pa.file_url,
        pa.created_at,
        pa.uploaded_by AS uploaded_by_id,
        TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS uploaded_by_name
      FROM print_attachments pa
      LEFT JOIN users u ON u.id = pa.uploaded_by
      WHERE pa.scope = ${scope}
        AND (${from}::date IS NULL OR pa.created_at::date >= ${from}::date)
        AND (${to}::date IS NULL OR pa.created_at::date <= ${to}::date)
      ORDER BY pa.created_at DESC
    `)
  )

  const rows = rowsByScope
    .flat()
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

  return NextResponse.json(rows)
}

export async function POST(request: NextRequest) {
  const user = await getSession()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const formData = await request.formData()
  const scope = formData.get("scope")
  const file = formData.get("file")

  if (typeof scope !== "string" || !isPrintAttachmentScope(scope)) {
    return NextResponse.json({ error: "Invalid scope" }, { status: 400 })
  }
  if (!canUsePrintAttachments(user, scope)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose a file to upload" }, { status: 400 })
  }
  if (file.size > MAX_PRINT_ATTACHMENT_BYTES) {
    return NextResponse.json({ error: "File too large. Max 10MB." }, { status: 400 })
  }
  if (!ALLOWED_TYPES.includes(file.type) && !file.type.startsWith(ALLOWED_IMAGE_PREFIX)) {
    return NextResponse.json({ error: "Upload a PDF or an image" }, { status: 400 })
  }

  const safeName = file.name.replace(/[^\w.-]+/g, "_")
  const blob = await put(`print-attachments/${scope}/${safeName}`, file, {
    access: "public",
    addRandomSuffix: true,
  })

  const [created] = await sql`
    INSERT INTO print_attachments (scope, file_name, file_url, uploaded_by)
    VALUES (${scope}, ${file.name}, ${blob.url}, ${user.id})
    RETURNING id, file_name, file_url, created_at
  `

  return NextResponse.json(created, { status: 201 })
}
