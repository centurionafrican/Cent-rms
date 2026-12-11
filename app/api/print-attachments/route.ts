import { put } from "@vercel/blob"
import { type NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { sql } from "@/lib/db"
import {
  canUsePrintAttachments,
  isPrintAttachmentScope,
  MAX_PRINT_ATTACHMENT_BYTES,
} from "@/lib/print-attachments"

const ALLOWED_TYPES = ["application/pdf"]
const ALLOWED_IMAGE_PREFIX = "image/"

export async function GET(request: NextRequest) {
  const user = await getSession()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const scope = request.nextUrl.searchParams.get("scope")
  if (!isPrintAttachmentScope(scope)) {
    return NextResponse.json({ error: "Invalid scope" }, { status: 400 })
  }
  if (!canUsePrintAttachments(user, scope)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const rows = await sql`
    SELECT
      pa.id,
      pa.file_name,
      pa.file_url,
      pa.created_at,
      pa.uploaded_by AS uploaded_by_id,
      TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS uploaded_by_name
    FROM print_attachments pa
    LEFT JOIN users u ON u.id = pa.uploaded_by
    WHERE pa.scope = ${scope}
    ORDER BY pa.created_at DESC
  `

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
