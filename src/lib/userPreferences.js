// src/lib/userPreferences.js
// Pure helpers สำหรับการตั้งค่าการแสดงผล (ขนาดตัวอักษร / ลดแอนิเมชัน) และการแจ้งเตือน (เสียง / แยกประเภทตามบทบาท)

export const DISPLAY_PREFS_STORAGE_KEY = 'app_display_prefs_v1'
export const NOTIF_PREFS_STORAGE_KEY = 'app_notif_prefs_v1'

export const FONT_SCALE_OPTIONS = [
  { id: 'sm', label: 'เล็ก', pct: '92%', desc: 'กะทัดรัด เห็นข้อมูลต่อหน้ามากขึ้น', sampleSize: '12.5px' },
  { id: 'md', label: 'ปกติ', pct: '100%', desc: 'ขนาดมาตรฐาน อ่านสบายตา', sampleSize: '14px' },
  { id: 'lg', label: 'ใหญ่', pct: '112%', desc: 'ตัวอักษรใหญ่ขึ้น อ่านง่ายลดอาการล้าตา', sampleSize: '16px' },
]

const VALID_FONT_SCALES = new Set(FONT_SCALE_OPTIONS.map((o) => o.id))

export const DEFAULT_DISPLAY_PREFS = Object.freeze({
  fontScale: 'md',
  reduceMotion: false,
})

export const DEFAULT_NOTIF_PREFS = Object.freeze({
  sound: true,
  mutedCategories: [],
})

const ROLE_NOTIF_CATEGORIES = {
  student: [
    { key: 'work', label: 'งานและแบบทดสอบใหม่', desc: 'เมื่อครูมอบหมายการบ้านหรือปล่อยแบบทดสอบใหม่' },
    { key: 'announcement', label: 'ประกาศและสื่อการสอน', desc: 'เมื่อครูโพสต์ประกาศหรือแนบสไลด์/ชีทบทเรียน' },
    { key: 'graded', label: 'ผลการตรวจและคะแนน', desc: 'เมื่อครูตรวจให้คะแนนหรือส่งคำแนะนำกลับ' },
  ],
  teacher: [
    { key: 'submission', label: 'นักเรียนส่งงาน / แบบทดสอบ', desc: 'เมื่อมีนักเรียนส่งการบ้าน ส่งงานใหม่ หรือส่งข้อสอบ' },
    { key: 'focus_alert', label: 'นักเรียนสลับหน้าจอตอนสอบ', desc: 'แจ้งเตือนทันทีเมื่อนักเรียนสลับแท็บหรือออกจากหน้าข้อสอบ' },
    { key: 'general', label: 'ข่าวสารและกิจกรรมอื่นๆ', desc: 'การแจ้งเตือนทั่วไปเกี่ยวกับห้องเรียนและระบบ' },
  ],
  admin: [
    { key: 'teacher_request', label: 'คำขอสมัครเป็นครูใหม่', desc: 'เมื่อมีผู้สมัครขอสิทธิ์ครูรอการอนุมัติ' },
    { key: 'general', label: 'แจ้งเตือนระบบทั่วไป', desc: 'กิจกรรมและสถานะอื่นๆ ในระบบ' },
  ],
}

export function getNotificationCategoriesForRole(role) {
  return ROLE_NOTIF_CATEGORIES[role] || ROLE_NOTIF_CATEGORIES.student
}

export function normalizeDisplayPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const fontScale = VALID_FONT_SCALES.has(src.fontScale) ? src.fontScale : DEFAULT_DISPLAY_PREFS.fontScale
  const reduceMotion = Boolean(src.reduceMotion)
  return { fontScale, reduceMotion }
}

export function normalizeNotifPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const sound = typeof src.sound === 'boolean' ? src.sound : DEFAULT_NOTIF_PREFS.sound
  const mutedCategories = Array.isArray(src.mutedCategories)
    ? [...new Set(src.mutedCategories.filter((c) => typeof c === 'string' && c.trim()))]
    : []
  return { sound, mutedCategories }
}

