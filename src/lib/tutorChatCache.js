// src/lib/tutorChatCache.js
// Pure helpers สำหรับจัดการ cache ประวัติแชท AI ติวเตอร์ และการผสานข้อมูลระหว่าง DB กับ localStorage

export const MAX_TUTOR_MESSAGES = 60
export const TUTOR_STORAGE_PREFIX = 'tutor_chat_v1:'
const DEDUPE_WINDOW_MS = 15_000

export function makeTutorStorageKey(userId, classroomId) {
  if (!userId || !classroomId) return ''
  return `${TUTOR_STORAGE_PREFIX}${userId}:${classroomId}`
}

export function normalizeChatMessage(raw, defaultPersisted = false) {
  if (!raw || typeof raw !== 'object') return null
  const role = raw.role === 'user' || raw.role === 'assistant' ? raw.role : null
  const content = typeof raw.content === 'string' ? raw.content : ''
  if (!role || !content.trim()) return null

  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim()
    : `${role}-${raw.created_at || ''}-${content.slice(0, 24)}`

  const createdAt = typeof raw.created_at === 'string' && raw.created_at.trim()
    ? raw.created_at
    : new Date().toISOString()

  return {
    id,
    role,
    content,
    created_at: createdAt,
    persisted: typeof raw.persisted === 'boolean' ? raw.persisted : defaultPersisted,
    ...(raw.pending ? { pending: true } : {}),
  }
}

function toMs(iso) {
  const ms = Date.parse(iso || '')
  return Number.isFinite(ms) ? ms : 0
}

function isSameSemanticMessage(a, b) {
  if (!a || !b) return false
  if (a.id === b.id) return true
  if (a.role !== b.role) return false
  if (a.content.trim() !== b.content.trim()) return false
  return Math.abs(toMs(a.created_at) - toMs(b.created_at)) <= DEDUPE_WINDOW_MS
}

function sortChronologically(list) {
  return list
    .map((msg, idx) => ({ msg, idx, ms: toMs(msg.created_at) }))
    .sort((a, b) => {
      if (a.ms !== b.ms) return a.ms - b.ms
      // กรณี timestamp เท่ากันพอดี ให้ข้อความ user มาก่อน assistant
      if (a.msg.role !== b.msg.role) {
        return a.msg.role === 'user' ? -1 : 1
      }
      return a.idx - b.idx
    })
    .map((item) => item.msg)
}

/**
 * ผสานข้อความจากฐานข้อมูล (ai_chat_messages) เข้ากับข้อความในหน่วยความจำ/localStorage
 * - ข้อความจาก DB ถือเป็น persisted = true
 * - ข้อความที่เพิ่งส่งในเบราว์เซอร์หรือยังไม่ได้รับยืนยันจาก DB SELECT (persisted = false) จะไม่ถูกทับหายแม้ DB คืน []
 * - ถ้าผู้ใช้กด "ล้างแชท" (clearedAt) จะตัดข้อความที่เก่ากว่าหรือเท่ากับ clearedAt ออกทั้งหมด
 */
export function mergeChatMessages(dbRows = [], localRows = [], { clearedAt = null, maxMessages = MAX_TUTOR_MESSAGES } = {}) {
  const clearedMs = clearedAt ? toMs(clearedAt) : 0

  const normalizedDb = (Array.isArray(dbRows) ? dbRows : [])
    .map((row) => normalizeChatMessage(row, true))
    .filter((row) => row && (!clearedMs || toMs(row.created_at) > clearedMs))

  const normalizedLocal = (Array.isArray(localRows) ? localRows : [])
    .map((row) => normalizeChatMessage(row, false))
    .filter((row) => row && (!clearedMs || toMs(row.created_at) > clearedMs))

  const result = []
  const pushUnique = (candidate) => {
    const existingIdx = result.findIndex((item) => isSameSemanticMessage(item, candidate))
    if (existingIdx === -1) {
      result.push(candidate)
      return
    }
    // ถ้าของใหม่มาจาก DB (persisted) หรือไม่ pending ให้แทนที่ตัวเก่าที่ยังเป็น temp/local
    const existing = result[existingIdx]
    if ((candidate.persisted && !existing.persisted) || (!candidate.pending && existing.pending)) {
      result[existingIdx] = candidate
    }
  }

  for (const row of normalizedDb) {
    pushUnique({ ...row, persisted: true })
  }

  const hasDbRows = normalizedDb.length > 0
  const oldestDbMs = hasDbRows
    ? Math.min(...normalizedDb.map((r) => toMs(r.created_at)))
    : 0

  for (const row of normalizedLocal) {
    // ถ้าข้อความนี้เคยยืนยันว่ามาจาก DB แล้ว (persisted: true)
    // แต่ตอนนี้ DB กลับมาโดยไม่มีข้อความนี้แล้ว (เช่น ถูกลบจากอุปกรณ์อื่น) ให้ปล่อยตาม DB
    if (row.persisted && !row.pending) {
      if (!hasDbRows) continue
      if (toMs(row.created_at) >= oldestDbMs) continue
    }
    pushUnique(row)
  }

  const sorted = sortChronologically(result)
  return sorted.length > maxMessages ? sorted.slice(-maxMessages) : sorted
}

