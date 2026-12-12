<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { supabase } from '../../lib/supabase.js'
import { quizWriteWasRejected, saveQuizEdit } from '../../lib/quizEdit.js'
import { toast } from '../../composables/useToast.js'
import {
  parseQuizCsv, parseQuizText, extractPdfText, normalizeImportedQuestions,
  fileToBase64, MAX_QUIZ_PDF_SIZE, MAX_QUIZ_CSV_SIZE,
} from '../../lib/quizImport.js'
import {
  QUIZ_IMAGE_ACCEPT, validateQuizImageFile, parseQuizContent, serializeQuizContent,
  extractQuizImagePaths, uploadQuizImage, createQuizImageUrlMap, removeQuizImages,
} from '../../lib/quizMedia.js'
import {
  getWorkPublishStatus, isoToLocalDateTime, buildPublishPayload, validatePublishSchedule,
} from '../../lib/workPublish.js'
import BaseModal from '../BaseModal.vue'
import ThaiDateTimePicker from '../ThaiDateTimePicker.vue'
import ImageLightbox from '../ImageLightbox.vue'
import {
  X, ChevronLeft, Plus, Trash2, CircleCheck, Lock,
  Upload, Sparkles, RefreshCw, AlertTriangle, FileText, ImagePlus, ZoomIn,
  Send, FileEdit, Clock, Timer, Shuffle,
} from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  quizId: { type: String, default: null }, // มีค่า = โหมดแก้ไข
})

const emit = defineEmits(['close', 'back', 'created', 'updated'])

const isEdit = computed(() => !!props.quizId)

const title = ref('')
const dueDateDate = ref('')
const dueDateTime = ref('23:59')
const publishMode = ref('now') // 'now' | 'draft' | 'schedule'
const publishDate = ref('')
const publishTime = ref('08:00')
const initialPublishState = ref({ mode: 'now', date: '', time: '08:00' })

// ตั้งค่าการสอบ: จำกัดเวลา + สุ่มลำดับข้อ/ตัวเลือก
const timeLimitMinutes = ref(null)
const shuffleQuestions = ref(false)
const shuffleChoices = ref(false)
const initialQuizOptions = ref({ timeLimitMinutes: null, shuffleQuestions: false, shuffleChoices: false })
const TIME_LIMIT_PRESETS = [15, 30, 45, 60]

function normalizedTimeLimit() {
  const n = Number(timeLimitMinutes.value)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.min(300, Math.max(1, Math.round(n)))
}

const saving = ref(false)
const savingLabel = ref('')
const loading = ref(false)
const loadFailed = ref(false)
const questionsLocked = ref(false)
const submittedCount = ref(0)
const errorMsg = ref('')
const fieldErrors = ref({})

const confirmDiscard = ref(false)
const confirmClearAll = ref(false)
const initialSnapshot = ref('')
const originalImagePaths = ref([])

// Lightbox สำหรับกดดูรูปขนาดใหญ่
const lightboxSrc = ref('')

// Hidden file input เดียวใช้ร่วมกันทุกโจทย์และตัวเลือก
const imagePickerInput = ref(null)
const activeImageTarget = ref(null) // { kind: 'question', tempId } | { kind: 'choice', tempId, choiceId }

// --- นำเข้าข้อสอบอัตโนมัติ (PDF / CSV / TXT — แกะในเบราว์เซอร์ก่อนฟรี ไม่ใช้ AI) ---
const importInput = ref(null)
const importing = ref(false)
const importingLabel = ref('')
const importFileName = ref('')
const importElapsed = ref(0)
const importError = ref('')
const importSummary = ref(null) // { total, mc, essay, warnings, source }
const importMode = ref('replace') // 'replace' | 'append'
const isDragging = ref(false)
const lastFallbackFile = ref(null) // เก็บไฟล์ PDF/TXT ล่าสุด เผื่อครูกดปุ่มสำรองให้ AI อ่าน (เช่น ไฟล์สแกน)
const canOfferAiFallback = ref(false)
let importTimer = null

const IMAGE_PLACEHOLDER_RE = /^\[ตัวเลือก\s+[A-Fก-ฉ]\s+—\s+ดูรูปในไฟล์ต้นฉบับ\]$/

function newChoice(text = '', imagePath = null, previewUrl = null) {
  return {
    id: crypto.randomUUID(),
    text,
    imagePath,
    pendingFile: null,
    previewUrl,
    isBlobUrl: false,
  }
}

function newQuestion(type = 'mc') {
  return {
    tempId: crypto.randomUUID(),
    type,
    question: '',
    imagePath: null,
    pendingFile: null,
    previewUrl: null,
    isBlobUrl: false,
    choices: [newChoice(), newChoice()],
    correctIndex: null,
    points: 1,
  }
}

function fromImportedQuestion(item) {
  const rawChoices = Array.isArray(item.choices) && item.choices.length >= 2
    ? item.choices
    : ['', '']
  return {
    tempId: item.tempId || crypto.randomUUID(),
    type: item.type || 'mc',
    question: item.question || '',
    imagePath: null,
    pendingFile: null,
    previewUrl: null,
    isBlobUrl: false,
    choices: rawChoices.map((c) => newChoice(String(c ?? ''))),
    correctIndex: item.correctIndex ?? null,
    points: item.points ?? 1,
  }
}

function revokePreview(item) {
  if (item?.isBlobUrl && item.previewUrl) {
    URL.revokeObjectURL(item.previewUrl)
  }
}

function revokeQuestionPreviews(q) {
  if (!q) return
  revokePreview(q)
  for (const c of q.choices || []) revokePreview(c)
}

const questions = ref([newQuestion()])

onBeforeUnmount(() => {
  clearInterval(importTimer)
  for (const q of questions.value) revokeQuestionPreviews(q)
})

function hasQuestionImage(q) {
  return !!(q?.pendingFile || q?.imagePath)
}

function hasChoiceImage(c) {
  return !!(c?.pendingFile || c?.imagePath)
}

function hasChoiceContent(c) {
  return !!c && (c.text.trim() !== '' || hasChoiceImage(c))
}

function hasQuestionContent(q) {
  return !!q && (q.question.trim() !== '' || hasQuestionImage(q))
}

const maxScore = computed(() =>
  questions.value.reduce((sum, q) => sum + (Number(q.points) || 0), 0)
)

const hasTypedQuestions = computed(() =>
  questions.value.some(
    (q) => hasQuestionContent(q) || (q.type === 'mc' && q.choices.some(hasChoiceContent))
  )
)

const canClearAll = computed(() => questions.value.length > 1 || hasTypedQuestions.value)

const missingAnswerQuestions = computed(() =>
  questions.value.filter(
    (q) => q.type === 'mc' && (q.correctIndex === null || !hasChoiceContent(q.choices[q.correctIndex]))
  )
)

function makeSnapshot() {
  return JSON.stringify({
    title: title.value,
    dueDateDate: dueDateDate.value,
    dueDateTime: dueDateTime.value,
    publishMode: publishMode.value,
    publishDate: publishDate.value,
    publishTime: publishTime.value,
    timeLimitMinutes: normalizedTimeLimit(),
    shuffleQuestions: shuffleQuestions.value,
    shuffleChoices: shuffleChoices.value,
    questions: questions.value.map((q) => ({
      type: q.type,
      question: q.question,
      image: q.pendingFile ? `${q.pendingFile.name}:${q.pendingFile.size}` : (q.imagePath || ''),
      choices: q.choices.map((c) => ({
        text: c.text,
        image: c.pendingFile ? `${c.pendingFile.name}:${c.pendingFile.size}` : (c.imagePath || ''),
      })),
      correctIndex: q.correctIndex,
      points: q.points,
    })),
  })
}

const submitButtonText = computed(() => {
  if (saving.value) return savingLabel.value || 'กำลังบันทึก...'
  if (isEdit.value) {
    if (!questionsLocked.value && publishMode.value === 'draft') return 'บันทึกฉบับร่าง'
    if (!questionsLocked.value && publishMode.value === 'schedule') return 'บันทึกเวลาปล่อย'
    return 'บันทึกการแก้ไข'
  }
  if (publishMode.value === 'draft') return 'บันทึกฉบับร่าง'
  if (publishMode.value === 'schedule') return 'ตั้งเวลาปล่อย'
  return 'สร้างแบบทดสอบ'
})

const isDirty = computed(() => {
  if (loading.value || loadFailed.value) return false
  return makeSnapshot() !== initialSnapshot.value
})

function handleRequestClose() {
  if (saving.value || importing.value) return
  if (isDirty.value && !confirmDiscard.value) {
    confirmDiscard.value = true
    return
  }
  emit('close')
}

