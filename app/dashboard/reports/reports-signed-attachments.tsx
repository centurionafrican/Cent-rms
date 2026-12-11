"use client"

import Link from "next/link"
import useSWR from "swr"
import { ExternalLink, Paperclip } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PrintAttachmentScope } from "@/lib/print-attachments"

type ReportAttachment = {
  id: number
  scope: PrintAttachmentScope
  file_name: string
  file_url: string
  uploaded_by_name: string | null
  created_at: string
}

const SCOPE_LOCATIONS: Record<PrintAttachmentScope, { label: string; href: string }> = {
  guard_offs: { label: "Guard Off Days", href: "/dashboard/guard-offs" },
  leaves: { label: "Leave Requests", href: "/dashboard/leaves" },
}

async function fetchJson(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Request failed: ${response.status}`)
  return response.json()
}

function formatUploadDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

export function ReportsSignedAttachments({ dateFrom, dateTo }: { dateFrom: string; dateTo: string }) {
  const query = new URLSearchParams({ from: dateFrom, to: dateTo })
  const { data: attachments, error } = useSWR<ReportAttachment[]>(
    `/api/print-attachments?${query.toString()}`,
    fetchJson
  )

  // Users without access to either module get a 403 from the API, so the section stays hidden for them.
  if (error) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Paperclip className="h-4 w-4" aria-hidden="true" />
          Signed Attachments by Date
        </CardTitle>
        <CardDescription>
          Signed lists uploaded from {dateFrom} to {dateTo}. Each list is kept under Signed Attachments on the page shown.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {attachments === undefined ? (
          <p className="text-sm text-muted-foreground">Loading attachments...</p>
        ) : attachments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No signed attachments were uploaded in this date range.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>File</TableHead>
                  <TableHead>Where to find it</TableHead>
                  <TableHead>Uploaded By</TableHead>
                  <TableHead>Uploaded On</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attachments.map((attachment) => {
                  const location = SCOPE_LOCATIONS[attachment.scope]
                  return (
                    <TableRow key={attachment.id}>
                      <TableCell className="font-medium">
                        <a
                          href={attachment.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary underline-offset-4 hover:underline"
                        >
                          {attachment.file_name}
                        </a>
                      </TableCell>
                      <TableCell>
                        <Link
                          href={location.href}
                          className="inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
                        >
                          {location.label}: Signed Attachments
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm">{attachment.uploaded_by_name || "Unknown"}</TableCell>
                      <TableCell className="text-sm whitespace-nowrap">{formatUploadDate(attachment.created_at)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