/**
 * แทรกข้อความใหม่หลังส่งสำเร็จ โดยแทนที่ tempId และกันข้อความซ้ำ
 */
export function applySentMessages(currentMessages = [], tempId, userMessage, assistantMessage, { maxMessages = MAX_TUTOR_MESSAGES } = {}) {
  const base = (Array.isArray(currentMessages) ? currentMessages : [])
    .filter((m) => m && m.id !== tempId)
    .map((m) => normalizeChatMessage(m, Boolean(m.persisted)))
    .filter(Boolean)

  const additions = [userMessage, assistantMessage]
    .map((m) => normalizeChatMessage(m, false))
    .filter(Boolean)

  for (const msg of additions) {
    const dupIdx = base.findIndex((existing) => isSameSemanticMessage(existing, msg))
    if (dupIdx === -1) {
      base.push(msg)
    } else if (base[dupIdx].pending) {
      base[dupIdx] = msg
    }
  }

  const sorted = sortChronologically(base)
  return sorted.length > maxMessages ? sorted.slice(-maxMessages) : sorted
}

export function normalizeTutorFocus(raw) {
  if (!raw || typeof raw !== 'object') return null
  const kind = raw.kind === 'assignment' || raw.kind === 'announcement' ? raw.kind : null
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : null
  if (!kind || !id) return null
  return { kind, id }
}

export function readCachedTutorState(storage, userId, classroomId) {
  const empty = { messages: [], draft: '', selectedFocus: null, selectedAssignmentId: null, clearedAt: null }
  const key = makeTutorStorageKey(userId, classroomId)
  if (!key || !storage) {
    return empty
  }
  try {
    const raw = storage.getItem(key)
    if (!raw) return empty
    const parsed = JSON.parse(raw)
    const clearedAt = typeof parsed?.clearedAt === 'string' ? parsed.clearedAt : null
    const clearedMs = clearedAt ? toMs(clearedAt) : 0
    const messages = (Array.isArray(parsed?.messages) ? parsed.messages : [])
      .map((m) => normalizeChatMessage(m, Boolean(m?.persisted)))
      .filter((m) => m && !m.pending && (!clearedMs || toMs(m.created_at) > clearedMs))
      .slice(-MAX_TUTOR_MESSAGES)

    const legacyAssignmentId = typeof parsed?.selectedAssignmentId === 'string' && parsed.selectedAssignmentId.trim()
      ? parsed.selectedAssignmentId.trim()
      : null
    const selectedFocus = normalizeTutorFocus(parsed?.selectedFocus)
      || (legacyAssignmentId ? { kind: 'assignment', id: legacyAssignmentId } : null)

    return {
      messages: sortChronologically(messages),
      draft: typeof parsed?.draft === 'string' ? parsed.draft : '',
      selectedFocus,
      selectedAssignmentId: selectedFocus?.kind === 'assignment' ? selectedFocus.id : null,
      clearedAt,
    }
  } catch {
    return empty
  }
}

export function writeCachedTutorState(storage, userId, classroomId, state) {
  const key = makeTutorStorageKey(userId, classroomId)
  if (!key || !storage) return
  try {
    const messages = (Array.isArray(state?.messages) ? state.messages : [])
      .filter((m) => m && !m.pending)
      .slice(-MAX_TUTOR_MESSAGES)
      .map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        created_at: m.created_at,
        persisted: Boolean(m.persisted),
      }))

    const normalizedFocus = normalizeTutorFocus(state?.selectedFocus)
      || (typeof state?.selectedAssignmentId === 'string' && state.selectedAssignmentId.trim()
        ? { kind: 'assignment', id: state.selectedAssignmentId.trim() }
        : null)

    const payload = {
      messages,
      draft: typeof state?.draft === 'string' ? state.draft : '',
      selectedFocus: normalizedFocus,
      selectedAssignmentId: normalizedFocus?.kind === 'assignment' ? normalizedFocus.id : null,
      clearedAt: state?.clearedAt || null,
      updatedAt: new Date().toISOString(),
    }
    storage.setItem(key, JSON.stringify(payload))
  } catch {
    // เพิกเฉยกรณีโหมดส่วนตัวหรือพื้นที่ localStorage เต็ม (ยังคงอยู่ในหน่วยความจำได้)
  }
}
