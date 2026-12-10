// src/lib/quizMedia.js
// ตัวช่วยจัดการรูปภาพประกอบโจทย์และตัวเลือกของ Quiz (เก็บบน bucket: assignment-files แบบ private)

import { IMAGE_PREVIEW_EXTENSIONS, getFileExtension } from './security.js'

export const QUIZ_IMAGE_BUCKET = 'assignment-files'
export const MAX_QUIZ_IMAGE_SIZE = 5 * 1024 * 1024 // 5 MB ต่อรูป
export const QUIZ_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/bmp'

const ALLOWED_IMAGE_MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
}

// path ปลอดภัย 2 ระดับตรงกับนโยบาย RLS ของ bucket assignment-files: "<classroomId>/quiz-<uuid>.<ext>"
const SAFE_QUIZ_IMAGE_PATH_RE = /^[a-zA-Z0-9_-]+\/quiz-[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|gif|webp|bmp)$/i
const EMBEDDED_IMAGE_TOKEN_RE = /(?:^|\r?\n)\[\[img:([^\]\r\n]+)\]\]\s*$/

export function isSafeQuizImagePath(path) {
  if (typeof path !== 'string') return false
  return SAFE_QUIZ_IMAGE_PATH_RE.test(path.trim())
}

export function validateQuizImageFile(file, { maxSizeBytes = MAX_QUIZ_IMAGE_SIZE } = {}) {
  if (!file) return { ok: false, error: 'ไม่พบไฟล์รูปภาพ' }

  if (file.size > maxSizeBytes) {
    const mb = Math.round(maxSizeBytes / (1024 * 1024))
    return { ok: false, error: `รูปภาพใหญ่เกิน ${mb} MB กรุณาย่อขนาดก่อนแนบ` }
  }

  const mime = (file.type || '').toLowerCase().trim()
  if (mime === 'image/svg+xml') {
    return { ok: false, error: 'ไม่อนุญาตให้ใช้ไฟล์ SVG เพื่อความปลอดภัย (รองรับ JPG, PNG, WebP, GIF)' }
  }

  const nameExt = getFileExtension(file.name || '')
  const extFromName = IMAGE_PREVIEW_EXTENSIONS.includes(nameExt) ? nameExt : ''
  const extFromMime = ALLOWED_IMAGE_MIME_TO_EXT[mime] || ''

  // ถ้ามีทั้ง MIME และนามสกุล ต้องเป็นรูปที่อนุญาตทั้งคู่
  if (mime && !extFromMime) {
    return { ok: false, error: 'รองรับเฉพาะไฟล์รูปภาพ JPG, PNG, WebP หรือ GIF เท่านั้น' }
  }

  const ext = extFromName || extFromMime
  if (!ext) {
    return { ok: false, error: 'รองรับเฉพาะไฟล์รูปภาพ JPG, PNG, WebP หรือ GIF เท่านั้น' }
  }

  return { ok: true, ext }
}

// แยกข้อความกับ path รูปภาพที่ฝังไว้ท้ายสตริง (รองรับข้อมูลเก่าที่เป็นข้อความล้วน 100%)
export function parseQuizContent(raw) {
  let str = ''
  if (typeof raw === 'string') {
    str = raw
  } else if (raw && typeof raw === 'object') {
    str = String(raw.text ?? raw.label ?? '')
  } else if (raw !== null && raw !== undefined) {
    str = String(raw)
  }

  const match = str.match(EMBEDDED_IMAGE_TOKEN_RE)
  if (!match) {
    return { text: str.trim(), imagePath: null }
  }

  const candidatePath = match[1].trim()
  if (!isSafeQuizImagePath(candidatePath)) {
    return { text: str.trim(), imagePath: null }
  }

  const textPart = str.slice(0, match.index).trim()
  return { text: textPart, imagePath: candidatePath }
}

// รวมข้อความ + path รูปภาพกลับเป็นสตริงเดียวเพื่อเก็บในคอลัมน์ text / choices[] เดิมโดยไม่ต้องแก้ RPC
export function serializeQuizContent(text, imagePath) {
  const cleanText = String(text ?? '').trim()
  const cleanPath = isSafeQuizImagePath(imagePath) ? imagePath.trim() : null

  if (!cleanPath) return cleanText
  return cleanText ? `${cleanText}\n[[img:${cleanPath}]]` : `[[img:${cleanPath}]]`
}

// ดึง path รูปทั้งหมดจากรายการคำถามและคำตอบ (สำหรับขอ signed URLs แบบ batch หรือลบไฟล์ตอนลบ Quiz)
export function extractQuizImagePaths(questions = [], answersList = []) {
  const paths = new Set()

  const collect = (raw) => {
    const { imagePath } = parseQuizContent(raw)
    if (imagePath) paths.add(imagePath)
  }

  for (const q of questions || []) {
    if (!q) continue
    collect(q.question)
    if (Array.isArray(q.choices)) {
      for (const c of q.choices) collect(c)
    }
    if (q.correct_answer) collect(q.correct_answer)
  }

  for (const ans of answersList || []) {
    if (!ans) continue
    if (typeof ans === 'string') collect(ans)
    else if (typeof ans.answer === 'string') collect(ans.answer)
  }

  return [...paths]
}

