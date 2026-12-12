<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '../../lib/supabase.js'
import { useClassroomDetail } from '../../composables/useClassroomDetail.js'
import { toast } from '../../composables/useToast.js'
import { getClassroomColorById } from '../../lib/classroomColors'
import { formatFullName, getNameInitials } from '../../lib/formatName'
import {
  parseQuizContent, extractQuizImagePaths, createQuizImageUrlMap, resolveSubmittedChoiceContent,
} from '../../lib/quizMedia.js'
import {
  formatAwayDuration, formatFocusReason, formatFocusTime, getFocusSeverity,
} from '../../lib/quizFocus.js'
import AppNavbar from '../../components/AppNavbar.vue'
import BaseModal from '../../components/BaseModal.vue'
import ImageLightbox from '../../components/ImageLightbox.vue'
import {
  ArrowLeft, Calendar, Star, FileQuestion, Check, X,
  Users, Clock, CheckCircle2, Search, UserX, ChevronRight,
  AlertTriangle, ShieldCheck,
} from 'lucide-vue-next'

const route = useRoute()
const classroomId = computed(() => String(route.params.id || ''))
const quizId = computed(() => String(route.params.quizId || ''))
const roomColor = computed(() => getClassroomColorById(classroomId.value))

const {
  quizDetail, quizDetailLoading, loadQuizDetail,
  members, membersLoading, loadMembers,
  formatDate, isLate,
} = useClassroomDetail(classroomId)

const questions = ref([])
const questionsLoading = ref(true)
const submissions = ref([])
const submissionsLoading = ref(true)
const focusLogByStudent = ref({})
const imageUrlMap = ref({})
const lightboxSrc = ref('')
let focusChannel = null

const CHOICE_LETTERS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ', 'ช', 'ซ']
const choiceLetter = (i) => CHOICE_LETTERS[i] ?? String(i + 1)

function focusLogFor(studentId) {
  return focusLogByStudent.value[studentId] ?? null
}

const flaggedFocusCount = computed(() =>
  Object.values(focusLogByStudent.value).filter((l) => (l?.leave_count || 0) > 0).length
)

async function loadFocusLogs() {
  if (!quizId.value) return
  try {
    const { data, error } = await supabase
      .from('quiz_focus_logs')
      .select('student_id, leave_count, total_away_sec, events, last_left_at')
      .eq('quiz_id', quizId.value)

    if (error) {
      // กรณีครูยังไม่ได้รัน SQL สร้างตาราง quiz_focus_logs ให้ทำงานต่อได้โดยไม่พัง
      focusLogByStudent.value = {}
      return
    }
    const map = {}
    for (const row of data || []) {
      map[row.student_id] = row
    }
    focusLogByStudent.value = map
  } catch {
    focusLogByStudent.value = {}
  }
}

