<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '../../lib/supabase.js'
import { getClassroomColorById } from '../../lib/classroomColors'
import { formatFullName, getNameInitials } from '../../lib/formatName'
import { computeStudentAnalytics, RISK_META, TREND_META } from '../../lib/studentAnalytics'
import { isWorkVisibleToStudents } from '../../lib/workPublish'
import { readClassroomWork, readClassroomSubmissions } from '../../../supabase/functions/_shared/reportData.js'
import AppNavbar from '../../components/AppNavbar.vue'
import AiConfidenceBadge from '../../components/AiConfidenceBadge.vue'
import {
  ArrowLeft, ClipboardList, FileQuestion, Sparkles, RefreshCw, AlertTriangle,
  TrendingUp, TrendingDown, Minus, ShieldAlert, Clock,
} from 'lucide-vue-next'

const route = useRoute()
const classroomId = computed(() => String(route.params.id || ''))
const studentId = computed(() => String(route.params.studentId || ''))
const roomColor = computed(() => getClassroomColorById(classroomId.value))

const loading = ref(true)
const notFound = ref(false)
const reportError = ref(false)
let loadVersion = 0
const classroom = ref(null)
const student = ref(null)
const rows = ref([])

function formatDate(d) {
  if (!d) return ''
  return new Date(d).toLocaleString('th-TH', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

const studentName = computed(() =>
  student.value ? formatFullName(student.value.name, student.value.lastname) : '...'
)

function buildRow(kind, item, sub) {
  const max = Number(item.max_score) || 100
  const due = item.due_date ? new Date(item.due_date) : null
  const submitted = !!sub?.submitted_at
  const graded = submitted && sub.score != null && (kind === 'assignment' || sub.is_graded)
  const late = submitted && due ? new Date(sub.submitted_at) > due : false
  const overdue = !submitted && due ? due < new Date() : false

  let status = 'upcoming'
  if (submitted) status = graded ? 'graded' : 'waiting'
  else if (overdue) status = 'missing'

  const dateStr = sub?.submitted_at ?? item.due_date ?? item.created_at
  const dateMs = dateStr ? new Date(dateStr).getTime() : 0
  const percent = graded ? Math.round((Number(sub.score) / max) * 100) : null

  return {
    key: `${kind}-${item.id}`,
    kind,
    id: item.id,
    title: item.title,
    due: item.due_date,
    submittedAt: sub?.submitted_at ?? null,
    submitted,
    dateMs: Number.isFinite(dateMs) ? dateMs : 0,
    status,
    late,
    score: graded ? Number(sub.score) : null,
    max,
    percent,
    pct: percent,
  }
}

const STATUS_META = {
  graded: { label: 'ตรวจแล้ว', cls: 'bg-green-100 text-green-dark' },
  waiting: { label: 'รอตรวจ', cls: 'bg-orange text-dark' },
  missing: { label: 'ไม่ได้ส่ง', cls: 'bg-[#ffcdd2] text-danger-text' },
  upcoming: { label: 'ยังไม่ถึงกำหนด', cls: 'bg-gray-light text-gray' },
}

const counted = computed(() => rows.value.filter((r) => r.status !== 'upcoming'))
const submittedCount = computed(() => counted.value.filter((r) => r.status !== 'missing').length)
const lateCount = computed(() => rows.value.filter((r) => r.late).length)
const missingCount = computed(() => rows.value.filter((r) => r.status === 'missing').length)
const gradedCount = computed(() => rows.value.filter((r) => r.status === 'graded').length)

function avgOf(kind) {
  const g = rows.value.filter((r) => r.kind === kind && r.percent !== null)
  return g.length ? Math.round(g.reduce((s, r) => s + r.percent, 0) / g.length) : null
}
const avgAssignment = computed(() => avgOf('assignment'))
const avgQuiz = computed(() => avgOf('quiz'))
const analytics = computed(() => computeStudentAnalytics(rows.value))
const riskInfo = computed(() => RISK_META[analytics.value.riskLevel] ?? RISK_META.unknown)
const trendInfo = computed(() => TREND_META[analytics.value.trend] ?? TREND_META.insufficient)

const sortedRows = computed(() =>
  [...rows.value].sort((a, b) => {
    if (!a.due && !b.due) return 0
    if (!a.due) return 1
    if (!b.due) return -1
    return new Date(b.due) - new Date(a.due)
  })
)

// ---------- AI วิเคราะห์ (Opt-in ไม่ยิงอัตโนมัติตอนเปิดหน้า) ----------
const analysis = ref(undefined) // undefined = กำลังโหลด cache, null = ยังไม่มีผล
const analyzing = ref(false)
const analysisError = ref('')

const isStale = computed(() => {
  const b = analysis.value?.result?.based_on
  if (!b) return false
  return b.total !== counted.value.length || b.graded !== gradedCount.value
})

async function loadAnalysis(version) {
  analysis.value = undefined
  const { data, error } = await supabase
    .from('ai_analysis_cache')
    .select('result, confidence, created_at')
    .eq('student_id', studentId.value)
    .eq('classroom_id', classroomId.value)
    .eq('analysis_type', 'weakness')
    .maybeSingle()
  if (version !== loadVersion) return
  if (error) console.error('loadAnalysis error:', error)
  analysis.value = data ?? null
}

async function runAnalysis() {
  if (analyzing.value || loading.value || reportError.value) return
  const version = loadVersion
  analyzing.value = true
  analysisError.value = ''
  try {
    const { data, error } = await supabase.functions.invoke('analyze-weakness', {
      body: { student_id: studentId.value, classroom_id: classroomId.value },
    })
    if (version !== loadVersion) return
    if (error) throw error
    if (data?.ok) {
      analysis.value = {
        result: data.result,
        confidence: data.confidence,
        created_at: new Date().toISOString(),
      }
    } else if (data?.ok === false) {
      analysisError.value = 'ยังไม่มีงานที่ถึงกำหนดหรือส่งแล้วให้วิเคราะห์'
    }
  } catch (e) {
    console.error('analyze-weakness error:', e)
    const serverBody = await e?.context?.json?.().catch(() => null)
    if (version !== loadVersion) return
    analysisError.value = serverBody?.error || 'วิเคราะห์ไม่สำเร็จ ลองใหม่อีกครั้ง'
  } finally {
    if (version === loadVersion) analyzing.value = false
  }
}

async function loadStudentReport(roomId, learnerId) {
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error) throw error
  const [{ data: cls }, { data: enr }, { data: prof }] = await Promise.all([
    supabase.from('classrooms').select('id, name, teacher_id').eq('id', roomId).maybeSingle().throwOnError(),
    supabase.from('classroom_enrollments').select('id')
      .eq('classroom_id', roomId).eq('student_id', learnerId)
      .eq('status', 'accepted').maybeSingle().throwOnError(),
    supabase.from('profiles').select('name, lastname, img').eq('id', learnerId).maybeSingle().throwOnError(),
  ])
  if (!cls || !user || cls.teacher_id !== user.id || !enr || !prof) return null

  const [assignments, quizzes, aSubs, qSubs] = await Promise.all([
    readClassroomWork(supabase, 'assignments', roomId),
    readClassroomWork(supabase, 'quizzes', roomId),
    readClassroomSubmissions(supabase, 'assignment_submissions', roomId,
      'assignment_id, score, submitted_at', learnerId),
    readClassroomSubmissions(supabase, 'quiz_submissions', roomId,
      'quiz_id, score, is_graded, submitted_at', learnerId),
  ])
  const assignmentResults = new Map(aSubs.map((sub) => [sub.assignment_id, sub]))
  const quizResults = new Map(qSubs.map((sub) => [sub.quiz_id, sub]))
  return {
    classroom: cls,
    student: prof,
    rows: [
      ...assignments.filter((a) => isWorkVisibleToStudents(a))
        .map((a) => buildRow('assignment', a, assignmentResults.get(a.id))),
      ...quizzes.filter((q) => isWorkVisibleToStudents(q))
        .map((q) => buildRow('quiz', q, quizResults.get(q.id))),
    ],
  }
}

async function initPage() {
  const version = ++loadVersion
  loading.value = true
  notFound.value = false
  reportError.value = false
  analyzing.value = false
  analysis.value = undefined
  analysisError.value = ''
  student.value = null
  classroom.value = null
  rows.value = []
  try {
    const report = await loadStudentReport(classroomId.value, studentId.value)
    if (version !== loadVersion) return
    if (!report) {
      notFound.value = true
      return
    }
    classroom.value = report.classroom
    student.value = report.student
    rows.value = report.rows
  } catch (error) {
    if (version !== loadVersion) return
    console.error('StudentOverview load error:', error)
    reportError.value = true
    return
  } finally {
    if (version === loadVersion) loading.value = false
  }
  await loadAnalysis(version)
}

onMounted(initPage)
watch([classroomId, studentId], initPage)
</script>

<template>
  <div class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[
      { label: 'หน้ารวมห้องเรียน', to: '/teacher' },
      { label: classroom?.name ?? '...', to: { name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'members' } } },
      { label: studentName },
    ]" />

    <!-- ===== หัวโปรไฟล์ ===== -->
    <div class="relative overflow-hidden border-b-3 border-dark px-4 sm:px-6 py-6 sm:py-8"
      :style="{ background: `linear-gradient(135deg, ${roomColor.from} 0%, ${roomColor.to} 100%)` }">
      <div class="absolute inset-0 pointer-events-none opacity-[0.12]"
        style="background-image: radial-gradient(#1a1a1a 1.5px, transparent 1.5px); background-size: 18px 18px;" />
      <div class="max-w-[1000px] mx-auto relative">
        <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'members' } }"
          class="inline-flex items-center gap-1.5 mb-4 h-9 px-3.5 rounded-full border-2 border-dark bg-white text-[12.5px] font-bold text-dark
                 shadow-offset-sm hover:-translate-y-0.5 transition">
          <ArrowLeft :size="14" :stroke-width="3" />
          กลับห้องเรียน
        </router-link>

        <div v-if="loading" class="h-[64px] rounded-2xl bg-white/40 animate-pulse" />
        <div v-else-if="student" class="flex items-center gap-4">
          <div class="w-16 h-16 shrink-0 rounded-full border-3 border-dark overflow-hidden bg-purple-light
                      flex items-center justify-center font-mali font-bold text-[20px] shadow-offset-sm">
            <img v-if="student.img" :src="student.img" class="w-full h-full object-cover" alt="นักเรียน" />
            <span v-else>{{ getNameInitials(student.name, student.lastname) }}</span>
          </div>
          <div class="min-w-0 [overflow-wrap:anywhere]">
            <h1 class="font-mali font-bold text-[24px] sm:text-3xl text-dark break-words">{{ studentName }}</h1>
            <p class="text-[12.5px] font-semibold text-dark/75 mt-0.5">ภาพรวมผลการเรียนในห้อง {{ classroom?.name }}</p>
          </div>
        </div>
      </div>
    </div>

    <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <!-- Skeleton body while loading -->
      <div v-if="loading" class="space-y-6 animate-pulse">
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div v-for="n in 5" :key="n" class="h-[74px] bg-white border-3 border-dark rounded-2xl" />
        </div>
        <div class="h-[140px] bg-white border-3 border-dark rounded-2xl" />
        <div class="space-y-3">
          <div v-for="n in 4" :key="n" class="h-[68px] bg-white border-3 border-dark rounded-xl" />
        </div>
      </div>

      <div v-else-if="reportError" role="alert" class="flex flex-col items-center gap-4 py-12">
        <p class="font-semibold text-danger-text">โหลดข้อมูลผลการเรียนไม่ครบ กรุณาลองอีกครั้ง</p>
        <button type="button" class="px-4 py-2 border-2 border-dark rounded-xl bg-white font-bold" @click="initPage">
          ลองโหลดใหม่
        </button>
      </div>

      <div v-else-if="notFound" class="flex flex-col items-center gap-4 text-center py-16">
        <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 max-w-md w-full flex flex-col items-center gap-4">
          <p class="font-mali font-bold text-lg text-dark">ไม่พบนักเรียนคนนี้ในห้องเรียนของคุณ</p>
          <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'members' } }"
            class="px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 transition">
            กลับไปรายชื่อสมาชิก
          </router-link>
        </div>
      </div>

      <template v-else>
        <!-- ===== สถิติ ===== -->
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-8">
          <div class="bg-white border-3 border-dark rounded-2xl px-4 py-3 shadow-offset-sm">
            <p class="text-[22px] leading-none font-bold tabular-nums">{{ submittedCount }}/{{ counted.length }}</p>
            <p class="text-[12px] text-gray mt-1.5">ส่งแล้ว</p>
          </div>
          <div class="border-3 border-dark rounded-2xl px-4 py-3 shadow-offset-sm"
            :class="lateCount > 0 ? 'bg-[#ffd699]' : 'bg-white'">
            <p class="text-[22px] leading-none font-bold tabular-nums">{{ lateCount }}</p>
            <p class="text-[12px] text-dark/75 mt-1.5">ส่งล่าช้า</p>
          </div>
          <div class="border-3 border-dark rounded-2xl px-4 py-3 shadow-offset-sm"
            :class="missingCount > 0 ? 'bg-[#ffcdd2]' : 'bg-white'">
            <p class="text-[22px] leading-none font-bold tabular-nums">{{ missingCount }}</p>
            <p class="text-[12px] text-dark/75 mt-1.5">ไม่ได้ส่ง</p>
          </div>
          <div class="bg-white border-3 border-dark rounded-2xl px-4 py-3 shadow-offset-sm">
            <p class="text-[22px] leading-none font-bold tabular-nums">{{ avgAssignment !== null ? avgAssignment + '%' : '-' }}</p>
            <p class="text-[12px] text-gray mt-1.5">เฉลี่ยการบ้าน</p>
          </div>
          <div class="bg-white border-3 border-dark rounded-2xl px-4 py-3 shadow-offset-sm col-span-2 sm:col-span-1">
            <p class="text-[22px] leading-none font-bold tabular-nums">{{ avgQuiz !== null ? avgQuiz + '%' : '-' }}</p>
            <p class="text-[12px] text-gray mt-1.5">เฉลี่ย Quiz</p>
          </div>
        </div>

        <!-- ===== วิเคราะห์สถิติทันที (Hybrid Rule-Based Engine — 0ms ไม่ต้องรอ AI) ===== -->
        <div v-if="counted.length > 0" class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8">
          <div class="bg-white border-3 border-dark rounded-2xl p-4 shadow-offset-sm flex flex-col gap-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-[12px] font-bold text-gray">
                <ShieldAlert :size="14" :stroke-width="2.5" aria-hidden="true" />
                ระดับความเสี่ยง
              </span>
              <span class="px-2.5 py-0.5 rounded-full border-2 border-dark text-[11.5px] font-bold"
                :class="riskInfo.badgeClass">
                {{ riskInfo.label }}
              </span>
            </div>
            <p class="text-[13px] font-semibold text-dark leading-snug">{{ riskInfo.desc }}</p>
            <p class="text-[11px] text-gray font-mono tabular-nums">ดัชนีความเสี่ยง {{ analytics.riskScore }}/100</p>
          </div>

          <div class="bg-white border-3 border-dark rounded-2xl p-4 shadow-offset-sm flex flex-col gap-1.5">
            <span class="inline-flex items-center gap-1.5 text-[12px] font-bold text-gray">
              <TrendingUp v-if="analytics.trend === 'improving'" :size="14" :stroke-width="2.5" class="text-green-dark" aria-hidden="true" />
              <TrendingDown v-else-if="analytics.trend === 'declining'" :size="14" :stroke-width="2.5" class="text-danger-text" aria-hidden="true" />
              <Minus v-else :size="14" :stroke-width="2.5" aria-hidden="true" />
              แนวโน้มคะแนน
            </span>
            <p class="text-[18px] font-bold leading-tight tabular-nums" :class="trendInfo.badgeClass">
              {{ trendInfo.label }}
              <span v-if="analytics.trendDelta !== null && analytics.trend !== 'insufficient'" class="text-[13px] font-mono">
                ({{ analytics.trendDelta > 0 ? '+' : '' }}{{ analytics.trendDelta }}%)
              </span>
            </p>
            <p class="text-[11px] text-gray">
              {{ analytics.gradedCount >= 3 ? `เทียบจากงานที่ตรวจแล้ว ${analytics.gradedCount} ชิ้น` : 'ต้องมีงานตรวจแล้วอย่างน้อย 3 ชิ้น' }}
            </p>
          </div>

          <div class="bg-white border-3 border-dark rounded-2xl p-4 shadow-offset-sm flex flex-col gap-1.5">
            <span class="inline-flex items-center gap-1.5 text-[12px] font-bold text-gray">
              <Clock :size="14" :stroke-width="2.5" aria-hidden="true" />
              วินัยการส่งตรงเวลา
            </span>
            <p class="text-[18px] font-bold text-dark leading-tight tabular-nums">
              {{ analytics.onTimeRate !== null ? analytics.onTimeRate + '%' : '-' }}
            </p>
            <p class="text-[11px] text-gray tabular-nums">
              ตรงเวลา {{ Math.max(0, analytics.submittedCount - analytics.lateCount) }}/{{ analytics.submittedCount }} ชิ้นที่ส่ง
            </p>
          </div>
        </div>

        <!-- ===== AI วิเคราะห์รายบุคคล (Opt-in) ===== -->
        <div class="mb-8 [overflow-wrap:anywhere]">
          <div class="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <h2 class="font-mali font-bold text-[17px] inline-flex items-center gap-2">
              <Sparkles :size="17" :stroke-width="2.5" />
              AI วิเคราะห์รายบุคคล
            </h2>
            <button v-if="analysis" type="button" @click="runAnalysis" :disabled="analyzing || counted.length === 0"
              class="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 text-[12.5px] font-bold border-2 border-dark rounded-xl px-3 py-1.5 bg-white
                     shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-50 disabled:pointer-events-none">
              <RefreshCw :size="13" :stroke-width="2.5" :class="analyzing ? 'animate-spin' : ''" />
              วิเคราะห์ใหม่
            </button>
          </div>

          <p v-if="analysisError && !analyzing" role="alert"
            class="mb-2 text-[12.5px] text-danger-text font-semibold bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2">
            {{ analysisError }}
          </p>

          <p v-if="isStale && !analyzing"
            class="mb-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-dark bg-[#fff0d6] border-2 border-dark rounded-xl px-3 py-2">
            <AlertTriangle :size="14" :stroke-width="2.5" class="shrink-0" />
            มีงานเพิ่มหรืออัปเดตหลังวิเคราะห์ครั้งล่าสุด กด "วิเคราะห์ใหม่" เพื่อรวมข้อมูลล่าสุด
          </p>

          <div v-if="analyzing || analysis === undefined"
            class="rounded-2xl border-3 border-dark bg-purple-light p-5 flex items-center gap-3" aria-live="polite">
            <RefreshCw :size="16" :stroke-width="2.5" class="shrink-0 animate-spin" />
            <p class="text-[13px] text-dark">
              {{ analyzing ? 'AI กำลังวิเคราะห์... อาจใช้เวลาสักครู่' : 'กำลังตรวจสอบผลวิเคราะห์เดิม...' }}
            </p>
          </div>

          <div v-else-if="analysis === null"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-6 text-center text-gray text-[13px] flex flex-col items-center gap-3">
            <template v-if="counted.length === 0">
              <p>ยังไม่มีงานที่ถึงกำหนดหรือส่งแล้ว จึงยังวิเคราะห์ไม่ได้</p>
            </template>
            <template v-else>
              <p>ยังไม่มีผลวิเคราะห์สำหรับนักเรียนคนนี้ กดปุ่มด้านล่างเพื่อให้ AI วิเคราะห์จุดแข็งและจุดที่ควรพัฒนา</p>
              <button type="button" @click="runAnalysis"
                class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[13px] shadow-offset-sm hover:-translate-y-0.5 transition">
                <Sparkles :size="15" :stroke-width="2.5" />
                วิเคราะห์รายบุคคลด้วย AI
              </button>
            </template>
          </div>

          <div v-else class="rounded-2xl border-3 border-dark bg-purple-light shadow-offset p-5 flex flex-col gap-3.5">
            <div v-if="analysis.result.source === 'local_analytics'"
              class="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border-2 border-dark bg-[#fff0d6] text-[11px] font-bold text-dark">
              โหมดวิเคราะห์สถิติสำรอง (AI ภายนอกไม่พร้อมชั่วคราว)
            </div>

            <AiConfidenceBadge
              :confidence="analysis.confidence ?? analysis.result.confidence"
              :reason="analysis.result.confidence_reason || ''"
              :source="analysis.result.source || 'ai'"
            />

            <p class="text-[14px] text-dark leading-relaxed">{{ analysis.result.summary }}</p>

            <div v-if="analysis.result.weaknesses?.length">
              <p class="text-[12px] font-bold text-dark mb-1.5">จุดที่ควรพัฒนา</p>
              <ul class="flex flex-col gap-2">
                <li v-for="(w, i) in analysis.result.weaknesses" :key="i"
                  class="bg-white border-2 border-dark rounded-xl px-3 py-2">
                  <p class="text-[13px] font-bold text-dark">{{ w.topic }}</p>
                  <p class="text-[12px] text-gray mt-0.5">{{ w.evidence }}</p>
                </li>
              </ul>
            </div>

            <div v-if="analysis.result.strengths?.length">
              <p class="text-[12px] font-bold text-dark mb-1.5">จุดแข็ง</p>
              <ul class="list-disc pl-5 text-[13px] text-dark">
                <li v-for="(s, i) in analysis.result.strengths" :key="i">{{ s }}</li>
              </ul>
            </div>

            <div v-if="analysis.result.suggestions?.length">
              <p class="text-[12px] font-bold text-dark mb-1.5">แนวทางช่วยเหลือ</p>
              <ul class="list-disc pl-5 text-[13px] text-dark">
                <li v-for="(s, i) in analysis.result.suggestions" :key="i">{{ s }}</li>
              </ul>
            </div>

            <p class="text-[11px] text-dark/70 border-t-2 border-dashed border-dark/20 pt-2.5">
              วิเคราะห์จากงานทั้งหมดของนักเรียนคนนี้ในห้องนี้ · {{ formatDate(analysis.created_at) }}
              <template v-if="Number(analysis.confidence) < 0.5"> · ข้อมูลน้อย ผลอาจไม่แม่นยำ</template>
              · AI อาจคลาดเคลื่อน ครูควรใช้ดุลยพินิจ
            </p>
          </div>
        </div>

        <!-- ===== รายการงานทั้งหมด ===== -->
        <h2 class="font-mali font-bold text-[17px] mb-3">
          งานทั้งหมด
          <span class="text-[13px] text-gray font-mitr font-normal tabular-nums">({{ rows.length }} ชิ้น)</span>
        </h2>

        <p v-if="rows.length === 0"
          class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
          ยังไม่มีงานในห้องนี้
        </p>

        <ul v-else class="flex flex-col gap-3">
          <li v-for="r in sortedRows" :key="r.key">
            <router-link
              :to="r.kind === 'assignment'
                ? { name: 'teacher-assignment-detail', params: { id: classroomId, assignmentId: r.id } }
                : { name: 'teacher-quiz-detail', params: { id: classroomId, quizId: r.id } }"
              class="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 bg-white border-3 border-dark rounded-xl px-4 py-3 shadow-offset-sm
                     hover:-translate-y-0.5 hover:shadow-offset transition">
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <div class="w-9 h-9 shrink-0 rounded-lg border-2 border-dark flex items-center justify-center"
                  :class="r.kind === 'assignment' ? 'bg-orange' : 'bg-purple-light'">
                  <ClipboardList v-if="r.kind === 'assignment'" :size="16" :stroke-width="2.5" />
                  <FileQuestion v-else :size="16" :stroke-width="2.5" />
                </div>

                <div class="min-w-0 flex-1">
                  <p class="text-[13.5px] font-bold text-dark line-clamp-2 [overflow-wrap:anywhere]">{{ r.title }}</p>
                  <p class="text-[11.5px] text-gray font-mono">
                    <template v-if="r.due">กำหนด {{ formatDate(r.due) }}</template>
                    <template v-if="r.submittedAt"> · ส่ง {{ formatDate(r.submittedAt) }}</template>
                  </p>
                </div>
              </div>

              <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap sm:shrink-0 min-[420px]:pl-12 sm:pl-0">
                <span v-if="r.late" class="text-[11px] font-bold text-danger-text whitespace-nowrap">ส่งล่าช้า</span>
                <span v-if="r.score !== null"
                  class="font-mono text-[11px] font-bold border-2 border-dark rounded-lg px-2 py-0.5 bg-white tabular-nums whitespace-nowrap">
                  {{ r.score }}/{{ r.max }}
                </span>
                <span class="border-2 border-dark rounded-lg px-2 py-0.5 font-mono text-[10.5px] font-bold whitespace-nowrap"
                  :class="STATUS_META[r.status].cls">
                  {{ STATUS_META[r.status].label }}
                </span>
              </div>
            </router-link>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>
