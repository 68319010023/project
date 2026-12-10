// src/lib/quizShuffle.js
// ระบบสุ่มลำดับข้อคำถาม/ตัวเลือกแบบกำหนดเมล็ดพันธุ์ (deterministic ต่อ quiz + student) และตัวช่วยคำนวณเวลาสอบ

function hashSeed(str) {
  let h = 2166136261 >>> 0
  const s = String(str ?? '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function deterministicShuffle(items, seedStr) {
  const arr = [...(items || [])]
  if (arr.length <= 1) return arr
  const rand = mulberry32(hashSeed(seedStr))
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

// คืนรายการคำถามพร้อม displayChoices ที่มี originalIndex กำกับไว้ทุกตัวเลือก (เพื่อตรวจคำตอบฝั่งเซิร์ฟเวอร์ตรง 100%)
export function prepareQuizQuestionsForStudent(
  questions = [],
  { quizId = '', studentId = '', shuffleQuestions = false, shuffleChoices = false } = {},
) {
  const list = (questions || []).map((q) => {
    const rawChoices = Array.isArray(q?.choices) ? q.choices : []
    const indexedChoices = rawChoices.map((raw, originalIndex) => ({ raw, originalIndex }))
    const displayChoices =
      shuffleChoices && q?.type !== 'essay' && indexedChoices.length > 1
        ? deterministicShuffle(indexedChoices, `${quizId}:${studentId}:c:${q.id}`)
        : indexedChoices
    return {
      ...q,
      displayChoices,
    }
  })

  if (shuffleQuestions && list.length > 1) {
    return deterministicShuffle(list, `${quizId}:${studentId}:questions`)
  }
  return list
}

export function computeRemainingSeconds({
  startedAt = null,
  timeLimitMinutes = null,
  dueDate = null,
  nowMs = Date.now(),
} = {}) {
  const limitMin = Number(timeLimitMinutes)
  if (!Number.isFinite(limitMin) || limitMin <= 0 || !startedAt) return null

  const startMs = new Date(startedAt).getTime()
  if (!Number.isFinite(startMs)) return null

  let endMs = startMs + limitMin * 60 * 1000
  if (dueDate) {
    const dueMs = new Date(dueDate).getTime()
    if (Number.isFinite(dueMs) && dueMs < endMs) {
      endMs = dueMs
    }
  }

  return Math.max(0, Math.ceil((endMs - nowMs) / 1000))
}

export function formatCountdown(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const pad = (n) => String(n).padStart(2, '0')
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`
  return `${pad(m)}:${pad(s)}`
}
