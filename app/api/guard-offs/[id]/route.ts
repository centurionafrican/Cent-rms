import { NextResponse } from "next/server"
import { sql, isRosterManager, type User } from "@/lib/db"
import { getSession } from "@/lib/auth"
import { sendEmail, guardOffNotificationEmail } from "@/lib/email"
import { notifyOffDayRequest } from "@/lib/notifications"

type OffAction = "verify" | "approve" | "reject"
const ACTIONS: OffAction[] = ["verify", "approve", "reject"]
const WAITING_STATUSES: Record<OffAction, string[]> = {
  verify: ["pending_verification"],
  approve: ["verified"],
  reject: ["pending_verification", "verified"],
}
const MAX_BATCH = 366

function canPerform(user: User, action: OffAction): boolean {
  if (user.role === "admin") return true
  if (action === "verify") return isRosterManager(user)
  if (action === "approve") return user.role === "operations_manager"
  return isRosterManager(user) || user.role === "operations_manager"
}

function toIsoDate(value: string | Date): string {
  return new Date(value).toISOString().split("T")[0]
}

// The path id is the plan's first day; `ids` lists every day in the plan so one request updates it together
function parseOffIds(body: { ids?: unknown }, pathId: number): number[] | null {
  const rawIds = Array.isArray(body.ids) ? body.ids : [pathId]
  const ids = [...new Set(rawIds.map(Number))]
  const valid =
    ids.length > 0 &&
    ids.length <= MAX_BATCH &&
    ids.every((id) => Number.isInteger(id) && id > 0) &&
    ids.includes(pathId)
  return valid ? ids : null
}

// PATCH — verify (Roster Manager), approve (Operations Manager), or reject a plan of off days
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSession()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    const pathId = Number(id)
    const body = await request.json()
    const action = body?.action as OffAction

    if (!ACTIONS.includes(action)) {
      return NextResponse.json({ error: "A valid action is required" }, { status: 400 })
    }
    const offIds = parseOffIds(body ?? {}, pathId)
    if (!offIds) {
      return NextResponse.json({ error: "A valid off day selection is required" }, { status: 400 })
    }
    if (!canPerform(user, action)) {
      return NextResponse.json({ error: "Your role cannot perform this step" }, { status: 403 })
    }

    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) || null : null
    const waitingStatuses = WAITING_STATUSES[action]

    // Check every day in the plan first so a plan is never left partly updated
    const waiting = await sql`
      SELECT id FROM guard_offs
      WHERE id = ANY(${offIds}::int[]) AND status = ANY(${waitingStatuses}::text[])`
    if (waiting.length !== offIds.length) {
      return NextResponse.json({ error: "Some of these off days are not waiting for that step" }, { status: 409 })
    }

    const updatedRows = action === "verify"
      ? await sql`
          UPDATE guard_offs SET status = 'verified', verified_by = ${user.id}, verified_at = NOW()
          WHERE id = ANY(${offIds}::int[]) AND status = ANY(${waitingStatuses}::text[])
          RETURNING *`
      : action === "approve"
        ? await sql`
            UPDATE guard_offs SET status = 'approved', approved_by = ${user.id}, approved_at = NOW()
            WHERE id = ANY(${offIds}::int[]) AND status = ANY(${waitingStatuses}::text[])
            RETURNING *`
        : await sql`
            UPDATE guard_offs SET status = 'rejected', rejection_reason = ${reason}
            WHERE id = ANY(${offIds}::int[]) AND status = ANY(${waitingStatuses}::text[])
            RETURNING *`

    const plan = [...updatedRows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    if (plan.length === 0) {
      return NextResponse.json({ error: "Some of these off days are not waiting for that step" }, { status: 409 })
    }

    const [first] = plan
    const dates = plan.map((row) => toIsoDate(row.date))

    // One notification per plan, not per day
    if (action === "verify") {
      try {
        const [guard] = await sql`SELECT first_name, last_name FROM guards WHERE id = ${first.guard_id}`
        const [requester] = await sql`SELECT first_name FROM users WHERE id = ${first.submitted_by}`
        await notifyOffDayRequest({
          stage: "approve",
          requestId: first.id,
          requesterName: requester?.first_name ?? "A coordinator",
          guardName: guard ? `${guard.first_name} ${guard.last_name}` : "A guard",
          reason: first.reason,
          dates,
        })
      } catch (error) {
        console.error("[guard-offs PATCH] operations manager notification failed", error)
      }
    }

    if (action === "approve") {
      try {
        const [guard] = await sql`SELECT first_name, last_name, email FROM guards WHERE id = ${first.guard_id}`
        if (guard?.email) {
          const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://centuriongrp.rw"
          const subjectDate = dates.length === 1
            ? new Date(dates[0]).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
            : `${dates.length} days`
          await sendEmail({
            to: guard.email,
            subject: `Day Off Scheduled — ${subjectDate}`,
            html: guardOffNotificationEmail({
              guardName: `${guard.first_name} ${guard.last_name}`,
              dates,
              reason: first.reason,
              notes: first.notes ?? undefined,
              portalUrl: `${appUrl}/guard-portal`,
            }),
          })
        }
      } catch (error) {
        console.error("[guard-offs PATCH] guard notification failed", error)
      }
    }

    return NextResponse.json({ updated: plan.length, offs: plan })
  } catch (error) {
    console.error("[guard-offs PATCH]", error)
    return NextResponse.json({ error: "Failed to update off day" }, { status: 500 })
  }
}
