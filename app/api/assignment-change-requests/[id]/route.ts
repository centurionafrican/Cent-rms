
import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { getSession } from "@/lib/auth"
import { isRosterManager } from "@/lib/db"
import {
  getUsersByRoles,
  notifyGuardAssignment,
} from "@/lib/notifications"
import {
  sendEmail,
  assignmentNotificationEmail,
  assignmentChangeRequestEmail,
  assignmentChangeApprovedEmail,
  assignmentChangedGuardEmail,
} from "@/lib/email"

type Action = "verify" | "approve" | "reject" | "execute"

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Always identify the user from the authenticated server session.
    const user = await getSession()

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      )
    }

    const { id } = await params
    const requestId = Number(id)

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return NextResponse.json(
        { error: "Invalid request ID" },
        { status: 400 }
      )
    }

    const body = await request.json()
    const action = body.action as Action
    const opsNotes =
      typeof body.ops_notes === "string"
        ? body.ops_notes.trim()
        : ""

    const isAdmin = user.role === "admin"
    const canManageRoster = isAdmin || isRosterManager(user)
    const canApprove =
      isAdmin || user.role === "operations_manager"

    const [changeRequest] = await sql`
      SELECT *
      FROM assignment_change_requests
      WHERE id = ${requestId}
    `

    if (!changeRequest) {
      return NextResponse.json(
        { error: "Request not found" },
        { status: 404 }
      )
    }

    // --------------------------------------------------
    // ROSTER MANAGER: VERIFY REQUEST
    // --------------------------------------------------
    if (action === "verify") {
      if (!canManageRoster) {
        return NextResponse.json(
          { error: "Only a Roster Manager or Admin can verify requests" },
          { status: 403 }
        )
      }

      if (changeRequest.status !== "pending") {
        return NextResponse.json(
          { error: "Only pending requests can be verified" },
          { status: 400 }
        )
      }

      if (changeRequest.roster_manager_verified) {
        return NextResponse.json(
          { error: "This request has already been verified" },
          { status: 409 }
        )
      }

      const [updated] = await sql`
        UPDATE assignment_change_requests
        SET
          roster_manager_verified = true,
          roster_manager_id = ${user.id},
          updated_at = NOW()
        WHERE id = ${requestId}
          AND status = 'pending'
          AND COALESCE(roster_manager_verified, false) = false
        RETURNING *
      `

      if (!updated) {
        return NextResponse.json(
          { error: "Request was already processed. Refresh and try again." },
          { status: 409 }
        )
      }

      // Notify Operations Managers (and Admins) that the request is ready for approval.
      try {
        const [details] = await sql`
          SELECT
            g.first_name || ' ' || g.last_name AS guard_name,
            s.name AS site_name,
            sh.name AS shift_name,
            a.date,
            acr.reason,
            u.first_name || ' ' || u.last_name AS coordinator_name,
            rg.first_name || ' ' || rg.last_name AS requested_guard_name
          FROM assignment_change_requests acr
          JOIN guards g ON g.id = acr.current_guard_id
          JOIN assignments a ON a.id = acr.assignment_id
          JOIN sites s ON s.id = a.site_id
          JOIN shifts sh ON sh.id = a.shift_id
          JOIN users u ON u.id = acr.requested_by
          LEFT JOIN guards rg ON rg.id = acr.requested_guard_id
          WHERE acr.id = ${requestId}
        `

        if (details) {
          const appUrl =
            process.env.NEXT_PUBLIC_APP_URL || "https://centuriongrp.rw"
          const approvers = await getUsersByRoles([
            "operations_manager",
            "admin",
          ])

          for (const approver of approvers) {
            try {
              await sendEmail({
                to: approver.email,
                subject: "Assignment Change Request — Action Required",
                html: assignmentChangeRequestEmail({
                  opsManagerName: `${approver.first_name} ${approver.last_name}`,
                  coordinatorName: details.coordinator_name,
                  guardName: details.guard_name,
                  siteName: details.site_name,
                  shiftName: details.shift_name,
                  date: details.date,
                  reason: details.reason,
                  requestedGuardName: details.requested_guard_name ?? undefined,
                  reviewUrl: `${appUrl}/dashboard/assignment-change-requests`,
                }),
              })
            } catch (emailError) {
              console.error("[ACR EMAIL]", approver.email, emailError)
            }
          }
        }
      } catch (notifyError) {
        console.error("[ACR] Verification notification failed:", notifyError)
      }

      return NextResponse.json(updated)
    }

    // --------------------------------------------------
    // OPERATIONS MANAGER: APPROVE OR REJECT
    // --------------------------------------------------
    if (action === "approve" || action === "reject") {
      if (!canApprove) {
        return NextResponse.json(
          { error: "Only an Operations Manager or Admin can approve or reject requests" },
          { status: 403 }
        )
      }

      if (changeRequest.status !== "pending") {
        return NextResponse.json(
          { error: "Request is not pending" },
          { status: 400 }
        )
      }

      // Admin can exercise full access.
      // Operations Managers must wait for Roster Manager verification.
      if (!isAdmin && !changeRequest.roster_manager_verified) {
        return NextResponse.json(
          { error: "The Roster Manager must verify this request first" },
          { status: 400 }
        )
      }

      const newStatus =
        action === "approve" ? "approved" : "rejected"

      const [updated] = await sql`
        UPDATE assignment_change_requests
        SET
          status = ${newStatus},
          ops_manager_id = ${user.id},
          ops_manager_at = NOW(),
          ops_notes = ${opsNotes || null},
          updated_at = NOW()
        WHERE id = ${requestId}
          AND status = 'pending'
          AND (
            roster_manager_verified = true
            OR ${isAdmin}
          )
        RETURNING *
      `

      if (!updated) {
        return NextResponse.json(
          { error: "Request could not be processed. Refresh and try again." },
          { status: 409 }
        )
      }

      // Approved requests go back to the Roster Manager to execute.
      if (newStatus === "approved") {
        try {
          const [details] = await sql`
            SELECT
              g.first_name || ' ' || g.last_name AS guard_name,
              s.name AS site_name,
              sh.name AS shift_name,
              a.date,
              u.first_name || ' ' || u.last_name AS coordinator_name
            FROM assignment_change_requests acr
            JOIN guards g ON g.id = acr.current_guard_id
            JOIN assignments a ON a.id = acr.assignment_id
            JOIN sites s ON s.id = a.site_id
            JOIN shifts sh ON sh.id = a.shift_id
            JOIN users u ON u.id = acr.requested_by
            WHERE acr.id = ${requestId}
          `

          if (details) {
            const appUrl =
              process.env.NEXT_PUBLIC_APP_URL || "https://centuriongrp.rw"
            const rosterManagers = await getUsersByRoles(["roster_manager"])

            for (const rm of rosterManagers) {
              try {
                await sendEmail({
                  to: rm.email,
                  subject: "Assignment Change Request Approved — Ready to Execute",
                  html: assignmentChangeApprovedEmail({
                    rosterManagerName: `${rm.first_name} ${rm.last_name}`,
                    coordinatorName: details.coordinator_name,
                    guardName: details.guard_name,
                    siteName: details.site_name,
                    shiftName: details.shift_name,
                    date: details.date,
                    opsNotes: opsNotes || undefined,
                    executeUrl: `${appUrl}/dashboard/assignment-change-requests`,
                  }),
                })
              } catch (emailError) {
                console.error("[ACR EMAIL]", rm.email, emailError)
              }
            }
          }
        } catch (notifyError) {
          console.error("[ACR] Approval notification failed:", notifyError)
        }
      }

      return NextResponse.json(updated)
    }

    // --------------------------------------------------
    // ROSTER MANAGER: EXECUTE APPROVED REQUEST
    // --------------------------------------------------
    if (action === "execute") {
      if (!canManageRoster) {
        return NextResponse.json(
          { error: "Only a Roster Manager or Admin can execute requests" },
          { status: 403 }
        )
      }

      if (changeRequest.status !== "approved") {
        return NextResponse.json(
          { error: "Request must be approved before execution" },
          { status: 400 }
        )
      }

      if (!changeRequest.requested_guard_id) {
        return NextResponse.json(
          { error: "No replacement guard was specified in this request" },
          { status: 400 }
        )
      }

      /*
       * IMPORTANT:
       * These updates happen in one PostgreSQL statement.
       * If the assignment cannot be updated, the request will
       * not be marked as executed.
       *
       * The existing assignment ID is preserved.
       * Existing attendance records and assignment history
       * are not deleted.
       */
      const result = await sql`
        WITH eligible AS (
          SELECT
            acr.id AS request_id,
            acr.assignment_id,
            acr.requested_guard_id
          FROM assignment_change_requests acr
          JOIN assignments a
            ON a.id = acr.assignment_id
          JOIN guards new_guard
            ON new_guard.id = acr.requested_guard_id
          WHERE acr.id = ${requestId}
            AND acr.status = 'approved'
            AND new_guard.status = 'active'
            AND NOT EXISTS (
              SELECT 1
              FROM assignments existing
              WHERE existing.guard_id = acr.requested_guard_id
                AND existing.date::date = a.date::date
                AND existing.id <> a.id
            )
        ),
        updated_assignment AS (
          UPDATE assignments a
          SET
            guard_id = e.requested_guard_id,
            updated_at = NOW()
          FROM eligible e
          WHERE a.id = e.assignment_id
          RETURNING
            a.id AS assignment_id,
            a.guard_id,
            a.site_id,
            a.shift_id,
            a.date,
            e.request_id
        ),
        updated_request AS (
          UPDATE assignment_change_requests acr
          SET
            status = 'executed',
            executed_by = ${user.id},
            executed_at = NOW(),
            updated_at = NOW()
          FROM updated_assignment ua
          WHERE acr.id = ua.request_id
            AND acr.status = 'approved'
          RETURNING acr.*
        )
        SELECT
          ur.*,
          ua.guard_id AS new_guard_id,
          ua.site_id,
          ua.shift_id,
          ua.date,
          g.first_name,
          g.last_name,
          g.email,
          g.phone,
          s.name AS site_name,
          sh.name AS shift_name,
          sh.start_time,
          sh.end_time
        FROM updated_request ur
        JOIN updated_assignment ua
          ON ua.request_id = ur.id
        JOIN guards g
          ON g.id = ua.guard_id
        JOIN sites s
          ON s.id = ua.site_id
        JOIN shifts sh
          ON sh.id = ua.shift_id
      `

      if (result.length === 0) {
        return NextResponse.json(
          {
            error:
              "Execution failed. Check that the replacement guard is active, has no other assignment on this date, and that the request is still approved.",
          },
          { status: 409 }
        )
      }

      const executed = result[0]
      const reqUrl = new URL(request.url)
      const baseUrl =
        process.env.NEXT_PUBLIC_APP_URL ||
        `${reqUrl.protocol}//${reqUrl.host}`
      const assignmentDate = String(executed.date).slice(0, 10)

      // Notify the replacement guard.
      try {
        if (executed.phone) {
          await notifyGuardAssignment(
            Number(executed.new_guard_id),
            executed.site_name,
            executed.shift_name,
            assignmentDate
          )
        }

        if (executed.email) {
          await sendEmail({
            to: executed.email,
            subject: `New Assignment — ${executed.site_name} on ${new Date(
              `${assignmentDate}T12:00:00`
            ).toLocaleDateString()}`,
            html: assignmentNotificationEmail({
              guardName: `${executed.first_name} ${executed.last_name}`,
              siteName: executed.site_name,
              shiftName: executed.shift_name,
              shiftStart: executed.start_time,
              shiftEnd: executed.end_time,
              date: assignmentDate,
              portalUrl: `${baseUrl}/guard-portal`,
            }),
          })
        }
      } catch (notifyError) {
        console.error("[ACR] Replacement guard notification failed:", notifyError)
      }

      // Notify the guard who was removed from the assignment.
      try {
        const [previousGuard] = await sql`
          SELECT first_name, last_name, email
          FROM guards
          WHERE id = ${Number(executed.current_guard_id)}
        `

        if (previousGuard?.email) {
          await sendEmail({
            to: previousGuard.email,
            subject: `Assignment Update — Removed from ${executed.site_name}`,
            html: assignmentChangedGuardEmail({
              guardName: `${previousGuard.first_name} ${previousGuard.last_name}`,
              siteName: executed.site_name,
              shiftName: executed.shift_name,
              date: assignmentDate,
              action: "removed",
              portalUrl: `${baseUrl}/guard-portal`,
            }),
          })
        }
      } catch (notifyError) {
        console.error("[ACR] Previous guard notification failed:", notifyError)
      }

      return NextResponse.json({
        ...executed,
        message: "Assignment successfully updated and request executed.",
      })
    }

    return NextResponse.json(
      { error: "Invalid action" },
      { status: 400 }
    )
  } catch (error) {
    console.error("[ACR] Error updating request:", error)

    return NextResponse.json(
      { error: "Failed to update assignment change request" },
      { status: 500 }
    )
  }
}

// --------------------------------------------------
// DELETE — CANCEL ASSIGNMENT CHANGE REQUEST
// --------------------------------------------------
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSession()

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      )
    }

    const { id } = await params
    const requestId = Number(id)

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return NextResponse.json(
        { error: "Invalid request ID" },
        { status: 400 }
      )
    }

    const isAdmin = user.role === "admin"

    // Users may cancel only their own pending requests.
    // Admin may cancel any request that has not been executed.
    const result = isAdmin
      ? await sql`
          DELETE FROM assignment_change_requests
          WHERE id = ${requestId}
            AND status <> 'executed'
          RETURNING *
        `
      : await sql`
          DELETE FROM assignment_change_requests
          WHERE id = ${requestId}
            AND requested_by = ${user.id}
            AND status = 'pending'
          RETURNING *
        `

    if (result.length === 0) {
      return NextResponse.json(
        {
          error:
            "Request not found or you do not have permission to cancel it.",
        },
        { status: 404 }
      )
    }

    return NextResponse.json({
      message: "Request cancelled successfully",
    })
  } catch (error) {
    console.error("[ACR] Error deleting request:", error)

    return NextResponse.json(
      { error: "Failed to cancel assignment change request" },
      { status: 500 }
    )
  }
}