// แปลงค่าคำตอบปรนัยจาก quiz_submissions (รองรับทั้งเก็บข้อความเต็มและเก็บ index)
export function resolveSubmittedChoiceContent(rawAnswer, choices = []) {
  if (rawAnswer === null || rawAnswer === undefined || rawAnswer === '') {
    return { empty: true, text: '', imagePath: null, choiceIndex: null }
  }

  const list = Array.isArray(choices) ? choices : []

  if (typeof rawAnswer === 'number' && Number.isInteger(rawAnswer) && rawAnswer >= 0 && rawAnswer < list.length) {
    const parsed = parseQuizContent(list[rawAnswer])
    return { empty: false, ...parsed, choiceIndex: rawAnswer }
  }

  const str = String(rawAnswer)
  const exactIdx = list.findIndex((c) => String(c) === str)
  if (exactIdx >= 0 || str.includes('[[img:')) {
    const parsed = parseQuizContent(str)
    return { empty: false, ...parsed, choiceIndex: exactIdx >= 0 ? exactIdx : null }
  }

  const trimmed = str.trim()
  if (/^\d+$/.test(trimmed)) {
    const idx = Number(trimmed)
    if (idx >= 0 && idx < list.length) {
      const parsed = parseQuizContent(list[idx])
      return { empty: false, ...parsed, choiceIndex: idx }
    }
  }

  const parsed = parseQuizContent(str)
  return { empty: false, ...parsed, choiceIndex: null }
}

// แปลงคำตอบในหน้าทำข้อสอบให้อยู่ในรูปแบบที่ RPC submit_quiz ตรวจกับ quiz_questions.correct_answer
// ฝั่ง DB (submit_quiz) เก็บและเทียบ (a->>'answer') = q.correct_answer ซึ่งเป็นสตริงตัวเลือกเต็ม (รวม [[img:...]] ถ้ามี)
export function buildQuizSubmissionAnswers(questions = [], answersMap = {}) {
  return (questions || []).map((q) => {
    const v = answersMap?.[q.id]
    if (q.type === 'essay') {
      return {
        question_id: q.id,
        answer: typeof v === 'string' ? v.trim() : '',
      }
    }

    const choices = Array.isArray(q.choices) ? q.choices : []
    let answer = null

    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < choices.length) {
      const rawChoice = choices[v]
      if (typeof rawChoice === 'string') {
        answer = rawChoice
      } else if (rawChoice && typeof rawChoice === 'object') {
        answer = String(rawChoice.text ?? rawChoice.label ?? '')
      } else if (rawChoice !== null && rawChoice !== undefined) {
        answer = String(rawChoice)
      }
    } else if (typeof v === 'string' && v !== '') {
      answer = v
    }

    return {
      question_id: q.id,
      answer,
    }
  })
}

export async function uploadQuizImage(supabase, classroomId, file) {
  const check = validateQuizImageFile(file)
  if (!check.ok) throw new Error(check.error)

  const filePath = `${classroomId}/quiz-${crypto.randomUUID()}.${check.ext}`
  const contentType = file.type || `image/${check.ext === 'jpg' ? 'jpeg' : check.ext}`

  const { error } = await supabase.storage
    .from(QUIZ_IMAGE_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType,
      upsert: false,
    })

  if (error) {
    console.error('uploadQuizImage error:', error)
    throw new Error(`อัปโหลดรูปภาพ "${file.name || 'รูปภาพ'}" ไม่สำเร็จ กรุณาลองใหม่`)
  }

  return filePath
}

export async function createQuizImageUrlMap(supabase, paths = [], expiresIn = 60 * 30) {
  const uniquePaths = [...new Set((paths || []).filter(isSafeQuizImagePath))]
  if (uniquePaths.length === 0) return {}

  const urlMap = {}
  try {
    const { data, error } = await supabase.storage
      .from(QUIZ_IMAGE_BUCKET)
      .createSignedUrls(uniquePaths, expiresIn)

    if (!error && Array.isArray(data)) {
      for (const item of data) {
        if (item?.path && item?.signedUrl) {
          urlMap[item.path] = item.signedUrl
        }
      }
      return urlMap
    }
  } catch (err) {
    console.warn('batch createSignedUrls failed, falling back to single requests:', err)
  }

  // Fallback กรณี batch ล้มเหลว: ขอทีละไฟล์เพื่อไม่ให้รูปที่เหลือพังตาม
  await Promise.all(
    uniquePaths.map(async (p) => {
      try {
        const { data } = await supabase.storage
          .from(QUIZ_IMAGE_BUCKET)
          .createSignedUrl(p, expiresIn)
        if (data?.signedUrl) urlMap[p] = data.signedUrl
      } catch {
        // ignore missing file
      }
    }),
  )

  return urlMap
}

export async function removeQuizImages(supabase, paths = []) {
  const uniquePaths = [...new Set((paths || []).filter(isSafeQuizImagePath))]
  if (uniquePaths.length === 0) return
  try {
    await supabase.storage.from(QUIZ_IMAGE_BUCKET).remove(uniquePaths)
  } catch (err) {
    console.warn('removeQuizImages failed:', err)
  }
}
