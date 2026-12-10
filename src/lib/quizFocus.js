// src/lib/quizFocus.js
// ตัวช่วยตรวจสอบสถานะและจัดรูปแบบข้อมูลการสลับแท็บ/หน้าต่างระหว่างทำแบบทดสอบ

export function isQuizFocusActive({
  hasQuiz = false,
  questionCount = 0,
  hasSubmitted = false,
  dueDate = null,
  nowMs = Date.now(),
} = {}) {
  if (!hasQuiz) return false
  if (!Number.isFinite(questionCount) || questionCount <= 0) return false
  if (hasSubmitted) return false

  if (dueDate) {
    const dueMs = new Date(dueDate).getTime()
    if (Number.isFinite(dueMs) && nowMs > dueMs) {
      return false
    }
  }

  return true
}

export function formatAwayDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0))
  if (sec < 60) return `${sec} วินาที`
  const min = Math.floor(sec / 60)
  const rem = sec % 60
  return rem > 0 ? `${min} นาที ${rem} วินาที` : `${min} นาที`
}

export function formatFocusReason(reason) {
  if (reason === 'window_blur') return 'สลับไปหน้าต่าง/แอปอื่น'
  return 'สลับแท็บ / พับหน้าจอ'
}

export function formatFocusTime(iso) {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

export function getFocusSeverity(leaveCount) {
  const n = Number(leaveCount) || 0
  if (n <= 0) return 'clean'
  if (n <= 2) return 'warn'
  return 'high'
}
