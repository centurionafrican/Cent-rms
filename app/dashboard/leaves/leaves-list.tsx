
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Plus,
  CalendarX,
  Search,
  Check,
  X,
  Clock,
  CircleCheck,
  CircleX,
  Trash2,
  Info,
  Printer,
  Pencil,
} from "lucide-react"
import { toast } from "sonner"
import { countWorkingDays } from "@/lib/working-days"
import {
  openPrintReport,
  type PrintField,
  type PrintSignatory,
} from "@/lib/print-report"
import { PrintAttachmentsPanel } from "@/components/print-attachments-panel"
import {
  ROWS_PER_PAGE,
  ShowMoreFooter,
} from "@/components/show-more-footer"

interface LeaveRequest {
  id: number
  guard_id: number
  leave_type: string
  start_date: string
  end_date: string
  reason: string
  rejection_reason: string | null
  status: string
  reviewed_by: number | null
  reviewed_at: string | null
  created_at: string
  guard_name: string
  guard_phone: string
  guard_province: string | null
  reviewed_by_name: string | null
  roster_manager_approved: boolean | null
  roster_manager_id: number | null
  roster_manager_approved_at: string | null
  roster_manager_name: string | null
  ops_manager_approved: boolean | null
  ops_manager_approved_by: number | null
  ops_manager_approved_at: string | null
  ops_manager_name: string | null
  hr_approved: boolean | null
  hr_approved_by: number | null
  hr_approved_at: string | null
  hr_name: string | null
  coceo_approved: boolean | null
  coceo_approved_by: number | null
  coceo_approved_at: string | null
  coceo_name: string | null
}

interface Guard {
  id: number
  first_name: string
  last_name: string
}

interface LeavesListProps {
  initialLeaves: LeaveRequest[]
  guards: Guard[]
  currentUserRole: string
  currentUserCanEdit: boolean
}

// Returns the signature image belonging to a known approver.
// These paths must match files inside the public folder.
function getApprovalSignature(
  approverName: string | null,
  step: string
): string | undefined {
  const normalizedNameParts =
    approverName?.toLowerCase().split(/[^a-z]+/).filter(Boolean) ?? []

  if (step === "hr" && normalizedNameParts.includes("lise")) {
    return "/signatures/lise-signature.png"
  }

  if (normalizedNameParts.includes("josette")) {
    return "/signatures/josette-signature.png"
  }

  if (normalizedNameParts.includes("laurent")) {
    return "/signatures/laurent-gasana.png"
  }

  if (normalizedNameParts.includes("patrick")) {
    return "/signatures/patrick-gasana.png"
  }

  return undefined
}

