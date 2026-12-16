"use client"

import { useEffect, useState } from "react"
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
import { Checkbox } from "@/components/ui/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Plus, CalendarCheck, Search, Edit, Trash2, UserPlus, RefreshCw, AlertCircle, List, CalendarDays, ChevronLeft, ChevronRight, Check, X, Sun, Moon, Zap, Calendar, Users } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"

// Helper function to get next Thursday
function getNextThursday(): string {
  const today = new Date()
  const dayOfWeek = today.getDay()
  const daysUntilThursday = (4 - dayOfWeek + 7) % 7 || 7 // 4 = Thursday
  const nextThursday = new Date(today)
  nextThursday.setDate(today.getDate() + daysUntilThursday)
  return nextThursday.toISOString().split("T")[0]
}

interface Assignment {
  id: number
  guard_id: number
  site_id: number
  shift_id: number
  date: string
  status: string
  reliever_id: number | null
  notes: string | null
  position: string | null
  guard_name: string
  guard_phone: string
  site_name: string
  site_province: string | null
  shift_name: string
  shift_start: string
  shift_end: string
  shift_color: string
  reliever_name: string | null
}

interface Guard {
  id: number
  first_name: string
  last_name: string
  title?: string
  gender?: string
  education_level?: string
  discipline?: string
  languages_spoken?: string[]
  status?: string
  guard_title?: string
}

interface Site {
 id: number
  name: string
  guards_needed?: number
  posts?: Post[]
}

interface Post {
  id?: number
  name: string
  post_type?: string
}

interface Shift {
  id: number
  name: string
  start_time: string
  end_time: string
  color: string
  shift_type: "day" | "night"
}

// function to get week dates
function getWeekDates(startDate: Date): Date[] {
  const dates: Date[] = []
  const start = new Date(startDate)
  const daysSinceMonday = (start.getDay() + 6) % 7
  start.setDate(start.getDate() - daysSinceMonday)
  start.setHours(0, 0, 0, 0)
  for (let i = 0; i < 7; i++) {
    const date = new Date(start)
    date.setDate(start.getDate() + i)
    dates.push(date)
  }
  return dates
}

// Format date for display
function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
}

function formatDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")

  return `${year}-${month}-${day}`
}

interface AssignmentsListProps {
  initialAssignments: Assignment[]
  guards: Guard[]
  sites: Site[]
  shifts: Shift[]
}

