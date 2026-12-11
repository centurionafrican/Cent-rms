import { del } from "@vercel/blob"
import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { sql } from "@/lib/db"
import { canUsePrintAttachments, isPrintAttachmentScope } from "@/lib/print-attachments"

type AttachmentRow = {
  id: number
  scope: string
  file_url: string
  uploaded_by: number | null
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const attachmentId = Number(id)
  if (!Number.isInteger(attachmentId) || attachmentId <= 0) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  const [attachment] = (await sql`
    SELECT id, scope, file_url, uploaded_by
    FROM print_attachments
    WHERE id = ${attachmentId}
  `) as unknown as AttachmentRow[]

  if (!attachment) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!isPrintAttachmentScope(attachment.scope) || !canUsePrintAttachments(user, attachment.scope)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const isUploader = attachment.uploaded_by === user.id
  if (!isUploader && user.role !== "admin") {
    return NextResponse.json({ error: "Only the uploader or an admin can remove this file" }, { status: 403 })
  }

  await del(attachment.file_url)
  await sql`DELETE FROM print_attachments WHERE id = ${attachmentId}`

  return NextResponse.json({ success: true })
}
