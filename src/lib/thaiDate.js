// src/lib/thaiDate.js
// ตัวช่วยจัดการวันที่แบบ วัน/เดือน/ปี (พ.ศ.) และเวลา 24 ชั่วโมง (ไม่มี AM/PM)

export const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
]

export const THAI_WEEKDAYS_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส']

const pad2 = (n) => String(n).padStart(2, '0')

export function parseIsoDate(iso) {
  if (typeof iso !== 'string') return null
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

export function toIsoDate(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

// แปลง 'YYYY-MM-DD' -> 'DD/MM/YYYY' (พ.ศ.) เช่น '2026-12-15' -> '15/12/2569'
export function formatThaiSlashDate(iso) {
  const p = parseIsoDate(iso)
  if (!p) return ''
  return `${pad2(p.day)}/${pad2(p.month)}/${p.year + 543}`
}

export function parseTime24(timeStr, fallback = { hour: 23, minute: 59 }) {
  if (typeof timeStr !== 'string') return { ...fallback }
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return { ...fallback }
  const hour = Number(m[1])
  const minute = Number(m[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return { ...fallback }
  return { hour, minute }
}

export function formatTime24(hour, minute) {
  const h = Math.max(0, Math.min(23, Number(hour) || 0))
  const m = Math.max(0, Math.min(59, Number(minute) || 0))
  return `${pad2(h)}:${pad2(m)}`
}

export function offsetTodayIso(days = 0, baseDate = new Date()) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days)
  return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
}

// สร้างตารางปฏิทิน 42 ช่อง (6 สัปดาห์ เริ่มวันอาทิตย์)
export function buildCalendarCells(year, month, todayIso = offsetTodayIso(0)) {
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay() // 0 = อาทิตย์
  const daysInMonth = new Date(year, month, 0).getDate()
  const prevMonthDays = new Date(year, month - 1, 0).getDate()

  const prevYear = month === 1 ? year - 1 : year
  const prevMonth = month === 1 ? 12 : month - 1
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1

  const cells = []

  // วันท้ายเดือนก่อน
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const day = prevMonthDays - i
    const iso = toIsoDate(prevYear, prevMonth, day)
    cells.push({ iso, day, inMonth: false, isToday: iso === todayIso })
  }

  // วันในเดือนปัจจุบัน
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = toIsoDate(year, month, day)
    cells.push({ iso, day, inMonth: true, isToday: iso === todayIso })
  }

  // วันต้นเดือนถัดไปให้ครบ 42 ช่อง
  let nextDay = 1
  while (cells.length < 42) {
    const iso = toIsoDate(nextYear, nextMonth, nextDay)
    cells.push({ iso, day: nextDay, inMonth: false, isToday: iso === todayIso })
    nextDay++
  }

  return cells
}
