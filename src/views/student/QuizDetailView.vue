<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import {
  Calendar, Star, FileQuestion, Send, Clock, Check, X, Lock, AlertTriangle,
  ArrowLeft, ChevronLeft, ChevronRight, Hourglass, ListOrdered, ZoomIn, Timer,
} from 'lucide-vue-next'
import { supabase } from '../../lib/supabase.js'
import { useClassroomDetail } from '../../composables/useClassroomDetail.js'
import { useAuth } from '../../composables/useAuth.js'
import { useQuizFocusGuard } from '../../composables/useQuizFocusGuard.js'
import { useQuizAttemptTimer } from '../../composables/useQuizAttemptTimer.js'
import { useQuizDraft } from '../../composables/useQuizDraft.js'
import { toast } from '../../composables/useToast.js'
import { getClassroomColorById } from '../../lib/classroomColors'
import { formatFullName, getNameInitials } from '../../lib/formatName'
import {
  parseQuizContent, extractQuizImagePaths, createQuizImageUrlMap,
  resolveSubmittedChoiceContent, buildQuizSubmissionAnswers,
} from '../../lib/quizMedia.js'
import {
  prepareQuizQuestionsForStudent, formatCountdown,
} from '../../lib/quizShuffle.js'
import AppNavbar from '../../components/AppNavbar.vue'
import BaseModal from '../../components/BaseModal.vue'
import ImageLightbox from '../../components/ImageLightbox.vue'

const route = useRoute()
const router = useRouter()
const classroomId = ref(String(route.params.id || ''))
const quizId = ref(String(route.params.quizId || ''))

const { user } = useAuth()
const roomColor = computed(() => getClassroomColorById(classroomId.value))

const {
  quizDetail, quizDetailLoading, loadQuizDetail,
  quizQuestions, quizQuestionsLoading, loadQuizQuestions,
  myQuizSubmission, myQuizSubmissionLoading, loadMyQuizSubmission,
  submitQuiz, formatDate, isLate,
} = useClassroomDetail(classroomId)

const submitError = ref('')
const serverClosedSubmission = ref(false)
let pageActive = true

const nowTick = ref(Date.now())
let dueCheckTimer = null

const { remainingSeconds, submitting, submit, start, dispose } = useQuizAttemptTimer(sendAnswers)

const hasSubmitted = computed(() => !!myQuizSubmission.value)
const isOverdueLocked = computed(() => {
  void nowTick.value
  return !hasSubmitted.value && (serverClosedSubmission.value || isLate(quizDetail.value?.due_date))
})
const displayQuestions = computed(() =>
  prepareQuizQuestionsForStudent(quizQuestions.value, {
    quizId: quizId.value,
    studentId: user.value?.id ?? '',
    shuffleQuestions: !!quizDetail.value?.shuffle_questions && !hasSubmitted.value,
    shuffleChoices: !!quizDetail.value?.shuffle_choices && !hasSubmitted.value,
  })
)
const totalQuestions = computed(() => displayQuestions.value.length)
const activeQuestionCount = computed(() => (quizQuestionsLoading.value ? 0 : displayQuestions.value.length))
const userId = computed(() => user.value?.id ?? null)

const hasTimeLimit = computed(() => Number(quizDetail.value?.time_limit_minutes) > 0)
const answersLocked = computed(() => isOverdueLocked.value || submitting.value ||
  (hasTimeLimit.value && (remainingSeconds.value === null || remainingSeconds.value === 0)))

async function initQuizAttemptTimer() {
  if (!pageActive || !hasTimeLimit.value || hasSubmitted.value || isOverdueLocked.value || totalQuestions.value === 0) return

  const localKey = user.value?.id && quizId.value ? `quiz-started-${quizId.value}-${user.value.id}` : null
  let startedAt
  let serverNow
  const request = new AbortController()
  const timeout = setTimeout(() => request.abort(), 30_000)
  try {
    const { data, error } = await supabase.rpc('start_quiz_attempt', { p_quiz_id: quizId.value })
      .abortSignal(request.signal)
    if (!pageActive) return
    if (data?.reason === 'expired') {
      serverClosedSubmission.value = true
      return
    }
    if (!error && data?.ok && data?.started_at) {
      startedAt = data.started_at
      serverNow = data.server_now
      if (localKey) {
        try { localStorage.setItem(localKey, startedAt) } catch { /* optional cache */ }
      }
    } else {
      throw error || new Error('fallback')
    }
  } catch {
    if (!pageActive) return
    // Fallback เมื่อยังไม่ได้รัน SQL quiz_timer_and_announcements.sql
    startedAt = new Date().toISOString()
    if (localKey) {
      try {
        const cached = localStorage.getItem(localKey)
        if (Number.isFinite(Date.parse(cached))) startedAt = cached
        localStorage.setItem(localKey, startedAt)
      } catch { /* storage unavailable */ }
    }
  } finally {
    clearTimeout(timeout)
  }
  start({
    startedAt, serverNow,
    timeLimitMinutes: quizDetail.value?.time_limit_minutes,
    dueDate: quizDetail.value?.due_date,
  })
}

// ตรวจจับการสลับแท็บ/หน้าต่างแบบเงียบ (แจ้งเฉพาะฝั่งครู ไม่แสดงเตือนนักเรียน)
const { syncExistingLog } = useQuizFocusGuard({
  quizId,
  userId,
  quizDetail,
  questionCount: activeQuestionCount,
  hasSubmitted,
  onExpired: () => {
    nowTick.value = Date.now()
  },
})

const { answers, draftRestored, restoreDraft, clearDraft } = useQuizDraft({
  quizId: quizId.value,
  studentId: userId.value,
  canSave: () => !hasSubmitted.value && !isOverdueLocked.value,
})

function isAnswered(q) {
  const v = answers.value[q.id]
  if (q.type === 'essay') return typeof v === 'string' && v.trim() !== ''
  return v !== undefined && v !== null
}