export function AssignmentsList({ initialAssignments, guards, sites, shifts }: AssignmentsListProps) {
  const router = useRouter()
  const [assignments, setAssignments] = useState<Assignment[]>(initialAssignments)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isRelieverDialogOpen, setIsRelieverDialogOpen] = useState(false)
  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null)
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState("")
  const [dateFilter, setDateFilter] = useState("")
  const [filterFromDate, setFilterFromDate] = useState(formatDateKey(new Date()))
  const [filterToDate, setFilterToDate] = useState(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0])
  const [relieverId, setRelieverId] = useState("")
  const [bulkRelievingSiteId, setBulkRelievingSiteId] = useState("")
  const [bulkRelievingCount, setBulkRelievingCount] = useState("1")
  const [bulkRelievingGuards, setBulkRelievingGuards] = useState<Guard[]>([])
  
  // Bulk relief selection state
  const [selectedAssignmentIds, setSelectedAssignmentIds] = useState<number[]>([])
  const [isBulkRelieveDialogOpen, setIsBulkRelieveDialogOpen] = useState(false)
  const [bulkRelieveGuardId, setBulkRelieveGuardId] = useState("")
  const [isBulkRelieving, setIsBulkRelieving] = useState(false)
  const [suggestedRelievers, setSuggestedRelievers] = useState<Guard[]>([])
  const [isLoadingSuggestedRelievers, setIsLoadingSuggestedRelievers] = useState(false)
  
  // Bulk status change state
  const [isBulkStatusDialogOpen, setIsBulkStatusDialogOpen] = useState(false)
  const [bulkStatusValue, setBulkStatusValue] = useState("")
  const [isBulkStatusChanging, setIsBulkStatusChanging] = useState(false)
  
  // Pending reliever assignments state
  const [pendingRelieversCount, setPendingRelieversCount] = useState(0)
  const [isPendingRelieversOpen, setIsPendingRelieversOpen] = useState(false)
  
  // Filter state for auto assignment
  const [filterJobTitle, setFilterJobTitle] = useState("")
  const [filterGender, setFilterGender] = useState("")
  const [filterEducationLevel, setFilterEducationLevel] = useState("")
  const [filterDisciplineRecord, setFilterDisciplineRecord] = useState("")
  const [filterLanguages, setFilterLanguages] = useState("")

  const [formData, setFormData] = useState({
    guard_id: "",
    site_id: "",
    shift_id: "",
    date: formatDateKey(new Date()),
    date_from: formatDateKey(new Date()),
    date_to: formatDateKey(new Date()),
    notes: "",
    position: "",
  })

  const [isRotationDialogOpen, setIsRotationDialogOpen] = useState(false)
  const [rotationDate, setRotationDate] = useState(getNextThursday())
  const [rotationProvince, setRotationProvince] = useState("all")
  const [rotationProvinceDays, setRotationProvinceDays] = useState<Record<string, string[]>>({
    EASTERN: ["Thursday"], NORTHERN: ["Thursday"], WESTERN: ["Thursday"], SOUTHERN: ["Thursday"], "CITY OF KIGALI": ["Thursday"],
  })
  const [rotationLoading, setRotationLoading] = useState(false)

  // Bulk assignment state
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false)
  const [isManualBulkDialogOpen, setIsManualBulkDialogOpen] = useState(false)
  const [manualSelectedGuardIds, setManualSelectedGuardIds] = useState<number[]>([])
  const [manualGuardSearch, setManualGuardSearch] = useState("")
  const [manualLoading, setManualLoading] = useState(false)
  const [bulkLoading, setBulkLoading] = useState(false)
  const [bulkData, setBulkData] = useState({
    site_id: "",
    shift_id: "",
    date_from: formatDateKey(new Date()),
    date_to: formatDateKey(new Date()),
    count: "",
    position: "",
  })
  const [bulkGuardFilters, setBulkGuardFilters] = useState<{
    title?: string
    gender?: string
    level?: string
    discipline?: string
    languages?: string[]
    specialSkills?: string
    maternalStatus?: string
  }>({
    title: "",
    gender: "",
    level: "",
    discipline: "",
    languages: [],
    specialSkills: "",
    maternalStatus: "",
  })
  const [bulkResult, setBulkResult] = useState<{ assigned: number; total: number } | null>(null)
  const [viewMode, setViewMode] = useState<"list" | "week">("list")
  const [weekStart, setWeekStart] = useState(() => {
    const today = new Date()
    const daysSinceMonday = (today.getDay() + 6) % 7
    today.setDate(today.getDate() - daysSinceMonday)
    today.setHours(0, 0, 0, 0)
    return today
  })
  const [weekAssignments, setWeekAssignments] = useState<Assignment[]>([])
  const [weekLoading, setWeekLoading] = useState(false)
  const [selectedSitePosts, setSelectedSitePosts] = useState<Post[]>([])
  const [selectedPostId, setSelectedPostId] = useState("")
  const [bulkSitePosts, setBulkSitePosts] = useState<Post[]>([])

  const weekDates = getWeekDates(weekStart)

  // Fetch all assignments for the List view.
  useEffect(() => {
    async function fetchAssignments() {
      try {
        const res = await fetch("/api/assignments", { cache: "no-store" })
        if (!res.ok) throw new Error("Unable to load assignments")
        const data = await res.json()
        setAssignments(data.assignments || [])
      } catch (error) {
        console.error("Failed to fetch assignments:", error)
      }
    }

    if (viewMode === "list") fetchAssignments()
  }, [viewMode])

  // Fetch assignments for the selected week
  useEffect(() => {
    async function fetchWeekAssignments() {
      setWeekLoading(true)
      try {
        const startDate = formatDateKey(weekDates[0])
        const endDate = formatDateKey(weekDates[6])
        const res = await fetch(`/api/assignments?from=${startDate}&to=${endDate}`)
        if (res.ok) {
          const data = await res.json()
          setWeekAssignments(data.assignments || [])
        }
      } catch (error) {
        console.error("Failed to fetch week assignments:", error)
      } finally {
        setWeekLoading(false)
      }
    }
    if (viewMode === "week") {
      fetchWeekAssignments()
    }
  }, [weekStart, viewMode])

  // Helper to normalize date to YYYY-MM-DD format in LOCAL timezone
  function normalizeDate(rawDate: unknown): string {
  return getAssignmentDateKey(rawDate)
}

  // Group assignments by date and then by guard for weekly view
  const assignmentsByDateAndGuard = weekAssignments.reduce((acc, a) => {
    const dateKey = normalizeDate(a.date)
    if (!acc[dateKey]) acc[dateKey] = {}
    if (!acc[dateKey][a.guard_id]) acc[dateKey][a.guard_id] = []
    acc[dateKey][a.guard_id].push(a)
    return acc
  }, {} as Record<string, Record<number, Assignment[]>>)

  // Get unique guards from week assignments
  const assignedGuards = Array.from(new Set(weekAssignments.map(a => a.guard_id))).map(guardId => {
    const assignment = weekAssignments.find(a => a.guard_id === guardId)
    return { id: guardId, name: assignment?.guard_name || "Unknown" }
  })

  function goToPreviousWeek() {
    const newStart = new Date(weekStart)
    newStart.setDate(newStart.getDate() - 7)
    setWeekStart(newStart)
  }

  function goToNextWeek() {
    const newStart = new Date(weekStart)
    newStart.setDate(newStart.getDate() + 7)
    setWeekStart(newStart)
  }

  function goToCurrentWeek() {
    const today = new Date()
    const daysSinceMonday = (today.getDay() + 6) % 7
    today.setDate(today.getDate() - daysSinceMonday)
    today.setHours(0, 0, 0, 0)
    setWeekStart(today)
  }

  // Keep date-only values stable; do not let browser timezone shift the day.
  function getAssignmentDateKey(rawDate: unknown): string {
    if (rawDate === null || rawDate === undefined || rawDate === "") return ""

    if (typeof rawDate === "string") {
      // PostgreSQL DATE values are returned as YYYY-MM-DD strings.
      return rawDate.length >= 10 ? rawDate.slice(0, 10) : ""
    }

    if (rawDate instanceof Date) {
      if (Number.isNaN(rawDate.getTime())) return ""
      return formatDateKey(rawDate)
    }

    if (typeof rawDate === "number") {
      const date = new Date(rawDate)
      if (Number.isNaN(date.getTime())) return ""
      return formatDateKey(date)
    }

    return ""
  }
  
 const filteredAssignments = assignments.filter((a) => {
    const q = search.toLowerCase().trim()
    const matchesSearch = !q || `${a.guard_name} ${a.site_name} ${a.shift_name} ${a.position ?? ""} ${a.status}`
      .toLowerCase()
      .includes(q)

    const assignmentDate = getAssignmentDateKey(a.date)
    const matchesDateRange =
      assignmentDate >= filterFromDate && assignmentDate <= filterToDate

    return matchesSearch && matchesDateRange
  })

  // Group the filtered assignments by calendar date for the List view.
  const assignmentsByDate = filteredAssignments.reduce((groups, assignment) => {
    const dateKey = getAssignmentDateKey(assignment.date)
    if (!groups[dateKey]) groups[dateKey] = []
    groups[dateKey].push(assignment)
    return groups
  }, {} as Record<string, Assignment[]>)

  const sortedAssignmentDates = Object.keys(assignmentsByDate).sort()

  async function handleSubmit() {
    if (!formData.guard_id || !formData.site_id || !formData.shift_id || !formData.date_from) {
      return
    }

    setLoading(true)
    try {
      // Generate all dates in the range
      const dates: string[] = []
      const start = new Date(formData.date_from)
      const end = new Date(formData.date_to || formData.date_from)
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        dates.push(d.toISOString().split("T")[0])
      }

      // Create assignment for each date
      for (const date of dates) {
        const res = await fetch("/api/assignments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...formData, date }),
        })

        if (!res.ok) {
          console.error(`Failed to create assignment for ${date}`)
        }
      }

      setIsDialogOpen(false)
      resetForm()
      // Reload assignments
      const data = await fetch("/api/assignments").then(r => r.json())
      setAssignments(data.assignments || [])
      router.refresh()
    } catch (error) {
      console.error("Failed to create assignment:", error)
    } finally {
      setLoading(false)
    }
  }

  function resetForm() {
    setFormData({
      guard_id: "",
      site_id: "",
      shift_id: "",
      date: formatDateKey(new Date()),
      date_from: formatDateKey(new Date()),
      date_to: formatDateKey(new Date()),
      notes: "",
      position: "",
    })
  }
  
    