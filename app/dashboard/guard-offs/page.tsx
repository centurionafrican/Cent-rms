"use client"

import { useEffect, useState, useCallback } from "react"
import useSWR, { mutate } from "swr"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { CalendarOff, Plus, Trash2, Search, ChevronLeft, ChevronRight, Calendar } from "lucide-react"
import { isRosterManager, type User } from "@/lib/db"

const fetcher = (url: string) => fetch(url).then((r) => r.json())

interface GuardOff {
  id: number
  guard_id: number
  guard_name: string
  date: string
  start_date: string | null
  end_date: string | null
  reason: string
  notes: string | null
  created_at: string
  status: string
  rejection_reason: string | null
  submitted_by: number | null
}

interface Guard {
  id: number
  first_name: string
  last_name: string
  status: string
}

const REASONS = ["Day Off", "Rest Day", "Weekend Off", "Public Holiday", "Other"]

const REASON_COLORS: Record<string, string> = {
  "Day Off":        "bg-blue-50 text-blue-700 border-blue-200",
  "Rest Day":       "bg-purple-50 text-purple-700 border-purple-200",
  "Weekend Off":    "bg-teal-50 text-teal-700 border-teal-200",
  "Public Holiday": "bg-amber-50 text-amber-700 border-amber-200",
  "Other":          "bg-gray-50 text-gray-600 border-gray-200",
}

