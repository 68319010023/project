// src/composables/useTutorChat.js
// Shared reactive store สำหรับแชท AI ติวเตอร์ แยกตาม (userId, classroomId)
// เก็บ state ในหน่วยความจำระดับโมดูล + localStorage และ sync กับ Supabase ai_chat_messages
// ทำให้สลับแท็บ เปลี่ยนหน้า เปิดหน้าเต็ม หรือรีเฟรชเบราว์เซอร์แล้วแชทไม่หาย (รวมถึงตอน AI กำลังพิมพ์คำตอบ)
import { reactive } from 'vue'
import { supabase } from '../lib/supabase.js'
import {
  MAX_TUTOR_MESSAGES,
  applySentMessages,
  makeTutorStorageKey,
  mergeChatMessages,
  normalizeTutorFocus,
  readCachedTutorState,
  writeCachedTutorState,
} from '../lib/tutorChatCache.js'

const MAX_MESSAGE_LENGTH = 1500
const sessions = new Map()
let lastActiveUserId = null
let storageListenerAttached = false

function getStorage() {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function isMissingTableError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  )
}

function persistSession(session) {
  if (!session?.userId || !session?.classroomId) return
  writeCachedTutorState(getStorage(), session.userId, session.classroomId, {
    messages: session.messages,
    draft: session.draft,
    selectedFocus: session.selectedFocus,
    selectedAssignmentId: session.selectedAssignmentId,
    clearedAt: session.clearedAt,
  })
}

function attachStorageListener() {
  if (storageListenerAttached || typeof window === 'undefined') return
  storageListenerAttached = true
  window.addEventListener('storage', (event) => {
    if (!event.key || !event.newValue) return
    for (const session of sessions.values()) {
      const key = makeTutorStorageKey(session.userId, session.classroomId)
      if (key !== event.key) continue
      const cached = readCachedTutorState(getStorage(), session.userId, session.classroomId)
      session.clearedAt = cached.clearedAt
      if (cached.messages.length === 0) {
        const pending = session.messages.filter((m) => m.pending)
        session.messages = pending
      } else {
        const pending = session.messages.filter((m) => m.pending)
        session.messages = mergeChatMessages(
          cached.messages.filter((m) => m.persisted),
          [...cached.messages.filter((m) => !m.persisted), ...pending],
          { clearedAt: cached.clearedAt, maxMessages: MAX_TUTOR_MESSAGES },
        )
      }
      if (!session.sending && !session.draft && cached.draft) {
        session.draft = cached.draft
      }
    }
  })
}

export function clearInMemoryTutorSessions() {
  sessions.clear()
  lastActiveUserId = null
}

export function getTutorSession(userId, classroomId) {
  if (!userId || !classroomId) return null
  attachStorageListener()

  // หากเปลี่ยนบัญชีผู้ใช้ ล้าง session ของบัญชีเดิมออกจากหน่วยความจำทันที
  if (lastActiveUserId && lastActiveUserId !== userId) {
    sessions.clear()
  }
  lastActiveUserId = userId

  const mapKey = `${userId}:${classroomId}`
  if (sessions.has(mapKey)) {
    return sessions.get(mapKey)
  }

  const cached = readCachedTutorState(getStorage(), userId, classroomId)
  const session = reactive({
    userId,
    classroomId,
    messages: cached.messages,
    draft: cached.draft,
    selectedFocus: cached.selectedFocus,
    selectedAssignmentId: cached.selectedAssignmentId,
    clearedAt: cached.clearedAt,
    hydrated: false,
    loadingHistory: cached.messages.length === 0,
    loadError: '',
    sending: false,
    sendError: '',
    clearing: false,
    clearError: '',
    _loadSeq: 0,
    _clearSeq: 0,
    _inFlightLoad: null,
  })

  sessions.set(mapKey, session)
  return session
}

export function setSessionDraft(session, value) {
  if (!session) return
  session.draft = typeof value === 'string' ? value : ''
  persistSession(session)
}

export function setSessionFocus(session, focus) {
  if (!session) return
  const normalized = normalizeTutorFocus(focus)
  session.selectedFocus = normalized
  session.selectedAssignmentId = normalized?.kind === 'assignment' ? normalized.id : null
  persistSession(session)
}

export function setSessionSelectedAssignment(session, assignmentId) {
  setSessionFocus(session, assignmentId ? { kind: 'assignment', id: assignmentId } : null)
}

