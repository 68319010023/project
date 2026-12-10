export const NAME_PREFIXES = ['นาย', 'นางสาว', 'นาง']

const PREFIX_RE = /^(นางสาว|นาย|นาง)\s*(.*)$/

// แยกคำนำหน้าออกจากชื่อจริง (รองรับทั้ง "นายบารมี" และ "นาย บารมี")
export function splitNamePrefix(rawName) {
  const raw = String(rawName ?? '').trim()
  const match = raw.match(PREFIX_RE)
  if (match) {
    return { prefix: match[1], firstName: match[2].trim() }
  }
  return { prefix: '', firstName: raw }
}

// ประกอบคำนำหน้ากับชื่อจริงโดยเว้นวรรค 1 เคาะ เช่น "นาย บารมี"
export function composeFirstName(prefix, firstName) {
  const cleanFirst = splitNamePrefix(firstName).firstName
  if (!cleanFirst) return ''
  return prefix ? `${prefix} ${cleanFirst}` : cleanFirst
}

// แสดงชื่อจริงพร้อมเว้นวรรคหลังคำนำหน้าเสมอ (แม้ข้อมูลเดิมในฐานข้อมูลจะติดกัน)
export function formatFirstName(rawName) {
  const { prefix, firstName } = splitNamePrefix(rawName)
  if (!firstName) return prefix || ''
  return prefix ? `${prefix} ${firstName}` : firstName
}

// ตัดคำนำหน้าออก เหลือเฉพาะชื่อจริง (ใช้กับคำทักทาย "สวัสดี คุณ..." หรืออักษรย่อ)
export function stripNamePrefix(rawName) {
  return splitNamePrefix(rawName).firstName
}

// แสดงชื่อ–นามสกุลเต็ม เช่น "นาย บารมี ปะวะลัง"
export function formatFullName(rawName, lastname) {
  return [formatFirstName(rawName), String(lastname ?? '').trim()].filter(Boolean).join(' ')
}

// อักษรย่อจากชื่อจริงและนามสกุล (ไม่ดึงอักษรจากคำนำหน้า)
export function getNameInitials(rawName, lastname) {
  const first = stripNamePrefix(rawName)?.[0] ?? ''
  const last = String(lastname ?? '').trim()?.[0] ?? ''
  return (first + last).toUpperCase() || '?'
}
