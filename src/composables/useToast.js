import { ref } from 'vue'

const MAX_TOASTS = 5
const toasts = ref([])
const timers = new Map()
let nextId = 1

export function dismissToast(id) {
  const timer = timers.get(id)
  if (timer) {
    clearTimeout(timer)
    timers.delete(id)
  }
  toasts.value = toasts.value.filter((t) => t.id !== id)
}

export function clearToasts() {
  for (const timer of timers.values()) {
    clearTimeout(timer)
  }
  timers.clear()
  toasts.value = []
}

function scheduleDismiss(id, duration) {
  if (!duration || duration <= 0) return
  const existing = timers.get(id)
  if (existing) clearTimeout(existing)
  const timer = setTimeout(() => {
    dismissToast(id)
  }, duration)
  timers.set(id, timer)
}

export function pauseToast(id) {
  const timer = timers.get(id)
  if (timer) {
    clearTimeout(timer)
    timers.delete(id)
  }
}

export function resumeToast(id, remainingMs = 2000) {
  const item = toasts.value.find((t) => t.id === id)
  if (!item || !item.duration) return
  scheduleDismiss(id, Math.min(item.duration, remainingMs))
}

/**
 * Show a Neubrutalism toast notification.
 * @param {string} message
 * @param {'info'|'success'|'error'|'warning'} [type='info']
 * @param {number} [duration=4000]
 * @returns {number} toast id
 */
export function showToast(message, type = 'info', duration = 4000) {
  const text = String(message ?? '').trim()
  if (!text) return 0

  const safeType = ['info', 'success', 'error', 'warning'].includes(type) ? type : 'info'

  // Deduplicate identical active toast by resetting its timer instead of stacking duplicates
  const duplicate = toasts.value.find((t) => t.message === text && t.type === safeType)
  if (duplicate) {
    duplicate.duration = duration
    scheduleDismiss(duplicate.id, duration)
    return duplicate.id
  }

  const id = nextId++
  toasts.value = [...toasts.value, { id, message: text, type: safeType, duration }]

  if (toasts.value.length > MAX_TOASTS) {
    const oldest = toasts.value[0]
    if (oldest) dismissToast(oldest.id)
  }

  scheduleDismiss(id, duration)
  return id
}

export const toast = {
  show: showToast,
  info: (message, duration = 4000) => showToast(message, 'info', duration),
  success: (message, duration = 3500) => showToast(message, 'success', duration),
  warning: (message, duration = 4500) => showToast(message, 'warning', duration),
  error: (message, duration = 5000) => showToast(message, 'error', duration),
  dismiss: dismissToast,
  clear: clearToasts,
}

export function useToast() {
  return {
    toasts,
    showToast,
    dismissToast,
    clearToasts,
    pauseToast,
    resumeToast,
    toast,
  }
}