// --- จัดการรูปภาพประกอบโจทย์และตัวเลือก ---
function openQuestionImagePicker(q) {
  if (saving.value || importing.value) return
  activeImageTarget.value = { kind: 'question', tempId: q.tempId }
  imagePickerInput.value?.click()
}

function openChoiceImagePicker(q, choice) {
  if (saving.value || importing.value) return
  activeImageTarget.value = { kind: 'choice', tempId: q.tempId, choiceId: choice.id }
  imagePickerInput.value?.click()
}

function attachImageToTarget(targetObj, file, { isChoice = false } = {}) {
  const check = validateQuizImageFile(file)
  if (!check.ok) {
    toast.error(check.error)
    return
  }
  revokePreview(targetObj)
  targetObj.pendingFile = file
  targetObj.imagePath = null
  targetObj.previewUrl = URL.createObjectURL(file)
  targetObj.isBlobUrl = true

  // ถ้าตัวเลือกเดิมเป็นข้อความชั่วคราวจาก PDF กราฟ ให้ล้างออกให้อัตโนมัติเมื่อครูแนบรูปจริง
  if (isChoice && IMAGE_PLACEHOLDER_RE.test(targetObj.text.trim())) {
    targetObj.text = ''
  }
}

function removeImageFromTarget(targetObj) {
  revokePreview(targetObj)
  targetObj.pendingFile = null
  targetObj.imagePath = null
  targetObj.previewUrl = null
  targetObj.isBlobUrl = false
}

function handleImagePickerChange(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  const target = activeImageTarget.value
  activeImageTarget.value = null
  if (!file || !target) return

  const q = questions.value.find((item) => item.tempId === target.tempId)
  if (!q) return

  if (target.kind === 'question') {
    attachImageToTarget(q, file, { isChoice: false })
  } else if (target.kind === 'choice') {
    const choice = q.choices.find((c) => c.id === target.choiceId)
    if (choice) attachImageToTarget(choice, file, { isChoice: true })
  }
}

// รองรับ Ctrl+V วางรูปจากคลิปบอร์ด (เช่น Snipping Tool) ลงในช่องคำถามหรือตัวเลือกได้ทันที
function handlePasteImage(event, targetObj, { isChoice = false } = {}) {
  const items = event.clipboardData?.items
  if (!items) return
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) {
        event.preventDefault()
        attachImageToTarget(targetObj, file, { isChoice })
        toast.success(isChoice ? 'วางรูปภาพในตัวเลือกแล้ว' : 'วางรูปภาพประกอบโจทย์แล้ว')
        return
      }
    }
  }
}

function triggerImportPicker() {
  if (importing.value || saving.value) return
  importInput.value?.click()
}