export async function loadSessionHistory(session, { force = false } = {}) {
  if (!session?.userId || !session?.classroomId) return
  if (session._inFlightLoad && !force) {
    return session._inFlightLoad
  }

  const myLoadSeq = ++session._loadSeq
  const myClearSeq = session._clearSeq

  // ถ้ามีข้อความใน cache/หน่วยความจำแล้ว ไม่ต้องโชว์หน้าโหลดทับให้กระพริบ
  if (session.messages.length === 0) {
    session.loadingHistory = true
  }
  session.loadError = ''

  const run = (async () => {
    try {
      const { data, error } = await supabase
        .from('ai_chat_messages')
        .select('id, role, content, created_at')
        .eq('classroom_id', session.classroomId)
        .eq('student_id', session.userId)
        .order('created_at', { ascending: false })
        .limit(MAX_TUTOR_MESSAGES)

      if (myLoadSeq !== session._loadSeq || myClearSeq !== session._clearSeq) {
        return
      }

      if (error) {
        console.error('loadChatHistory error:', error)
        if (session.messages.length === 0 && !isMissingTableError(error)) {
          session.loadError = 'โหลดประวัติแชทไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
        }
        return
      }

      const dbRows = [...(data ?? [])].reverse()
      session.messages = mergeChatMessages(dbRows, session.messages, {
        clearedAt: session.clearedAt,
        maxMessages: MAX_TUTOR_MESSAGES,
      })
      session.hydrated = true
      persistSession(session)
    } catch (err) {
      console.error('loadChatHistory unexpected error:', err)
      if (myLoadSeq === session._loadSeq && session.messages.length === 0) {
        session.loadError = 'โหลดประวัติแชทไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      }
    } finally {
      if (myLoadSeq === session._loadSeq) {
        session.loadingHistory = false
        session._inFlightLoad = null
      }
    }
  })()

  session._inFlightLoad = run
  return run
}

export async function sendSessionMessage(session, presetText = null) {
  if (!session?.userId || !session?.classroomId) return { ok: false }

  const isPreset = typeof presetText === 'string'
  const text = (isPreset ? presetText : session.draft).trim()
  if (!text || session.sending) return { ok: false }

  if (text.length > MAX_MESSAGE_LENGTH) {
    session.sendError = `ข้อความยาวเกินไป (สูงสุด ${MAX_MESSAGE_LENGTH} ตัวอักษร)`
    return { ok: false }
  }

  const myClearSeq = session._clearSeq
  session.sendError = ''
  session.sending = true
  if (!isPreset) {
    session.draft = ''
    persistSession(session)
  }

  const tempId = `temp-${crypto.randomUUID()}`
  const optimistic = {
    id: tempId,
    role: 'user',
    content: text,
    created_at: new Date().toISOString(),
    persisted: false,
    pending: true,
  }
  session.messages = [...session.messages, optimistic]

  try {
    const focus = normalizeTutorFocus(session.selectedFocus)
    const { data, error } = await supabase.functions.invoke('tutor-chat', {
      body: {
        classroom_id: session.classroomId,
        message: text,
        assignment_id: focus?.kind === 'assignment' ? focus.id : null,
        announcement_id: focus?.kind === 'announcement' ? focus.id : null,
      },
    })

    if (error) {
      const serverBody = await error?.context?.json?.().catch(() => null)
      throw new Error(serverBody?.error || 'ส่งคำถามไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    }

    if (!data?.ok) {
      throw new Error(data?.error || 'AI ตอบกลับไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    }

    // ถ้าผู้ใช้กดล้างแชทไประหว่างรอ AI ตอบ ไม่ต้องนำข้อความเก่ากลับมาแสดง
    if (myClearSeq !== session._clearSeq) {
      return { ok: true, discarded: true }
    }

    const userMsg = data.user_message || {
      id: `local-u-${crypto.randomUUID()}`,
      role: 'user',
      content: text,
      created_at: optimistic.created_at,
    }
    const assistantMsg = data.assistant_message || null

    session.messages = applySentMessages(
      session.messages,
      tempId,
      userMsg,
      assistantMsg,
      { maxMessages: MAX_TUTOR_MESSAGES },
    )
    persistSession(session)
    return { ok: true }
  } catch (err) {
    console.error('tutor-chat error:', err)
    session.messages = session.messages.filter((m) => m.id !== tempId)
    if (!session.draft) {
      session.draft = text
    }
    session.sendError = err?.message || 'เชื่อมต่อ AI ติวเตอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    persistSession(session)
    return { ok: false, error: err }
  } finally {
    session.sending = false
  }
}

export async function clearSessionHistory(session) {
  if (!session?.userId || !session?.classroomId || session.clearing) {
    return { ok: false }
  }

  session.clearing = true
  session.clearError = ''
  const hadPersisted = session.messages.some((m) => m.persisted)

  // เก็บ timestamp ล่าสุดจากข้อความเดิม (เวลาฝั่งเซิร์ฟเวอร์) กันปัญหาเวลาเครื่องลูกเพี้ยนจากเซิร์ฟเวอร์
  let latestMsgIso = null
  let latestMsgMs = 0
  for (const m of session.messages) {
    const ms = Date.parse(m?.created_at || '')
    if (Number.isFinite(ms) && ms >= latestMsgMs) {
      latestMsgMs = ms
      latestMsgIso = m.created_at
    }
  }

  try {
    const { error } = await supabase
      .from('ai_chat_messages')
      .delete()
      .eq('classroom_id', session.classroomId)
      .eq('student_id', session.userId)

    if (error && !isMissingTableError(error) && hadPersisted) {
      console.error('clearHistory error:', error)
      session.clearError = 'ล้างประวัติแชทไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      return { ok: false, error }
    }

    session._clearSeq += 1
    // ถ้าลบใน DB สำเร็จแล้ว ไม่ต้องตั้ง clearedAt (ป้องกัน clock skew กรองข้อความใหม่ทิ้ง)
    // แต่ถ้า DB ลบไม่ได้ (เช่น ไม่มีตารางหรือ RLS ฝั่งลบ) ใช้เวลาของข้อความล่าสุดเป็นจุดตัดแทน
    session.clearedAt = error ? latestMsgIso : null
    session.messages = []
    session.sendError = ''
    session.loadError = ''
    persistSession(session)
    return { ok: true }
  } catch (err) {
    console.error('clearHistory unexpected error:', err)
    session.clearError = 'ล้างประวัติแชทไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    return { ok: false, error: err }
  } finally {
    session.clearing = false
  }
}
