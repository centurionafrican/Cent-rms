"use client"

import { type FormEvent, useId, useRef, useState } from "react"
import useSWR from "swr"
import { Eye, Paperclip, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { PrintAttachmentScope } from "@/lib/print-attachments"
import { ROWS_PER_PAGE, ShowMoreFooter } from "@/components/show-more-footer"

type PrintAttachment = {
  id: number
  guard_id: number | null
  guard_name: string | null
  file_name: string
  file_url: string
  uploaded_by_id: number | null
  uploaded_by_name: string | null
  created_at: string
}

type SessionUser = { id: number; role: string }
type GuardOption = { id: number; first_name: string; last_name: string }

const MAX_FILE_MB = 10

async function fetchJson(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Request failed: ${response.status}`)
  return response.json()
}

function formatUploadDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

export function PrintAttachmentsPanel({ scope, guards }: { scope: PrintAttachmentScope; guards: GuardOption[] }) {
  const inputId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { data: session } = useSWR<SessionUser>("/api/session", fetchJson)
  const [showGuardFilter, setShowGuardFilter] = useState(false)
  const [selectedGuardId, setSelectedGuardId] = useState("")
  const queryGuardId = showGuardFilter ? selectedGuardId : ""
  const query = `/api/print-attachments?scope=${scope}${queryGuardId ? `&guard_id=${queryGuardId}` : ""}`
  const { data: attachments, error, mutate } = useSWR<PrintAttachment[]>(query, fetchJson)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState("")
  const [visibleCount, setVisibleCount] = useState(ROWS_PER_PAGE)

  if (error) return null

  const canRemove = (attachment: PrintAttachment) =>
    Boolean(session) && (attachment.uploaded_by_id === session?.id || session?.role === "admin")

  function toggleGuardFilter() {
    if (showGuardFilter) {
      setShowGuardFilter(false)
      setSelectedGuardId("")
    } else {
      setShowGuardFilter(true)
    }
    setVisibleCount(ROWS_PER_PAGE)
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedGuardId) {
      setMessage("Choose a guard using the per-guard filter before uploading.")
      return
    }
    if (!selectedFile) return
    if (selectedFile.size > MAX_FILE_MB * 1024 * 1024) {
      setMessage(`File must be ${MAX_FILE_MB} MB or smaller.`)
      return
    }

    setUploading(true)
    setMessage("")
    const formData = new FormData()
    formData.append("scope", scope)
    formData.append("guard_id", selectedGuardId)
    formData.append("file", selectedFile)

    try {
      const response = await fetch("/api/print-attachments", { method: "POST", body: formData })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Upload failed")
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ""
      setMessage("Attachment uploaded for this guard.")
      await mutate()
    } catch (uploadError) {
      setMessage(uploadError instanceof Error ? uploadError.message : "Upload failed")
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(attachment: PrintAttachment) {
    if (!window.confirm(`Remove ${attachment.file_name}?`)) return
    setMessage("")
    const response = await fetch(`/api/print-attachments/${attachment.id}`, { method: "DELETE" })
    if (!response.ok) {
      const result = await response.json().catch(() => ({}))
      setMessage(result.error || "Could not remove attachment")
      return
    }
    setMessage("Attachment removed.")
    await mutate()
  }

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="flex items-center gap-2 text-base">
          <Paperclip className="h-4 w-4" aria-hidden="true" />
          Signed Attachments
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Choose a guard to view or upload their signed documents. The list starts with a few files; use Show more for older attachments.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant={showGuardFilter ? "secondary" : "outline"} onClick={toggleGuardFilter}>
            <Eye className="mr-2 h-4 w-4" />
            {showGuardFilter ? "Show all guards" : "Show attachments per guard"}
          </Button>
          {showGuardFilter && (
            <div className="flex min-w-56 flex-col gap-1">
              <Label htmlFor={`${inputId}-guard`}>Guard</Label>
              <Select value={selectedGuardId || "all"} onValueChange={(value) => {
                setSelectedGuardId(value === "all" ? "" : value)
                setVisibleCount(ROWS_PER_PAGE)
              }}>
                <SelectTrigger id={`${inputId}-guard`} aria-label="Filter attachments by guard">
                  <SelectValue placeholder="Select a guard" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All guards</SelectItem>
                  {guards.map((guard) => (
                    <SelectItem key={guard.id} value={String(guard.id)}>
                      {guard.first_name} {guard.last_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <form onSubmit={handleUpload} className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label htmlFor={inputId} className="sr-only">Signed attachment file</label>
          <Input
            id={inputId}
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/*"
            className="h-9"
            disabled={uploading || !selectedGuardId}
            onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
          />
          <Button type="submit" disabled={!selectedFile || !selectedGuardId || uploading} className="sm:w-auto">
            <Upload className="mr-2 h-4 w-4" />
            {uploading ? "Uploading..." : "Upload"}
          </Button>
        </form>
        {!selectedGuardId && <p className="text-xs text-muted-foreground">To upload, click “Show attachments per guard” and select the guard.</p>}

        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{message}</p>

        {attachments === undefined ? (
          <p className="text-sm text-muted-foreground">Loading attachments...</p>
        ) : attachments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No signed attachments yet.</p>
        ) : (
          <div className="overflow-hidden rounded-md border">
            <ul className="divide-y">
              {attachments.slice(0, visibleCount).map((attachment) => (
                <li key={attachment.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <a
                      href={attachment.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {attachment.file_name}
                    </a>
                    <p className="text-xs text-muted-foreground">
                      {attachment.guard_name || "Unassigned guard"} · {attachment.uploaded_by_name || "Unknown"} · {formatUploadDate(attachment.created_at)}
                    </p>
                  </div>
                  {canRemove(attachment) && (
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(attachment)} aria-label={`Remove attachment ${attachment.file_name}`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <ShowMoreFooter
              shown={Math.min(visibleCount, attachments.length)}
              total={attachments.length}
              onShowMore={() => setVisibleCount((count) => count + ROWS_PER_PAGE)}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}
