
/** Rwanda public holidays — MM-DD format (repeats annually). */
const RWANDA_HOLIDAYS_ANNUAL = [
  "01-01", // New Year's Day
  "01-02", // New Year's holiday
  "02-01", // Heroes' Day
  "04-07", // Genocide Memorial Day
  "05-01", // Labour Day
  "07-01", // Independence Day
  "07-04", // Liberation Day
  "08-15", // Assumption of Mary
  "11-01", // All Saints' Day
  "12-25", // Christmas Day
  "12-26", // Boxing Day
]

// Islamic holidays are confirmed annually; keep confirmed dates by calendar year.
const RWANDA_HOLIDAYS_BY_YEAR: Record<number, string[]> = {
  2026: ["2026-03-20", "2026-05-27"], // Eid al-Fitr, Eid al-Adha
}

function formatIsoDate(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`
}

function getEasterSunday(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1

  return new Date(Date.UTC(year, month - 1, day))
}

function getUmuganuraDate(year: number): string {
  const firstOfAugust = new Date(Date.UTC(year, 7, 1))
  const daysUntilFriday = (5 - firstOfAugust.getUTCDay() + 7) % 7

  firstOfAugust.setUTCDate(
    firstOfAugust.getUTCDate() + daysUntilFriday
  )

  return formatIsoDate(firstOfAugust)
}

function getHolidayDates(year: number): Set<string> {
  const fixedDates = RWANDA_HOLIDAYS_ANNUAL.map(
    (monthDay) => `${year}-${monthDay}`
  )

  const easterSunday = getEasterSunday(year)

  const easterDates = [
    formatIsoDate(
      new Date(easterSunday.getTime() - 2 * 24 * 60 * 60 * 1000)
    ),
    formatIsoDate(
      new Date(easterSunday.getTime() + 24 * 60 * 60 * 1000)
    ),
  ]

  const originalDates = [
    ...fixedDates,
    ...easterDates,
    getUmuganuraDate(year),
    ...(RWANDA_HOLIDAYS_BY_YEAR[year] ?? []),
  ].sort()

  const holidays = new Set(originalDates)
  const originalSet = new Set(originalDates)

  // Move holidays falling on weekends to the next available weekday.
  for (const isoDate of originalDates) {
    if (isoDate.endsWith("-04-07")) continue

    const [dateYear, month, day] = isoDate.split("-").map(Number)

    const holidayDate = new Date(
      Date.UTC(dateYear, month - 1, day)
    )

    const weekday = holidayDate.getUTCDay()

    if (weekday !== 0 && weekday !== 6) continue

    holidayDate.setUTCDate(holidayDate.getUTCDate() + 1)

    while (
      holidayDate.getUTCDay() === 0 ||
      holidayDate.getUTCDay() === 6 ||
      originalSet.has(formatIsoDate(holidayDate)) ||
      holidays.has(formatIsoDate(holidayDate))
    ) {
      holidayDate.setUTCDate(holidayDate.getUTCDate() + 1)
    }

    holidays.add(formatIsoDate(holidayDate))
  }

  return holidays
}

function isWeekend(date: Date): boolean {
  const day = date.getUTCDay()
  return day === 0 || day === 6
}

/**
 * Normalize a database date, ISO date string, ISO timestamp,
 * or JavaScript Date object into YYYY-MM-DD.
 */
function normalizeIsoDate(value: string | Date): string | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null

    return formatIsoDate(value)
  }

  if (typeof value !== "string" || !value.trim()) {
    return null
  }

  const match = value.trim().match(
    /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/
  )

  if (!match) return null

  const isoDate = match[1]
  const date = new Date(`${isoDate}T00:00:00.000Z`)

  if (
    Number.isNaN(date.getTime()) ||
    formatIsoDate(date) !== isoDate
  ) {
    return null
  }

  return isoDate
}

/**
 * Count working days between two dates (inclusive).
 *
 * Accepts:
 * - YYYY-MM-DD
 * - YYYY-MM-DDT00:00:00.000Z
 * - JavaScript Date objects
 *
 * Excludes weekends and Rwanda's public holidays.
 * Date calculations use UTC to avoid timezone shifts.
 */
export function countWorkingDays(
  startValue: string | Date,
  endValue: string | Date
): number {
  const startIso = normalizeIsoDate(startValue)
  const endIso = normalizeIsoDate(endValue)

  if (!startIso || !endIso) return 0

  const start = new Date(`${startIso}T00:00:00.000Z`)
  const end = new Date(`${endIso}T00:00:00.000Z`)

  if (start > end) return 0

  let count = 0

  const holidaysByYear = new Map<number, Set<string>>()
  const cursor = new Date(start)

  while (cursor <= end) {
    const year = cursor.getUTCFullYear()

    let holidays = holidaysByYear.get(year)

    if (!holidays) {
      holidays = getHolidayDates(year)
      holidaysByYear.set(year, holidays)
    }

    if (
      !isWeekend(cursor) &&
      !holidays.has(formatIsoDate(cursor))
    ) {
      count++
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return count
}