const answeredCount = computed(() => displayQuestions.value.filter(isAnswered).length)
const unansweredCount = computed(() => totalQuestions.value - answeredCount.value)
const progressPercent = computed(() =>
  totalQuestions.value ? Math.round((answeredCount.value / totalQuestions.value) * 100) : 0
)
const hasUnsavedWork = computed(
  () => !hasSubmitted.value && !isOverdueLocked.value && answeredCount.value > 0
)

const showConfirm = ref(false)

// --- แบ่งหน้า (หน้าละ 5 ข้อ) ---
const pageSize = 5
const currentPage = ref(1)
const questionsTop = ref(null)

const totalPages = computed(() => Math.max(1, Math.ceil(totalQuestions.value / pageSize)))
const startIndex = computed(() => (currentPage.value - 1) * pageSize)
const pagedQuestions = computed(() =>
  displayQuestions.value.slice(startIndex.value, startIndex.value + pageSize)
)
const isLastPage = computed(() => currentPage.value >= totalPages.value)

function isOnCurrentPage(index) {
  return index >= startIndex.value && index < startIndex.value + pageSize
}

async function setPage(p) {
  currentPage.value = Math.min(Math.max(1, p), totalPages.value)
  await nextTick()
  questionsTop.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function goToQuestion(index) {
  currentPage.value = Math.floor(index / pageSize) + 1
  await nextTick()
  const q = displayQuestions.value[index]
  document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// --- ข้อมูลสำหรับ UI ---
const teacherProfile = computed(() => quizDetail.value?.classrooms?.profiles ?? null)
const teacherName = computed(() =>
  teacherProfile.value ? formatFullName(teacherProfile.value.name, teacherProfile.value.lastname) : ''
)
const teacherInitials = computed(() =>
  getNameInitials(teacherProfile.value?.name, teacherProfile.value?.lastname)
)

const dueChip = computed(() => {
  const due = quizDetail.value?.due_date
  if (!due) return null

  if (hasSubmitted.value) {
    return isLate(due, myQuizSubmission.value?.submitted_at)
      ? { text: 'ส่งล่าช้า', cls: 'bg-[#ffcdd2] text-danger-text' }
      : { text: 'ส่งตรงเวลา', cls: 'bg-[#c8e6c9] text-dark' }
  }
  if (isLate(due)) return { text: 'เลยกำหนดส่งแล้ว', cls: 'bg-[#ffcdd2] text-danger-text' }

  const daysLeft = Math.ceil((new Date(due) - new Date()) / (1000 * 60 * 60 * 24))
  if (daysLeft <= 1) return { text: 'ส่งภายในพรุ่งนี้!', cls: 'bg-orange text-dark' }
  if (daysLeft <= 3) return { text: `เหลืออีก ${daysLeft} วัน`, cls: 'bg-orange text-dark' }
  return { text: `เหลืออีก ${daysLeft} วัน`, cls: 'bg-white text-dark' }
})

const CHOICE_LETTERS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ', 'ช', 'ซ']
const choiceLetter = (i) => CHOICE_LETTERS[i] ?? String(i + 1)

const imageUrlMap = ref({})
const lightboxSrc = ref('')

function imageSrc(path) {
  return path ? imageUrlMap.value[path] || '' : ''
}

function questionContent(q) {
  return parseQuizContent(q?.question ?? '')
}

function choiceContent(c) {
  return parseQuizContent(c)
}

function questionHasChoiceImages(q) {
  return Array.isArray(q?.choices) && q.choices.some((c) => !!parseQuizContent(c).imagePath)
}

function answerFor(questionId) {
  return (myQuizSubmission.value?.answers || []).find((a) => a.question_id === questionId) ?? null
}

function submittedMcAnswer(q) {
  return resolveSubmittedChoiceContent(answerFor(q.id)?.answer, q.choices)
}

async function loadQuizImages() {
  const paths = extractQuizImagePaths(quizQuestions.value, myQuizSubmission.value?.answers || [])
  if (paths.length === 0) {
    imageUrlMap.value = {}
    return
  }
  imageUrlMap.value = await createQuizImageUrlMap(supabase, paths)
}

function buildAnswers() {
  return buildQuizSubmissionAnswers(quizQuestions.value, answers.value)
}

function handleSubmit() {
  submitError.value = ''

  if (!user.value) {
    toast.error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง')
    router.push('/login')
    return
  }

  if (isLate(quizDetail.value?.due_date)) {
    submitError.value = 'เลยกำหนดส่งแบบทดสอบนี้แล้ว ไม่สามารถส่งได้'
    return
  }
  showConfirm.value = true
}

async function sendAnswers(auto, signal) {
  if (serverClosedSubmission.value) return false
  submitError.value = ''
  const studentId = user.value?.id
  if (!studentId) {
    submitError.value = 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง'
    showConfirm.value = false
    return false
  }
  const { error } = await submitQuiz(quizId.value, buildAnswers(), signal)
  if (!pageActive) return false
  showConfirm.value = false

  if (error && error.code !== '23505') {
    if (signal.aborted) {
      submitError.value = 'เซิร์ฟเวอร์ยังไม่ยืนยันการส่ง กรุณาลองอีกครั้ง'
    } else if (error.message?.includes('เลยกำหนดส่ง')) {
      serverClosedSubmission.value = true
      submitError.value = 'เลยกำหนดส่งแบบทดสอบนี้แล้ว ไม่สามารถส่งได้'
    } else {
      submitError.value = error.message || 'ส่งข้อสอบไม่สำเร็จ ลองใหม่อีกครั้ง'
    }
    return false
  }

  // Keep the RPC receipt if the follow-up read fails. A duplicate still needs a confirmed result.
  const receipt = myQuizSubmission.value
  await loadMyQuizSubmission(quizId.value, studentId, signal)
  if (!pageActive) return false
  if (!myQuizSubmission.value) myQuizSubmission.value = receipt
  if (!myQuizSubmission.value) {
    submitError.value = 'ส่งข้อสอบไปแล้ว แต่ยังโหลดผลไม่ได้ กรุณาลองอีกครั้ง'
    return false
  }
  clearDraft()
  void loadQuizImages()
  toast.success(auto ? 'หมดเวลาทำข้อสอบ ระบบส่งคำตอบให้อัตโนมัติแล้ว' : 'ส่งข้อสอบเรียบร้อยแล้ว!')
  currentPage.value = 1
  window.scrollTo({ top: 0, behavior: 'smooth' })
  return true
}

// --- เตือนเมื่อจะออกจากหน้าขณะยังทำข้อสอบค้างไว้ ---
const showLeaveModal = ref(false)
let pendingLeaveResolve = null

function handleBeforeUnload(e) {
  if (!hasUnsavedWork.value) return
  e.preventDefault()
  e.returnValue = ''
}

onBeforeRouteLeave(() => {
  if (!hasUnsavedWork.value) return true
  return new Promise((resolve) => {
    pendingLeaveResolve = resolve
    showLeaveModal.value = true
  })
})

function confirmLeavePage() {
  showLeaveModal.value = false
  if (pendingLeaveResolve) {
    pendingLeaveResolve(true)
    pendingLeaveResolve = null
  }
}

function cancelLeavePage() {
  showLeaveModal.value = false
  if (pendingLeaveResolve) {
    pendingLeaveResolve(false)
    pendingLeaveResolve = null
  }
}

async function loadPageData() {
  if (!user.value) {
    router.push('/login')
    return
  }
  await Promise.all([
    loadQuizDetail(quizId.value),
    loadMyQuizSubmission(quizId.value, user.value.id),
  ])

  if (!pageActive) return
  if (hasSubmitted.value) {
    clearDraft()
  } else if (quizDetail.value && !isLate(quizDetail.value.due_date)) {
    restoreDraft()
  }
  if (!quizDetail.value) return
  await loadQuizQuestions(quizId.value)
  if (!pageActive) return
  if (!hasSubmitted.value && !isLate(quizDetail.value.due_date)) {
    syncExistingLog()
    await Promise.all([initQuizAttemptTimer(), loadQuizImages()])
  } else {
    await loadQuizImages()
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
  dueCheckTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 15000)
  loadPageData()
})

onBeforeUnmount(() => {
  pageActive = false
  window.removeEventListener('beforeunload', handleBeforeUnload)
  clearInterval(dueCheckTimer)
  dispose()
})
</script>

<template>
  <div class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[
      { label: 'หน้ารวมห้องเรียน', to: '/student' },
      { label: quizDetail?.classrooms?.name ?? '...', to: { name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } } },
      { label: quizDetail?.title ?? '...' }
    ]" />

    <!-- Skeleton loading -->
    <div v-if="quizDetailLoading || myQuizSubmissionLoading" class="animate-pulse">
      <div class="border-b-3 border-dark px-4 sm:px-6 py-6 sm:py-8 bg-gray-light">
        <div class="max-w-[800px] mx-auto space-y-3">
          <div class="h-8 w-32 bg-gray-300 rounded-full" />
          <div class="h-9 w-2/3 bg-gray-300 rounded-lg" />
          <div class="flex gap-2">
            <div class="h-7 w-28 bg-gray-200 rounded-full" />
            <div class="h-7 w-36 bg-gray-200 rounded-full" />
            <div class="h-7 w-24 bg-gray-200 rounded-full" />
          </div>
        </div>
      </div>
      <div class="max-w-[800px] mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-5">
        <div class="h-16 bg-white border-3 border-dark rounded-2xl" />
        <div v-for="n in 3" :key="n" class="h-[190px] bg-white border-3 border-dark rounded-2xl p-6 space-y-3">
          <div class="h-5 w-3/4 bg-gray-200 rounded" />
          <div class="h-10 w-full bg-gray-100 rounded-xl" />
          <div class="h-10 w-full bg-gray-100 rounded-xl" />
        </div>
      </div>
    </div>

    <div v-else-if="!quizDetail" class="flex flex-col items-center gap-4 text-center py-20 px-4">
      <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 max-w-md w-full flex flex-col items-center gap-4">
        <p class="font-mali font-bold text-lg text-dark">ไม่พบ Quiz นี้</p>
        <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } }"
          class="px-5 py-2.5 rounded-xl border-2 border-dark bg-purple text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 transition">
          กลับหน้าห้องเรียน
        </router-link>
      </div>
    </div>

    <template v-else>
      <!-- ===== แถบหัวเรื่อง ===== -->
      <div class="relative overflow-hidden border-b-3 border-dark px-4 sm:px-6 py-6 sm:py-8"
        :style="{ background: `linear-gradient(135deg, ${roomColor.from} 0%, ${roomColor.to} 100%)` }">
        <div class="absolute inset-0 pointer-events-none opacity-[0.12]"
          style="background-image: radial-gradient(#1a1a1a 1.5px, transparent 1.5px); background-size: 18px 18px;" />

        <div class="max-w-[800px] mx-auto relative">
          <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } }"
            class="inline-flex items-center gap-1.5 mb-4 h-11 sm:h-9 px-3.5 rounded-full border-2 border-dark bg-white text-[12.5px] font-bold text-dark
                   shadow-offset-sm hover:-translate-y-0.5 transition">
            <ArrowLeft :size="14" :stroke-width="3" />
            กลับห้องเรียน
          </router-link>

          <div class="flex items-start gap-3">
            <div class="w-12 h-12 shrink-0 rounded-xl border-3 border-dark bg-white flex items-center justify-center
                        shadow-offset-sm -rotate-3">
              <FileQuestion :size="22" :stroke-width="2.5" class="text-dark" />
            </div>
            <h1 class="font-mali font-bold text-[24px] sm:text-3xl text-dark break-words min-w-0">{{ quizDetail.title }}</h1>
          </div>

          <div class="mt-3 flex flex-wrap items-center gap-2.5">
            <span v-if="teacherName"
              class="inline-flex max-w-full [overflow-wrap:anywhere] items-center gap-2 border-2 border-dark rounded-full pl-1 pr-3 py-1 bg-white/85 text-[12px] sm:text-[13px] font-semibold text-dark">
              <span class="w-6 h-6 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-purple-light flex items-center justify-center
                           text-[10px] font-bold font-mali">
                <img v-if="teacherProfile?.img" :src="teacherProfile.img" class="w-full h-full object-cover" alt="" />
                <span v-else>{{ teacherInitials }}</span>
              </span>
              ครู{{ teacherName }}
            </span>

            <span v-if="quizDetail.due_date"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark">
              <Calendar :size="14" :stroke-width="2.5" />
              ส่งภายใน {{ formatDate(quizDetail.due_date) }}
            </span>

            <span v-if="dueChip"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 text-[11.5px] sm:text-[12.5px] font-bold shadow-offset-xs"
              :class="dueChip.cls">
              <Hourglass :size="13" :stroke-width="2.5" />
              {{ dueChip.text }}
            </span>

            <span
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark tabular-nums">
              <Star :size="14" :stroke-width="2.5" />
              {{ quizDetail.max_score }} คะแนน
            </span>

            <span v-if="quizDetail.time_limit_minutes"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark tabular-nums">
              <Timer :size="14" :stroke-width="2.5" />
              จำกัดเวลา {{ quizDetail.time_limit_minutes }} นาที
            </span>

            <span v-if="totalQuestions > 0"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark tabular-nums">
              <ListOrdered :size="14" :stroke-width="2.5" />
              {{ totalQuestions }} ข้อ
            </span>
          </div>
        </div>
      </div>

      <main class="[overflow-wrap:anywhere] max-w-[800px] mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
        <!-- แบนเนอร์แจ้งเตือนเมื่อเลยกำหนดส่ง (ล็อกตั้งแต่ต้น ไม่ให้นักเรียนเสียเวลาทำฟรี) -->
        <div v-if="isOverdueLocked" role="alert"
          class="bg-red-50 border-3 border-danger rounded-2xl shadow-offset-sm p-5 flex items-start gap-3.5">
          <div class="w-10 h-10 shrink-0 rounded-xl border-2 border-dark bg-danger text-white flex items-center justify-center">
            <Lock :size="18" :stroke-width="2.5" />
          </div>
          <div class="min-w-0 flex-1">
            <h2 class="font-mali font-bold text-[16px] text-danger-text">เลยกำหนดส่งแบบทดสอบนี้แล้ว</h2>
            <p class="text-[13px] text-dark mt-1 leading-relaxed">
              ระบบปิดรับคำตอบแล้ว<span v-if="quizDetail.due_date"> (กำหนดส่ง {{ formatDate(quizDetail.due_date) }})</span> หากมีเหตุจำเป็นกรุณาติดต่อครูประจำวิชา
            </p>
            <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } }"
              class="inline-flex items-center gap-1.5 mt-3 px-4 py-2 rounded-xl border-2 border-dark bg-white text-dark font-bold text-[12.5px] shadow-offset-xs hover:-translate-y-0.5 transition">
              <ArrowLeft :size="13" :stroke-width="3" />
              กลับไปหน้ารายการงาน
            </router-link>
          </div>
        </div>

        <!-- แบนเนอร์แจ้งกู้คืนแบบร่าง -->
        <div v-else-if="draftRestored && !hasSubmitted"
          class="bg-purple-light/60 border-2 border-dark rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 text-[12.5px] text-dark">
          <span>กู้คืนคำตอบที่คุณทำค้างไว้ให้อัตโนมัติแล้ว</span>
          <button type="button" @click="draftRestored = false" aria-label="ปิดข้อความแจ้งเตือน"
            class="w-7 h-7 rounded-full border border-dark bg-white flex items-center justify-center hover:bg-gray-light shrink-0">
            <X :size="12" :stroke-width="3" />
          </button>
        </div>

        <!-- ============================================================ -->
        <!-- ส่งแล้ว: การ์ดสรุปผล -->
        <!-- ============================================================ -->
        <div v-if="hasSubmitted"
          class="bg-white border-3 border-dark rounded-2xl shadow-offset p-6 flex flex-col gap-4">
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <h2 class="font-mali font-bold text-[16px] text-dark">ผลการทำข้อสอบ</h2>
            <div class="flex items-center gap-2">
              <span v-if="isLate(quizDetail.due_date, myQuizSubmission.submitted_at)"
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-red-50 text-danger-text">
                ส่งล่าช้า
              </span>
              <span v-if="myQuizSubmission.is_graded"
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-green-100 text-green-dark">
                ✓ ตรวจแล้ว
              </span>
              <span v-else
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-purple-light text-dark">
                ส่งแล้ว (รอครูตรวจ)
              </span>
            </div>
          </div>

          <div v-if="myQuizSubmission.is_graded"
            class="rounded-xl border-3 border-dark bg-[#c8e6c9] p-4 flex items-end gap-2 tabular-nums">
            <Star :size="22" :stroke-width="2.5" class="text-dark mb-1.5" />
            <span class="text-[44px] leading-none font-bold text-dark">{{ myQuizSubmission.score }}</span>
            <span class="text-[20px] leading-none font-bold text-dark/55 mb-1">/ {{ quizDetail.max_score }}</span>
          </div>

          <div v-else class="rounded-xl border-3 border-dark bg-[#fff0d6] p-4 flex items-start gap-2">
            <Clock :size="16" :stroke-width="2.5" class="shrink-0 mt-0.5 text-dark" />
            <p class="text-[13px] text-dark leading-relaxed">
              ข้อสอบนี้มีข้ออัตนัย คะแนนจะแสดงหลังครูตรวจครบทุกข้อ
            </p>
          </div>

          <p v-if="myQuizSubmission.submitted_at" class="text-[12px] text-gray font-mono">
            ส่งเมื่อ {{ formatDate(myQuizSubmission.submitted_at) }}
          </p>
        </div>

        <!-- ============================================================ -->
        <!-- ยังไม่ส่ง (และยังไม่เลยกำหนด): แถบความคืบหน้าติดใต้ navbar + ตัวนำทางข้อ -->
        <!-- ============================================================ -->
        <template v-if="!hasSubmitted && !isOverdueLocked && !quizQuestionsLoading && totalQuestions > 0">
          <div v-if="remainingSeconds === 0" role="status"
            class="bg-white border-3 border-dark rounded-xl px-4 py-3 text-[13px]">
            <p>{{ submitting ? 'หมดเวลาทำข้อสอบ กำลังส่งคำตอบ...' : 'หมดเวลาทำข้อสอบแล้ว' }}</p>
            <template v-if="submitError && !submitting">
              <p class="mt-1 text-danger-text">{{ submitError }}</p>
              <button type="button" @click="submit()"
                class="mt-2 rounded-lg border-2 border-dark bg-orange px-3 py-1.5 font-bold">
                ลองส่งคำตอบเดิมอีกครั้ง
              </button>
            </template>
          </div>
          <div
            class="sticky top-[calc(var(--navbar-height)+12px)] z-10 bg-white border-3 border-dark rounded-2xl shadow-offset-sm px-3 py-2 sm:px-4 sm:py-3">
            <div class="flex items-center justify-between gap-2 flex-wrap text-[13px] mb-2">
              <span class="font-semibold text-dark">ตอบแล้ว</span>
              <div class="flex flex-wrap items-center justify-end gap-2 ml-auto">
                <span v-if="remainingSeconds !== null"
                  class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border-2 border-dark font-mono text-[12px] font-bold tabular-nums transition"
                  :class="remainingSeconds <= 60
                    ? 'bg-danger text-white motion-safe:animate-pulse'
                    : remainingSeconds <= 300
                      ? 'bg-[#ffd699] text-dark'
                      : 'bg-purple-light text-dark'">
                  <Timer :size="13" :stroke-width="2.5" />
                  เหลือ {{ formatCountdown(remainingSeconds) }}
                </span>
                <span class="font-mono font-bold text-dark tabular-nums">{{ answeredCount }}/{{ totalQuestions }} ข้อ<span class="hidden sm:inline"> ({{ progressPercent }}%)</span></span>
              </div>
            </div>
            <div class="h-3 border-2 border-dark rounded-full bg-white overflow-hidden"
              role="progressbar" :aria-valuenow="answeredCount" aria-valuemin="0" :aria-valuemax="totalQuestions" aria-label="ความคืบหน้าการทำข้อสอบ">
              <div class="h-full bg-green-dark transition-all duration-300" :style="{ width: progressPercent + '%' }" />
            </div>
          </div>

          <div v-if="totalQuestions > 1"
            class="bg-white border-3 border-dark rounded-2xl shadow-offset-sm px-4 py-3">
            <p class="text-[12px] font-bold text-gray font-mono uppercase mb-2">ไปยังข้อ</p>
            <div class="flex flex-wrap gap-2">
              <button v-for="(q, i) in displayQuestions" :key="q.id" type="button" @click="goToQuestion(i)"
                :title="isAnswered(q) ? `ข้อ ${i + 1} ตอบแล้ว` : `ข้อ ${i + 1} ยังไม่ตอบ`"
                class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark text-[13px] font-bold tabular-nums transition hover:-translate-y-0.5"
                :class="[
                  isAnswered(q) ? 'bg-[#c8e6c9]' : 'bg-[#ffd699]',
                  isOnCurrentPage(i) ? 'ring-2 ring-purple-dark ring-offset-1' : '',
                ]">
                {{ i + 1 }}
              </button>
            </div>
            <p class="text-[11.5px] text-gray mt-2">
              <span class="inline-block w-2.5 h-2.5 rounded-sm border border-dark bg-[#c8e6c9] align-middle mr-1" />ตอบแล้ว
              <span class="inline-block w-2.5 h-2.5 rounded-sm border border-dark bg-[#ffd699] align-middle ml-3 mr-1" />ยังไม่ตอบ
            </p>
          </div>
        </template>

        <!-- ============================================================ -->
        <!-- รายการคำถาม (หน้าละ 5 ข้อ) -->
        <!-- ============================================================ -->
        <div ref="questionsTop" class="scroll-mt-24 flex flex-col gap-6">
          <div v-if="quizQuestionsLoading" class="flex flex-col gap-4 animate-pulse">
            <div v-for="n in 2" :key="n" class="h-[180px] bg-white border-3 border-dark rounded-2xl p-6 space-y-3">
              <div class="h-5 w-3/4 bg-gray-200 rounded" />
              <div class="h-10 w-full bg-gray-100 rounded-xl" />
              <div class="h-10 w-full bg-gray-100 rounded-xl" />
            </div>
          </div>

          <div v-else-if="totalQuestions === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
            Quiz นี้ยังไม่มีคำถาม
          </div>

          <template v-else>
            <!-- ---------- โหมดทำข้อสอบ (ปิดการโต้ตอบถ้าเลยกำหนดส่ง) ---------- -->
            <template v-if="!hasSubmitted">
              <fieldset :disabled="answersLocked" class="min-w-0 flex flex-col gap-6" :class="answersLocked ? 'opacity-60' : ''">
                <div v-for="(q, i) in pagedQuestions" :key="q.id" :id="`q-${q.id}`"
                  class="scroll-mt-24 bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-6 flex flex-col gap-4">
                  <div class="flex items-start gap-3">
                    <span
                      class="w-10 h-10 shrink-0 rounded-full border-3 border-dark flex items-center justify-center font-mali font-bold text-[16px] tabular-nums transition"
                      :class="isAnswered(q) ? 'bg-[#c8e6c9]' : 'bg-[#ffd699]'">
                      {{ startIndex + i + 1 }}
                    </span>

                    <div class="flex-1 min-w-0">
                      <div class="flex flex-wrap items-center gap-2 mb-1.5">
                        <span
                          class="border-2 border-dark rounded-2xl px-2.5 py-0.5 font-mono text-[11px] font-bold text-dark"
                          :class="q.type === 'essay' ? 'bg-orange' : 'bg-purple-light'">
                          {{ q.type === 'essay' ? 'อัตนัย' : 'ปรนัย' }}
                        </span>
                        <span class="font-mono text-[11px] text-gray whitespace-nowrap tabular-nums">{{ q.points }} คะแนน</span>
                      </div>
                      <p v-if="questionContent(q).text" class="font-mali font-bold text-[16px] text-dark whitespace-pre-wrap break-words">
                        {{ questionContent(q).text }}
                      </p>
                      <div v-if="questionContent(q).imagePath && imageSrc(questionContent(q).imagePath)" class="mt-3">
                        <button type="button" @click="lightboxSrc = imageSrc(questionContent(q).imagePath)" title="คลิกเพื่อขยายรูป"
                          class="group relative inline-block max-w-full rounded-xl border-2 border-dark bg-gray-light/40 p-2 hover:shadow-offset-xs transition">
                          <img :src="imageSrc(questionContent(q).imagePath)" :alt="`ภาพประกอบข้อที่ ${startIndex + i + 1}`"
                            class="max-h-72 max-w-full object-contain rounded-lg bg-white" />
                          <span class="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2 py-1 rounded-lg border-2 border-dark bg-white/95
                                       text-[11px] font-bold text-dark opacity-90 group-hover:opacity-100 transition">
                            <ZoomIn :size="12" :stroke-width="2.5" />
                            ขยายรูป
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <!-- ปรนัย -->
                  <div v-if="q.type !== 'essay'"
                    :class="questionHasChoiceImages(q) ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'flex flex-col gap-2.5'">
                    <label v-for="(c, ci) in q.displayChoices" :key="c.originalIndex" class="block h-full"
                      :class="answersLocked ? 'cursor-not-allowed' : 'cursor-pointer'">
                      <input type="radio" class="sr-only peer" :name="`q-${q.id}`" :value="c.originalIndex" v-model="answers[q.id]"
                        :disabled="answersLocked" />
                      <!-- การ์ดตัวเลือกเมื่อมีรูปภาพประกอบตัวเลือก -->
                      <div v-if="questionHasChoiceImages(q)"
                        class="flex flex-col gap-2.5 h-full border-3 border-dark rounded-xl p-3.5 text-[14px] text-dark transition
                               peer-focus-visible:ring-2 peer-focus-visible:ring-purple-dark peer-focus-visible:ring-offset-2"
                        :class="answers[q.id] === c.originalIndex
                          ? 'bg-purple-light shadow-offset-sm -translate-y-0.5'
                          : 'bg-white hover:bg-gray-light hover:-translate-y-0.5'">
                        <div class="flex items-center gap-2.5">
                          <span
                            class="w-8 h-8 shrink-0 rounded-full border-2 border-dark flex items-center justify-center font-mali font-bold text-[14px] transition"
                            :class="answers[q.id] === c.originalIndex ? 'bg-dark text-white' : 'bg-white text-dark'">
                            <Check v-if="answers[q.id] === c.originalIndex" :size="14" :stroke-width="3.5" />
                            <span v-else>{{ choiceLetter(ci) }}</span>
                          </span>
                          <span v-if="choiceContent(c.raw).text" class="flex-1 min-w-0 break-words font-medium">
                            {{ choiceContent(c.raw).text }}
                          </span>
                          <button v-if="choiceContent(c.raw).imagePath && imageSrc(choiceContent(c.raw).imagePath)"
                            type="button" @click.prevent.stop="lightboxSrc = imageSrc(choiceContent(c.raw).imagePath)"
                            title="ขยายรูปตัวเลือก" aria-label="ขยายรูปตัวเลือก"
                            class="ml-auto shrink-0 w-11 h-11 sm:w-7 sm:h-7 rounded-lg border-2 border-dark bg-white text-dark flex items-center justify-center hover:bg-orange/30 transition">
                            <ZoomIn :size="13" :stroke-width="2.5" />
                          </button>
                        </div>
                        <div v-if="choiceContent(c.raw).imagePath && imageSrc(choiceContent(c.raw).imagePath)"
                          class="flex-1 flex items-center justify-center rounded-lg border border-dark/15 bg-white p-1.5">
                          <img :src="imageSrc(choiceContent(c.raw).imagePath)" :alt="`รูปตัวเลือก ${choiceLetter(ci)}`"
                            class="max-h-44 max-w-full object-contain rounded" />
                        </div>
                      </div>

                      <!-- การ์ดตัวเลือกข้อความล้วน -->
                      <div v-else class="flex items-center gap-3 border-3 border-dark rounded-xl px-4 py-2.5 text-[14px] text-dark transition
                                  peer-focus-visible:ring-2 peer-focus-visible:ring-purple-dark peer-focus-visible:ring-offset-2"
                        :class="answers[q.id] === c.originalIndex
                          ? 'bg-purple-light shadow-offset-sm -translate-y-0.5'
                          : 'bg-white hover:bg-gray-light hover:-translate-y-0.5'">
                        <span
                          class="w-8 h-8 shrink-0 rounded-full border-2 border-dark flex items-center justify-center font-mali font-bold text-[14px] transition"
                          :class="answers[q.id] === c.originalIndex ? 'bg-dark text-white' : 'bg-white text-dark'">
                          <Check v-if="answers[q.id] === c.originalIndex" :size="14" :stroke-width="3.5" />
                          <span v-else>{{ choiceLetter(ci) }}</span>
                        </span>
                        <span class="min-w-0 break-words">{{ choiceContent(c.raw).text }}</span>
                      </div>
                    </label>
                  </div>

                  <!-- อัตนัย -->
                  <div v-else class="flex flex-col gap-1.5">
                    <textarea v-model="answers[q.id]" rows="6" :disabled="answersLocked"
                      placeholder="พิมพ์คำตอบของคุณที่นี่..."
                      class="w-full px-4 py-3 rounded-xl border-3 border-dark text-[14px] leading-relaxed resize-y outline-none focus:bg-gray-light transition disabled:bg-gray-light" />
                    <p class="text-right text-[11.5px] text-gray font-mono tabular-nums">
                      {{ (answers[q.id] || '').length }} ตัวอักษร
                    </p>
                  </div>
                </div>
              </fieldset>
            </template>

            <!-- ---------- โหมดดูผลรายข้อ ---------- -->
            <template v-else>
              <div v-for="(q, i) in pagedQuestions" :key="q.id"
                class="bg-white border-3 border-dark rounded-2xl shadow-offset-sm p-4 sm:p-5">
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-[14px] text-dark whitespace-pre-wrap break-words">
                      {{ startIndex + i + 1 }}. {{ questionContent(q).text || 'ข้อคำถาม (ภาพประกอบ)' }}
                    </p>
                    <button v-if="questionContent(q).imagePath && imageSrc(questionContent(q).imagePath)"
                      type="button" @click="lightboxSrc = imageSrc(questionContent(q).imagePath)"
                      class="mt-2 inline-block max-w-full rounded-lg border-2 border-dark/40 bg-gray-light/40 p-1 hover:border-dark transition">
                      <img :src="imageSrc(questionContent(q).imagePath)" :alt="`ภาพประกอบข้อที่ ${startIndex + i + 1}`"
                        class="max-h-40 max-w-full object-contain rounded bg-white" />
                    </button>
                  </div>
                  <span
                    class="shrink-0 font-mono text-[11.5px] font-bold border-2 border-dark rounded-lg px-2 py-0.5 bg-white tabular-nums">
                    {{ answerFor(q.id)?.points_awarded ?? 0 }}/{{ q.points }} คะแนน
                  </span>
                </div>

                <!-- ปรนัย -->
                <template v-if="q.type === 'mc'">
                  <div class="mt-2.5 flex flex-col gap-1.5">
                    <p class="text-[13px] flex items-center gap-1.5 font-semibold flex-wrap"
                      :class="answerFor(q.id)?.is_correct ? 'text-green-dark' : 'text-danger-text'">
                      <Check v-if="answerFor(q.id)?.is_correct" :size="14" :stroke-width="3" />
                      <X v-else :size="14" :stroke-width="3" />
                      <span>
                        คำตอบของคุณ:
                        <template v-if="submittedMcAnswer(q).empty">(ไม่ได้ตอบ)</template>
                        <template v-else>
                          <span v-if="submittedMcAnswer(q).choiceIndex !== null">{{ choiceLetter(submittedMcAnswer(q).choiceIndex) }}. </span>
                          {{ submittedMcAnswer(q).text || '(รูปภาพ)' }}
                        </template>
                      </span>
                    </p>
                    <button v-if="submittedMcAnswer(q).imagePath && imageSrc(submittedMcAnswer(q).imagePath)"
                      type="button" @click="lightboxSrc = imageSrc(submittedMcAnswer(q).imagePath)"
                      class="self-start max-w-full rounded-lg border-2 border-dark/40 bg-white p-1 hover:border-dark transition">
                      <img :src="imageSrc(submittedMcAnswer(q).imagePath)" alt="รูปคำตอบของคุณ"
                        class="max-h-28 max-w-[min(100%,220px)] object-contain rounded" />
                    </button>
                  </div>
                </template>

                <!-- อัตนัย -->
                <template v-else>
                  <p
                    class="text-[13px] text-dark mt-2.5 whitespace-pre-wrap bg-gray-light rounded-lg border-2 border-dark/15 p-2.5">
                    {{ answerFor(q.id)?.answer || '(ไม่ได้ตอบ)' }}
                  </p>
                  <p v-if="answerFor(q.id)?.points_awarded === null || answerFor(q.id)?.points_awarded === undefined"
                    class="text-[12px] text-purple-dark mt-1.5 font-bold">
                    รอครูตรวจข้อนี้
                  </p>
                </template>
              </div>
            </template>

            <!-- เปลี่ยนหน้า -->
            <div v-if="totalPages > 1" class="flex flex-col items-center gap-2">
              <div class="flex flex-wrap max-w-full items-center justify-center gap-2">
                <button type="button" aria-label="หน้าก่อนหน้า" :disabled="currentPage === 1"
                  @click="setPage(currentPage - 1)"
                  class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark bg-white flex items-center justify-center
                         hover:bg-gray-light hover:-translate-y-0.5 disabled:opacity-40 disabled:pointer-events-none transition">
                  <ChevronLeft :size="16" :stroke-width="3" />
                </button>

                <button v-for="p in totalPages" :key="p" type="button" @click="setPage(p)"
                  :aria-current="p === currentPage ? 'page' : undefined"
                  class="min-w-11 h-11 sm:min-w-10 sm:h-10 px-2 rounded-lg border-2 border-dark text-[13px] font-bold tabular-nums transition"
                  :class="p === currentPage
                    ? 'bg-orange text-dark shadow-offset-xs'
                    : 'bg-white text-dark hover:bg-gray-light hover:-translate-y-0.5'">
                  {{ p }}
                </button>

                <button type="button" aria-label="หน้าถัดไป" :disabled="isLastPage" @click="setPage(currentPage + 1)"
                  class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark bg-white flex items-center justify-center
                         hover:bg-gray-light hover:-translate-y-0.5 disabled:opacity-40 disabled:pointer-events-none transition">
                  <ChevronRight :size="16" :stroke-width="3" />
                </button>
              </div>
              <p class="text-[12px] text-gray font-mono tabular-nums">
                หน้า {{ currentPage }}/{{ totalPages }} · ข้อ {{ startIndex + 1 }}-{{ Math.min(startIndex + pageSize, totalQuestions) }}
              </p>
            </div>

            <!-- ปุ่มไปหน้าถัดไป -->
            <button v-if="!hasSubmitted && !isOverdueLocked && !isLastPage" type="button" @click="setPage(currentPage + 1)"
              class="w-full flex items-center justify-center gap-2 border-3 border-dark bg-orange p-3 text-[14px] text-dark rounded-xl font-bold
                     shadow-offset-sm hover:-translate-y-0.5 transition">
              หน้าถัดไป
              <ChevronRight :size="16" :stroke-width="3" />
            </button>

            <!-- ส่งข้อสอบ (หน้าสุดท้ายเท่านั้น และยังไม่เลยกำหนด) -->
            <div v-if="!hasSubmitted && !isOverdueLocked && remainingSeconds !== 0 && isLastPage"
              class="bg-white border-3 border-dark rounded-2xl shadow-offset p-5 flex flex-col gap-3">
              <div class="flex items-center justify-between text-[13px]">
                <span class="text-gray">ตอบแล้ว</span>
                <span class="font-mono font-bold text-dark tabular-nums">{{ answeredCount }}/{{ totalQuestions }} ข้อ</span>
              </div>

              <p v-if="unansweredCount > 0"
                class="text-[12.5px] text-dark bg-[#fff0d6] border-2 border-dark rounded-lg px-3 py-2">
                ยังไม่ได้ตอบ {{ unansweredCount }} ข้อ ใช้ปุ่ม "ไปยังข้อ" ด้านบนเพื่อกลับไปตอบได้
              </p>

              <p v-if="submitError" role="alert"
                class="text-[12.5px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
                {{ submitError }}
              </p>

              <button type="button" @click="handleSubmit" :disabled="answersLocked"
                class="w-full flex items-center justify-center gap-2 text-center border-dark border-3 bg-orange p-3 text-[14px] text-dark rounded-xl font-bold
                       shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-50 disabled:pointer-events-none">
                <Send :size="15" :stroke-width="2.5" />
                {{ submitting ? 'กำลังส่ง...' : 'ส่งข้อสอบ' }}
              </button>
            </div>

            <!-- หลังส่งแล้ว: ปุ่มกลับ -->
            <router-link v-if="hasSubmitted"
              :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } }"
              class="w-full text-center border-3 border-dark rounded-xl px-4 py-3 font-bold text-[14px] bg-white text-dark
                     shadow-offset-sm hover:-translate-y-0.5 transition">
              กลับหน้าห้องเรียน
            </router-link>
          </template>
        </div>
      </main>
    </template>

    <!-- Modal ยืนยันการส่ง -->
    <BaseModal v-model="showConfirm" title="ส่งข้อสอบ?" :busy="submitting" header-bg="bg-orange/25" max-width="max-w-md">
      <div class="flex flex-col gap-3">
        <div v-if="unansweredCount > 0"
          class="rounded-xl border-2 border-dark bg-orange/30 px-3.5 py-2.5 text-[13px] text-dark font-bold flex items-center gap-2">
          <AlertTriangle :size="16" :stroke-width="2.5" class="shrink-0" />
          ยังตอบไม่ครบ {{ unansweredCount }} ข้อ
        </div>
        <p class="text-[13.5px] text-dark leading-relaxed">
          เมื่อกดยืนยันส่งข้อสอบแล้ว จะไม่สามารถกลับมาแก้ไขคำตอบได้อีก
        </p>
      </div>
      <template #footer>
        <div class="flex items-center justify-end gap-2">
          <button type="button" @click="showConfirm = false" :disabled="submitting"
            class="px-4 py-2.5 border-2 border-dark rounded-xl bg-white font-semibold text-[13px] hover:bg-gray-light transition disabled:opacity-50">
            กลับไปตรวจ
          </button>
          <button type="button" @click="submit()" :disabled="submitting"
            class="inline-flex items-center gap-2 px-5 py-2.5 border-2 border-dark bg-orange text-dark rounded-xl font-bold text-[13px] shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-50">
            <Send :size="14" :stroke-width="2.5" />
            {{ submitting ? 'กำลังส่ง...' : 'ยืนยันส่งข้อสอบ' }}
          </button>
        </div>
      </template>
    </BaseModal>

    <!-- Modal เตือนออกจากหน้าขณะทำข้อสอบค้างไว้ -->
    <BaseModal v-model="showLeaveModal" title="ออกจากหน้าข้อสอบ?" header-bg="bg-orange/25" max-width="max-w-sm"
      @close="cancelLeavePage">
      <p class="text-[13.5px] text-dark leading-relaxed">
        คุณทำข้อสอบค้างไว้ {{ answeredCount }}/{{ totalQuestions }} ข้อ และยังไม่ได้ส่ง ระบบจะเก็บแบบร่างไว้ชั่วคราวในเบราว์เซอร์นี้ ต้องการออกจากหน้านี้ไหม?
      </p>
      <template #footer>
        <div class="flex items-center justify-end gap-2">
          <button type="button" @click="cancelLeavePage"
            class="px-4 py-2 border-2 border-dark rounded-xl bg-white font-semibold text-[13px] hover:bg-gray-light transition">
            ทำข้อสอบต่อ
          </button>
          <button type="button" @click="confirmLeavePage"
            class="px-4 py-2 border-2 border-dark bg-orange text-dark rounded-xl font-bold text-[13px] shadow-offset-xs hover:-translate-y-0.5 transition">
            ออกจากหน้านี้
          </button>
        </div>
      </template>
    </BaseModal>
    <ImageLightbox :src="lightboxSrc" @close="lightboxSrc = ''" />
  </div>
</template>