function ApprovalStep({
  label,
  approved,
  approverName,
  approvedAt,
  isNext,
  onApprove,
  onReject,
}: {
  label: string
  approved: boolean | null
  approverName: string | null
  approvedAt: string | null
  isNext: boolean
  onApprove?: () => void
  onReject?: () => void
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-2">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="flex items-center gap-1.5">
                {approved === true ? (
                  <CircleCheck className="h-5 w-5 text-green-600 flex-shrink-0" />
                ) : approved === false ? (
                  <CircleX className="h-5 w-5 text-red-600 flex-shrink-0" />
                ) : (
                  <Clock className="h-5 w-5 text-muted-foreground/40 flex-shrink-0" />
                )}

                <span
                  className={`text-xs whitespace-nowrap ${
                    approved === true
                      ? "text-green-700 font-medium"
                      : approved === false
                        ? "text-red-700 font-medium"
                        : "text-muted-foreground"
                  }`}
                >
                  {label}
                </span>
              </div>
            </TooltipTrigger>

            <TooltipContent>
              {approved === true ? (
                <span>
                  Approved by {approverName || "Unknown"} on{" "}
                  {approvedAt
                    ? new Date(approvedAt).toLocaleString()
                    : "N/A"}
                </span>
              ) : approved === false ? (
                <span>Rejected by {approverName || "Unknown"}</span>
              ) : (
                <span>Pending {label} approval</span>
              )}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>

        {isNext && approved === null && onApprove && (
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="h-6 w-6 p-0 text-green-600 hover:text-green-700 hover:bg-green-50"
              onClick={onApprove}
              aria-label={`Approve ${label}`}
            >
              <Check className="h-3.5 w-3.5" />
            </Button>

            <Button
              size="sm"
              variant="ghost"
              className="h-6 w-6 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
              onClick={onReject}
              aria-label={`Reject ${label}`}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>

      {/* Handwritten signatures are intentionally hidden on the dashboard. */}
    </div>
  )
}

export function LeavesList({
  initialLeaves,
  guards,
  currentUserRole,
  currentUserCanEdit,
}: LeavesListProps) {
  const router = useRouter()

  const [leaves, setLeaves] = useState<LeaveRequest[]>(initialLeaves)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [visibleCount, setVisibleCount] = useState(ROWS_PER_PAGE)
  const [editingLeave, setEditingLeave] = useState<LeaveRequest | null>(null)
  const [editLoading, setEditLoading] = useState(false)

  const [editFormData, setEditFormData] = useState({
    leave_type: "",
    start_date: "",
    end_date: "",
    reason: "",
  })

  const [rejectingLeave, setRejectingLeave] = useState<{
    id: number
    step: string
  } | null>(null)

  const [rejectionReason, setRejectionReason] = useState("")
  const [rejectLoading, setRejectLoading] = useState(false)

  const [formData, setFormData] = useState({
    guard_id: "",
    leave_type: "",
    start_date: "",
    end_date: "",
    reason: "",
  })

  async function handleBulkDelete() {
    if (
      !confirm(
        `Delete ${selectedIds.size} selected leave request(s)? This cannot be undone.`
      )
    ) {
      return
    }

    setBulkDeleting(true)

    try {
      const res = await fetch("/api/leaves/bulk-delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: Array.from(selectedIds),
        }),
      })

      if (res.ok) {
        setLeaves((prev) =>
          prev.filter((leave) => !selectedIds.has(leave.id))
        )

        setSelectedIds(new Set())
        router.refresh()
      } else {
        const result = await res.json()
        toast.error(result.error || "Could not delete selected requests")
      }
    } catch (error) {
      console.error(error)
      toast.error("Could not delete selected requests")
    } finally {
      setBulkDeleting(false)
    }
  }

  function toggleSelect(id: number) {
    setSelectedIds((prev) => {
      const updated = new Set(prev)

      if (updated.has(id)) {
        updated.delete(id)
      } else {
        updated.add(id)
      }

      return updated
    })
  }

  function toggleSelectAll() {
    if (selectedIds.size === filteredLeaves.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(
        new Set(filteredLeaves.map((leave) => leave.id))
      )
    }
  }

  const filteredLeaves = leaves.filter((leave) => {
    if (!shouldShowLeave(leave)) return false

    const matchesSearch = leave.guard_name
      .toLowerCase()
      .includes(search.toLowerCase())

    const matchesStatus =
      statusFilter === "all" || leave.status === statusFilter

    return matchesSearch && matchesStatus
  })

  const visibleLeaves = filteredLeaves.slice(0, visibleCount)

  async function handleSubmit() {
    if (
      !formData.guard_id ||
      !formData.leave_type ||
      !formData.start_date ||
      !formData.end_date
    ) {
      return
    }

    setLoading(true)

    try {
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })

      if (res.ok) {
        setIsDialogOpen(false)
        resetForm()
        await refreshLeaves()
        toast.success("Leave request submitted")
      } else {
        const result = await res.json()
        toast.error(result.error || "Could not submit leave request")
      }
    } catch (error) {
      console.error("Failed to create leave request:", error)
      toast.error("Could not submit leave request")
    } finally {
      setLoading(false)
    }
  }

  function resetForm() {
    setFormData({
      guard_id: "",
      leave_type: "",
      start_date: "",
      end_date: "",
      reason: "",
    })
  }

  async function refreshLeaves() {
    const data = await fetch("/api/leaves").then((response) =>
      response.json()
    )

    setLeaves(data.leaves || [])
    router.refresh()
  }

  async function handleApproval(
    id: number,
    step: string,
    approved: boolean,
    reason?: string
  ) {
    try {
      const res = await fetch(`/api/leaves/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approval_step: step,
          approved,
          rejection_reason: reason,
        }),
      })

      if (!res.ok) {
        const error = await res.json()
        toast.error(error.error || "Failed to process approval")
        return false
      }

      await refreshLeaves()
      return true
    } catch (error) {
      console.error("Failed to process approval:", error)
      toast.error("Failed to process approval")
      return false
    }
  }

  function openEditDialog(leave: LeaveRequest) {
    setEditingLeave(leave)

    setEditFormData({
      leave_type: leave.leave_type,
      start_date: leave.start_date.slice(0, 10),
      end_date: leave.end_date.slice(0, 10),
      reason: leave.reason ?? "",
    })
  }

  async function handleEditSave() {
    if (!editingLeave) return

    setEditLoading(true)

    try {
      const response = await fetch(
        `/api/leaves/${editingLeave.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(editFormData),
        }
      )

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || "Could not update leave")
      }

      await refreshLeaves()
      setEditingLeave(null)
      toast.success("Leave request updated")
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update leave"
      )
    } finally {
      setEditLoading(false)
    }
  }

  async function handleRejectionSubmit() {
    if (!rejectingLeave || !rejectionReason.trim()) return

    setRejectLoading(true)

    const saved = await handleApproval(
      rejectingLeave.id,
      rejectingLeave.step,
      false,
      rejectionReason.trim()
    )

    if (saved) {
      setRejectingLeave(null)
      setRejectionReason("")
      toast.success("Leave request rejected")
    }

    setRejectLoading(false)
  }

  function getDays(start: string, end: string) {
    return countWorkingDays(start, end)
  }

  function formatLeaveDate(value: string) {
    return new Date(value).toLocaleDateString("en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })
  }

  // Collect only the people who actually approved at least one
  // of the leave requests being printed.

  // Collect only the Operations Manager, HR and CO-CEO
  // who actually approved at least one of the printed leave requests.
  // Roster Manager approval remains in the system but is excluded from printing.
  function getLeaveSignatories(
    requests: LeaveRequest[]
  ): PrintSignatory[] {
    const signatories = new Map<string, PrintSignatory>()

    const steps = [
      {
        field: "ops_manager_approved",
        nameField: "ops_manager_name",
        title: "Operations Manager",
        step: "ops_manager",
      },
      {
        field: "hr_approved",
        nameField: "hr_name",
        title: "Human Resource",
        step: "hr",
      },
      {
        field: "coceo_approved",
        nameField: "coceo_name",
        title: "CO-CEO",
        step: "coceo",
      },
    ] as const

    for (const leave of requests) {
      for (const step of steps) {
        const approved = leave[step.field]
        const name = leave[step.nameField]

        if (approved !== true || !name) continue

        const key = `${step.title}:${name.trim().toLowerCase()}`

        if (!signatories.has(key)) {
          signatories.set(key, {
            name,
            title: step.title,
            signature: getApprovalSignature(name, step.step),
          })
        }
      }
    }

    return Array.from(signatories.values())
  }

  function printLeaveRequests(
    requests: LeaveRequest[],
    options: {
      title: string
      subtitle: string
      fields: PrintField[]
    }
  ) {
    if (requests.length === 0) {
      toast.info("No approved leave requests to print")
      return
    }

    const totalApprovedDays = requests.reduce(
      (sum, leave) =>
        sum + getDays(leave.start_date, leave.end_date),
      0
    )

    const printed = openPrintReport({
      ...options,

      // Only actual approvers are included in the print signature section.
      signatories: getLeaveSignatories(requests),

      headers: [
        "Employee",
        "Location",
        "Leave Type",
        "Start Date",
        "End Date",
        "Approved Days",
        "Approved By",
        "Approved On",
      ],

      rows: requests.map((leave) => [
        leave.guard_name,
        leave.guard_province ?? "-",
        leave.leave_type.charAt(0).toUpperCase() +
          leave.leave_type.slice(1),
        formatLeaveDate(leave.start_date),
        formatLeaveDate(leave.end_date),
        String(getDays(leave.start_date, leave.end_date)),
        leave.coceo_name ?? leave.reviewed_by_name ?? "-",
        formatLeaveDate(
          leave.coceo_approved_at ??
            leave.reviewed_at ??
            leave.end_date
        ),
      ]),

      totals: [
        {
          label: "Approved requests",
          value: String(requests.length),
        },
        {
          label: "Total Approved Days",
          value: String(totalApprovedDays),
        },
      ],
    })

    if (!printed) {
      toast.error("Allow pop-ups for this site to print")
    }
  }

  function printApprovedLeaves() {
    const approvedLeaves = leaves.filter(
      (leave) =>
        shouldShowLeave(leave) &&
        getOverallStatus(leave).label === "Approved" &&
        leave.guard_name
          .toLowerCase()
          .includes(search.toLowerCase())
    )

    printLeaveRequests(approvedLeaves, {
      title: "Approved Leave Requests",
      subtitle:
        "Leave requests approved through the full approval chain",
      fields: [
        {
          label: "Search",
          value: search.trim() || "None",
        },
      ],
    })
  }

  function printGuardLeaves(
    guardId: number,
    guardName: string
  ) {
    const guardLeaves = leaves.filter(
      (leave) =>
        leave.guard_id === guardId &&
        shouldShowLeave(leave) &&
        getOverallStatus(leave).label === "Approved"
    )

    printLeaveRequests(guardLeaves, {
      title: "Approved Leave Requests",
      subtitle: `Leave requests approved for ${guardName}`,
      fields: [
        {
          label: "Employee",
          value: guardName,
        },
      ],
    })
  }

  // Determine what step the user can approve based on their role.
  function canApproveStep(
    leave: LeaveRequest,
    step: string
  ): boolean {
    if (
      leave.status === "rejected" ||
      leave.status === "approved"
    ) {
      return false
    }

    const isAdmin = currentUserRole === "admin"

    if (
      step === "roster_manager" &&
      (currentUserRole === "roster_manager" || isAdmin) &&
      leave.roster_manager_approved === null
    ) {
      return true
    }

    if (
      step === "ops_manager" &&
      (currentUserRole === "operations_manager" || isAdmin) &&
      leave.roster_manager_approved === true &&
      leave.ops_manager_approved === null
    ) {
      return true
    }

    if (
      step === "hr" &&
      (currentUserRole === "hr" || isAdmin) &&
      leave.ops_manager_approved === true &&
      leave.hr_approved === null
    ) {
      return true
    }

    if (
      step === "coceo" &&
      (currentUserRole === "coceo" || isAdmin) &&
      leave.hr_approved === true &&
      leave.coceo_approved === null
    ) {
      return true
    }

    return false
  }

  // Determine which leaves the user should see based on their role.
  function shouldShowLeave(leave: LeaveRequest): boolean {
    if (currentUserRole === "operations_manager") return true
    if (currentUserRole === "hr") return true
    if (currentUserRole === "coceo") return true
    if (currentUserRole === "ceo") return true
    if (currentUserRole === "roster_manager") return true
    if (currentUserRole === "admin") return true

    return true
  }

  function getOverallStatus(leave: LeaveRequest) {
    if (leave.status === "rejected") {
      return {
        label: "Rejected",
        color: "bg-red-100 text-red-700 border-red-200",
      }
    }

    if (leave.status === "approved") {
      return {
        label: "Approved",
        color: "bg-green-100 text-green-700 border-green-200",
      }
    }

    if (leave.coceo_approved === true) {
      return {
        label: "Approved",
        color: "bg-green-100 text-green-700 border-green-200",
      }
    }

    if (leave.hr_approved === true) {
      return {
        label: "Awaiting Co-CEO",
        color: "bg-purple-100 text-purple-700 border-purple-200",
      }
    }

    if (leave.ops_manager_approved === true) {
      return {
        label: "Awaiting HR",
        color: "bg-blue-100 text-blue-700 border-blue-200",
      }
    }

    if (leave.roster_manager_approved === true) {
      return {
        label: "Awaiting Ops Mgr",
        color: "bg-cyan-100 text-cyan-700 border-cyan-200",
      }
    }

    return {
      label: "Awaiting Roster Mgr",
      color: "bg-amber-100 text-amber-700 border-amber-200",
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />

            <Input
              placeholder="Search by guard name..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Select
            value={statusFilter}
            onValueChange={setStatusFilter}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Filter status" />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {(currentUserRole === "coordinator" ||
          currentUserRole === "roster_manager" ||
          currentUserRole === "admin") && (
          <div className="flex items-center gap-2">
            {(currentUserRole === "roster_manager" ||
              currentUserRole === "admin") &&
              selectedIds.size > 0 && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleBulkDelete}
                  disabled={bulkDeleting}
                >
                  <Trash2 className="h-4 w-4 mr-1" />

                  {bulkDeleting
                    ? "Deleting..."
                    : `Delete (${selectedIds.size})`}
                </Button>
              )}

            <Dialog
              open={isDialogOpen}
              onOpenChange={(open) => {
                setIsDialogOpen(open)
                if (!open) resetForm()
              }}
            >
              <DialogTrigger asChild>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Request Leave
                </Button>
              </DialogTrigger>

              <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                  <DialogTitle>Request Leave</DialogTitle>
                  <DialogDescription>
                    Submit a leave request for an employee.
                  </DialogDescription>
                </DialogHeader>

                <div className="grid gap-4 py-4">
                  <div className="grid gap-2">
                    <Label>Employee *</Label>

                    <Select
                      value={formData.guard_id}
                      onValueChange={(value) =>
                        setFormData({
                          ...formData,
                          guard_id: value,
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select employee" />
                      </SelectTrigger>

                      <SelectContent>
                        {guards.map((guard) => (
                          <SelectItem
                            key={guard.id}
                            value={String(guard.id)}
                          >
                            {guard.first_name} {guard.last_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-2">
                    <Label>Leave Type *</Label>

                    <Select
                      value={formData.leave_type}
                      onValueChange={(value) =>
                        setFormData({
                          ...formData,
                          leave_type: value,
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select leave type" />
                      </SelectTrigger>

                      <SelectContent>
                        <SelectItem value="annual">
                          Annual Leave
                        </SelectItem>
                        <SelectItem value="sick">
                          Sick Leave
                        </SelectItem>
                        <SelectItem value="emergency">
                          Emergency Leave
                        </SelectItem>
                        <SelectItem value="maternity">
                          Maternity Leave
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label>Start Date *</Label>

                      <Input
                        type="date"
                        value={formData.start_date}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            start_date: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="grid gap-2">
                      <Label>End Date *</Label>

                      <Input
                        type="date"
                        value={formData.end_date}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            end_date: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  {formData.start_date &&
                    formData.end_date &&
                    formData.end_date >= formData.start_date && (
                      <div className="flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2 text-sm">
                        <Info className="h-4 w-4 text-muted-foreground shrink-0" />

                        <span className="text-muted-foreground">
                          Working days (excl. weekends &amp; public holidays):{" "}
                          <strong className="text-foreground">
                            {countWorkingDays(
                              formData.start_date,
                              formData.end_date
                            )}{" "}
                            day
                            {countWorkingDays(
                              formData.start_date,
                              formData.end_date
                            ) !== 1
                              ? "s"
                              : ""}
                          </strong>
                        </span>
                      </div>
                    )}

                  <div className="grid gap-2">
                    <Label>Reason</Label>

                    <Textarea
                      value={formData.reason}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          reason: e.target.value,
                        })
                      }
                      placeholder="Reason for leave..."
                      rows={3}
                    />
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    Cancel
                  </Button>

                  <Button
                    onClick={handleSubmit}
                    disabled={
                      loading ||
                      !formData.guard_id ||
                      !formData.leave_type ||
                      !formData.start_date ||
                      !formData.end_date
                    }
                  >
                    {loading ? "Submitting..." : "Submit Request"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}
      </div>

      <PrintAttachmentsPanel
        scope="leaves"
        guards={guards}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
          <CardTitle className="flex items-center gap-2">
            <CalendarX className="h-5 w-5" />
            Leave Requests ({filteredLeaves.length})
          </CardTitle>

          <Button
            variant="outline"
            size="sm"
            onClick={printApprovedLeaves}
          >
            <Printer className="mr-2 h-4 w-4" />
            Print Approved
          </Button>
        </CardHeader>

        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={
                      filteredLeaves.length > 0 &&
                      selectedIds.size === filteredLeaves.length
                    }
                    onCheckedChange={toggleSelectAll}
                    aria-label="Select all"
                  />
                </TableHead>

                <TableHead>Employee</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Working Days</TableHead>
                <TableHead>Roster Mgr</TableHead>
                <TableHead>Ops Manager</TableHead>
                <TableHead>HR</TableHead>
                <TableHead>Co-CEO</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {filteredLeaves.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={11}
                    className="text-center text-muted-foreground py-8"
                  >
                    No leave requests found.
                  </TableCell>
                </TableRow>
              ) : (
                visibleLeaves.map((leave) => {
                  const overall = getOverallStatus(leave)

                  return (
                    <TableRow
                      key={leave.id}
                      className={
                        selectedIds.has(leave.id)
                          ? "bg-muted/50"
                          : ""
                      }
                    >
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.has(leave.id)}
                          onCheckedChange={() =>
                            toggleSelect(leave.id)
                          }
                          aria-label={`Select leave for ${leave.guard_name}`}
                        />
                      </TableCell>

                      <TableCell>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-medium">
                              {leave.guard_name}
                            </p>

                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 shrink-0 text-muted-foreground"
                              onClick={() =>
                                printGuardLeaves(
                                  leave.guard_id,
                                  leave.guard_name
                                )
                              }
                              aria-label={`Print approved leave for ${leave.guard_name}`}
                              title="Print this employee's approved leave"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </Button>

                            {currentUserCanEdit &&
                              leave.status !== "approved" && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 shrink-0 text-muted-foreground"
                                  onClick={() =>
                                    openEditDialog(leave)
                                  }
                                  aria-label={`Edit leave request for ${leave.guard_name}`}
                                  title="Edit leave request"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                          </div>

                          <p className="text-xs text-muted-foreground">
                            {leave.guard_phone}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell className="text-sm">
                        {leave.guard_province ?? "—"}
                      </TableCell>

                      <TableCell>
                        <Badge
                          variant="outline"
                          className="capitalize"
                        >
                          {leave.leave_type}
                        </Badge>
                      </TableCell>

                      <TableCell>
                        <div className="text-sm">
                          {new Date(
                            leave.start_date
                          ).toLocaleDateString()}{" "}
                          -{" "}
                          {new Date(
                            leave.end_date
                          ).toLocaleDateString()}
                        </div>
                      </TableCell>

                      <TableCell>
                        {getDays(
                          leave.start_date,
                          leave.end_date
                        )}
                      </TableCell>

                      <TableCell>
                        <ApprovalStep
                          label="Roster Mgr"
                          approved={leave.roster_manager_approved}
                          approverName={leave.roster_manager_name}
                          approvedAt={leave.roster_manager_approved_at}
                          isNext={canApproveStep(
                            leave,
                            "roster_manager"
                          )}
                          onApprove={() =>
                            handleApproval(
                              leave.id,
                              "roster_manager",
                              true
                            )
                          }
                          onReject={() => {
                            setRejectingLeave({
                              id: leave.id,
                              step: "roster_manager",
                            })
                            setRejectionReason("")
                          }}
                        />
                      </TableCell>

                      <TableCell>
                        <ApprovalStep
                          label="Ops Manager"
                          approved={leave.ops_manager_approved}
                          approverName={leave.ops_manager_name}
                          approvedAt={leave.ops_manager_approved_at}
                          isNext={canApproveStep(
                            leave,
                            "ops_manager"
                          )}
                          onApprove={() =>
                            handleApproval(
                              leave.id,
                              "ops_manager",
                              true
                            )
                          }
                          onReject={() => {
                            setRejectingLeave({
                              id: leave.id,
                              step: "ops_manager",
                            })
                            setRejectionReason("")
                          }}
                        />
                      </TableCell>

                      <TableCell>
                        <ApprovalStep
                          label="HR"
                          approved={leave.hr_approved}
                          approverName={leave.hr_name}
                          approvedAt={leave.hr_approved_at}
                          isNext={canApproveStep(leave, "hr")}
                          onApprove={() =>
                            handleApproval(
                              leave.id,
                              "hr",
                              true
                            )
                          }
                          onReject={() => {
                            setRejectingLeave({
                              id: leave.id,
                              step: "hr",
                            })
                            setRejectionReason("")
                          }}
                        />
                      </TableCell>

                      <TableCell>
                        <ApprovalStep
                          label="Co-CEO"
                          approved={leave.coceo_approved}
                          approverName={leave.coceo_name}
                          approvedAt={leave.coceo_approved_at}
                          isNext={canApproveStep(
                            leave,
                            "coceo"
                          )}
                          onApprove={() =>
                            handleApproval(
                              leave.id,
                              "coceo",
                              true
                            )
                          }
                          onReject={() => {
                            setRejectingLeave({
                              id: leave.id,
                              step: "coceo",
                            })
                            setRejectionReason("")
                          }}
                        />
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <Badge
                            variant="outline"
                            className={overall.color}
                          >
                            {overall.label}
                          </Badge>

                          {leave.rejection_reason && (
                            <p className="max-w-48 text-xs text-muted-foreground">
                              {leave.rejection_reason}
                            </p>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>

        <ShowMoreFooter
          shown={visibleLeaves.length}
          total={filteredLeaves.length}
          onShowMore={() =>
            setVisibleCount(
              (count) => count + ROWS_PER_PAGE
            )
          }
        />
      </Card>

      {/* Edit Leave Request Dialog */}
      <Dialog
        open={Boolean(editingLeave)}
        onOpenChange={(open) => {
          if (!open) setEditingLeave(null)
        }}
      >
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Edit Leave Request</DialogTitle>
            <DialogDescription>
              Saving changes restarts the approval workflow for this request.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-leave-type">
                Leave type
              </Label>

              <Select
                value={editFormData.leave_type}
                onValueChange={(value) =>
                  setEditFormData((current) => ({
                    ...current,
                    leave_type: value,
                  }))
                }
              >
                <SelectTrigger id="edit-leave-type">
                  <SelectValue placeholder="Select leave type" />
                </SelectTrigger>

                <SelectContent>
                  <SelectItem value="annual">
                    Annual Leave
                  </SelectItem>
                  <SelectItem value="sick">
                    Sick Leave
                  </SelectItem>
                  <SelectItem value="emergency">
                    Emergency Leave
                  </SelectItem>
                  <SelectItem value="maternity">
                    Maternity Leave
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="edit-leave-start">
                  Start date
                </Label>

                <Input
                  id="edit-leave-start"
                  type="date"
                  value={editFormData.start_date}
                  onChange={(event) =>
                    setEditFormData((current) => ({
                      ...current,
                      start_date: event.target.value,
                    }))
                  }
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="edit-leave-end">
                  End date
                </Label>

                <Input
                  id="edit-leave-end"
                  type="date"
                  value={editFormData.end_date}
                  onChange={(event) =>
                    setEditFormData((current) => ({
                      ...current,
                      end_date: event.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-leave-reason">
                Reason
              </Label>

              <Textarea
                id="edit-leave-reason"
                value={editFormData.reason}
                onChange={(event) =>
                  setEditFormData((current) => ({
                    ...current,
                    reason: event.target.value,
                  }))
                }
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditingLeave(null)}
            >
              Cancel
            </Button>

            <Button
              onClick={handleEditSave}
              disabled={
                editLoading ||
                !editFormData.leave_type ||
                !editFormData.start_date ||
                !editFormData.end_date ||
                editFormData.end_date <
                  editFormData.start_date
              }
            >
              {editLoading ? "Saving..." : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Leave Request Dialog */}
      <Dialog
        open={Boolean(rejectingLeave)}
        onOpenChange={(open) => {
          if (!open) setRejectingLeave(null)
        }}
      >
        <DialogContent className="sm:max-w-[450px]">
          <DialogHeader>
            <DialogTitle>Reject Leave Request</DialogTitle>
            <DialogDescription>
              Enter a reason for rejection. This will be saved and visible with the request.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 py-2">
            <Label htmlFor="leave-rejection-reason">
              Rejection reason
            </Label>

            <Textarea
              id="leave-rejection-reason"
              value={rejectionReason}
              onChange={(event) =>
                setRejectionReason(event.target.value)
              }
              maxLength={1000}
              rows={4}
              required
            />

            <p className="text-xs text-muted-foreground">
              {rejectionReason.length}/1,000 characters
            </p>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRejectingLeave(null)}
            >
              Cancel
            </Button>

            <Button
              variant="destructive"
              onClick={handleRejectionSubmit}
              disabled={
                rejectLoading || !rejectionReason.trim()
              }
            >
              {rejectLoading
                ? "Rejecting..."
                : "Reject request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
