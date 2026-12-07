import { NextResponse } from "next/server"
import { sql, isRosterManager, type User } from "@/lib/db"
import { getSession } from "@/lib/auth"
import { sendEmail, guardOffNotificationEmail } from "@/lib/email"
import { notifyOffDayRequest } from "@/lib/notifications"

type OffAction = "verify" | "approve" | "reject"
const ACTIONS: OffAction[] = ["verify", "approve", "reject"]

function canPerform(user: User, action: OffAction): boolean {
  if (user.role === "admin") return true
  if (action === "verify") return isRosterManager(user)
  if (action === "approve") return user.role === "operations_manager"
  return isRosterManager(user) || user.role === "operations_manager"
}

// PATCH — verify (Roster Manager), approve (Operations Manager), or reject an off day
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSession()
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    const offId = Number(id)
    const body = await request.json()
    const action = body?.action as OffAction

    if (!Number.isInteger(offId) || offId <= 0 || !ACTIONS.includes(action)) {
      return NextResponse.json({ error: "A valid off day and action are required" }, { status: 400 })
    }
    if (!canPerform(user, action)) {
      return NextResponse.json({ error: "Your role cannot perform this step" }, { status: 403 })
    }

    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) || null : null

    const [updated] = action === "verify"
      ? await sql`
          UPDATE guard_offs SET status = 'verified', verified_by = ${user.id}, verified_at = NOW()
          WHERE id = ${offId} AND status = 'pending_verification'
          RETURNING *`
      : action === "approve"
        ? await sql`
            UPDATE guard_offs SET status = 'approved', approved_by = ${user.id}, approved_at = NOW()
            WHERE id = ${offId} AND status = 'verified'
            RETURNING *`
        : await sql`
            UPDATE guard_offs SET status = 'rejected', rejection_reason = ${reason}
            WHERE id = ${offId} AND status IN ('pending_verification', 'verified')
            RETURNING *`

    if (!updated) {
      return NextResponse.json({ error: "This off day is not waiting for that step" }, { status: 409 })
    }

    if (action === "verify") {
      try {
        const [guard] = await sql`SELECT first_name, last_name FROM guards WHERE id = ${updated.guard_id}`
        const [requester] = await sql`SELECT first_name FROM users WHERE id = ${updated.submitted_by}`
        await notifyOffDayRequest({
          stage: "approve",
          requestId: updated.id,
          requesterName: requester?.first_name ?? "A coordinator",
          guardName: guard ? `${guard.first_name} ${guard.last_name}` : "A guard",
          reason: updated.reason,
          dates: [new Date(updated.date).toISOString().split("T")[0]],
        })
      } catch (error) {
        console.error("[guard-offs PATCH] operations manager notification failed", error)
      }
    }

    if (action === "approve") {
      const [guard] = await sql`SELECT first_name, last_name, email FROM guards WHERE id = ${updated.guard_id}`
      if (guard?.email) {
        try {
          const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://centuriongrp.rw"
          await sendEmail({
            to: guard.email,
            subject: `Day Off Scheduled — ${new Date(updated.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`,
            html: guardOffNotificationEmail({
              guardName: `${guard.first_name} ${guard.last_name}`,
              date: updated.date,
              reason: updated.reason,
              notes: updated.notes ?? undefined,
              portalUrl: `${appUrl}/guard-portal`,
            }),
          })
        } catch (error) {
          console.error("[guard-offs PATCH] guard notification failed", error)
        }
      }
    }

    return NextResponse.json(updated)
  } catch (error) {
    console.error("[guard-offs PATCH]", error)
    return NextResponse.json({ error: "Failed to update off day" }, { status: 500 })
  }
}