function subscribeFocusLogs() {
  if (focusChannel) {
    supabase.removeChannel(focusChannel)
    focusChannel = null
  }
  if (!quizId.value) return
  focusChannel = supabase
    .channel(`quiz-focus-${quizId.value}-${crypto.randomUUID()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'quiz_focus_logs',
        filter: `quiz_id=eq.${quizId.value}`,
      },
      (payload) => {
        const row = payload.new
        if (!row?.student_id) return
        focusLogByStudent.value = {
          ...focusLogByStudent.value,
          [row.student_id]: row,
        }
      },
    )
    .subscribe()
}

function imageSrc(path) {
  return path ? imageUrlMap.value[path] || '' : ''
}

function questionContent(q) {
  return parseQuizContent(q?.question ?? '')
}

function correctContent(q) {
  return resolveSubmittedChoiceContent(q?.correct_answer, q?.choices)
}

function submittedMcAnswer(sub, q) {
  return resolveSubmittedChoiceContent(answerFor(sub, q.id)?.answer, q.choices)
}

const hasEssayQuestions = computed(() => questions.value.some((q) => q.type !== 'mc'))

function questionById(id) {
  return questions.value.find((q) => q.id === id)
}

function answerFor(sub, questionId) {
  return (sub.answers || []).find((a) => a.question_id === questionId) ?? null
}

function ungradedEssayCount(sub) {
  return (sub.answers || []).filter((a) => {
    const q = questionById(a.question_id)
    return q && q.type !== 'mc' && (a.points_awarded === null || a.points_awarded === undefined)
  }).length
}

async function loadQuestions() {
  questionsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('quiz_questions')
      .select('id, question, choices, type, points, correct_answer')
      .eq('quiz_id', quizId.value)
      .order('created_at', { ascending: true })

    if (error) {
      console.error('loadQuestions error:', error.code, error.message)
      questions.value = []
    } else {
      questions.value = data || []
    }
  } catch (err) {
    console.error('loadQuestions unexpected error:', err)
    questions.value = []
  } finally {
    questionsLoading.value = false
  }
}

async function loadSubmissions() {
  submissionsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('quiz_submissions')
      .select('id, student_id, answers, score, is_graded, submitted_at, profiles:student_id(name, lastname, img)')
      .eq('quiz_id', quizId.value)
      .order('submitted_at', { ascending: true })

    if (error) {
      console.error('loadSubmissions error:', error.code, error.message)
      submissions.value = []
    } else {
      submissions.value = data || []
    }
  } catch (err) {
    console.error('loadSubmissions unexpected error:', err)
    submissions.value = []
  } finally {
    submissionsLoading.value = false
  }
}

// --- สรุปตัวเลข + ค้นหา/กรอง ---
const pendingCount = computed(() => submissions.value.filter((s) => !s.is_graded).length)
const gradedCount = computed(() => submissions.value.filter((s) => s.is_graded).length)

const submittedStudentIds = computed(() => new Set(submissions.value.map((s) => s.student_id)))
const missingStudents = computed(() =>
  members.value.filter((m) => !submittedStudentIds.value.has(m.student_id))
)

const search = ref('')
const statusFilter = ref('all') // 'all' | 'pending' | 'graded' | 'missing' | 'flagged'

const STATUS_FILTERS = computed(() => [
  { key: 'all', label: `ส่งแล้ว (${submissions.value.length})` },
  { key: 'pending', label: `รอตรวจ (${pendingCount.value})` },
  { key: 'graded', label: `ตรวจแล้ว (${gradedCount.value})` },
  { key: 'missing', label: `ยังไม่ส่ง (${missingStudents.value.length})` },
  { key: 'flagged', label: `พบสลับหน้าจอ (${flaggedFocusCount.value})`, danger: flaggedFocusCount.value > 0 },
])

const flaggedEntries = computed(() => {
  const q = search.value.trim().toLowerCase()
  const subByStudent = new Map(submissions.value.map((s) => [s.student_id, s]))
  const memberByStudent = new Map(members.value.map((m) => [m.student_id, m]))
  const list = []

  for (const [studentId, log] of Object.entries(focusLogByStudent.value)) {
    if (!log || (log.leave_count || 0) <= 0) continue
    const sub = subByStudent.get(studentId) ?? null
    const mem = memberByStudent.get(studentId) ?? null
    const prof = sub?.profiles ?? mem?.profiles ?? null
    const fullName = `${prof?.name ?? ''} ${prof?.lastname ?? ''}`.toLowerCase()
    if (q && !fullName.includes(q)) continue
    list.push({ studentId, profiles: prof, submission: sub, log })
  }

  return list.sort((a, b) => (b.log.leave_count || 0) - (a.log.leave_count || 0))
})

const filteredSubmissions = computed(() => {
  const q = search.value.trim().toLowerCase()
  return submissions.value
    .filter((s) => {
      if (statusFilter.value === 'pending' && s.is_graded) return false
      if (statusFilter.value === 'graded' && !s.is_graded) return false
      if (!q) return true
      const fullName = `${s.profiles?.name ?? ''} ${s.profiles?.lastname ?? ''}`.toLowerCase()
      return fullName.includes(q)
    })
    .sort((a, b) => Number(a.is_graded) - Number(b.is_graded))
})

const filteredMissingStudents = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return missingStudents.value
  return missingStudents.value.filter((m) => {
    const fullName = `${m.profiles?.name ?? ''} ${m.profiles?.lastname ?? ''}`.toLowerCase()
    return fullName.includes(q)
  })
})

// --- ตรวจข้ออัตนัย ---
const grading = reactive({})
const modalSub = ref(null)

const showModal = computed({
  get: () => !!modalSub.value,
  set: (v) => {
    if (!v) closeModal()
  },
})

const nextSubmission = computed(() => {
  if (!modalSub.value) return null
  const list = filteredSubmissions.value
  const nextPending = list.find((s) => s.id !== modalSub.value.id && !s.is_graded)
  if (nextPending) return nextPending
  const idx = list.findIndex((s) => s.id === modalSub.value.id)
  return idx >= 0 && idx + 1 < list.length ? list[idx + 1] : null
})

// คำนวณคะแนนรวมแบบ live ระหว่างครูกรอกคะแนนอัตนัย
const liveTotalScore = computed(() => {
  if (!modalSub.value) return 0
  const g = grading[modalSub.value.id]
  return questions.value.reduce((sum, q) => {
    if (q.type === 'mc') {
      return sum + (Number(answerFor(modalSub.value, q.id)?.points_awarded) || 0)
    }
    const raw = g?.points?.[q.id]
    const n = Number(raw)
    return sum + (!isNaN(n) && raw !== '' && raw !== null && raw !== undefined ? n : 0)
  }, 0)
})

function openGrading(sub) {
  const points = {}
  for (const a of sub.answers || []) {
    points[a.question_id] = a.points_awarded ?? ''
  }
  grading[sub.id] = { points, saving: false, error: '', fieldErrors: {} }
}

function openModal(sub) {
  modalSub.value = sub
  openGrading(sub)
}

function closeModal() {
  if (modalSub.value && grading[modalSub.value.id]?.saving) return
  modalSub.value = null
}

async function saveGrading(sub, { advance = false } = {}) {
  const g = grading[sub.id]
  if (!g || !hasEssayQuestions.value) return

  g.fieldErrors = {}
  g.error = ''
  let firstErrorMsg = ''

  questions.value.forEach((q, idx) => {
    if (q.type === 'mc') return
    const v = g.points[q.id]
    if (v === null || v === undefined || v === '' || isNaN(Number(v))) {
      const msg = `ข้อที่ ${idx + 1}: กรุณากรอกคะแนน`
      g.fieldErrors[q.id] = msg
      if (!firstErrorMsg) firstErrorMsg = msg
      return
    }
    const num = Number(v)
    if (num < 0 || num > q.points) {
      const msg = `ข้อที่ ${idx + 1}: คะแนนต้องอยู่ระหว่าง 0 - ${q.points}`
      g.fieldErrors[q.id] = msg
      if (!firstErrorMsg) firstErrorMsg = msg
    }
  })

  if (firstErrorMsg) {
    g.error = firstErrorMsg
    return
  }

  g.saving = true

  const newAnswers = (sub.answers || []).map((a) => {
    const q = questionById(a.question_id)
    if (q && q.type !== 'mc') {
      return { ...a, points_awarded: Number(g.points[a.question_id]) }
    }
    return a
  })

  const newScore = newAnswers.reduce((sum, a) => sum + (Number(a.points_awarded) || 0), 0)

  const { error } = await supabase
    .from('quiz_submissions')
    .update({ answers: newAnswers, score: newScore, is_graded: true })
    .eq('id', sub.id)

  g.saving = false

  if (error) {
    console.error('saveGrading error:', error.code, error.message)
    g.error = 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง'
    return
  }

  const nextTarget = advance ? nextSubmission.value : null
  sub.answers = newAnswers
  sub.score = newScore
  sub.is_graded = true
  toast.success(`บันทึกคะแนน ${sub.profiles?.name ?? 'นักเรียน'} เรียบร้อยแล้ว (${newScore}/${quizDetail.value?.max_score})`)

  supabase.functions
    .invoke('analyze-weakness', {
      body: { student_id: sub.student_id, classroom_id: classroomId.value },
    })
    .then(({ data, error: fnError }) => {
      if (fnError) console.error('analyze-weakness error:', fnError)
      else if (data?.ok === false) console.warn('analyze-weakness skipped:', data.reason)
    })
    .catch((e) => console.error('analyze-weakness threw:', e))

  if (advance && nextTarget) {
    openModal(nextTarget)
  } else {
    modalSub.value = null
  }
}

async function loadPageData() {
  modalSub.value = null
  imageUrlMap.value = {}
  focusLogByStudent.value = {}
  await Promise.all([loadQuizDetail(quizId.value), loadMembers()])
  await Promise.all([loadQuestions(), loadSubmissions(), loadFocusLogs()])
  subscribeFocusLogs()
  const allAnswers = submissions.value.flatMap((s) => s.answers || [])
  const paths = extractQuizImagePaths(questions.value, allAnswers)
  if (paths.length > 0) {
    imageUrlMap.value = await createQuizImageUrlMap(supabase, paths)
  }
}

onMounted(loadPageData)
onBeforeUnmount(() => {
  if (focusChannel) supabase.removeChannel(focusChannel)
})
watch([classroomId, quizId], loadPageData)
</script>

<template>
  <div class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[
      { label: 'หน้ารวมห้องเรียน', to: '/teacher' },
      { label: quizDetail?.classrooms?.name ?? '...', to: { name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } } },
      { label: quizDetail?.title ?? '...' }
    ]" />

    <!-- ===== แถบหัวเรื่อง ===== -->
    <div class="relative overflow-hidden border-b-3 border-dark px-4 sm:px-6 py-6 sm:py-8"
      :style="{ background: `linear-gradient(135deg, ${roomColor.from} 0%, ${roomColor.to} 100%)` }">
      <div class="absolute inset-0 pointer-events-none opacity-[0.12]"
        style="background-image: radial-gradient(#1a1a1a 1.5px, transparent 1.5px); background-size: 18px 18px;" />

      <div class="max-w-[1000px] mx-auto relative">
        <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } }"
          class="inline-flex items-center gap-1.5 mb-4 h-9 px-3.5 rounded-full border-2 border-dark bg-white text-[12.5px] font-bold text-dark
                 shadow-offset-sm hover:-translate-y-0.5 transition">
          <ArrowLeft :size="14" :stroke-width="3" />
          กลับห้องเรียน
        </router-link>

        <div v-if="quizDetailLoading" class="h-[80px] rounded-2xl bg-white/40 animate-pulse" />

        <template v-else-if="quizDetail">
          <div class="flex items-start gap-3">
            <div class="w-12 h-12 shrink-0 rounded-xl border-3 border-dark bg-white flex items-center justify-center shadow-offset-sm -rotate-3">
              <FileQuestion :size="22" :stroke-width="2.5" class="text-dark" />
            </div>
            <h1 class="font-mali font-bold text-[24px] sm:text-3xl text-dark break-words min-w-0">{{ quizDetail.title }}</h1>
          </div>

          <div class="mt-3 flex flex-wrap items-center gap-2.5">
            <span v-if="quizDetail.due_date"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark">
              <Calendar :size="14" :stroke-width="2.5" />
              ส่งภายใน {{ formatDate(quizDetail.due_date) }}
            </span>
            <span
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark tabular-nums">
              <Star :size="14" :stroke-width="2.5" />
              {{ quizDetail.max_score }} คะแนนเต็ม
            </span>
            <span v-if="quizDetail.time_limit_minutes"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark tabular-nums">
              <Clock :size="14" :stroke-width="2.5" />
              จำกัดเวลา {{ quizDetail.time_limit_minutes }} นาที
            </span>
            <span v-if="!questionsLoading"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark tabular-nums">
              {{ questions.length }} ข้อ
            </span>
          </div>
        </template>
      </div>
    </div>

    <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <!-- Skeleton body while loading -->
      <div v-if="quizDetailLoading" class="space-y-6 animate-pulse">
        <div class="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
          <div v-for="n in 4" :key="n" class="h-[72px] bg-white border-3 border-dark rounded-2xl" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div v-for="n in 6" :key="n" class="h-[72px] bg-white border-3 border-dark rounded-2xl" />
        </div>
      </div>

      <div v-else-if="!quizDetail" class="flex flex-col items-center gap-4 text-center py-16">
        <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 max-w-md w-full flex flex-col items-center gap-4">
          <p class="font-mali font-bold text-lg text-dark">ไม่พบ Quiz นี้</p>
          <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } }"
            class="px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 transition">
            กลับหน้าห้องเรียน
          </router-link>
        </div>
      </div>

      <template v-else>
        <!-- ===== การ์ดสรุป ===== -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 mb-8">
          <button type="button" @click="statusFilter = 'all'"
            class="bg-white border-3 border-dark rounded-2xl px-2 min-[400px]:px-3.5 py-3 flex items-center gap-2 sm:gap-3 text-left shadow-offset-sm hover:-translate-y-0.5 transition">
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-[#bbdefb] flex items-center justify-center">
              <Users :size="18" :stroke-width="2.5" />
            </div>
            <div class="min-w-0">
              <p class="text-[20px] sm:text-[22px] leading-none font-bold tabular-nums">{{ submissions.length }}</p>
              <p class="text-[12px] text-gray mt-1">ส่งแล้ว</p>
            </div>
          </button>

          <button type="button" @click="statusFilter = 'pending'"
            class="border-3 border-dark rounded-2xl px-2 min-[400px]:px-3.5 py-3 flex items-center gap-2 sm:gap-3 text-left shadow-offset-sm hover:-translate-y-0.5 transition"
            :class="pendingCount > 0 ? 'bg-[#ffd699]' : 'bg-white'">
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-white flex items-center justify-center">
              <Clock :size="18" :stroke-width="2.5" />
            </div>
            <div class="min-w-0">
              <p class="text-[20px] sm:text-[22px] leading-none font-bold tabular-nums">{{ pendingCount }}</p>
              <p class="text-[12px] text-dark/75 mt-1">รอตรวจ</p>
            </div>
          </button>

          <button type="button" @click="statusFilter = 'graded'"
            class="bg-white border-3 border-dark rounded-2xl px-2 min-[400px]:px-3.5 py-3 flex items-center gap-2 sm:gap-3 text-left shadow-offset-sm hover:-translate-y-0.5 transition">
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-[#c8e6c9] flex items-center justify-center">
              <CheckCircle2 :size="18" :stroke-width="2.5" />
            </div>
            <div class="min-w-0">
              <p class="text-[20px] sm:text-[22px] leading-none font-bold tabular-nums">{{ gradedCount }}</p>
              <p class="text-[12px] text-gray mt-1">ตรวจแล้ว</p>
            </div>
          </button>

          <button type="button" @click="statusFilter = 'missing'"
            class="border-3 border-dark rounded-2xl px-2 min-[400px]:px-3.5 py-3 flex items-center gap-2 sm:gap-3 text-left shadow-offset-sm hover:-translate-y-0.5 transition"
            :class="missingStudents.length > 0 ? 'bg-red-50' : 'bg-white'">
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-[#ffcdd2] flex items-center justify-center">
              <UserX :size="18" :stroke-width="2.5" class="text-danger-text" />
            </div>
            <div class="min-w-0">
              <p class="text-[20px] sm:text-[22px] leading-none font-bold tabular-nums">{{ missingStudents.length }}</p>
              <p class="text-[12px] text-dark/75 mt-1">ยังไม่ส่ง</p>
            </div>
          </button>
        </div>

        <!-- ===== หัวรายการ + ค้นหา/กรอง ===== -->
        <div class="flex flex-col gap-3 mb-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="font-mali font-bold text-[17px]">
              {{
                statusFilter === 'missing'
                  ? 'นักเรียนที่ยังไม่ส่ง'
                  : statusFilter === 'flagged'
                    ? 'นักเรียนที่พบการสลับหน้าจอ'
                    : 'นักเรียนที่ส่งแล้ว'
              }}
              <span class="text-[13px] text-gray font-mitr font-normal tabular-nums">
                ({{
                  statusFilter === 'missing'
                    ? filteredMissingStudents.length
                    : statusFilter === 'flagged'
                      ? flaggedEntries.length
                      : filteredSubmissions.length
                }} คน)
              </span>
            </h2>

            <div class="relative w-full sm:w-[230px]">
              <Search :size="15" :stroke-width="2.5"
                class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none" />
              <input v-model="search" type="text" placeholder="ค้นหาชื่อนักเรียน..." aria-label="ค้นหาชื่อนักเรียน"
                class="w-full min-h-[44px] sm:min-h-0 pl-9 pr-9 py-2 rounded-xl border-2 border-dark bg-white text-[13px] text-dark
                       placeholder:text-gray outline-none focus:bg-purple-light/20 transition" />
              <button v-if="search" type="button" @click="search = ''" aria-label="ล้างคำค้นหา"
                class="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center hover:bg-orange transition">
                <X :size="13" :stroke-width="3" />
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
            <button v-for="f in STATUS_FILTERS" :key="f.key" type="button" @click="statusFilter = f.key"
              class="px-2 sm:px-3.5 min-h-[44px] sm:min-h-0 py-1.5 rounded-xl border-2 border-dark text-[12.5px] font-bold tabular-nums transition last:col-span-2 inline-flex justify-center items-center gap-1.5"
              :class="statusFilter === f.key
                ? (f.danger ? 'bg-danger text-white shadow-offset-xs' : 'bg-dark text-white shadow-offset-xs')
                : (f.danger ? 'bg-red-50 text-danger-text hover:bg-red-100' : 'bg-white text-dark hover:bg-gray-light')">
              <AlertTriangle v-if="f.key === 'flagged' && f.danger" :size="13" :stroke-width="2.5" />
              {{ f.label }}
            </button>
          </div>

          <div v-if="flaggedFocusCount > 0 && statusFilter !== 'flagged'"
            class="rounded-xl border-2 border-danger bg-red-50 px-3.5 py-2.5 flex items-center justify-between gap-2.5 flex-wrap text-[12.5px] text-dark">
            <div class="flex items-center gap-2.5 min-w-0">
              <AlertTriangle :size="16" :stroke-width="2.5" class="text-danger-text shrink-0" />
              <span>
                พบนักเรียนสลับออกจากหน้าข้อสอบระหว่างทำแบบทดสอบ <b class="text-danger-text">{{ flaggedFocusCount }} คน</b>
              </span>
            </div>
            <button type="button" @click="statusFilter = 'flagged'"
              class="px-3 py-1 rounded-lg border-2 border-dark bg-white text-danger-text text-[12px] font-bold hover:bg-danger hover:text-white transition shrink-0">
              ดูเฉพาะกลุ่มนี้
            </button>
          </div>
        </div>

        <!-- ===== แท็บ: พบสลับหน้าจอ ===== -->
        <template v-if="statusFilter === 'flagged'">
          <p v-if="flaggedFocusCount === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
            ยังไม่พบนักเรียนที่สลับออกจากหน้าข้อสอบ
          </p>
          <p v-else-if="flaggedEntries.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 [overflow-wrap:anywhere] text-center text-gray text-[13.5px]">
            ไม่พบนักเรียนที่ตรงกับ "{{ search }}"
          </p>
          <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div v-for="entry in flaggedEntries" :key="entry.studentId"
              class="bg-white border-3 border-danger rounded-2xl shadow-offset-sm p-4 flex flex-col gap-3">
              <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 min-[480px]:flex">
                <div class="w-10 h-10 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-red-50 flex items-center justify-center font-mali font-bold text-[12px]">
                  <img v-if="entry.profiles?.img" :src="entry.profiles.img" class="w-full h-full object-cover" alt="" />
                  <span v-else>{{ getNameInitials(entry.profiles?.name, entry.profiles?.lastname) }}</span>
                </div>
                <div class="min-w-0 flex-1">
                  <p class="font-semibold text-[14px] text-dark line-clamp-2 [overflow-wrap:anywhere]">
                    {{ formatFullName(entry.profiles?.name, entry.profiles?.lastname) }}
                  </p>
                  <p class="text-[11.5px] font-bold text-danger-text flex items-center gap-1 flex-wrap">
                    <AlertTriangle :size="12" :stroke-width="2.5" />
                    สลับหน้าจอ {{ entry.log.leave_count }} ครั้ง
                    <span v-if="entry.log.total_away_sec > 0">
                      · รวม {{ formatAwayDuration(entry.log.total_away_sec) }}
                    </span>
                  </p>
                </div>
                <button v-if="entry.submission" type="button" @click="openModal(entry.submission)"
                  class="col-span-2 shrink-0 min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg border-2 border-dark bg-purple-light text-dark text-[12px] font-bold hover:bg-orange transition">
                  ดูคำตอบ
                </button>
                <span v-else
                  class="col-span-2 justify-self-start shrink-0 px-2.5 py-1 rounded-lg border-2 border-dark bg-[#fff0d6] text-dark text-[11px] font-bold">
                  กำลังทำ/ยังไม่ส่ง
                </span>
              </div>

              <ul v-if="(entry.log.events || []).length > 0"
                class="flex flex-col gap-1 bg-red-50/70 border border-danger/30 rounded-xl px-3 py-2 text-[11.5px] text-dark/85 max-h-28 overflow-y-auto">
                <li v-for="(ev, ei) in entry.log.events" :key="ei" class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-mono font-bold tabular-nums">{{ formatFocusTime(ev.at) }}</span>
                  <span>· {{ formatFocusReason(ev.reason) }}</span>
                  <span v-if="ev.duration_sec" class="text-danger-text font-semibold">
                    (หายไป {{ formatAwayDuration(ev.duration_sec) }})
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </template>

        <!-- ===== แท็บ: ยังไม่ส่ง ===== -->
        <template v-else-if="statusFilter === 'missing'">
          <div v-if="membersLoading || submissionsLoading" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            <div v-for="n in 3" :key="n" class="h-[68px] border-3 border-dark rounded-2xl bg-white" />
          </div>
          <p v-else-if="missingStudents.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
            นักเรียนทุกคนทำแบบทดสอบนี้ครบแล้ว!
          </p>
          <p v-else-if="filteredMissingStudents.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 [overflow-wrap:anywhere] text-center text-gray text-[13.5px]">
            ไม่พบนักเรียนที่ตรงกับ "{{ search }}"
          </p>
          <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <router-link v-for="m in filteredMissingStudents" :key="m.student_id"
              :to="{ name: 'teacher-student-overview', params: { id: classroomId, studentId: m.student_id } }"
              class="group bg-white border-3 border-dark rounded-2xl shadow-offset-sm px-3.5 py-3 flex items-center gap-3 hover:-translate-y-1 hover:shadow-offset transition">
              <div class="w-9 h-9 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-red-50 flex items-center justify-center font-mali font-bold text-[12px]">
                <img v-if="m.profiles?.img" :src="m.profiles.img" class="w-full h-full object-cover" alt="" />
                <span v-else>{{ getNameInitials(m.profiles?.name, m.profiles?.lastname) }}</span>
              </div>
              <div class="min-w-0 flex-1">
                <p class="font-semibold text-[13.5px] text-dark line-clamp-2 [overflow-wrap:anywhere]">{{ formatFullName(m.profiles?.name, m.profiles?.lastname) }}</p>
                <p v-if="(focusLogFor(m.student_id)?.leave_count || 0) > 0"
                  class="inline-flex items-center gap-1 mt-0.5 text-[11px] text-danger-text font-bold">
                  <AlertTriangle :size="11" :stroke-width="2.5" />
                  สลับจอ {{ focusLogFor(m.student_id).leave_count }} ครั้ง
                  <span v-if="focusLogFor(m.student_id).total_away_sec > 0">
                    ({{ formatAwayDuration(focusLogFor(m.student_id).total_away_sec) }})
                  </span>
                </p>
                <p v-else class="text-[11px] text-danger-text font-semibold">ยังไม่ส่งแบบทดสอบ</p>
              </div>
              <ChevronRight :size="16" :stroke-width="2.5" class="shrink-0 text-gray group-hover:translate-x-0.5 transition" />
            </router-link>
          </div>
        </template>

        <!-- ===== แท็บ: ส่งแล้ว / รอตรวจ / ตรวจแล้ว ===== -->
        <template v-else>
          <div v-if="submissionsLoading || questionsLoading" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            <div v-for="n in 6" :key="n" class="h-[72px] border-3 border-dark rounded-2xl bg-white" />
          </div>

          <p v-else-if="submissions.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
            ยังไม่มีใครส่งแบบทดสอบนี้
          </p>

          <p v-else-if="filteredSubmissions.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
            ไม่พบนักเรียนที่ตรงกับเงื่อนไข
          </p>

          <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <button type="button" v-for="sub in filteredSubmissions" :key="sub.id" @click="openModal(sub)"
              class="w-full border-3 border-dark rounded-2xl shadow-offset-sm overflow-hidden transition
                     hover:-translate-y-1 hover:shadow-offset text-left"
              :class="sub.is_graded ? 'bg-white' : 'bg-[#fff0d6]'">
              <div class="flex items-center gap-2.5 px-3.5 py-3">
                <div class="w-9 h-9 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-purple-light
                            flex items-center justify-center font-mali font-bold text-[12px]">
                  <img v-if="sub.profiles?.img" :src="sub.profiles.img" class="w-full h-full object-cover" alt="" />
                  <span v-else>{{ getNameInitials(sub.profiles?.name, sub.profiles?.lastname) }}</span>
                </div>

                <div class="min-w-0 flex-1">
                  <p class="font-semibold text-[13.5px] text-dark line-clamp-2 [overflow-wrap:anywhere]">
                    {{ formatFullName(sub.profiles?.name, sub.profiles?.lastname) }}
                  </p>
                  <p v-if="isLate(quizDetail.due_date, sub.submitted_at)" class="text-[11px] font-bold text-danger-text">
                    ส่งล่าช้า
                  </p>
                  <p v-else class="text-[11px] text-gray truncate">
                    {{ formatDate(sub.submitted_at) }}
                  </p>
                  <p v-if="(focusLogFor(sub.student_id)?.leave_count || 0) > 0"
                    class="inline-flex flex-wrap items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded-md border border-danger bg-red-50 text-[10.5px] font-bold text-danger-text">
                    <AlertTriangle :size="10" :stroke-width="2.5" />
                    สลับจอ {{ focusLogFor(sub.student_id).leave_count }} ครั้ง
                    <span v-if="focusLogFor(sub.student_id).total_away_sec > 0">
                      · {{ formatAwayDuration(focusLogFor(sub.student_id).total_away_sec) }}
                    </span>
                  </p>
                  <p v-else class="inline-flex items-center gap-1 mt-0.5 text-[10.5px] font-semibold text-green-dark">
                    <ShieldCheck :size="11" :stroke-width="2.5" />
                    อยู่ในหน้าข้อสอบตลอด
                  </p>
                </div>

                <span v-if="sub.is_graded"
                  class="shrink-0 inline-flex items-center gap-0.5 border-2 border-dark rounded-lg px-2 py-0.5 font-mono text-[10.5px] font-bold bg-green-100 text-green-dark tabular-nums">
                  <Check :size="10" :stroke-width="3" />
                  {{ sub.score }}/{{ quizDetail.max_score }}
                </span>
                <span v-else
                  class="shrink-0 border-2 border-dark rounded-lg px-2 py-0.5 font-mono text-[10.5px] font-bold bg-orange text-dark tabular-nums">
                  เหลือ {{ ungradedEssayCount(sub) }} ข้อ
                </span>
              </div>
            </button>
          </div>
        </template>
      </template>
    </div>

    <!-- ===== Modal ตรวจคำตอบ ===== -->
    <BaseModal v-model="showModal" :busy="!!(modalSub && grading[modalSub.id]?.saving)"
      max-width="max-w-xl" :aria-label="modalSub ? `ตรวจคำตอบของ ${modalSub.profiles?.name ?? ''}` : 'ตรวจคำตอบ'">
      <template #header="{ titleId, close }">
        <div v-if="modalSub" class="shrink-0 flex items-center gap-2 sm:gap-3 px-3 py-3 sm:px-5 sm:py-4 border-b-3 border-dark bg-purple-light">
          <div class="w-11 h-11 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-white
                      hidden min-[440px]:flex items-center justify-center font-mali font-bold text-[14px]">
            <img v-if="modalSub.profiles?.img" :src="modalSub.profiles.img" class="w-full h-full object-cover" alt="" />
            <span v-else>{{ getNameInitials(modalSub.profiles?.name, modalSub.profiles?.lastname) }}</span>
          </div>
          <div class="min-w-0 flex-1">
            <h2 :id="titleId" class="font-mali font-bold text-[16px] text-dark line-clamp-3 sm:line-clamp-2 [overflow-wrap:anywhere]">
              {{ formatFullName(modalSub.profiles?.name, modalSub.profiles?.lastname) }}
            </h2>
            <p class="text-[11.5px]"
              :class="isLate(quizDetail?.due_date, modalSub.submitted_at) ? 'text-danger-text font-bold' : 'text-dark/70'">
              {{ isLate(quizDetail?.due_date, modalSub.submitted_at) ? 'ส่งล่าช้า — ' : '' }}{{ formatDate(modalSub.submitted_at) }}
            </p>
          </div>
          <span class="shrink-0 inline-flex items-center gap-1 text-[13px] font-bold border-2 border-dark rounded-lg px-2.5 py-1 tabular-nums"
            :class="modalSub.is_graded ? 'bg-green-100 text-green-dark' : 'bg-white text-dark'">
            <Check v-if="modalSub.is_graded" :size="14" :stroke-width="3" />
            {{ liveTotalScore }}/{{ quizDetail?.max_score }}
          </span>
          <button type="button" @click="close" :disabled="grading[modalSub.id]?.saving" aria-label="ปิดหน้าต่าง"
            class="shrink-0 w-11 h-11 sm:w-10 sm:h-10 rounded-full border-2 border-dark bg-white flex items-center justify-center text-dark hover:bg-orange disabled:opacity-40 transition">
            <X :size="16" :stroke-width="3" />
          </button>
        </div>
      </template>

      <div v-if="modalSub" class="flex flex-col gap-3">
        <!-- บันทึกการอยู่ในหน้าข้อสอบ -->
        <div
          class="rounded-xl border-2 px-3.5 py-3 flex flex-col gap-2"
          :class="getFocusSeverity(focusLogFor(modalSub.student_id)?.leave_count) === 'clean'
            ? 'border-dark bg-[#e8f5e9]'
            : 'border-danger bg-red-50'">
          <div class="flex items-center gap-2">
            <ShieldCheck v-if="getFocusSeverity(focusLogFor(modalSub.student_id)?.leave_count) === 'clean'"
              :size="16" :stroke-width="2.5" class="text-green-dark shrink-0" />
            <AlertTriangle v-else :size="16" :stroke-width="2.5" class="text-danger-text shrink-0" />
            <p class="text-[13px] font-bold"
              :class="getFocusSeverity(focusLogFor(modalSub.student_id)?.leave_count) === 'clean' ? 'text-green-dark' : 'text-danger-text'">
              <template v-if="getFocusSeverity(focusLogFor(modalSub.student_id)?.leave_count) === 'clean'">
                อยู่ในหน้าข้อสอบตลอด (ไม่พบการสลับแท็บหรือหน้าต่าง)
              </template>
              <template v-else>
                สลับออกจากหน้าข้อสอบ {{ focusLogFor(modalSub.student_id).leave_count }} ครั้ง
                <span v-if="focusLogFor(modalSub.student_id).total_away_sec > 0">
                  · รวม {{ formatAwayDuration(focusLogFor(modalSub.student_id).total_away_sec) }}
                </span>
              </template>
            </p>
          </div>
          <ul v-if="(focusLogFor(modalSub.student_id)?.events || []).length > 0"
            class="flex flex-col gap-1 pl-6 text-[11.5px] text-dark/85 max-h-32 overflow-y-auto">
            <li v-for="(ev, ei) in focusLogFor(modalSub.student_id).events" :key="ei" class="flex items-center gap-1.5 flex-wrap">
              <span class="font-mono font-bold tabular-nums">{{ formatFocusTime(ev.at) }}</span>
              <span>· {{ formatFocusReason(ev.reason) }}</span>
              <span v-if="ev.duration_sec" class="text-danger-text font-semibold">
                (หายไป {{ formatAwayDuration(ev.duration_sec) }})
              </span>
            </li>
          </ul>
        </div>

        <div v-for="(q, index) in questions" :key="q.id" class="border-2 border-dark rounded-xl p-2.5 sm:p-3.5 [overflow-wrap:anywhere]"
          :class="q.type === 'mc'
            ? (answerFor(modalSub, q.id)?.is_correct ? 'bg-[#e8f5e9]' : 'bg-[#ffebee]')
            : 'bg-white'">
          <div class="grid grid-cols-[auto_minmax(0,1fr)] items-start min-[480px]:flex gap-2.5">
            <span class="w-7 h-7 shrink-0 rounded-full border-2 border-dark bg-white flex items-center justify-center font-mali font-bold text-[13px] tabular-nums">
              {{ index + 1 }}
            </span>
            <div class="row-start-2 col-span-2 flex-1 min-w-0 pt-0.5">
              <p class="font-semibold text-[13.5px] text-dark whitespace-pre-wrap break-words">
                {{ questionContent(q).text || 'ข้อคำถาม (ภาพประกอบ)' }}
              </p>
              <button v-if="questionContent(q).imagePath && imageSrc(questionContent(q).imagePath)"
                type="button" @click="lightboxSrc = imageSrc(questionContent(q).imagePath)"
                class="mt-2 max-w-full inline-block rounded-lg border-2 border-dark/40 bg-white p-1 hover:border-dark transition">
                <img :src="imageSrc(questionContent(q).imagePath)" :alt="`ภาพประกอบข้อที่ ${index + 1}`"
                  class="max-h-36 max-w-full object-contain rounded" />
              </button>
            </div>
            <span class="justify-self-end shrink-0 border-2 border-dark rounded-lg px-1.5 py-0.5 font-mono text-[10.5px] font-bold bg-white tabular-nums">
              {{ q.type === 'mc' ? `${answerFor(modalSub, q.id)?.points_awarded ?? 0}/` : '' }}{{ q.points }} คะแนน
            </span>
          </div>

          <!-- ปรนัย -->
          <template v-if="q.type === 'mc'">
            <div class="mt-2.5 flex flex-col gap-1.5">
              <p class="text-[13px] flex items-center gap-1.5 font-semibold flex-wrap"
                :class="answerFor(modalSub, q.id)?.is_correct ? 'text-green-dark' : 'text-danger-text'">
                <Check v-if="answerFor(modalSub, q.id)?.is_correct" :size="14" :stroke-width="3" />
                <X v-else :size="14" :stroke-width="3" />
                <span>
                  ตอบ:
                  <template v-if="submittedMcAnswer(modalSub, q).empty">(ไม่ได้ตอบ)</template>
                  <template v-else>
                    <span v-if="submittedMcAnswer(modalSub, q).choiceIndex !== null">{{ choiceLetter(submittedMcAnswer(modalSub, q).choiceIndex) }}. </span>
                    {{ submittedMcAnswer(modalSub, q).text || '(รูปภาพ)' }}
                  </template>
                </span>
              </p>
              <button v-if="submittedMcAnswer(modalSub, q).imagePath && imageSrc(submittedMcAnswer(modalSub, q).imagePath)"
                type="button" @click="lightboxSrc = imageSrc(submittedMcAnswer(modalSub, q).imagePath)"
                class="self-start max-w-full rounded-lg border-2 border-dark/40 bg-white p-1 hover:border-dark transition">
                <img :src="imageSrc(submittedMcAnswer(modalSub, q).imagePath)" alt="รูปคำตอบที่นักเรียนเลือก"
                  class="max-h-24 max-w-full sm:max-w-[200px] object-contain rounded" />
              </button>

              <template v-if="!answerFor(modalSub, q.id)?.is_correct">
                <p class="text-[12px] text-dark mt-0.5">
                  เฉลย:
                  <span class="font-bold">
                    <span v-if="correctContent(q).choiceIndex !== null">{{ choiceLetter(correctContent(q).choiceIndex) }}. </span>
                    {{ correctContent(q).text || '(รูปภาพ)' }}
                  </span>
                </p>
                <button v-if="correctContent(q).imagePath && imageSrc(correctContent(q).imagePath)"
                  type="button" @click="lightboxSrc = imageSrc(correctContent(q).imagePath)"
                  class="self-start max-w-full rounded-lg border-2 border-dark/40 bg-white p-1 hover:border-dark transition">
                  <img :src="imageSrc(correctContent(q).imagePath)" alt="รูปเฉลย"
                    class="max-h-24 max-w-full sm:max-w-[200px] object-contain rounded" />
                </button>
              </template>
            </div>
          </template>

          <!-- อัตนัย -->
          <template v-else>
            <p class="text-[13px] text-dark mt-2.5 whitespace-pre-wrap bg-gray-light rounded-lg border-2 border-dark/15 p-2.5">
              {{ answerFor(modalSub, q.id)?.answer || '(ไม่ได้ตอบ)' }}
            </p>
            <div class="flex flex-wrap items-center gap-2 mt-2.5">
              <label :for="`essay-score-${q.id}`" class="text-[12.5px] font-bold text-dark">ให้คะแนน</label>
              <input :id="`essay-score-${q.id}`" type="number" v-model="grading[modalSub.id].points[q.id]"
                min="0" :max="q.points"
                class="w-20 min-h-[44px] sm:min-h-0 border-2 rounded-lg px-2 py-1.5 text-[13px] font-mono font-bold tabular-nums outline-none focus:bg-purple-light/20"
                :class="grading[modalSub.id]?.fieldErrors?.[q.id] ? 'border-danger bg-red-50' : 'border-dark bg-white'" />
              <span class="text-[12px] text-gray tabular-nums">/ {{ q.points }}</span>
            </div>
            <p v-if="grading[modalSub.id]?.fieldErrors?.[q.id]" class="text-[12px] text-danger-text font-semibold mt-1">
              {{ grading[modalSub.id].fieldErrors[q.id] }}
            </p>
          </template>
        </div>

        <p v-if="grading[modalSub.id]?.error" role="alert"
          class="[overflow-wrap:anywhere] text-[12.5px] text-danger-text font-semibold bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
          {{ grading[modalSub.id].error }}
        </p>
      </div>

      <template #footer>
        <div v-if="modalSub" class="flex flex-wrap items-center justify-end gap-2 [&>button]:min-h-[44px] sm:[&>button]:min-h-0">
          <template v-if="hasEssayQuestions">
            <button type="button" @click="closeModal" :disabled="grading[modalSub.id]?.saving"
              class="border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-semibold bg-white hover:bg-gray-light transition disabled:opacity-50">
              ปิด
            </button>
            <button type="button" @click="saveGrading(modalSub, { advance: false })"
              :disabled="grading[modalSub.id]?.saving"
              class="border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-bold bg-purple text-dark shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-50">
              {{ grading[modalSub.id]?.saving ? 'กำลังบันทึก...' : 'บันทึกคะแนน' }}
            </button>
            <button v-if="nextSubmission" type="button" @click="saveGrading(modalSub, { advance: true })"
              :disabled="grading[modalSub.id]?.saving"
              class="inline-flex w-full sm:w-auto justify-center items-center gap-1 border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-bold bg-orange text-dark shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-50">
              บันทึกและไปคนถัดไป
              <ChevronRight :size="15" :stroke-width="3" />
            </button>
          </template>
          <template v-else>
            <span class="text-[12px] text-gray mr-auto">ตรวจอัตโนมัติครบทุกข้อแล้ว</span>
            <button v-if="nextSubmission" type="button" @click="openModal(nextSubmission)"
              class="inline-flex items-center gap-1 border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-bold bg-orange text-dark shadow-offset-xs hover:-translate-y-0.5 transition">
              คนถัดไป
              <ChevronRight :size="15" :stroke-width="3" />
            </button>
            <button type="button" @click="closeModal"
              class="border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-semibold bg-white hover:bg-gray-light transition">
              ปิด
            </button>
          </template>
        </div>
      </template>
    </BaseModal>
    <ImageLightbox :src="lightboxSrc" @close="lightboxSrc = ''" />
  </div>
</template>
