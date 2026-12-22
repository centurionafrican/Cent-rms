"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Timer, LogIn, LogOut, Search, Trash2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { SiteLocationNavigator, type SiteLocationGroup } from "@/components/site-location-navigator"

export interface Attendance {
  id: number
  assignment_id: number
  site_id: number
  site_province: string | null
  time_in: string | null
  time_out: string | null
  status: string
  date: string
  guard_name: string
  guard_phone: string
  site_name: string
  shift_name: string
  shift_start: string
  shift_end: string
}

export interface TodayAssignment {
  id: number
  guard_id: number
  site_id: number
  site_province: string | null
  guard_name: string
  site_name: string
  shift_name: string
  attendance_id: number | null
  time_in: string | null
  time_out: string | null
  attendance_status: string | null
}

interface AttendanceListProps {
  initialAttendance: Attendance[]
  todayAssignments: TodayAssignment[]
  canDeleteAttendance: boolean
}

export function AttendanceList({ initialAttendance, todayAssignments, canDeleteAttendance }: AttendanceListProps) {
  const router = useRouter()
  const [attendance, setAttendance] = useState<Attendance[]>(initialAttendance)
  const [assignments, setAssignments] = useState<TodayAssignment[]>(todayAssignments)
  const [loading, setLoading] = useState<number | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [search, setSearch] = useState("")
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null)
  const [selectedSiteId, setSelectedSiteId] = useState<number | null>(null)

  const filteredAttendance = attendance.filter((a) =>
    `${a.guard_name} ${a.site_name}`.toLowerCase().includes(search.toLowerCase())
  )

  const locationGroups = Array.from(
    [...assignments, ...attendance].reduce((locations, record) => {
      const locationName = record.site_province?.trim() || "Location not set"
      const sites = locations.get(locationName) ?? new Map<number, { name: string; count: number }>()
      const site = sites.get(record.site_id) ?? { name: record.site_name, count: 0 }
      site.count += 1
      sites.set(record.site_id, site)
      locations.set(locationName, sites)
      return locations
    }, new Map<string, Map<number, { name: string; count: number }>>())
  ).map(([name, sites]) => {
    const groupedSites = Array.from(sites, ([id, site]) => ({ id, ...site }))
      .sort((a, b) => a.name.localeCompare(b.name))
    return {
      name,
      count: groupedSites.reduce((total, site) => total + site.count, 0),
      sites: groupedSites,
    }
  }).sort((a, b) => a.name.localeCompare(b.name)) as SiteLocationGroup[]

  const siteAssignments = assignments.filter((assignment) =>
    assignment.site_id === selectedSiteId &&
    (assignment.site_province?.trim() || "Location not set") === selectedLocation
  )
  const siteAttendance = filteredAttendance.filter((record) =>
    record.site_id === selectedSiteId &&
    (record.site_province?.trim() || "Location not set") === selectedLocation
  )

  async function handleDeleteAttendance(attendanceId: number) {
    if (!canDeleteAttendance || !window.confirm("Delete this attendance record? This cannot be undone.")) return
    setDeleting(attendanceId)
    try {
      const response = await fetch(`/api/attendance/${attendanceId}`, { method: "DELETE" })
      if (!response.ok) throw new Error("Unable to delete attendance record")
      setAttendance((current) => current.filter((record) => record.id !== attendanceId))
      setAssignments((current) => current.map((assignment) =>
        assignment.attendance_id === attendanceId
          ? { ...assignment, attendance_id: null, time_in: null, time_out: null, attendance_status: null }
          : assignment
      ))
      router.refresh()
    } catch (error) {
      console.error("Failed to delete attendance record:", error)
      window.alert("Could not delete this attendance record. Please try again.")
    } finally {
      setDeleting(null)
    }
  }

  async function handleClockIn(assignmentId: number) {
    setLoading(assignmentId)
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignment_id: assignmentId, action: "clock_in" }),
      })

      if (res.ok) {
        router.refresh()
        const data = await res.json()
        setAssignments((prev) =>
          prev.map((a) =>
            a.id === assignmentId
              ? { ...a, attendance_id: data.attendance.id, time_in: data.attendance.time_in, attendance_status: "present" }
              : a
          )
        )
      }
    } catch (error) {
      console.error("Failed to clock in:", error)
    } finally {
      setLoading(null)
    }
  }

  async function handleClockOut(attendanceId: number, assignmentId: number) {
    setLoading(assignmentId)
    try {
      const res = await fetch(`/api/attendance/${attendanceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clock_out" }),
      })

      if (res.ok) {
        router.refresh()
        setAssignments((prev) =>
          prev.map((a) =>
            a.id === assignmentId
              ? { ...a, time_out: new Date().toISOString(), attendance_status: "present" }
              : a
          )
        )
      }
    } catch (error) {
      console.error("Failed to clock out:", error)
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="space-y-6">
      <SiteLocationNavigator
        groups={locationGroups}
        selectedLocation={selectedLocation}
        selectedSiteId={selectedSiteId}
        onSelectLocation={(name) => {
          setSelectedLocation(name)
          setSelectedSiteId(null)
        }}
        onSelectSite={setSelectedSiteId}
        onBackToLocations={() => {
          setSelectedLocation(null)
          setSelectedSiteId(null)
        }}
        onBackToSites={() => setSelectedSiteId(null)}
      />
      {selectedSiteId !== null && (
      <div className="space-y-6">
      {/* Today's Assignments */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Timer className="h-5 w-5" />
            Today&apos;s Attendance
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Guard</TableHead>
                <TableHead>Site</TableHead>
                <TableHead>Shift</TableHead>
                <TableHead>Clock In</TableHead>
                <TableHead>Clock Out</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {siteAssignments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                    No assignments for today.
                  </TableCell>
                </TableRow>
              ) : (
                siteAssignments.map((assignment) => (
                  <TableRow key={assignment.id}>
                    <TableCell className="font-medium">{assignment.guard_name}</TableCell>
                    <TableCell>{assignment.site_name}</TableCell>
                    <TableCell>{assignment.shift_name}</TableCell>
                    <TableCell>
                      {assignment.time_in
                        ? new Date(assignment.time_in).toLocaleTimeString("en-US", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "--:--"}
                    </TableCell>
                    <TableCell>
                      {assignment.time_out
                        ? new Date(assignment.time_out).toLocaleTimeString("en-US", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "--:--"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          assignment.attendance_status === "present"
                            ? "default"
                            : assignment.attendance_status === "late"
                            ? "destructive"
                            : "outline"
                        }
                        className={
                          assignment.attendance_status === "present"
                            ? "bg-green-100 text-green-700"
                            : ""
                        }
                      >
                        {assignment.attendance_status || "Pending"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {!assignment.time_in ? (
                        <Button
                          size="sm"
                          onClick={() => handleClockIn(assignment.id)}
                          disabled={loading === assignment.id}
                        >
                          <LogIn className="h-4 w-4 mr-1" />
                          Clock In
                        </Button>
                      ) : !assignment.time_out ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleClockOut(assignment.attendance_id!, assignment.id)
                          }
                          disabled={loading === assignment.id}
                        >
                          <LogOut className="h-4 w-4 mr-1" />
                          Clock Out
                        </Button>
                      ) : (
                        <span className="text-sm text-muted-foreground">Completed</span>
                      )}
                      {canDeleteAttendance && assignment.attendance_id !== null && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-1 text-destructive hover:text-destructive"
                          aria-label={`Delete attendance for ${assignment.guard_name}`}
                          onClick={() => handleDeleteAttendance(assignment.attendance_id!)}
                          disabled={deleting === assignment.attendance_id}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Attendance History */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Attendance History</CardTitle>
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Guard</TableHead>
                <TableHead>Site</TableHead>
                <TableHead>Shift</TableHead>
                <TableHead>Clock In</TableHead>
                <TableHead>Clock Out</TableHead>
                <TableHead>Status</TableHead>
                {canDeleteAttendance && <TableHead>Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {siteAttendance.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canDeleteAttendance ? 8 : 7} className="text-center text-muted-foreground py-8">
                    No attendance records found.
                  </TableCell>
                </TableRow>
              ) : (
                siteAttendance.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell>{new Date(record.date).toLocaleDateString()}</TableCell>
                    <TableCell className="font-medium">{record.guard_name}</TableCell>
                    <TableCell>{record.site_name}</TableCell>
                    <TableCell>{record.shift_name}</TableCell>
                    <TableCell>
                      {record.time_in
                        ? new Date(record.time_in).toLocaleTimeString("en-US", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "--:--"}
                    </TableCell>
                    <TableCell>
                      {record.time_out
                        ? new Date(record.time_out).toLocaleTimeString("en-US", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "--:--"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          record.status === "present"
                            ? "default"
                            : record.status === "late"
                            ? "destructive"
                            : "secondary"
                        }
                        className={record.status === "present" ? "bg-green-100 text-green-700" : ""}
                      >
                        {record.status}
                      </Badge>
                    </TableCell>
                    {canDeleteAttendance && (
                      <TableCell>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          aria-label={`Delete attendance for ${record.guard_name}`}
                          onClick={() => handleDeleteAttendance(record.id)}
                          disabled={deleting === record.id}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      </div>
      )}
    </div>
  )
}