export function readStoredDisplayPrefs(storage) {
  if (!storage) return { ...DEFAULT_DISPLAY_PREFS }
  try {
    const raw = storage.getItem(DISPLAY_PREFS_STORAGE_KEY)
    return raw ? normalizeDisplayPrefs(JSON.parse(raw)) : { ...DEFAULT_DISPLAY_PREFS }
  } catch {
    return { ...DEFAULT_DISPLAY_PREFS }
  }
}

export function writeStoredDisplayPrefs(storage, raw) {
  const normalized = normalizeDisplayPrefs(raw)
  if (storage) {
    try {
      storage.setItem(DISPLAY_PREFS_STORAGE_KEY, JSON.stringify(normalized))
    } catch {
      // เพิกเฉยกรณีโหมดส่วนตัวหรือ localStorage เต็ม
    }
  }
  return normalized
}

export function readStoredNotifPrefs(storage) {
  if (!storage) return { ...DEFAULT_NOTIF_PREFS, mutedCategories: [] }
  try {
    const raw = storage.getItem(NOTIF_PREFS_STORAGE_KEY)
    return raw ? normalizeNotifPrefs(JSON.parse(raw)) : { ...DEFAULT_NOTIF_PREFS, mutedCategories: [] }
  } catch {
    return { ...DEFAULT_NOTIF_PREFS, mutedCategories: [] }
  }
}

export function writeStoredNotifPrefs(storage, raw) {
  const normalized = normalizeNotifPrefs(raw)
  if (storage) {
    try {
      storage.setItem(NOTIF_PREFS_STORAGE_KEY, JSON.stringify(normalized))
    } catch {
      // เพิกเฉยกรณีโหมดส่วนตัวหรือ localStorage เต็ม
    }
  }
  return normalized
}

/**
 * แปลงค่า notifications.type จากฐานข้อมูลเป็นหมวดหมู่ตามบทบาทของผู้ใช้
 */
export function mapNotificationTypeToCategory(type, role = 'student') {
  const t = String(type || '').toLowerCase()

  if (role === 'teacher') {
    if (t === 'quiz_focus_alert') return 'focus_alert'
    if (t === 'new_submission' || t === 'resubmission' || t === 'quiz_submission' || t === 'submission') {
      return 'submission'
    }
    return 'general'
  }

  if (role === 'admin') {
    if (t.includes('teacher_request')) return 'teacher_request'
    return 'general'
  }

  // student (default)
  if (t === 'announcement' || t === 'new_announcement') return 'announcement'
  if (t === 'graded' || t === 'assignment_graded' || t === 'quiz_graded') return 'graded'
  return 'work'
}

export function isNotificationCategoryEnabled(categoryKey, notifPrefs) {
  const muted = Array.isArray(notifPrefs?.mutedCategories) ? notifPrefs.mutedCategories : []
  return !muted.includes(categoryKey)
}

export function isNotificationAllowed(notification, role, notifPrefs, masterEnabled = true) {
  if (!masterEnabled) return false
  const cat = mapNotificationTypeToCategory(notification?.type, role)
  return isNotificationCategoryEnabled(cat, notifPrefs)
}

let sharedAudioCtx = null

/**
 * เล่นเสียงแจ้งเตือนเบาๆ แบบ 2 โน้ตด้วย Web Audio API (ไม่พึ่งไฟล์เสียงภายนอก)
 */
export function playNotificationChime() {
  if (typeof window === 'undefined') return false
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return false
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx()
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {})
    }

    const now = sharedAudioCtx.currentTime
    const notes = [659.25, 880] // E5 -> A5 นุ่มๆ สบายหู

    notes.forEach((freq, idx) => {
      const osc = sharedAudioCtx.createOscillator()
      const gain = sharedAudioCtx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.11)

      const start = now + idx * 0.11
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.075, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)

      osc.connect(gain)
      gain.connect(sharedAudioCtx.destination)
      osc.start(start)
      osc.stop(start + 0.24)
    })
    return true
  } catch {
    return false
  }
}
