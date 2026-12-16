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