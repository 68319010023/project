import { formatFirstName, formatFullName, getNameInitials } from './formatName.js'

// งบ token ต่อเดือน (ปรับตัวเลขนี้ที่เดียว)
export const MONTHLY_TOKEN_BUDGET = 1_000_000

export const fmt = (n) => Number(n ?? 0).toLocaleString('th-TH')

// ตัวเลขย่อสำหรับแกนกราฟ (กันตัวเลขหลักแสน/ล้านล้นขอบซ้ายของ SVG)
export const fmtCompact = (n) => {
  const num = Number(n ?? 0)
  if (!Number.isFinite(num)) return '0'
  const abs = Math.abs(num)
  if (abs >= 1_000_000) {
    const v = num / 1_000_000
    return (Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, '')) + 'M'
  }
  if (abs >= 10_000) {
    const v = num / 1_000
    return (Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, '')) + 'k'
  }
  return fmt(num)
}

export const rawPct = (n) => (Number(n ?? 0) / MONTHLY_TOKEN_BUDGET) * 100
export const pctText = (n) => rawPct(n).toFixed(2)
export const pctLabel = (p) => (p < 1 ? '<1%' : Math.round(p) + '%')

// ถ้ามีการใช้งาน ให้แถบกว้างอย่างน้อย 2% ไม่เช่นนั้น 0.47% จะมองไม่เห็นเลย
export const barWidth = (n) => {
  const p = rawPct(n)
  return (p > 0 ? Math.min(100, Math.max(2, p)) : 0) + '%'
}
export const barColor = (n) => {
  const p = rawPct(n)
  if (p >= 85) return 'bg-danger'
  if (p >= 60) return 'bg-orange'
  return 'bg-purple'
}

export const fmtDateTime = (ts) =>
  ts ? new Date(ts).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', hour12: false, timeZone: 'Asia/Bangkok' }) : '-'

export const fmtDate = (ts) =>
  ts ? new Date(ts).toLocaleDateString('th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' }) : '-'

export const dayLabel = (s) => {
  if (!s) return '-'
  const parsed = new Date(`${String(s).slice(0, 10)}T00:00:00+07:00`)
  if (Number.isNaN(parsed.getTime())) return String(s)
  return parsed.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' })
}

export const displayName = (u) => {
  const fromMeta = u?.user_metadata?.full_name || u?.user_metadata?.name || u?.user_metadata?.display_name
  if (fromMeta) return formatFirstName(fromMeta)
  if (u?.name || u?.lastname) return formatFullName(u?.name, u?.lastname)
  const fromProfile = u?.full_name || u?.display_name || u?.username
  if (fromProfile) return formatFirstName(fromProfile)
  const fromParts = formatFullName(u?.first_name, u?.last_name)
  if (fromParts) return fromParts
  return formatFullName(u?.firstname, u?.lastname)
}

export const fullName = (u) => displayName(u) || u?.email || 'ผู้ใช้'

export const userInitials = (u) => {
  if (u?.name || u?.lastname) return getNameInitials(u?.name, u?.lastname)
  const label = displayName(u)
  if (label) {
    const parts = label.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    return label.slice(0, 2).toUpperCase()
  }
  if (u?.email) return u.email.slice(0, 2).toUpperCase()
  return '?'
}

export const getMonthLabel = (date = new Date()) =>
  date.toLocaleDateString('th-TH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Bangkok',
  })

// คงไว้เพื่อ backwards-compatibility สำหรับที่อื่นที่อาจ import แบบเดิม
export const monthLabel = getMonthLabel()

export const ROLE_LABEL = { student: 'นักเรียน', teacher: 'ครู', admin: 'ผู้ดูแลระบบ' }
export const roleLabel = (r) => ROLE_LABEL[r] ?? r ?? '-'
export const roleBadge = (r) =>
  r === 'admin' ? 'bg-dark text-white' : r === 'teacher' ? 'bg-orange text-dark' : 'bg-purple-light text-dark'

// คลาสที่ใช้ซ้ำ
export const card = 'bg-white border-3 border-dark rounded-2xl shadow-offset p-5'
const thBase = 'py-2.5 pr-3 text-gray font-mono text-[12px] uppercase font-semibold tracking-wide whitespace-nowrap'
export const th = thBase + ' text-left'
export const thRight = thBase + ' text-right'