function cleanFileTitle(filename) {
  return String(filename ?? '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
}

function applyImportedQuestions(result, suggestedTitle, sourceLabel) {
  const mapped = result.questions.map(fromImportedQuestion)
  const mode = hasTypedQuestions.value ? importMode.value : 'replace'
  if (mode === 'append' && hasTypedQuestions.value) {
    questions.value = [...questions.value, ...mapped]
  } else {
    for (const q of questions.value) revokeQuestionPreviews(q)
    questions.value = mapped
  }

  if (!title.value.trim() && suggestedTitle) {
    title.value = suggestedTitle
  }

  confirmClearAll.value = false
  fieldErrors.value = {}
  errorMsg.value = ''
  importSummary.value = {
    ...result.stats,
    warnings: result.warnings,
    source: sourceLabel,
  }

  const msg = result.stats.missingAnswerCount > 0
    ? `นำเข้า ${result.stats.total} ข้อแล้ว (เหลือเลือกเฉลย ${result.stats.missingAnswerCount} ข้อ)`
    : `นำเข้าข้อสอบ ${result.stats.total} ข้อเรียบร้อยแล้ว`
  toast.success(msg)
}

async function scrollToFirstMissingAnswer() {
  const first = missingAnswerQuestions.value[0]
  if (!first) return
  await nextTick()
  document.getElementById(`quiz-q-${first.tempId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function processImportFile(file) {
  if (!file || importing.value || saving.value) return

  importError.value = ''
  importSummary.value = null
  lastFallbackFile.value = null
  canOfferAiFallback.value = false

  const name = file.name || ''
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
  const mime = (file.type || '').toLowerCase()

  const isCsv = ext === 'csv' || mime === 'text/csv' || mime === 'application/vnd.ms-excel'
  const isPdf = ext === 'pdf' || mime === 'application/pdf'
  const isTxt = ext === 'txt' || mime === 'text/plain'

  if (!isCsv && !isPdf && !isTxt) {
    importError.value = 'รองรับเฉพาะไฟล์ .pdf, .csv หรือ .txt เท่านั้น'
    return
  }

  // --- 1) CSV: แปลงฝั่ง Frontend ทันที (ไม่ใช้ AI) ---
  if (isCsv) {
    if (file.size > MAX_QUIZ_CSV_SIZE) {
      importError.value = 'ไฟล์ CSV ใหญ่เกิน 2 MB'
      return
    }
    try {
      const text = await file.text()
      const result = parseQuizCsv(text)
      applyImportedQuestions(result, cleanFileTitle(name), 'CSV')
    } catch (err) {
      console.error('CSV import error:', err)
      importError.value = err?.message || 'อ่านไฟล์ CSV ไม่สำเร็จ กรุณาตรวจสอบรูปแบบไฟล์'
      toast.error(importError.value)
    }
    return
  }

  // --- 2) PDF / TXT: แกะในเบราว์เซอร์ก่อนด้วย pdfjs-dist + Regex (ฟรี ไม่ใช้ AI) ---
  if (isPdf && file.size > MAX_QUIZ_PDF_SIZE) {
    importError.value = 'ไฟล์ PDF ใหญ่เกิน 6 MB กรุณาลดขนาดไฟล์หรือแบ่งชุดข้อสอบ'
    return
  }
  if (isTxt && file.size > MAX_QUIZ_CSV_SIZE) {
    importError.value = 'ไฟล์ TXT ใหญ่เกิน 2 MB'
    return
  }

  importing.value = true
  importFileName.value = name
  importingLabel.value = isPdf ? `กำลังอ่านไฟล์ PDF "${name}"...` : `กำลังอ่านไฟล์ "${name}"...`
  importElapsed.value = 0
  clearInterval(importTimer)
  importTimer = setInterval(() => { importElapsed.value++ }, 1000)

  try {
    const rawText = isPdf ? await extractPdfText(file) : await file.text()
    const parsed = parseQuizText(rawText)

    if (parsed.isLikelyScanned) {
      lastFallbackFile.value = { file, isPdf, name }
      canOfferAiFallback.value = true
      importError.value = 'ไฟล์ PDF นี้น่าจะเป็นภาพสแกน (ไม่มีข้อความในไฟล์) — สามารถกดปุ่มด้านล่างเพื่อให้ AI อ่านจากภาพแทนได้'
      return
    }

    if (parsed.questions.length === 0) {
      lastFallbackFile.value = { file, isPdf, name }
      canOfferAiFallback.value = true
      importError.value = 'ไม่พบรูปแบบข้อสอบมาตรฐาน (เช่น 1. ... ก. ข. ค. ง.) — สามารถกดปุ่มด้านล่างเพื่อให้ AI ช่วยแกะแทนได้'
      return
    }

    // แกะสำเร็จในเครื่องฟรี! แต่ยังเก็บไฟล์ไว้เผื่อรูปแบบซับซ้อนแล้วครูอยากให้ AI ช่วยแกะใหม่
    lastFallbackFile.value = { file, isPdf, name }
    canOfferAiFallback.value = true
    applyImportedQuestions(parsed, parsed.title || cleanFileTitle(name), isPdf ? 'PDF' : 'TXT')
  } catch (err) {
    console.error('Local PDF/TXT parse error:', err)
    lastFallbackFile.value = { file, isPdf, name }
    canOfferAiFallback.value = true
    importError.value = 'อ่านไฟล์ในเบราว์เซอร์ไม่สำเร็จ — ลองกดปุ่มเพื่อให้ AI ช่วยแกะไฟล์นี้แทนได้'
  } finally {
    clearInterval(importTimer)
    importing.value = false
  }
}

// ตัวสำรอง: ใช้ AI อ่านไฟล์สแกนหรือไฟล์ที่รูปแบบซับซ้อน (เรียกเฉพาะตอนครูกดปุ่มเอง)
async function runAiFallbackImport() {
  if (!lastFallbackFile.value || importing.value || saving.value) return
  const { file, isPdf, name } = lastFallbackFile.value

  importError.value = ''
  importing.value = true
  importFileName.value = name
  importingLabel.value = `AI กำลังอ่านและแกะข้อสอบจาก "${name}"...`
  importElapsed.value = 0
  clearInterval(importTimer)
  importTimer = setInterval(() => { importElapsed.value++ }, 1000)

  try {
    const payload = {
      classroom_id: props.classroomId,
      file_name: name,
      mime_type: isPdf ? 'application/pdf' : 'text/plain',
    }
    if (isPdf) {
      payload.file_base64 = await fileToBase64(file)
    } else {
      payload.text_content = await file.text()
    }

    const { data, error } = await supabase.functions.invoke('parse-quiz-file', {
      body: payload,
    })

    if (error) {
      const serverBody = await error?.context?.json?.().catch(() => null)
      throw new Error(serverBody?.error || 'AI อ่านไฟล์ข้อสอบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    }

    if (!data?.ok || !Array.isArray(data?.questions)) {
      throw new Error(data?.error || 'ไม่พบข้อคำถามในไฟล์นี้')
    }

    const result = normalizeImportedQuestions(data.questions)
    if (result.questions.length === 0) {
      throw new Error('ไม่พบข้อคำถามที่นำเข้าได้จากไฟล์นี้')
    }

    canOfferAiFallback.value = false
    applyImportedQuestions(result, data.title || cleanFileTitle(name), isPdf ? 'PDF (AI)' : 'TXT (AI)')
  } catch (err) {
    console.error('AI quiz fallback import error:', err)
    importError.value = err?.message || 'AI แกะข้อสอบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    toast.error(importError.value)
  } finally {
    clearInterval(importTimer)
    importing.value = false
  }
}

function handleImportFileChange(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (file) processImportFile(file)
}

function handleDrop(e) {
  isDragging.value = false
  if (importing.value || saving.value) return
  const file = e.dataTransfer?.files?.[0]
  if (file) processImportFile(file)
}

onMounted(async () => {
  if (!isEdit.value) {
    initialSnapshot.value = makeSnapshot()
    return
  }
  loading.value = true

  let [quizRes, questionsRes, subsRes] = await Promise.all([
    supabase
      .from('quizzes')
      .select('id, title, due_date, is_published, publish_at, time_limit_minutes, shuffle_questions, shuffle_choices')
      .eq('id', props.quizId)
      .single(),
    supabase
      .from('quiz_questions')
      .select('id, question, type, points, choices, correct_answer, created_at')
      .eq('quiz_id', props.quizId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('quiz_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('quiz_id', props.quizId),
  ])

  if (quizRes.error?.code === '42703') {
    quizRes = await supabase.from('quizzes').select('id, title, due_date, is_published, publish_at').eq('id', props.quizId).single()
    if (quizRes.error?.code === '42703') {
      quizRes = await supabase.from('quizzes').select('id, title, due_date').eq('id', props.quizId).single()
    }
  }

  if (quizRes.error || !quizRes.data || questionsRes.error) {
    loading.value = false
    console.error('load quiz error:', quizRes.error, questionsRes.error)
    loadFailed.value = true
    errorMsg.value = 'โหลดข้อมูลแบบทดสอบไม่สำเร็จ'
    return
  }

  const rawRows = questionsRes.data || []
  const existingPaths = extractQuizImagePaths(rawRows)
  originalImagePaths.value = existingPaths
  const signedMap = await createQuizImageUrlMap(supabase, existingPaths)

  loading.value = false

  const quiz = quizRes.data
  title.value = quiz.title || ''
  if (quiz.due_date) {
    dueDateDate.value = quiz.due_date.slice(0, 10)
    dueDateTime.value = quiz.due_date.slice(11, 16) || '23:59'
  }

  const pubStatus = getWorkPublishStatus(quiz)
  if (pubStatus === 'draft') {
    publishMode.value = 'draft'
  } else if (pubStatus === 'scheduled') {
    publishMode.value = 'schedule'
    const localPub = isoToLocalDateTime(quiz.publish_at)
    publishDate.value = localPub.date
    publishTime.value = localPub.time
  } else {
    publishMode.value = 'now'
  }
  initialPublishState.value = {
    mode: publishMode.value,
    date: publishDate.value,
    time: publishTime.value,
  }

  timeLimitMinutes.value = quiz.time_limit_minutes ?? null
  shuffleQuestions.value = !!quiz.shuffle_questions
  shuffleChoices.value = !!quiz.shuffle_choices
  initialQuizOptions.value = {
    timeLimitMinutes: normalizedTimeLimit(),
    shuffleQuestions: shuffleQuestions.value,
    shuffleChoices: shuffleChoices.value,
  }

  submittedCount.value = subsRes.count || 0
  questionsLocked.value = submittedCount.value > 0

  const loaded = rawRows.map((row) => {
    const parsedQ = parseQuizContent(row.question || '')
    const rawChoices = row.type === 'mc' && Array.isArray(row.choices) ? row.choices : []
    const idx = row.type === 'mc' ? rawChoices.indexOf(row.correct_answer) : -1
    const choices = rawChoices.map((rawC) => {
      const parsedC = parseQuizContent(rawC)
      return newChoice(parsedC.text, parsedC.imagePath, parsedC.imagePath ? signedMap[parsedC.imagePath] || null : null)
    })
    while (choices.length < 2) choices.push(newChoice())

    return {
      tempId: crypto.randomUUID(),
      type: row.type || 'mc',
      question: parsedQ.text,
      imagePath: parsedQ.imagePath,
      pendingFile: null,
      previewUrl: parsedQ.imagePath ? signedMap[parsedQ.imagePath] || null : null,
      isBlobUrl: false,
      choices,
      correctIndex: idx >= 0 ? idx : null,
      points: row.points ?? 1,
    }
  })

  questions.value = loaded.length > 0 ? loaded : [newQuestion()]
  initialSnapshot.value = makeSnapshot()
})

function addQuestion(type) {
  confirmClearAll.value = false
  questions.value.push(newQuestion(type))
}

function removeQuestion(tempId) {
  if (questions.value.length <= 1) return
  const target = questions.value.find((q) => q.tempId === tempId)
  if (target) revokeQuestionPreviews(target)
  questions.value = questions.value.filter((q) => q.tempId !== tempId)
}

function clearAllQuestions() {
  for (const q of questions.value) revokeQuestionPreviews(q)
  questions.value = [newQuestion()]
  importSummary.value = null
  importError.value = ''
  fieldErrors.value = {}
  errorMsg.value = ''
  confirmClearAll.value = false
  toast.success('ล้างรายการคำถามทั้งหมดแล้ว')
}

function addChoice(q) {
  if (q.choices.length >= 6) return
  q.choices.push(newChoice())
}

function removeChoice(q, idx) {
  if (q.choices.length <= 2) return
  revokePreview(q.choices[idx])
  q.choices.splice(idx, 1)
  if (q.correctIndex === idx) q.correctIndex = null
  else if (q.correctIndex > idx) q.correctIndex -= 1
}

async function validate() {
  fieldErrors.value = {}
  let firstInvalidAnchor = null

  if (!title.value.trim()) {
    fieldErrors.value.title = 'กรุณากรอกชื่อแบบทดสอบ'
    firstInvalidAnchor = 'quiz-title-input'
  }

  if (!questionsLocked.value) {
    const scheduleCheck = validatePublishSchedule({
      mode: publishMode.value,
      publishDate: publishDate.value,
      publishTime: publishTime.value,
      dueDate: dueDateDate.value,
      dueTime: dueDateTime.value,
    })
    if (!scheduleCheck.ok) {
      fieldErrors.value.publishAt = scheduleCheck.error
      if (!firstInvalidAnchor) firstInvalidAnchor = 'quiz-publish-section'
    }

    questions.value.forEach((q, idx) => {
      if (!hasQuestionContent(q)) {
        fieldErrors.value[q.tempId] = `ข้อที่ ${idx + 1}: กรุณากรอกคำถามหรือแนบรูปประกอบ`
        if (!firstInvalidAnchor) firstInvalidAnchor = `quiz-q-${q.tempId}`
        return
      }
      if (!q.points || q.points <= 0) {
        fieldErrors.value[q.tempId] = `ข้อที่ ${idx + 1}: กรุณากรอกคะแนนให้ถูกต้อง`
        if (!firstInvalidAnchor) firstInvalidAnchor = `quiz-q-${q.tempId}`
        return
      }
      if (q.type === 'mc') {
        const filledChoices = q.choices.filter(hasChoiceContent)
        if (filledChoices.length < 2) {
          fieldErrors.value[q.tempId] = `ข้อที่ ${idx + 1}: ปรนัยต้องมีตัวเลือกอย่างน้อย 2 ข้อ (ข้อความหรือรูปภาพ)`
          if (!firstInvalidAnchor) firstInvalidAnchor = `quiz-q-${q.tempId}`
          return
        }
        if (q.correctIndex === null || !hasChoiceContent(q.choices[q.correctIndex])) {
          fieldErrors.value[q.tempId] = `ข้อที่ ${idx + 1}: กรุณาเลือกคำตอบที่ถูกต้อง`
          if (!firstInvalidAnchor) firstInvalidAnchor = `quiz-q-${q.tempId}`
        }
      }
    })
  }

  if (firstInvalidAnchor) {
    const count = Object.keys(fieldErrors.value).length
    errorMsg.value = `กรุณาตรวจสอบข้อมูลให้ครบถ้วน (พบ ${count} จุดที่ต้องแก้ไข)`
    await nextTick()
    document.getElementById(firstInvalidAnchor)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return false
  }

  return true
}

async function handleSubmit() {
  errorMsg.value = ''
  confirmDiscard.value = false
  confirmClearAll.value = false
  if (!(await validate()) || saving.value) return

  saving.value = true
  savingLabel.value = 'กำลังบันทึก...'
  const newlyUploadedPaths = []
  let keepUploads = false

  try {
    // อัปโหลดรูปภาพใหม่ทั้งหมดก่อนบันทึก (ทั้งรูปโจทย์และรูปตัวเลือก)
    const uploadTasks = []
    if (!questionsLocked.value) {
      for (const q of questions.value) {
        if (q.pendingFile) {
          uploadTasks.push({ key: `q:${q.tempId}`, file: q.pendingFile })
        }
        if (q.type === 'mc') {
          for (const c of q.choices) {
            if (c.pendingFile && hasChoiceContent(c)) {
              uploadTasks.push({ key: `c:${c.id}`, file: c.pendingFile })
            }
          }
        }
      }
    }

    const uploadedPathByKey = {}
    if (uploadTasks.length > 0) {
      let done = 0
      savingLabel.value = `กำลังอัปโหลดรูปภาพ (0/${uploadTasks.length})...`
      const CONCURRENCY = 4
      let cursor = 0
      let firstUploadError = null

      const worker = async () => {
        while (cursor < uploadTasks.length) {
          const task = uploadTasks[cursor++]
          try {
            const path = await uploadQuizImage(supabase, props.classroomId, task.file)
            uploadedPathByKey[task.key] = path
            newlyUploadedPaths.push(path)
          } catch (err) {
            if (!firstUploadError) firstUploadError = err
          } finally {
            done++
            savingLabel.value = `กำลังอัปโหลดรูปภาพ (${done}/${uploadTasks.length})...`
          }
        }
      }

      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, uploadTasks.length) }, worker))
      if (firstUploadError) throw firstUploadError
    }

    savingLabel.value = 'กำลังบันทึกแบบทดสอบ...'

    const buildSerializedQuestion = (q) => {
      const qImgPath = uploadedPathByKey[`q:${q.tempId}`] ?? q.imagePath ?? null
      const serializedQuestion = serializeQuizContent(q.question, qImgPath)

      if (q.type !== 'mc') {
        return {
          question: serializedQuestion,
          type: q.type,
          points: Number(q.points),
          choices: null,
          correct_answer: null,
        }
      }

      const serializedChoices = []
      let serializedCorrect = null
      q.choices.forEach((c, idx) => {
        if (!hasChoiceContent(c)) return
        const cImgPath = uploadedPathByKey[`c:${c.id}`] ?? c.imagePath ?? null
        const serializedChoice = serializeQuizContent(c.text, cImgPath)
        serializedChoices.push(serializedChoice)
        if (idx === q.correctIndex) serializedCorrect = serializedChoice
      })

      return {
        question: serializedQuestion,
        type: 'mc',
        points: Number(q.points),
        choices: serializedChoices,
        correct_answer: serializedCorrect,
      }
    }

    const due_date = dueDateDate.value
      ? `${dueDateDate.value}T${dueDateTime.value || '23:59'}:00`
      : null
    const publishPayload = buildPublishPayload(publishMode.value, publishDate.value, publishTime.value)
    const quizOptionsPayload = {
      time_limit_minutes: normalizedTimeLimit(),
      shuffle_questions: !!shuffleQuestions.value,
      shuffle_choices: !!shuffleChoices.value,
    }

    if (isEdit.value) {
      const params = {
        p_quiz_id: props.quizId,
        p_title: title.value.trim(),
        p_due_date: due_date,
      }

      let serializedRows = null
      if (!questionsLocked.value) {
        serializedRows = questions.value.map(buildSerializedQuestion)
        params.p_questions = serializedRows
      }

      const requestedState = { mode: publishMode.value, date: publishDate.value, time: publishTime.value }
      const publishChanged =
        !questionsLocked.value &&
        (requestedState.mode !== initialPublishState.value?.mode ||
          requestedState.date !== initialPublishState.value?.date ||
          requestedState.time !== initialPublishState.value?.time)
      const edit = await saveQuizEdit(supabase, params, publishChanged ? publishPayload : null)
      if (publishChanged) initialPublishState.value = edit.visibilitySaved ? requestedState : null
      keepUploads = edit.keepUploads
      if (edit.error) throw edit.error

      const optionsChanged =
        !questionsLocked.value &&
        (quizOptionsPayload.time_limit_minutes !== initialQuizOptions.value.timeLimitMinutes ||
          quizOptionsPayload.shuffle_questions !== initialQuizOptions.value.shuffleQuestions ||
          quizOptionsPayload.shuffle_choices !== initialQuizOptions.value.shuffleChoices)

      if (optionsChanged) {
        const { error: optErr } = await supabase.rpc('set_quiz_options', {
          p_quiz_id: props.quizId,
          p_time_limit_minutes: quizOptionsPayload.time_limit_minutes,
          p_shuffle_questions: quizOptionsPayload.shuffle_questions,
          p_shuffle_choices: quizOptionsPayload.shuffle_choices,
        })
        if (optErr) {
          if (optErr.code === '42883' || optErr.code === 'PGRST202') {
            throw new Error('บันทึกเนื้อหาข้อสอบแล้ว กรุณารันไฟล์ SQL quiz_timer_and_announcements.sql ก่อนบันทึกตัวเลือกการสอบ')
          }
          throw new Error(`บันทึกเนื้อหาข้อสอบแล้ว แต่ยังยืนยันการบันทึกตัวเลือกการสอบไม่ได้ · ${optErr.message}`)
        }
      }

      // ลบรูปเดิมที่ถูกเอาออกหรือถูกเปลี่ยนในโหมดแก้ไข
      if (serializedRows && originalImagePaths.value.length > 0) {
        const keptSet = new Set(extractQuizImagePaths(serializedRows))
        const toRemove = originalImagePaths.value.filter((p) => !keptSet.has(p))
        await removeQuizImages(supabase, toRemove)
      }

      toast.success('บันทึกการแก้ไขแบบทดสอบเรียบร้อยแล้ว')
      emit('updated')
      return
    }

    let { data: quiz, error: quizError } = await supabase
      .from('quizzes')
      .insert({
        classroom_id: props.classroomId,
        title: title.value.trim(),
        due_date,
        max_score: maxScore.value,
        ...publishPayload,
        ...quizOptionsPayload,
      })
      .select('id')
      .single()

    if (quizError?.code === '42703') {
      const wantsAdvancedOptions =
        quizOptionsPayload.time_limit_minutes !== null ||
        quizOptionsPayload.shuffle_questions ||
        quizOptionsPayload.shuffle_choices

      if (wantsAdvancedOptions) {
        throw new Error('กรุณารันไฟล์ SQL quiz_timer_and_announcements.sql ใน Supabase ก่อนใช้ระบบจับเวลา/สุ่มข้อ')
      }
      if (publishMode.value !== 'now') {
        // ลอง insert เฉพาะ publishPayload โดยไม่ส่ง options
        const withPublish = await supabase
          .from('quizzes')
          .insert({
            classroom_id: props.classroomId,
            title: title.value.trim(),
            due_date,
            max_score: maxScore.value,
            ...publishPayload,
          })
          .select('id')
          .single()
        if (withPublish.error?.code === '42703') {
          throw new Error('กรุณารันไฟล์ SQL work_publish_schedule.sql ใน Supabase ก่อนใช้ระบบฉบับร่าง/ตั้งเวลาปล่อย')
        }
        quiz = withPublish.data
        quizError = withPublish.error
      } else {
        const legacy = await supabase
          .from('quizzes')
          .insert({
            classroom_id: props.classroomId,
            title: title.value.trim(),
            due_date,
            max_score: maxScore.value,
          })
          .select('id')
          .single()
        quiz = legacy.data
        quizError = legacy.error
      }
    }

    if (quizError) throw quizError

    const questionRows = questions.value.map((q) => ({
      quiz_id: quiz.id,
      ...buildSerializedQuestion(q),
    }))

    keepUploads = true
    const questionWrite = await supabase.from('quiz_questions').insert(questionRows)
    if (questionWrite.error) {
      keepUploads = !quizWriteWasRejected(questionWrite)
      throw questionWrite.error
    }

    const createdMsg =
      publishMode.value === 'draft'
        ? 'บันทึกฉบับร่างแบบทดสอบเรียบร้อยแล้ว'
        : publishMode.value === 'schedule'
          ? 'ตั้งเวลาปล่อยแบบทดสอบเรียบร้อยแล้ว'
          : 'สร้างแบบทดสอบเรียบร้อยแล้ว'
    toast.success(createdMsg)
    emit('created')
  } catch (err) {
    // Rollback รูปที่เพิ่งอัปโหลดไปเพื่อไม่ให้เหลือไฟล์ค้างใน Storage
    if (!keepUploads && newlyUploadedPaths.length > 0) {
      await removeQuizImages(supabase, newlyUploadedPaths)
    }
    console.error('save quiz error:', err)
    errorMsg.value = err.message || (isEdit.value ? 'บันทึกการแก้ไขไม่สำเร็จ ลองใหม่อีกครั้ง' : 'สร้างแบบทดสอบไม่สำเร็จ ลองใหม่อีกครั้ง')
  } finally {
    saving.value = false
    savingLabel.value = ''
  }
}
</script>

<template>
  <BaseModal :model-value="true" :busy="saving || importing" :close-on-backdrop="!isDirty && !importing"
    max-width="max-w-4xl" body-class="p-3 sm:p-7" @close="handleRequestClose">
    <template #header="{ titleId }">
      <div class="shrink-0 flex items-center gap-2 sm:gap-2.5 px-3 sm:px-6 py-3 sm:py-4 border-b-3 border-dark bg-purple-light">
        <button v-if="!isEdit" type="button" @click="emit('back')" :disabled="saving || importing"
          aria-label="กลับไปเลือกประเภทงาน"
          class="w-11 h-11 sm:w-9 sm:h-9 rounded-full border-2 border-dark bg-white flex items-center justify-center hover:bg-orange transition shrink-0 disabled:opacity-40">
          <ChevronLeft :size="16" :stroke-width="3" />
        </button>
        <h2 :id="titleId" class="font-mali text-[18px] sm:text-xl font-bold text-dark flex-1 min-w-0 leading-snug [overflow-wrap:anywhere]">
          {{ isEdit ? 'แก้ไขแบบทดสอบ' : 'สร้างแบบทดสอบ' }}
        </h2>
        <button type="button" @click="handleRequestClose" :disabled="saving || importing" aria-label="ปิดหน้าต่าง"
          class="w-11 h-11 sm:w-10 sm:h-10 -mr-1 rounded-full border-2 border-dark bg-white flex items-center justify-center hover:bg-orange transition shrink-0 disabled:opacity-40">
          <X :size="16" :stroke-width="3" />
        </button>
      </div>
    </template>

    <!-- Hidden file input เดียวสำหรับเลือกรูปโจทย์และตัวเลือก -->
    <input ref="imagePickerInput" type="file" :accept="QUIZ_IMAGE_ACCEPT" class="sr-only" @change="handleImagePickerChange" />

    <!-- ยืนยันทิ้งการแก้ไข -->
    <div v-if="confirmDiscard"
      class="mb-4 rounded-xl border-2 border-dark bg-[#fff0d6] p-3.5 flex flex-col gap-2.5">
      <p class="text-[13px] font-bold text-dark">คุณมีคำถามหรือข้อมูลที่ยังไม่ได้บันทึก ต้องการปิดหน้าต่างนี้ไหม?</p>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <button type="button" @click="confirmDiscard = false"
          class="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-[12.5px] font-semibold hover:bg-gray-light transition">
          แก้ไขต่อ
        </button>
        <button type="button" @click="emit('close')"
          class="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-danger text-white text-[12.5px] font-bold hover:bg-red-700 transition">
          ปิดโดยไม่บันทึก
        </button>
      </div>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading" class="space-y-4 animate-pulse py-2">
      <div class="h-11 bg-gray-100 rounded-lg" />
      <div class="h-11 bg-gray-100 rounded-lg" />
      <div class="h-36 bg-gray-100 rounded-xl" />
    </div>

    <p v-else-if="loadFailed" role="alert"
      class="text-danger-text text-[13px] font-medium bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2.5">
      {{ errorMsg }}
    </p>

    <form v-else id="quiz-modal-form" @submit.prevent="handleSubmit" class="flex flex-col gap-6">
      <div>
        <label for="quiz-title-input" class="block text-[13px] font-bold mb-1.5">ชื่อแบบทดสอบ *</label>
        <input id="quiz-title-input" data-autofocus v-model="title" type="text"
          class="w-full border-2 rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition"
          :class="fieldErrors.title ? 'border-danger bg-red-50' : 'border-dark'" placeholder="เช่น แบบทดสอบบทที่ 3" />
        <p v-if="fieldErrors.title" class="text-danger-text text-[12px] font-medium mt-1">{{ fieldErrors.title }}</p>
      </div>

      <!-- การเผยแพร่: เผยแพร่ทันที / ฉบับร่าง / ตั้งเวลาปล่อย (ซ่อนเมื่อมีคนส่งแล้ว) -->
      <div v-if="!questionsLocked" id="quiz-publish-section"
        class="rounded-xl border-2 border-dark bg-gray-light/40 p-2.5 sm:p-4 flex flex-col gap-3">
        <span class="block text-[13px] font-bold text-dark">การเผยแพร่</span>
        <div class="grid grid-cols-1 min-[480px]:grid-cols-3 gap-1.5 p-1 rounded-xl border-2 border-dark bg-white">
          <button type="button" @click="publishMode = 'now'" :disabled="saving || importing"
            class="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[12px] sm:text-[13px] font-bold transition"
            :class="publishMode === 'now' ? 'bg-dark text-white' : 'text-dark hover:bg-gray-light'">
            <Send :size="13" :stroke-width="2.5" />
            เผยแพร่ทันที
          </button>
          <button type="button" @click="publishMode = 'draft'" :disabled="saving || importing"
            class="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[12px] sm:text-[13px] font-bold transition"
            :class="publishMode === 'draft' ? 'bg-dark text-white' : 'text-dark hover:bg-gray-light'">
            <FileEdit :size="13" :stroke-width="2.5" />
            ฉบับร่าง
          </button>
          <button type="button" @click="publishMode = 'schedule'" :disabled="saving || importing"
            class="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[12px] sm:text-[13px] font-bold transition"
            :class="publishMode === 'schedule' ? 'bg-dark text-white' : 'text-dark hover:bg-gray-light'">
            <Clock :size="13" :stroke-width="2.5" />
            ตั้งเวลาปล่อย
          </button>
        </div>

        <p v-if="publishMode === 'draft'" class="text-[12px] text-dark/80 leading-relaxed">
          บันทึกเก็บไว้เฉพาะฝั่งครู นักเรียนจะยังไม่เห็นแบบทดสอบนี้จนกว่าครูจะกดปุ่ม "เผยแพร่เลย"
        </p>

        <div v-else-if="publishMode === 'schedule'" class="flex flex-col gap-1.5">
          <label for="quiz-publish-at" class="block text-[12.5px] font-bold text-dark">
            วันและเวลาที่จะปล่อยให้นักเรียนเห็น *
          </label>
          <ThaiDateTimePicker
            input-id="quiz-publish-at"
            v-model:date="publishDate"
            v-model:time="publishTime"
            :disabled="saving || importing"
          />
          <p v-if="fieldErrors.publishAt" class="text-danger-text text-[12px] font-medium">{{ fieldErrors.publishAt }}</p>
        </div>
      </div>

      <!-- กำหนดส่ง + คะแนนเต็ม -->
      <div class="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px] gap-4 items-start">
        <div>
          <label for="quiz-due-date" class="block text-[13px] font-bold mb-1.5">กำหนดส่ง</label>
          <ThaiDateTimePicker
            input-id="quiz-due-date"
            v-model:date="dueDateDate"
            v-model:time="dueDateTime"
            :disabled="saving"
          />
        </div>
        <div>
          <span class="block text-[13px] font-bold mb-1.5">คะแนนเต็ม</span>
          <div class="border-2 border-dark rounded-lg px-3 py-2.5 text-[14px] bg-gray-light font-mono font-bold tabular-nums">
            {{ maxScore }} คะแนน
            <span class="text-[11px] text-gray font-normal font-mitr block sm:inline">({{ questions.length }} ข้อ)</span>
          </div>
        </div>
      </div>

      <!-- ตั้งค่าการสอบ: จับเวลา + สุ่มลำดับข้อ/ตัวเลือก -->
      <div v-if="!questionsLocked" class="rounded-xl border-2 border-dark bg-white p-3.5 sm:p-4 flex flex-col gap-3">
        <div class="flex items-center gap-2">
          <Timer :size="15" :stroke-width="2.5" class="text-dark" />
          <span class="text-[13px] font-bold text-dark">ตั้งค่าการสอบ (จับเวลาและสุ่มข้อ)</span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <span class="text-[12.5px] font-semibold text-gray mr-1">จำกัดเวลาทำ:</span>
          <button type="button" @click="timeLimitMinutes = null" :disabled="saving"
            class="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded-lg border-2 border-dark text-[12px] font-bold transition"
            :class="!normalizedTimeLimit() ? 'bg-dark text-white' : 'bg-white text-dark hover:bg-gray-light'">
            ไม่จำกัด
          </button>
          <button v-for="min in TIME_LIMIT_PRESETS" :key="min" type="button" @click="timeLimitMinutes = min" :disabled="saving"
            class="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded-lg border-2 border-dark text-[12px] font-bold font-mono tabular-nums transition"
            :class="normalizedTimeLimit() === min ? 'bg-dark text-white' : 'bg-white text-dark hover:bg-gray-light'">
            {{ min }} นาที
          </button>
          <div class="inline-flex items-center gap-1.5 ml-auto sm:ml-1">
            <input v-model.number="timeLimitMinutes" type="number" min="1" max="300" placeholder="กำหนดเอง"
              aria-label="จำกัดเวลาทำข้อสอบ (นาที)" :disabled="saving"
              class="w-24 border-2 border-dark rounded-lg px-2.5 py-1 text-[12.5px] font-mono font-bold tabular-nums bg-white focus:outline-none focus:bg-purple-light/20" />
            <span class="text-[12px] text-gray">นาที</span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 border-t border-dashed border-dark/15">
          <label class="inline-flex items-center gap-2 cursor-pointer text-[13px] font-semibold text-dark select-none">
            <input type="checkbox" v-model="shuffleQuestions" :disabled="saving" class="w-4 h-4 accent-dark" />
            <Shuffle :size="13" :stroke-width="2.5" class="text-purple-dark" />
            สุ่มลำดับข้อคำถาม
          </label>
          <label class="inline-flex items-center gap-2 cursor-pointer text-[13px] font-semibold text-dark select-none">
            <input type="checkbox" v-model="shuffleChoices" :disabled="saving" class="w-4 h-4 accent-dark" />
            <Shuffle :size="13" :stroke-width="2.5" class="text-purple-dark" />
            สุ่มลำดับตัวเลือก (ปรนัย)
          </label>
        </div>
      </div>

      <hr class="border-t-2 border-dashed border-dark/20" />

      <!-- คำถามถูกล็อก (มีคนส่งแล้ว) -->
      <template v-if="questionsLocked">
        <div class="flex items-start gap-2.5 border-2 border-dark rounded-xl px-4 py-3 bg-purple-light/40">
          <Lock :size="16" :stroke-width="2.5" class="shrink-0 mt-0.5" />
          <p class="text-[12.5px] leading-relaxed text-dark">
            มีนักเรียนส่งแล้ว <b>{{ submittedCount }} คน</b> จึงแก้คำถาม ตัวเลือก เฉลย และคะแนนรายข้อไม่ได้
            เพราะจะทำให้คะแนนที่ตรวจไปแล้วผิดพลาด แก้ได้เฉพาะชื่อและกำหนดส่ง
            (ถ้าต้องการเปลี่ยนคำถาม ให้สร้างแบบทดสอบใหม่)
          </p>
        </div>

        <div v-for="(q, qIndex) in questions" :key="q.tempId"
          class="border-2 border-dark rounded-xl p-2.5 sm:p-5 flex flex-col gap-3 bg-gray-light/40">
          <div class="flex items-center justify-between">
            <span class="font-mali font-bold text-[14px]">ข้อที่ {{ qIndex + 1 }}
              <span class="text-[11.5px] text-gray font-normal">({{ q.type === 'mc' ? 'ปรนัย' : 'อัตนัย' }})</span>
            </span>
            <span class="font-mono text-[12px] text-gray tabular-nums">{{ q.points }} คะแนน</span>
          </div>
          <p v-if="q.question" class="text-[13.5px] whitespace-pre-wrap break-words">{{ q.question }}</p>
          <button v-if="q.previewUrl" type="button" @click="lightboxSrc = q.previewUrl"
            class="max-w-full self-start rounded-xl border-2 border-dark bg-white p-1.5 hover:shadow-offset-xs transition">
            <img :src="q.previewUrl" :alt="`ภาพประกอบข้อที่ ${qIndex + 1}`" class="max-h-40 max-w-full object-contain rounded-lg" />
          </button>
          <ul v-if="q.type === 'mc'" class="flex flex-col gap-1.5">
            <li v-for="(c, ci) in q.choices" :key="c.id" class="flex items-start gap-2 text-[13px]"
              :class="q.correctIndex === ci ? 'font-bold text-green-dark' : 'text-gray'">
              <CircleCheck :size="14" :stroke-width="2.5" class="shrink-0 mt-0.5" :class="q.correctIndex === ci ? '' : 'opacity-0'" />
              <div class="flex flex-col gap-1 min-w-0">
                <span v-if="c.text" class="[overflow-wrap:anywhere]">{{ c.text }}</span>
                <button v-if="c.previewUrl" type="button" @click="lightboxSrc = c.previewUrl"
                  class="max-w-full self-start rounded-lg border-2 border-dark/40 bg-white p-1 hover:border-dark transition">
                  <img :src="c.previewUrl" :alt="`รูปตัวเลือกที่ ${ci + 1}`" class="max-h-24 max-w-full sm:max-w-[200px] object-contain rounded" />
                </button>
              </div>
            </li>
          </ul>
        </div>
      </template>

      <!-- รายการคำถาม (แก้ไขได้) -->
      <template v-else>
        <!-- ===== นำเข้าข้อสอบอัตโนมัติ (PDF / CSV / TXT) ===== -->
        <div
          @dragover.prevent="isDragging = true"
          @dragleave.prevent="isDragging = false"
          @drop.prevent="handleDrop"
          class="rounded-2xl border-2 border-dashed border-dark p-2.5 sm:p-5 flex flex-col gap-3.5 transition"
          :class="isDragging ? 'bg-orange/20 border-solid' : 'bg-purple-light/30'">

          <div class="flex items-start justify-between gap-3 flex-wrap">
            <div class="flex items-start gap-2.5 min-w-0">
              <div class="w-9 h-9 shrink-0 rounded-xl border-2 border-dark bg-orange flex items-center justify-center shadow-offset-xs -rotate-3">
                <FileText :size="16" :stroke-width="2.5" class="text-dark" />
              </div>
              <div class="min-w-0">
                <p class="font-mali font-bold text-[14.5px] text-dark">นำเข้าข้อสอบจากไฟล์ (PDF / CSV / TXT)</p>
                <p class="text-[12px] text-gray leading-snug mt-0.5">
                  ลากไฟล์มาวางหรือเลือกไฟล์ ระบบจะแกะคำถาม ตัวเลือก และเฉลยให้อัตโนมัติทันที
                </p>
              </div>
            </div>

            <!-- โหมดการนำเข้า (แสดงเมื่อมีคำถามที่พิมพ์ไว้แล้ว) -->
            <div v-if="hasTypedQuestions" class="flex border-2 border-dark rounded-lg overflow-hidden text-[11.5px] font-semibold max-w-full min-h-[44px] sm:min-h-0">
              <button type="button" @click="importMode = 'replace'" :disabled="importing"
                class="px-2.5 py-1 transition"
                :class="importMode === 'replace' ? 'bg-dark text-white font-bold' : 'bg-white text-dark hover:bg-gray-light'">
                แทนที่ของเดิม
              </button>
              <button type="button" @click="importMode = 'append'" :disabled="importing"
                class="px-2.5 py-1 border-l-2 border-dark transition"
                :class="importMode === 'append' ? 'bg-dark text-white font-bold' : 'bg-white text-dark hover:bg-gray-light'">
                เพิ่มต่อท้าย
              </button>
            </div>
          </div>

          <input ref="importInput" type="file"
            accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain"
            class="sr-only" @change="handleImportFileChange" />

          <!-- สถานะกำลังอ่านไฟล์ -->
          <div v-if="importing" role="status" aria-live="polite"
            class="rounded-xl border-2 border-dark bg-[#fff0d6] px-3.5 py-3 flex items-center gap-3 text-[13px] text-dark">
            <RefreshCw :size="16" :stroke-width="2.5" class="animate-spin shrink-0" />
            <div class="min-w-0 flex-1">
              <p class="font-bold truncate">{{ importingLabel }}</p>
              <p v-if="importElapsed > 0" class="text-[11.5px] text-gray font-mono tabular-nums mt-0.5">
                ใช้เวลาแล้ว {{ importElapsed }} วินาที
              </p>
            </div>
          </div>

          <!-- ปุ่มเลือกไฟล์ -->
          <div v-else class="flex flex-wrap items-center gap-2">
            <button type="button" @click="triggerImportPicker" :disabled="saving"
              class="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-dark bg-white text-dark font-bold text-[12.5px]
                     shadow-offset-xs hover:-translate-y-0.5 hover:bg-orange/20 transition disabled:opacity-40">
              <Upload :size="14" :stroke-width="2.5" />
              เลือกไฟล์ PDF / CSV / TXT
            </button>
            <span class="text-[11px] text-gray">PDF ไม่เกิน 6 MB · CSV/TXT ไม่เกิน 2 MB (สูงสุด 50 ข้อ)</span>
          </div>

          <div v-if="importError" role="alert"
            class="flex flex-col gap-2 text-[12.5px] font-semibold text-danger-text bg-red-50 border-2 border-danger rounded-xl px-3 py-2.5">
            <div class="flex items-start gap-1.5">
              <AlertTriangle :size="14" :stroke-width="2.5" class="shrink-0 mt-0.5" />
              <span class="[overflow-wrap:anywhere]">{{ importError }}</span>
            </div>
            <button v-if="canOfferAiFallback && !importing" type="button" @click="runAiFallbackImport"
              class="min-h-[44px] sm:min-h-0 self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-dark bg-orange text-dark text-[12px] font-bold
                     shadow-offset-xs hover:-translate-y-0.5 transition">
              <Sparkles :size="13" :stroke-width="2.5" />
              ลองใช้ AI อ่านไฟล์นี้แทน (สำหรับไฟล์สแกน/จัดหน้าซับซ้อน)
            </button>
          </div>

          <!-- สรุปผลการนำเข้า -->
          <div v-if="importSummary && !importing"
            class="[overflow-wrap:anywhere] rounded-xl border-2 border-dark px-3.5 py-2.5 flex flex-col gap-1.5 text-[12.5px]"
            :class="missingAnswerQuestions.length > 0 ? 'bg-[#fff0d6]' : 'bg-[#c8e6c9]'">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <p class="font-bold text-dark">
                นำเข้าจาก {{ importSummary.source }} สำเร็จ {{ importSummary.total }} ข้อ
                <span class="font-normal text-dark/80">(ปรนัย {{ importSummary.mc }} · อัตนัย {{ importSummary.essay }})</span>
              </p>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button v-if="missingAnswerQuestions.length > 0" type="button" @click="scrollToFirstMissingAnswer"
                  class="min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded-lg border-2 border-dark bg-white text-[11.5px] font-bold text-dark hover:bg-orange transition">
                  ไปยังข้อที่ยังไม่มีเฉลย ({{ missingAnswerQuestions.length }})
                </button>
                <button v-if="canOfferAiFallback" type="button" @click="runAiFallbackImport"
                  class="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border-2 border-dark bg-white text-[11.5px] font-bold text-purple-dark hover:bg-purple-light transition">
                  <Sparkles :size="12" :stroke-width="2.5" />
                  แกะใหม่ด้วย AI
                </button>
              </div>
            </div>
            <p v-if="missingAnswerQuestions.length > 0" class="text-[12px] text-dark/80">
              ไฟล์บางข้อไม่ได้ระบุเฉลย กรุณาคลิกวงกลมหน้าตัวเลือกที่ถูกต้องก่อนกดบันทึก
            </p>
            <p v-for="(w, wi) in importSummary.warnings" :key="wi" class="text-[11.5px] text-dark/80">
              • {{ w }}
            </p>
          </div>
        </div>

        <!-- หัวรายการคำถาม + ปุ่มล้างข้อทั้งหมด -->
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <p class="font-mali font-bold text-[15px] text-dark">
            รายการคำถาม
            <span class="text-[12.5px] text-gray font-mitr font-normal tabular-nums">({{ questions.length }} ข้อ)</span>
          </p>
          <button v-if="canClearAll" type="button" @click="confirmClearAll = true" :disabled="saving || importing"
            class="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-dark bg-white text-danger-text text-[12px] font-bold
                   hover:bg-danger hover:text-white transition disabled:opacity-40">
            <Trash2 :size="13" :stroke-width="2.5" />
            ล้างข้อทั้งหมด
          </button>
        </div>

        <!-- ยืนยันล้างข้อทั้งหมดแบบ inline -->
        <div v-if="confirmClearAll"
          class="rounded-xl border-2 border-dark bg-[#fff0d6] px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <p class="text-[13px] font-bold text-dark">
            ต้องการล้างคำถามทั้งหมด {{ questions.length }} ข้อ และเริ่มใหม่เป็นข้อว่าง 1 ข้อใช่ไหม?
          </p>
          <div class="flex items-center gap-2 ml-auto">
            <button type="button" @click="confirmClearAll = false"
              class="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg border-2 border-dark bg-white text-[12px] font-semibold hover:bg-gray-light transition">
              ยกเลิก
            </button>
            <button type="button" @click="clearAllQuestions"
              class="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-danger text-white text-[12px] font-bold hover:bg-red-700 transition">
              ล้างเลย
            </button>
          </div>
        </div>

        <div v-for="(q, qIndex) in questions" :key="q.tempId" :id="`quiz-q-${q.tempId}`"
          class="border-2 rounded-xl p-2.5 sm:p-5 flex flex-col gap-4 bg-gray-light/40"
          :class="fieldErrors[q.tempId] ? 'border-danger bg-red-50/40' : 'border-dark'">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-mali font-bold text-[14px]">ข้อที่ {{ qIndex + 1 }}</span>
              <span v-if="importSummary && q.type === 'mc' && (q.correctIndex === null || !hasChoiceContent(q.choices[q.correctIndex]))"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-dark bg-orange/40 text-dark text-[10.5px] font-bold">
                ยังไม่ได้เลือกเฉลย
              </span>
            </div>
            <div class="flex w-full min-[480px]:w-auto items-center justify-between gap-2">
              <div class="flex min-h-[44px] sm:min-h-0 border-2 border-dark rounded-lg overflow-hidden text-[11.5px] font-semibold">
                <button type="button" @click="q.type = 'mc'"
                  class="px-2.5 py-1.5 transition" :class="q.type === 'mc' ? 'bg-purple-light font-bold' : 'bg-white hover:bg-gray-light'">
                  ปรนัย
                </button>
                <button type="button" @click="q.type = 'essay'"
                  class="px-2.5 py-1.5 transition border-l-2 border-dark" :class="q.type === 'essay' ? 'bg-purple-light font-bold' : 'bg-white hover:bg-gray-light'">
                  อัตนัย
                </button>
              </div>
              <button type="button" @click="removeQuestion(q.tempId)" :disabled="questions.length <= 1"
                :aria-label="`ลบคำถามข้อที่ ${qIndex + 1}`" title="ลบข้อนี้"
                class="shrink-0 w-11 h-11 sm:w-8 sm:h-8 rounded-full border-2 border-danger flex items-center justify-center text-danger-text bg-white
                       hover:border-dark hover:bg-danger hover:text-white transition disabled:opacity-30 disabled:pointer-events-none">
                <Trash2 :size="14" :stroke-width="2.5" />
              </button>
            </div>
          </div>

          <textarea v-model="q.question" rows="3" :aria-label="`คำถามข้อที่ ${qIndex + 1}`"
            @paste="handlePasteImage($event, q, { isChoice: false })"
            class="w-full border-2 border-dark rounded-lg px-3.5 py-2.5 text-[14px] leading-relaxed bg-white focus:outline-none focus:bg-purple-light/20 transition"
            placeholder="พิมพ์คำถาม... (หรือกด Ctrl+V วางภาพประกอบ)" />

          <!-- รูปภาพประกอบโจทย์ -->
          <div class="flex flex-col gap-2">
            <div v-if="q.previewUrl" class="relative max-w-full self-start group">
              <button type="button" @click="lightboxSrc = q.previewUrl" title="คลิกเพื่อดูรูปขนาดใหญ่"
                class="block max-w-full rounded-xl border-2 border-dark bg-white p-1.5 shadow-offset-xs hover:-translate-y-0.5 transition">
                <img :src="q.previewUrl" :alt="`ภาพประกอบข้อที่ ${qIndex + 1}`"
                  class="max-h-44 max-w-full object-contain rounded-lg" />
                <span class="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-full border-2 border-dark bg-white/95 text-dark
                             flex items-center justify-center sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition">
                  <ZoomIn :size="13" :stroke-width="2.5" />
                </span>
              </button>
              <button type="button" @click="removeImageFromTarget(q)" aria-label="ลบรูปประกอบโจทย์" title="ลบรูปประกอบ"
                class="absolute -top-2 -right-2 w-11 h-11 sm:w-7 sm:h-7 rounded-full border-2 border-dark bg-white text-danger-text
                       flex items-center justify-center shadow-offset-xs hover:bg-danger hover:text-white transition">
                <X :size="13" :stroke-width="3" />
              </button>
            </div>

            <div class="flex items-center gap-2 flex-wrap">
              <button type="button" @click="openQuestionImagePicker(q)" :disabled="saving || importing"
                class="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border-2 border-dark bg-white text-dark text-[12px] font-bold
                       hover:bg-purple-light/60 transition disabled:opacity-40">
                <ImagePlus :size="14" :stroke-width="2.5" />
                {{ q.previewUrl ? 'เปลี่ยนรูปประกอบโจทย์' : 'เพิ่มรูปประกอบโจทย์' }}
              </button>
              <span v-if="!q.previewUrl" class="hidden sm:inline text-[11px] text-gray">
                รองรับ JPG, PNG, WebP (ไม่เกิน 5 MB) หรือวางรูปด้วย Ctrl+V
              </span>
            </div>
          </div>

          <!-- ตัวเลือกปรนัย -->
          <div v-if="q.type === 'mc'" class="flex flex-col gap-3">
            <div v-for="(choice, cIndex) in q.choices" :key="choice.id" class="flex flex-col gap-2 border-b border-dark/20 pb-3 min-[480px]:border-0 min-[480px]:pb-0">
              <div class="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-2 min-[480px]:flex min-[480px]:gap-2.5 items-center">
                <button type="button" @click="q.correctIndex = cIndex" title="เลือกเป็นคำตอบที่ถูก"
                  :aria-label="`เลือกตัวเลือกที่ ${cIndex + 1} เป็นคำตอบที่ถูก`"
                  class="shrink-0 w-11 h-11 sm:w-9 sm:h-9 rounded-full border-2 flex items-center justify-center transition"
                  :class="q.correctIndex === cIndex ? 'border-green-dark bg-green-100 text-green-dark' : 'border-dark bg-white text-gray hover:bg-gray-light'">
                  <CircleCheck :size="17" :stroke-width="2.5" />
                </button>
                <input v-model="choice.text" type="text"
                  @paste="handlePasteImage($event, choice, { isChoice: true })"
                  class="col-span-3 flex-1 min-w-0 border-2 border-dark rounded-lg px-3.5 py-2 text-[13.5px] bg-white focus:outline-none focus:bg-purple-light/20 transition"
                  :placeholder="choice.previewUrl ? 'คำอธิบายตัวเลือก' : `ตัวเลือกที่ ${cIndex + 1}`" />
                <button type="button" @click="openChoiceImagePicker(q, choice)" :disabled="saving || importing"
                  :title="choice.previewUrl ? 'เปลี่ยนรูปตัวเลือก' : 'แนบรูปภาพให้ตัวเลือกนี้ (หรือวางด้วย Ctrl+V)'"
                  :aria-label="`แนบรูปภาพตัวเลือกที่ ${cIndex + 1}`"
                  class="col-start-3 shrink-0 w-11 h-11 sm:w-9 sm:h-9 rounded-lg border-2 border-dark flex items-center justify-center text-dark transition disabled:opacity-40"
                  :class="choice.previewUrl ? 'bg-purple-light hover:bg-purple' : 'bg-white hover:bg-purple-light/60'">
                  <ImagePlus :size="16" :stroke-width="2.5" />
                </button>
                <button type="button" @click="removeChoice(q, cIndex)" :disabled="q.choices.length <= 2"
                  :aria-label="`ลบตัวเลือกที่ ${cIndex + 1}`" title="ลบตัวเลือกนี้"
                  class="shrink-0 w-11 h-11 sm:w-9 sm:h-9 rounded-full border-2 border-transparent flex items-center justify-center text-gray
                         hover:border-dark hover:bg-danger hover:text-white transition disabled:opacity-30 disabled:pointer-events-none">
                  <X :size="15" :stroke-width="2.5" />
                </button>
              </div>

              <!-- พรีวิวรูปภาพตัวเลือก -->
              <div v-if="choice.previewUrl" class="sm:pl-11 flex items-start gap-2">
                <div class="relative min-w-0 max-w-full group">
                  <button type="button" @click="lightboxSrc = choice.previewUrl" title="คลิกเพื่อดูรูปขนาดใหญ่"
                    class="block max-w-full rounded-lg border-2 border-dark bg-white p-1 shadow-offset-xs hover:-translate-y-0.5 transition">
                    <img :src="choice.previewUrl" :alt="`รูปตัวเลือกที่ ${cIndex + 1}`"
                      class="max-h-24 max-w-full sm:max-w-[220px] object-contain rounded" />
                  </button>
                  <button type="button" @click="removeImageFromTarget(choice)"
                    :aria-label="`ลบรูปตัวเลือกที่ ${cIndex + 1}`" title="ลบรูปตัวเลือก"
                    class="absolute -top-2 -right-2 w-11 h-11 sm:w-6 sm:h-6 rounded-full border-2 border-dark bg-white text-danger-text
                           flex items-center justify-center hover:bg-danger hover:text-white transition">
                    <X :size="11" :stroke-width="3" />
                  </button>
                </div>
              </div>
            </div>
            <button type="button" @click="addChoice(q)" :disabled="q.choices.length >= 6"
              class="min-h-[44px] sm:min-h-0 self-start inline-flex items-center gap-1 text-[12.5px] font-bold text-purple-dark hover:underline transition disabled:opacity-40">
              <Plus :size="14" :stroke-width="2.5" />
              เพิ่มตัวเลือก
            </button>
            <p class="text-[11px] text-gray">คลิกวงกลมหน้าตัวเลือกเพื่อกำหนดคำตอบที่ถูก · กดไอคอนรูปภาพหรือ Ctrl+V เพื่อแนบรูปในตัวเลือก</p>
          </div>
          <p v-else class="text-[11.5px] text-gray bg-white border-2 border-dashed border-dark/20 rounded-lg px-3 py-2">
            ข้ออัตนัย — นักเรียนพิมพ์คำตอบเอง ครูต้องเข้ามาตรวจให้คะแนนทีหลัง
          </p>

          <div class="flex items-center gap-2">
            <label :for="`q-points-${q.tempId}`" class="text-[12.5px] font-semibold text-gray">คะแนนข้อนี้</label>
            <input :id="`q-points-${q.tempId}`" v-model.number="q.points" type="number" min="1"
              class="w-20 border-2 border-dark rounded-lg px-2 py-1 text-[13px] bg-white font-mono font-bold tabular-nums focus:outline-none focus:bg-purple-light/20 transition" />
          </div>

          <p v-if="fieldErrors[q.tempId]" class="text-danger-text text-[12px] font-semibold">{{ fieldErrors[q.tempId] }}</p>
        </div>

        <div class="flex gap-2">
          <button type="button" @click="addQuestion('mc')"
            class="flex-1 inline-flex items-center justify-center gap-1.5 border-2 border-dashed border-dark rounded-xl py-2.5 text-[13px] font-bold bg-white hover:bg-gray-light transition">
            <Plus :size="14" :stroke-width="2.5" />
            เพิ่มข้อปรนัย
          </button>
          <button type="button" @click="addQuestion('essay')"
            class="flex-1 inline-flex items-center justify-center gap-1.5 border-2 border-dashed border-dark rounded-xl py-2.5 text-[13px] font-bold bg-white hover:bg-gray-light transition">
            <Plus :size="14" :stroke-width="2.5" />
            เพิ่มข้ออัตนัย
          </button>
        </div>
      </template>
    </form>

    <template v-if="!loading && !loadFailed" #footer>
      <div class="flex flex-col gap-2.5">
        <p v-if="errorMsg" role="alert"
          class="[overflow-wrap:anywhere] text-danger-text text-[12.5px] font-semibold bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
          {{ errorMsg }}
        </p>
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="text-[12.5px] font-mono font-bold text-dark tabular-nums">
            รวม {{ questions.length }} ข้อ · {{ maxScore }} คะแนน
          </span>
          <div class="flex w-full gap-2 sm:w-auto sm:ml-auto">
            <button type="button" @click="handleRequestClose" :disabled="saving || importing"
              class="border-2 border-dark rounded-xl shrink-0 min-h-[44px] sm:min-h-0 px-2.5 sm:px-4 py-2 font-semibold text-[13.5px] bg-white hover:bg-gray-light transition disabled:opacity-50">
              ยกเลิก
            </button>
            <button type="submit" form="quiz-modal-form" :disabled="saving || importing"
              class="border-2 border-dark rounded-xl flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-2.5 sm:px-5 py-2 font-bold text-[13.5px] bg-orange text-dark shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-50 disabled:hover:translate-y-0">
              {{ submitButtonText }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <ImageLightbox :src="lightboxSrc" @close="lightboxSrc = ''" />
  </BaseModal>
</template>
