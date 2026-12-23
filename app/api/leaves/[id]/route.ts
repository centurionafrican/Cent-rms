import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { isRosterManager, sql } from "@/lib/db"
import { notifyApprovalRequest } from "@/lib/notifications"
import { sendEmail, leaveDecisionEmail } from "@/lib/email"

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const LEAVE_TYPES = new Set(["annual", "sick", "emergency", "maternity"])
const APPROVAL_STEPS = ["roster_manager", "ops_manager", "hr", "coceo"] as const

type ApprovalStep = (typeof APPROVAL_STEPS)[number]

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function canEditLeave(user: NonNullable<Awaited<ReturnType<typeof getSession>>>) {
  return user.role === "admin" || user.role === "hr" || isRosterManager(user)
}

function canApproveStep(user: NonNullable<Awaited<ReturnType<typeof getSession>>>, step: ApprovalStep) {
  if (user.role === "admin") return true
  if (step === "roster_manager") return isRosterManager(user)
  if (step === "ops_manager") return user.role === "operations_manager"
  if (step === "hr") return user.role === "hr"
  return user.role === "coceo"
}

function isValidId(value: string) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0
}

async function notifyGuardOfDecision(leaveId: number, approved: boolean, rejectionReason?: string) {
  try {
    const [guard] = await sql`
      SELECT g.first_name, g.last_name, g.email, lr.leave_type, lr.start_date, lr.end_date
      FROM leave_requests lr
      JOIN guards g ON g.id = lr.guard_id
      WHERE lr.id = ${leaveId}
    `

    if (!guard?.email) return

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://centuriongrp.rw"

    await sendEmail({
      to: guard.email,
      subject: approved ? "Leave Request Approved" : "Leave Request Rejected",
      html: leaveDecisionEmail({
        guardName: `${guard.first_name} ${guard.last_name}`,
        leaveType: guard.leave_type,
        startDate: String(guard.start_date).slice(0, 10),
        endDate: String(guard.end_date).slice(0, 10),
        approved,
        rejectionReason,
        portalUrl: `${appUrl}/guard-portal`,
      }),
    })
  } catch (error) {
    console.error("[leaves] Guard decision notification failed:", error)
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    if (!isValidId(id)) return NextResponse.json({ error: "Invalid leave request ID" }, { status: 400 })

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
    }
    const step = body.approval_step as ApprovalStep
    if (!APPROVAL_STEPS.includes(step)) {
      return NextResponse.json({ error: "Invalid approval step" }, { status: 400 })
    }
    if (typeof body.approved !== "boolean") {
      return NextResponse.json({ error: "Approval decision is required" }, { status: 400 })
    }
    if (!canApproveStep(session, step)) {
      return NextResponse.json({ error: "You cannot approve this step" }, { status: 403 })
    }

    const rejectionReason = typeof body.rejection_reason === "string" ? body.rejection_reason.trim() : ""
    if (!body.approved && !rejectionReason) {
      return NextResponse.json({ error: "A rejection reason is required" }, { status: 400 })
    }
    if (rejectionReason.length > 1000) {
      return NextResponse.json({ error: "Rejection reason must be 1,000 characters or fewer" }, { status: 400 })
    }

    const [leave] = await sql`SELECT * FROM leave_requests WHERE id = ${Number(id)}`
    if (!leave) return NextResponse.json({ error: "Leave request not found" }, { status: 404 })
    if (leave.status === "approved" || leave.status === "rejected") {
      return NextResponse.json({ error: "This leave request is already closed" }, { status: 409 })
    }
    const currentDecision = step === "roster_manager" ? leave.roster_manager_approved
      : step === "ops_manager" ? leave.ops_manager_approved
      : step === "hr" ? leave.hr_approved
      : leave.coceo_approved
    if (currentDecision !== null) {
      return NextResponse.json({ error: "This approval step has already been completed" }, { status: 409 })
    }
    if (step === "ops_manager" && leave.roster_manager_approved !== true) {
      return NextResponse.json({ error: "Roster Manager must approve first" }, { status: 400 })
    }
    if (step === "hr" && leave.ops_manager_approved !== true) {
      return NextResponse.json({ error: "Operations Manager must approve first" }, { status: 400 })
    }
    if (step === "coceo" && leave.hr_approved !== true) {
      return NextResponse.json({ error: "HR must approve first" }, { status: 400 })
    }

    if (!body.approved) {
      if (step === "roster_manager") {
        await sql`
          UPDATE leave_requests SET status = 'rejected', rejection_reason = ${rejectionReason},
            roster_manager_approved = false, roster_manager_id = ${session.id}, roster_manager_approved_at = NOW()
          WHERE id = ${Number(id)}
        `
      } else if (step === "ops_manager") {
        await sql`
          UPDATE leave_requests SET status = 'rejected', rejection_reason = ${rejectionReason},
            ops_manager_approved = false, ops_manager_approved_by = ${session.id}, ops_manager_approved_at = NOW()
          WHERE id = ${Number(id)}
        `
      } else if (step === "hr") {
        await sql`
          UPDATE leave_requests SET status = 'rejected', rejection_reason = ${rejectionReason},
            hr_approved = false, hr_approved_by = ${session.id}, hr_approved_at = NOW()
          WHERE id = ${Number(id)}
        `
      } else {
        await sql`
          UPDATE leave_requests SET status = 'rejected', rejection_reason = ${rejectionReason},
            coceo_approved = false, coceo_approved_by = ${session.id}, coceo_approved_at = NOW()
          WHERE id = ${Number(id)}
        `
      }
      const [updated] = await sql`SELECT * FROM leave_requests WHERE id = ${Number(id)}`
      await notifyGuardOfDecision(Number(id), false, rejectionReason)
      return NextResponse.json({ leave: updated })
    }

    if (step === "roster_manager") {
      await sql`
        UPDATE leave_requests SET roster_manager_approved = true, roster_manager_id = ${session.id},
          roster_manager_approved_at = NOW()
        WHERE id = ${Number(id)}
      `
    } else if (step === "ops_manager") {
      await sql`
        UPDATE leave_requests SET ops_manager_approved = true, ops_manager_approved_by = ${session.id},
          ops_manager_approved_at = NOW()
        WHERE id = ${Number(id)}
      `
    } else if (step === "hr") {
      await sql`
        UPDATE leave_requests SET hr_approved = true, hr_approved_by = ${session.id}, hr_approved_at = NOW()
        WHERE id = ${Number(id)}
      `
    } else {
      await sql`
        UPDATE leave_requests SET coceo_approved = true, coceo_approved_by = ${session.id},
          coceo_approved_at = NOW(), status = 'approved', reviewed_by = ${session.id}, reviewed_at = NOW()
        WHERE id = ${Number(id)}
      `
    }

    if (step !== "coceo") {
      const nextRole = step === "roster_manager" ? "operations_manager" : step === "ops_manager" ? "hr" : "coceo"
      const [guardInfo] = await sql`
        SELECT g.first_name || ' ' || g.last_name AS name, lr.leave_type, lr.start_date, lr.end_date
        FROM leave_requests lr JOIN guards g ON g.id = lr.guard_id WHERE lr.id = ${Number(id)}
      `
      if (guardInfo) {
        try {
          await notifyApprovalRequest(
            "leave",
            Number(id),
            nextRole,
            guardInfo.name,
            `${guardInfo.leave_type} leave from ${new Date(guardInfo.start_date).toLocaleDateString()} to ${new Date(guardInfo.end_date).toLocaleDateString()}`
          )
        } catch (notifyError) {
          console.error("[leaves] Approval notification failed:", notifyError)
        }
      }
    } else {
      await notifyGuardOfDecision(Number(id), true)
    }

    const [updated] = await sql`SELECT * FROM leave_requests WHERE id = ${Number(id)}`
    return NextResponse.json({ leave: updated })
  } catch (error) {
    console.error("Error updating leave request:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (!canEditLeave(session)) return NextResponse.json({ error: "You cannot edit leave requests" }, { status: 403 })

    const { id } = await params
    if (!isValidId(id)) return NextResponse.json({ error: "Invalid leave request ID" }, { status: 400 })
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
    }
    const { leave_type, start_date, end_date } = body
    const reason = typeof body.reason === "string" ? body.reason.trim() : ""

    if (!LEAVE_TYPES.has(leave_type)) return NextResponse.json({ error: "Invalid leave type" }, { status: 400 })
    if (!isValidDate(start_date) || !isValidDate(end_date) || end_date < start_date) {
      return NextResponse.json({ error: "Enter a valid date range" }, { status: 400 })
    }
    if (reason.length > 2000) return NextResponse.json({ error: "Reason must be 2,000 characters or fewer" }, { status: 400 })

    const [existing] = await sql`SELECT id, status FROM leave_requests WHERE id = ${Number(id)}`
    if (!existing) return NextResponse.json({ error: "Leave request not found" }, { status: 404 })
    if (existing.status === "approved") {
      return NextResponse.json({ error: "Cannot edit an approved leave request" }, { status: 400 })
    }

    const [updated] = await sql`
      UPDATE leave_requests SET
        leave_type = ${leave_type}, start_date = ${start_date}::date, end_date = ${end_date}::date,
        reason = ${reason || null}, status = 'pending', rejection_reason = NULL,
        roster_manager_approved = NULL, roster_manager_id = NULL, roster_manager_approved_at = NULL,
        ops_manager_approved = NULL, ops_manager_approved_by = NULL, ops_manager_approved_at = NULL,
        hr_approved = NULL, hr_approved_by = NULL, hr_approved_at = NULL,
        coceo_approved = NULL, coceo_approved_by = NULL, coceo_approved_at = NULL,
        reviewed_by = NULL, reviewed_at = NULL
      WHERE id = ${Number(id)}
      RETURNING *
    `
    return NextResponse.json({ leave: updated })
  } catch (error) {
    console.error("Error editing leave request:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (session.role !== "admin" && !isRosterManager(session)) {
      return NextResponse.json({ error: "You cannot delete leave requests" }, { status: 403 })
    }

    const { id } = await params
    if (!isValidId(id)) return NextResponse.json({ error: "Invalid leave request ID" }, { status: 400 })
    const [existing] = await sql`SELECT id FROM leave_requests WHERE id = ${Number(id)}`
    if (!existing) return NextResponse.json({ error: "Leave request not found" }, { status: 404 })

    await sql`DELETE FROM leave_requests WHERE id = ${Number(id)}`
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting leave request:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
