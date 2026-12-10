// src/lib/workPublish.js
// ตัวช่วยจัดการสถานะการเผยแพร่งานและแบบทดสอบ (เผยแพร่ทันที / ฉบับร่าง / ตั้งเวลาปล่อย)

export function getWorkPublishStatus(item, nowMs = Date.now()) {
  if (!item) return 'published'
  if (item.is_published === false) return 'draft'
  if (item.publish_at) {
    const pubMs = new Date(item.publish_at).getTime()
    if (Number.isFinite(pubMs) && pubMs > nowMs) return 'scheduled'
  }
  return 'published'
}

export function isWorkVisibleToStudents(item, nowMs = Date.now()) {
  return getWorkPublishStatus(item, nowMs) === 'published'
}

// แปลงวันที่และเวลาท้องถิ่น (YYYY-MM-DD + HH:mm) เป็น ISO string ที่มี timezone ชัดเจน (UTC+7 -> UTC Z)
export function localDateTimeToIso(dateStr, timeStr = '08:00') {
  if (!dateStr) return null
  const [y, m, d] = String(dateStr).split('-').map(Number)
  const [hh, mm] = String(timeStr || '08:00').split(':').map(Number)
  if (!y || !m || !d) return null
  const dt = new Date(y, m - 1, d, Number.isFinite(hh) ? hh : 8, Number.isFinite(mm) ? mm : 0, 0, 0)
  if (Number.isNaN(dt.getTime())) return null
  return dt.toISOString()
}

// แปลง ISO timestamptz จาก DB กลับมาเป็น { date: 'YYYY-MM-DD', time: 'HH:mm' } ตามเวลาท้องถิ่นของเครื่องผู้ใช้
export function isoToLocalDateTime(iso) {
  if (!iso) return { date: '', time: '08:00' }
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return { date: '', time: '08:00' }
  const pad = (n) => String(n).padStart(2, '0')
  return {
    date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`,
    time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
  }
}

export function buildPublishPayload(mode, publishDate = '', publishTime = '08:00') {
  if (mode === 'draft') {
    return { is_published: false, publish_at: null }
  }
  if (mode === 'schedule') {
    return {
      is_published: true,
      publish_at: localDateTimeToIso(publishDate, publishTime || '08:00'),
    }
  }
  return { is_published: true, publish_at: null }
}

export function validatePublishSchedule({
  mode,
  publishDate = '',
  publishTime = '08:00',
  dueDate = '',
  dueTime = '23:59',
  nowMs = Date.now(),
  allowPastWhenEditing = false,
} = {}) {
  if (mode !== 'schedule') return { ok: true, error: '' }

  if (!publishDate) {
    return { ok: false, error: 'กรุณาเลือกวันและเวลาที่ต้องการปล่อยงาน' }
  }

  const pubIso = localDateTimeToIso(publishDate, publishTime || '08:00')
  if (!pubIso) {
    return { ok: false, error: 'วันและเวลาที่ตั้งปล่อยไม่ถูกต้อง' }
  }

  const pubMs = new Date(pubIso).getTime()
  if (!allowPastWhenEditing && pubMs <= nowMs) {
    return { ok: false, error: 'เวลาปล่อยงานต้องเป็นเวลาในอนาคต' }
  }

  if (dueDate) {
    const dueIso = localDateTimeToIso(dueDate, dueTime || '23:59')
    if (dueIso && pubMs >= new Date(dueIso).getTime()) {
      return { ok: false, error: 'เวลาปล่อยงานต้องอยู่ก่อนกำหนดส่ง' }
    }
  }

  return { ok: true, error: '' }
}