const STATUS_META: Record<string, { label: string; className: string }> = {
  pending_verification: { label: "Pending verification", className: "bg-amber-50 text-amber-700 border-amber-200" },
  verified:             { label: "Awaiting approval",    className: "bg-blue-50 text-blue-700 border-blue-200" },
  approved:             { label: "Approved",             className: "bg-green-50 text-green-700 border-green-200" },
  rejected:             { label: "Rejected",             className: "bg-red-50 text-red-700 border-red-200" },
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

function getFirstDayOfMonth(year: number, month: number) {
  return new Date(year, month, 1).getDay()
}

export default function GuardOffsPage() {
  const { data: session } = useSWR<{ id: number; email: string; role: User["role"] }>("/api/session", fetcher)
  const sessionRole = session?.role ?? ""
  const isRoster = session ? isRosterManager(session) : false
  const canPlan = isRoster || ["coordinator", "admin"].includes(sessionRole)
  const canVerify = isRoster || sessionRole === "admin"
  const canApprove = sessionRole === "operations_manager" || sessionRole === "admin"
  const canReject = canVerify || canApprove
  const canRemove = (off: GuardOff) => canVerify || off.submitted_by === session?.id
  const [guards, setGuards]               = useState<Guard[]>([])
  const [filterGuardId, setFilterGuardId] = useState("")
  const [search, setSearch]               = useState("")
  const [viewMode, setViewMode]           = useState<"list" | "calendar">("list")
  const [calYear, setCalYear]             = useState(new Date().getFullYear())
  const [calMonth, setCalMonth]           = useState(new Date().getMonth())

  // Form
  const [isOpen, setIsOpen]           = useState(false)
  const [formGuardId, setFormGuardId] = useState("")
  const [formDates, setFormDates]     = useState<string[]>([])
  const [formDate, setFormDate]       = useState("")
  const [formStartDate, setFormStartDate] = useState("")
  const [formEndDate, setFormEndDate]     = useState("")
  const [formMode, setFormMode]       = useState<"single" | "range">("single")
  const [formReason, setFormReason]   = useState("Day Off")
  const [formNotes, setFormNotes]     = useState("")
  const [submitting, setSubmitting]   = useState(false)
  const [deleteId, setDeleteId]       = useState<number | null>(null)

  const guardParam = filterGuardId ? `&guard_id=${filterGuardId}` : ""
  const { data: offs = [], isLoading } = useSWR<GuardOff[]>(
    `/api/guard-offs?limit=500${guardParam}`,
    fetcher,
    { refreshInterval: 30000 }
  )

  useEffect(() => {
    fetch("/api/guards?limit=500").then((r) => r.json()).then((d) => {
      const g = Array.isArray(d) ? d : d.guards ?? []
      setGuards(g.filter((x: Guard) => x.status === "active"))
    }).catch(() => {})
  }, [])

  const canManage = canPlan || canVerify || canApprove

  const filtered = offs.filter((o) => {
    if (search && !o.guard_name.toLowerCase().includes(search.toLowerCase()) && !o.reason.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  // Calendar helpers
  const calDays = getDaysInMonth(calYear, calMonth)
  const firstDay = getFirstDayOfMonth(calYear, calMonth)
  const monthOffsMap: Record<string, GuardOff[]> = {}
  offs.forEach((o) => {
    const d = o.date.split("T")[0]
    if (!monthOffsMap[d]) monthOffsMap[d] = []
    monthOffsMap[d].push(o)
  })

  function addDate() {
    if (!formDate || formDates.includes(formDate)) return
    setFormDates((prev) => [...prev, formDate].sort())
    setFormDate("")
  }

  async function submit() {
    if (!formGuardId || !formReason) return
    
    // Validate based on mode
    if (formMode === "single" && formDates.length === 0) return
    if (formMode === "range" && (!formStartDate || !formEndDate)) return
    
    setSubmitting(true)
    try {
      const payload: Record<string, unknown> = {
        guard_id: Number(formGuardId),
        reason: formReason,
        notes: formNotes.trim() || undefined,
      }
      
      if (formMode === "single") {
        payload.dates = formDates
      } else {
        payload.start_date = formStartDate
        payload.end_date = formEndDate
      }
      
      const res = await fetch("/api/guard-offs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        setIsOpen(false)
        setFormGuardId("")
        setFormDates([])
        setFormDate("")
        setFormStartDate("")
        setFormEndDate("")
        setFormMode("single")
        setFormReason("Day Off")
        setFormNotes("")
        mutate(`/api/guard-offs?limit=500${guardParam}`)
      } else {
        const d = await res.json()
        alert(d.error || "Failed")
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function updateStatus(id: number, action: "verify" | "approve" | "reject") {
    let reason: string | undefined
    if (action === "reject") {
      const entered = window.prompt("Reason for rejecting this off day (optional)")
      if (entered === null) return
      reason = entered
    }
    const res = await fetch(`/api/guard-offs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason }),
    })
    if (res.ok) {
      mutate(`/api/guard-offs?limit=500${guardParam}`)
    } else {
      const d = await res.json()
      alert(d.error || "Failed")
    }
  }

  async function deleteOff() {
    if (!deleteId) return
    const res = await fetch(`/api/guard-offs?id=${deleteId}`, { method: "DELETE" })
    setDeleteId(null)
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      alert(d.error || "Failed to remove off day")
      return
    }
    mutate(`/api/guard-offs?limit=500${guardParam}`)
  }

  const monthName = new Date(calYear, calMonth, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Guard Off Days</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Plan and manage off days, rest days, and public holidays for guards</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex border rounded-md overflow-hidden">
            <button className={`px-3 py-1.5 text-sm flex items-center gap-1.5 ${viewMode === "list" ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`} onClick={() => setViewMode("list")}>
              <CalendarOff className="h-3.5 w-3.5" />List
            </button>
            <button className={`px-3 py-1.5 text-sm flex items-center gap-1.5 ${viewMode === "calendar" ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`} onClick={() => setViewMode("calendar")}>
              <Calendar className="h-3.5 w-3.5" />Calendar
            </button>
          </div>
          {canPlan && (
            <Button onClick={() => setIsOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />Plan Off Day
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative w-56">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search guard, reason..." className="pl-8 h-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={filterGuardId || "all"} onValueChange={(v) => setFilterGuardId(v === "all" ? "" : v)}>
          <SelectTrigger className="w-48 h-9"><SelectValue placeholder="All guards" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All guards</SelectItem>
            {guards.map((g) => (
              <SelectItem key={g.id} value={String(g.id)}>{g.first_name} {g.last_name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">{filtered.length} off day{filtered.length !== 1 ? "s" : ""}</span>
      </div>

      {viewMode === "calendar" ? (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">{monthName}</CardTitle>
              <div className="flex items-center gap-1">
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => {
                  if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1) } else setCalMonth(m => m - 1)
                }}><ChevronLeft className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => {
                  if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1) } else setCalMonth(m => m + 1)
                }}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-px bg-border rounded-md overflow-hidden">
              {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((d) => (
                <div key={d} className="bg-muted text-center text-xs font-medium py-2 text-muted-foreground">{d}</div>
              ))}
              {Array.from({ length: firstDay }).map((_, i) => (
                <div key={`empty-${i}`} className="bg-background min-h-[80px]" />
              ))}
              {Array.from({ length: calDays }).map((_, i) => {
                const day = i + 1
                const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
                const dayOffs = monthOffsMap[dateStr] ?? []
                const isToday = dateStr === new Date().toISOString().split("T")[0]
                return (
                  <div key={day} className={`bg-background min-h-[80px] p-1.5 ${isToday ? "ring-2 ring-inset ring-primary" : ""}`}>
                    <p className={`text-xs font-medium mb-1 ${isToday ? "text-primary" : "text-muted-foreground"}`}>{day}</p>
                    {dayOffs.slice(0, 3).map((o) => (
                      <div key={o.id} className="text-[10px] rounded px-1 py-0.5 mb-0.5 truncate bg-primary/10 text-primary" title={`${o.guard_name} — ${o.reason}`}>
                        {o.guard_name.split(" ")[0]}
                      </div>
                    ))}
                    {dayOffs.length > 3 && <p className="text-[10px] text-muted-foreground">+{dayOffs.length - 3} more</p>}
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex items-center justify-center h-40 text-muted-foreground text-sm">Loading...</div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 text-muted-foreground text-sm gap-2">
                <CalendarOff className="h-8 w-8 opacity-30" />No off days found
              </div>
            ) : (
              <div className="overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">#</TableHead>
                      <TableHead>Guard</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Day</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Notes</TableHead>
                      <TableHead>Status</TableHead>
                      {canManage && <TableHead className="text-right">Actions</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((off, idx) => {
                      const d = new Date(off.date)
                      const isWeekend = d.getDay() === 0 || d.getDay() === 6
                      return (
                        <TableRow key={off.id}>
                          <TableCell className="text-muted-foreground text-xs font-mono">{idx + 1}</TableCell>
                          <TableCell className="font-medium">{off.guard_name}</TableCell>
                          <TableCell className="text-sm whitespace-nowrap">
                            {off.start_date && off.end_date && off.start_date !== off.end_date ? (
                              <div>
                                <span className="font-medium">{new Date(off.start_date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                                <span className="text-muted-foreground mx-1">to</span>
                                <span className="font-medium">{new Date(off.end_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                              </div>
                            ) : (
                              d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                            )}
                          </TableCell>
                          <TableCell>
                            <span className={`text-xs font-medium ${isWeekend ? "text-primary" : "text-muted-foreground"}`}>
                              {d.toLocaleDateString("en-US", { weekday: "long" })}
                              {isWeekend && " (Weekend)"}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={REASON_COLORS[off.reason] ?? ""}>{off.reason}</Badge>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground max-w-[180px] truncate">{off.notes ?? "—"}</TableCell>
                          <TableCell>
                            <Badge variant="outline" title={off.rejection_reason ?? undefined} className={STATUS_META[off.status]?.className ?? ""}>
                              {STATUS_META[off.status]?.label ?? off.status}
                            </Badge>
                          </TableCell>
                          {canManage && (
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                {off.status === "pending_verification" && canVerify && (
                                  <Button size="sm" variant="outline" className="h-7" onClick={() => updateStatus(off.id, "verify")}>Verify</Button>
                                )}
                                {off.status === "verified" && canApprove && (
                                  <Button size="sm" variant="outline" className="h-7" onClick={() => updateStatus(off.id, "approve")}>Approve</Button>
                                )}
                                {(off.status === "pending_verification" || off.status === "verified") && canReject && (
                                  <Button size="sm" variant="ghost" className="h-7 text-muted-foreground hover:text-destructive" onClick={() => updateStatus(off.id, "reject")}>Reject</Button>
                                )}
                                {canRemove(off) && (
                                  <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => setDeleteId(off.id)}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Plan Off Day Dialog */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Plan Off Day(s)</DialogTitle>
            <DialogDescription>Schedule one or more off days for a guard. A Roster Manager verifies them, the Operations Manager approves them, and the guard is notified once approved.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Guard <span className="text-red-500">*</span></Label>
              <Select value={formGuardId} onValueChange={setFormGuardId}>
                <SelectTrigger><SelectValue placeholder="Select guard..." /></SelectTrigger>
                <SelectContent>
                  {guards.map((g) => (
                    <SelectItem key={g.id} value={String(g.id)}>{g.first_name} {g.last_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Off Day Type <span className="text-red-500">*</span></Label>
              <Select value={formReason} onValueChange={setFormReason}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Date Selection Mode</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={formMode === "single" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFormMode("single")}
                  className="flex-1"
                >
                  Single/Multiple Days
                </Button>
                <Button
                  type="button"
                  variant={formMode === "range" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFormMode("range")}
                  className="flex-1"
                >
                  Date Range
                </Button>
              </div>
            </div>
            {formMode === "single" ? (
              <div className="space-y-1.5">
                <Label>Add Date(s)</Label>
                <div className="flex gap-2">
                  <Input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} className="flex-1" />
                  <Button type="button" variant="outline" onClick={addDate} disabled={!formDate}>Add</Button>
                </div>
                {formDates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {formDates.map((d) => (
                      <span key={d} className="inline-flex items-center gap-1 bg-primary/10 text-primary text-xs px-2 py-1 rounded-full">
                        {new Date(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                        <button type="button" onClick={() => setFormDates((prev) => prev.filter((x) => x !== d))} className="hover:text-destructive">&times;</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Date Range</Label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs text-muted-foreground">Start Date</Label>
                    <Input type="date" value={formStartDate} onChange={(e) => setFormStartDate(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">End Date</Label>
                    <Input type="date" value={formEndDate} onChange={(e) => setFormEndDate(e.target.value)} min={formStartDate} />
                  </div>
                </div>
                {formStartDate && formEndDate && formEndDate >= formStartDate && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {Math.ceil((new Date(formEndDate).getTime() - new Date(formStartDate).getTime()) / (1000 * 60 * 60 * 24)) + 1} day(s) selected
                  </p>
                )}
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Notes <span className="text-muted-foreground text-xs">(optional)</span></Label>
              <Textarea placeholder="Any additional notes..." value={formNotes} onChange={(e) => setFormNotes(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsOpen(false)}>Cancel</Button>
            <Button 
              onClick={submit} 
              disabled={!formGuardId || (formMode === "single" ? formDates.length === 0 : (!formStartDate || !formEndDate)) || submitting}
            >
              {submitting ? "Saving..." : formMode === "single" 
                ? `Plan ${formDates.length || ""} Off Day${formDates.length !== 1 ? "s" : ""}`
                : "Plan Off Days"
              }
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(o) => { if (!o) setDeleteId(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Off Day?</AlertDialogTitle>
            <AlertDialogDescription>This will remove the scheduled off day. The guard will not be automatically notified of this removal.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={deleteOff}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
