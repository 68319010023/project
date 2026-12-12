<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '../../lib/supabase.js'
import { useClassroomDetail } from '../../composables/useClassroomDetail.js'
import { toast } from '../../composables/useToast.js'
import { getClassroomColorById } from '../../lib/classroomColors'
import { formatFullName, getNameInitials } from '../../lib/formatName'
import { isPreviewableImage, openExternalUrl } from '../../lib/security.js'
import AppNavbar from '../../components/AppNavbar.vue'
import BaseModal from '../../components/BaseModal.vue'
import {
  ArrowLeft, Calendar, Star, Paperclip, Link2, ExternalLink, Check, Pencil,
  ClipboardList, Users, Clock, CheckCircle2, Search, X, ImageIcon, UserX, ChevronRight,
} from 'lucide-vue-next'

const route = useRoute()
const classroomId = computed(() => String(route.params.id || ''))
const assignmentId = computed(() => String(route.params.assignmentId || ''))
const roomColor = computed(() => getClassroomColorById(classroomId.value))

const {
  assignmentDetail, assignmentDetailLoading, loadAssignmentDetail,
  members, membersLoading, loadMembers,
  formatDate, isLate,
  getSubmissionUrl, fetchSubmissionItems,
  getAssignmentAttachmentUrl,
} = useClassroomDetail(classroomId)

function isImageLabel(label) {
  return isPreviewableImage(label)
}

const teacherAttachments = ref([])
const teacherPreviewUrls = ref({})
const openingAttachmentId = ref(null)

async function loadTeacherAttachments() {
  teacherAttachments.value = []
  teacherPreviewUrls.value = {}
  const { data, error } = await supabase
    .from('assignment_attachments')
    .select('id, type, url, label, created_at')
    .eq('assignment_id', assignmentId.value)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })

  let list = error ? [] : (data || [])

  if (list.length === 0 && assignmentDetail.value?.attachment_url) {
    const url = assignmentDetail.value.attachment_url
    list = [{
      id: 'legacy',
      type: /^https?:\/\//.test(url) ? 'link' : 'file',
      url,
      label: assignmentDetail.value.attachment_name,
    }]
  }

  teacherAttachments.value = list

  for (const att of list) {
    if (att.type === 'file' && isImageLabel(att.label)) {
      const signed = await getAssignmentAttachmentUrl(att.url)
      if (signed) teacherPreviewUrls.value = { ...teacherPreviewUrls.value, [att.id]: signed }
    }
  }
}

async function openTeacherAttachment(att) {
  if (att.type === 'link') {
    if (!openExternalUrl(att.url)) {
      toast.error('ลิงก์ไม่ถูกต้องหรือไม่ปลอดภัย ไม่สามารถเปิดได้')
    }
    return
  }
  openingAttachmentId.value = att.id
  const url = await getAssignmentAttachmentUrl(att.url)
  openingAttachmentId.value = null

  if (!url || !openExternalUrl(url)) {
    toast.error('เปิดไฟล์แนบไม่สำเร็จ ลองใหม่อีกครั้ง')
  }
}

const submissions = ref([])
const submissionsLoading = ref(true)
const itemsBySubmission = reactive({})
const itemPreviewUrls = ref({})
const itemsLoading = ref(true)

const hasScore = (s) => s.score !== null && s.score !== undefined

const pendingCount = computed(() => submissions.value.filter((s) => !hasScore(s)).length)
const gradedCount = computed(() => submissions.value.filter(hasScore).length)

const submittedStudentIds = computed(() => new Set(submissions.value.map((s) => s.student_id)))
const missingStudents = computed(() =>
  members.value.filter((m) => !submittedStudentIds.value.has(m.student_id))
)

const search = ref('')
const statusFilter = ref('all') // 'all' | 'pending' | 'graded' | 'missing'

const STATUS_FILTERS = computed(() => [
  { key: 'all', label: `ส่งแล้ว (${submissions.value.length})` },
  { key: 'pending', label: `รอตรวจ (${pendingCount.value})` },
  { key: 'graded', label: `ตรวจแล้ว (${gradedCount.value})` },
  { key: 'missing', label: `ยังไม่ส่ง (${missingStudents.value.length})` },
])

const filteredSubmissions = computed(() => {
  const q = search.value.trim().toLowerCase()
  return submissions.value
    .filter((s) => {
      if (statusFilter.value === 'pending' && hasScore(s)) return false
      if (statusFilter.value === 'graded' && !hasScore(s)) return false
      if (!q) return true
      const fullName = `${s.profiles?.name ?? ''} ${s.profiles?.lastname ?? ''}`.toLowerCase()
      return fullName.includes(q)
    })
    .sort((a, b) => Number(hasScore(a)) - Number(hasScore(b)))
})

const filteredMissingStudents = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return missingStudents.value
  return missingStudents.value.filter((m) => {
    const fullName = `${m.profiles?.name ?? ''} ${m.profiles?.lastname ?? ''}`.toLowerCase()
    return fullName.includes(q)
  })
})

// --- ให้คะแนน + feedback ---
const grading = reactive({})
const modalSub = ref(null)

const showModal = computed({
  get: () => !!modalSub.value,
  set: (v) => {
    if (!v) closeModal()
  },
})

const modalItems = computed(() =>
  modalSub.value ? (itemsBySubmission[modalSub.value.id] || []) : []
)
const modalImageItems = computed(() =>
  modalItems.value.filter((i) => i.type === 'file' && isImageLabel(i.label))
)
const modalOtherItems = computed(() =>
  modalItems.value.filter((i) => !(i.type === 'file' && isImageLabel(i.label)))
)

const nextSubmission = computed(() => {
  if (!modalSub.value) return null
  const list = filteredSubmissions.value
  // ให้ความสำคัญกับคนถัดไปที่ยังไม่ตรวจก่อน ถ้าไม่มีค่อยไปคนถัดไปในรายการ
  const nextPending = list.find((s) => s.id !== modalSub.value.id && !hasScore(s))
  if (nextPending) return nextPending
  const idx = list.findIndex((s) => s.id === modalSub.value.id)
  return idx >= 0 && idx + 1 < list.length ? list[idx + 1] : null
})

async function loadPreviewsForSubmission(subId) {
  const items = itemsBySubmission[subId] || []
  for (const item of items) {
    if (item.type === 'file' && isImageLabel(item.label) && !itemPreviewUrls.value[item.id]) {
      const url = await getSubmissionUrl(item.url)
      if (url) itemPreviewUrls.value = { ...itemPreviewUrls.value, [item.id]: url }
    }
  }
}

function openGrading(sub) {
  grading[sub.id] = {
    open: true,
    score: sub.score ?? '',
    feedback: sub.feedback ?? '',
    saving: false,
    error: '',
  }
}

function openModal(sub) {
  modalSub.value = sub
  // เปิดฟอร์มให้คะแนนทันทีสำหรับงานที่ยังไม่ได้ตรวจ (ลดคลิกซ้ำซ้อน)
  if (!hasScore(sub)) {
    openGrading(sub)
  } else if (grading[sub.id]) {
    grading[sub.id].open = false
  }
  loadPreviewsForSubmission(sub.id)
}

function closeModal() {
  if (modalSub.value && grading[modalSub.value.id]?.saving) return
  modalSub.value = null
}

function cancelGrading(subId) {
  if (grading[subId]) grading[subId].open = false
}

async function saveGrading(sub, { advance = false } = {}) {
  const g = grading[sub.id]
  if (!g) return

  const maxScore = assignmentDetail.value?.max_score ?? 100

  if (g.score === null || g.score === '' || isNaN(Number(g.score))) {
    g.error = 'กรุณากรอกคะแนน'
    return
  }
  const scoreNum = Number(g.score)
  if (scoreNum < 0 || scoreNum > maxScore) {
    g.error = `คะแนนต้องอยู่ระหว่าง 0 - ${maxScore}`
    return
  }

  g.error = ''
  g.saving = true

  const { error } = await supabase
    .from('assignment_submissions')
    .update({ score: scoreNum, feedback: g.feedback?.trim() || null })
    .eq('id', sub.id)

  g.saving = false

  if (error) {
    console.error('saveGrading error:', error)
    g.error = 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง'
    return
  }

  const nextTarget = advance ? nextSubmission.value : null
  sub.score = scoreNum
  sub.feedback = g.feedback?.trim() || null
  g.open = false
  toast.success(`บันทึกคะแนน ${sub.profiles?.name ?? 'นักเรียน'} เรียบร้อยแล้ว`)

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
  }
}

async function loadSubmissions() {
  submissionsLoading.value = true
  const { data, error } = await supabase
    .from('assignment_submissions')
    .select('id, student_id, submitted_at, score, feedback, profiles:student_id(name, lastname, img)')
    .eq('assignment_id', assignmentId.value)
    .order('submitted_at', { ascending: true })

  if (error) {
    console.error('loadSubmissions error:', error)
    submissions.value = []
  } else {
    submissions.value = data || []
  }
  submissionsLoading.value = false
}

async function loadAllItems() {
  itemsLoading.value = true
  try {
    await Promise.all(
      submissions.value.map(async (sub) => {
        try {
          itemsBySubmission[sub.id] = await fetchSubmissionItems(sub.id)
        } catch (err) {
          console.error(`fetchSubmissionItems error (submission ${sub.id}):`, err)
          itemsBySubmission[sub.id] = []
        }
      })
    )
  } finally {
    itemsLoading.value = false
  }
}

async function openItem(item) {
  if (item.type === 'link') {
    if (!openExternalUrl(item.url)) {
      toast.error('ลิงก์ไม่ถูกต้องหรือไม่ปลอดภัย ไม่สามารถเปิดได้')
    }
    return
  }
  const url = await getSubmissionUrl(item.url)
  if (!url || !openExternalUrl(url)) {
    toast.error('เปิดไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง')
  }
}

async function loadPageData() {
  modalSub.value = null
  itemPreviewUrls.value = {}
  await Promise.all([loadAssignmentDetail(assignmentId.value), loadMembers()])
  await loadTeacherAttachments()
  await loadSubmissions()
  await loadAllItems()
}

onMounted(loadPageData)
watch([classroomId, assignmentId], loadPageData)
</script>

<template>
  <div class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[
      { label: 'หน้ารวมห้องเรียน', to: '/teacher' },
      { label: assignmentDetail?.classrooms?.name ?? '...', to: { name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } } },
      { label: assignmentDetail?.title ?? '...' }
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

        <div v-if="assignmentDetailLoading" class="h-[80px] rounded-2xl bg-white/40 animate-pulse" />

        <template v-else-if="assignmentDetail">
          <div class="flex items-start gap-3">
            <div class="w-12 h-12 shrink-0 rounded-xl border-3 border-dark bg-white flex items-center justify-center shadow-offset-sm -rotate-3">
              <ClipboardList :size="22" :stroke-width="2.5" class="text-dark" />
            </div>
            <h1 class="font-mali font-bold text-[24px] sm:text-3xl text-dark break-words min-w-0">{{ assignmentDetail.title }}</h1>
          </div>

          <div class="mt-3 flex flex-wrap items-center gap-2.5">
            <span v-if="assignmentDetail.due_date"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark">
              <Calendar :size="14" :stroke-width="2.5" />
              ส่งภายใน {{ formatDate(assignmentDetail.due_date) }}
            </span>
            <span
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark tabular-nums">
              <Star :size="14" :stroke-width="2.5" />
              {{ assignmentDetail.max_score }} คะแนนเต็ม
            </span>
          </div>
        </template>
      </div>
    </div>

    <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <!-- Skeleton body while loading -->
      <div v-if="assignmentDetailLoading" class="space-y-6 animate-pulse">
        <div class="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
          <div v-for="n in 4" :key="n" class="h-[72px] bg-white border-3 border-dark rounded-2xl" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div v-for="n in 6" :key="n" class="h-[72px] bg-white border-3 border-dark rounded-2xl" />
        </div>
      </div>

      <div v-else-if="!assignmentDetail" class="flex flex-col items-center gap-4 text-center py-16">
        <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 max-w-md w-full flex flex-col items-center gap-4">
          <p class="font-mali font-bold text-lg text-dark">ไม่พบการบ้านนี้</p>
          <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } }"
            class="px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 transition">
            กลับหน้าห้องเรียน
          </router-link>
        </div>
      </div>

      <template v-else>
        <!-- ===== รายละเอียดงาน + ไฟล์แนบ ===== -->
        <div v-if="assignmentDetail.description || teacherAttachments.length > 0"
          class="bg-white border-3 border-dark rounded-2xl shadow-offset p-5 sm:p-6 mb-8">
          <template v-if="assignmentDetail.description">
            <h2 class="font-mali font-bold text-[16px] text-dark mb-2">รายละเอียดงาน</h2>
            <p class="text-[14px] text-dark leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{{ assignmentDetail.description }}</p>
          </template>

          <div v-if="teacherAttachments.length > 0"
            :class="assignmentDetail.description ? 'mt-5 pt-5 border-t-3 border-dashed border-dark/20' : ''">
            <p class="text-[12px] font-bold text-gray font-mono uppercase mb-2.5">
              เอกสารประกอบที่แนบไว้ ({{ teacherAttachments.length }})
            </p>

            <ul class="flex flex-col gap-2.5">
              <li v-for="att in teacherAttachments" :key="att.id">
                <button type="button" @click="openTeacherAttachment(att)" :disabled="openingAttachmentId === att.id"
                  class="w-full flex items-center gap-3 border-3 border-dark rounded-xl px-4 py-3 bg-purple-light
                         shadow-offset-sm hover:-translate-y-0.5 hover:bg-purple transition disabled:opacity-50">
                  <div class="w-11 h-11 shrink-0 rounded-lg border-2 border-dark bg-white overflow-hidden flex items-center justify-center">
                    <img v-if="teacherPreviewUrls[att.id]" :src="teacherPreviewUrls[att.id]"
                      class="w-full h-full object-cover" :alt="att.label || 'เอกสารประกอบ'" />
                    <ImageIcon v-else-if="att.type === 'file' && isImageLabel(att.label)" :size="18" :stroke-width="2" class="text-gray" />
                    <Link2 v-else-if="att.type === 'link'" :size="18" :stroke-width="2.5" />
                    <Paperclip v-else :size="18" :stroke-width="2.5" />
                  </div>
                  <div class="flex-1 min-w-0 text-left">
                    <p class="text-[13.5px] font-bold text-dark truncate">{{ att.label || 'เอกสารประกอบ' }}</p>
                    <p class="text-[11.5px] text-dark/70">
                      {{ att.type === 'link' ? 'กดเพื่อเปิดลิงก์' : 'ไฟล์ที่คุณแนบไว้' }}
                    </p>
                  </div>
                  <ExternalLink :size="16" :stroke-width="2.5" class="shrink-0" />
                </button>
              </li>
            </ul>
          </div>
        </div>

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
              {{ statusFilter === 'missing' ? 'นักเรียนที่ยังไม่ส่ง' : 'งานที่ส่งแล้ว' }}
              <span class="text-[13px] text-gray font-mitr font-normal tabular-nums">
                ({{ statusFilter === 'missing' ? filteredMissingStudents.length : filteredSubmissions.length }} คน)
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
              class="px-2 sm:px-3.5 min-h-[44px] sm:min-h-0 py-1.5 rounded-xl border-2 border-dark text-[12.5px] font-bold tabular-nums transition"
              :class="statusFilter === f.key ? 'bg-dark text-white shadow-offset-xs' : 'bg-white text-dark hover:bg-gray-light'">
              {{ f.label }}
            </button>
          </div>
        </div>

        <!-- ===== แท็บ: ยังไม่ส่ง ===== -->
        <template v-if="statusFilter === 'missing'">
          <div v-if="membersLoading || submissionsLoading" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            <div v-for="n in 3" :key="n" class="h-[68px] border-3 border-dark rounded-2xl bg-white" />
          </div>
          <p v-else-if="missingStudents.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
            นักเรียนทุกคนส่งงานชิ้นนี้ครบแล้ว!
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
                <p class="text-[11px] text-danger-text font-semibold">ยังไม่ส่งงาน</p>
              </div>
              <ChevronRight :size="16" :stroke-width="2.5" class="shrink-0 text-gray group-hover:translate-x-0.5 transition" />
            </router-link>
          </div>
        </template>

        <!-- ===== แท็บ: ส่งแล้ว / รอตรวจ / ตรวจแล้ว ===== -->
        <template v-else>
          <div v-if="submissionsLoading" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            <div v-for="n in 6" :key="n" class="h-[72px] border-3 border-dark rounded-2xl bg-white" />
          </div>

          <p v-else-if="submissions.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
            ยังไม่มีใครส่งการบ้านชิ้นนี้
          </p>

          <p v-else-if="filteredSubmissions.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
            ไม่พบนักเรียนที่ตรงกับเงื่อนไข
          </p>

          <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <button type="button" v-for="sub in filteredSubmissions" :key="sub.id" @click="openModal(sub)"
              class="w-full border-3 border-dark rounded-2xl shadow-offset-sm overflow-hidden transition
                     hover:-translate-y-1 hover:shadow-offset text-left"
              :class="hasScore(sub) ? 'bg-white' : 'bg-[#fff0d6]'">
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
                  <p v-if="isLate(assignmentDetail.due_date, sub.submitted_at)" class="text-[11px] font-bold text-danger-text">
                    ส่งล่าช้า
                  </p>
                  <p v-else class="text-[11px] text-gray truncate">
                    {{ formatDate(sub.submitted_at) }}
                  </p>
                </div>

                <span v-if="hasScore(sub)"
                  class="shrink-0 inline-flex items-center gap-0.5 border-2 border-dark rounded-lg px-2 py-0.5 font-mono text-[10.5px] font-bold bg-green-100 text-green-dark tabular-nums">
                  <Check :size="10" :stroke-width="3" />
                  {{ sub.score }}/{{ assignmentDetail.max_score }}
                </span>
                <span v-else
                  class="shrink-0 border-2 border-dark rounded-lg px-2 py-0.5 font-mono text-[10.5px] font-bold bg-orange text-dark">
                  รอตรวจ
                </span>
              </div>
            </button>
          </div>
        </template>
      </template>
    </div>

    <!-- ===== Modal รายละเอียดการส่งงาน + ให้คะแนน ===== -->
    <BaseModal v-model="showModal" :busy="!!(modalSub && grading[modalSub.id]?.saving)"
      max-width="max-w-lg" :aria-label="modalSub ? `ตรวจงานของ ${modalSub.profiles?.name ?? ''}` : 'ตรวจงาน'">
      <template #header="{ titleId, close }">
        <div v-if="modalSub" class="shrink-0 flex items-center gap-2 sm:gap-3 px-3 py-3 sm:px-5 sm:py-4 border-b-3 border-dark bg-purple-light">
          <div class="w-11 h-11 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-white
                      flex items-center justify-center font-mali font-bold text-[14px]">
            <img v-if="modalSub.profiles?.img" :src="modalSub.profiles.img" class="w-full h-full object-cover" alt="" />
            <span v-else>{{ getNameInitials(modalSub.profiles?.name, modalSub.profiles?.lastname) }}</span>
          </div>
          <div class="min-w-0 flex-1">
            <h2 :id="titleId" class="font-mali font-bold text-[16px] text-dark line-clamp-2 [overflow-wrap:anywhere]">
              {{ formatFullName(modalSub.profiles?.name, modalSub.profiles?.lastname) }}
            </h2>
            <p class="text-[11.5px]"
              :class="isLate(assignmentDetail?.due_date, modalSub.submitted_at) ? 'text-danger-text font-bold' : 'text-dark/70'">
              {{ isLate(assignmentDetail?.due_date, modalSub.submitted_at) ? 'ส่งล่าช้า — ' : '' }}{{ formatDate(modalSub.submitted_at) }}
            </p>
          </div>
          <button type="button" @click="close" :disabled="grading[modalSub.id]?.saving" aria-label="ปิดหน้าต่าง"
            class="shrink-0 w-11 h-11 sm:w-10 sm:h-10 rounded-full border-2 border-dark bg-white flex items-center justify-center text-dark hover:bg-orange disabled:opacity-40 transition">
            <X :size="16" :stroke-width="3" />
          </button>
        </div>
      </template>

      <div v-if="modalSub" class="flex flex-col gap-5">
        <!-- ไฟล์แนบ / ลิงก์ + พรีวิวรูปภาพแบบ inline -->
        <div>
          <p class="text-[12px] font-bold text-gray font-mono uppercase mb-2.5">ไฟล์ที่ส่ง</p>
          <div v-if="itemsLoading" class="h-12 rounded-xl bg-gray-100 animate-pulse" />
          <p v-else-if="modalItems.length === 0" class="text-gray text-[12.5px]">
            ไม่พบไฟล์ที่ส่ง
          </p>
          <div v-else class="flex flex-col gap-3">
            <!-- พรีวิวรูปภาพ inline -->
            <div v-if="modalImageItems.length > 0" class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button v-for="item in modalImageItems" :key="item.id" type="button" @click="openItem(item)"
                class="group relative aspect-square rounded-xl overflow-hidden border-2 border-dark bg-gray-light hover:-translate-y-0.5 transition">
                <img v-if="itemPreviewUrls[item.id]" :src="itemPreviewUrls[item.id]" :alt="item.label"
                  class="w-full h-full object-cover" />
                <div v-else class="w-full h-full flex items-center justify-center">
                  <ImageIcon :size="20" :stroke-width="2" class="text-gray" />
                </div>
                <span class="absolute bottom-1 right-1 w-6 h-6 rounded-md bg-white/90 border border-dark flex items-center justify-center">
                  <ExternalLink :size="11" :stroke-width="2.5" />
                </span>
              </button>
            </div>

            <!-- ไฟล์อื่น + ลิงก์ -->
            <ul v-if="modalOtherItems.length > 0" class="flex flex-col gap-2">
              <li v-for="item in modalOtherItems" :key="item.id">
                <button type="button" @click="openItem(item)"
                  class="w-full flex items-center gap-2 border-2 border-dark rounded-xl px-3 py-2.5 bg-white
                         hover:bg-gray-light hover:-translate-y-0.5 transition">
                  <Link2 v-if="item.type === 'link'" :size="14" :stroke-width="2.5" class="shrink-0 text-purple-dark" />
                  <Paperclip v-else :size="14" :stroke-width="2.5" class="shrink-0 text-gray" />
                  <span class="flex-1 min-w-0 text-left text-[13px] text-dark truncate">{{ item.label }}</span>
                  <ExternalLink :size="13" :stroke-width="2.5" class="shrink-0 text-gray" />
                </button>
              </li>
            </ul>
          </div>
        </div>

        <!-- ให้คะแนน + feedback -->
        <div class="pt-4 border-t-3 border-dashed border-dark/20">
          <template v-if="!grading[modalSub.id]?.open">
            <div v-if="hasScore(modalSub)"
              class="rounded-xl border-3 border-dark bg-[#c8e6c9] p-3 sm:p-4 flex flex-col min-[480px]:flex-row items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <p class="inline-flex items-center gap-1.5 text-[15px] font-bold text-dark tabular-nums">
                  <Check :size="16" :stroke-width="3" />
                  {{ modalSub.score }} / {{ assignmentDetail.max_score }} คะแนน
                </p>
                <p v-if="modalSub.feedback"
                  class="text-[13px] text-dark mt-1.5 leading-relaxed whitespace-pre-line break-words">
                  {{ modalSub.feedback }}
                </p>
              </div>
              <button type="button" @click="openGrading(modalSub)"
                class="shrink-0 min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 text-[12px] font-bold border-2 border-dark rounded-lg px-2.5 py-1.5 bg-white hover:-translate-y-0.5 transition">
                <Pencil :size="12" :stroke-width="2.5" />
                แก้ไข
              </button>
            </div>
            <button v-else type="button" @click="openGrading(modalSub)"
              class="w-full border-3 border-dark rounded-xl py-2.5 text-[14px] font-bold bg-orange shadow-offset-sm hover:-translate-y-0.5 transition">
              ให้คะแนน
            </button>
          </template>

          <div v-else class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <label for="grade-score-input" class="text-[13px] font-bold text-dark">คะแนน</label>
              <input id="grade-score-input" data-autofocus type="number" v-model="grading[modalSub.id].score"
                min="0" :max="assignmentDetail.max_score" placeholder="0"
                class="w-24 min-h-[44px] sm:min-h-0 border-2 border-dark rounded-lg px-2.5 py-2 text-[14px] font-mono font-bold tabular-nums outline-none focus:bg-purple-light/20" />
              <span class="text-[13px] text-gray tabular-nums">/ {{ assignmentDetail.max_score }}</span>
            </div>

            <textarea v-model="grading[modalSub.id].feedback" rows="3"
              placeholder="ความเห็นเพิ่มเติมให้นักเรียน (ไม่บังคับ)"
              class="w-full border-2 border-dark rounded-xl px-3 py-2 text-[13px] resize-none outline-none focus:bg-purple-light/20" />

            <p v-if="grading[modalSub.id].error" role="alert"
              class="[overflow-wrap:anywhere] text-[12.5px] text-danger-text font-semibold bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
              {{ grading[modalSub.id].error }}
            </p>
          </div>
        </div>
      </div>

      <template #footer>
        <div v-if="modalSub" class="flex flex-wrap items-center justify-end gap-2 [&>button]:min-h-[44px] sm:[&>button]:min-h-0">
          <template v-if="grading[modalSub.id]?.open">
            <button v-if="hasScore(modalSub)" type="button" @click="cancelGrading(modalSub.id)"
              :disabled="grading[modalSub.id].saving"
              class="border-2 border-dark rounded-xl px-3.5 py-2 text-[13px] font-semibold bg-white hover:bg-gray-light transition disabled:opacity-50">
              ยกเลิก
            </button>
            <button type="button" @click="saveGrading(modalSub, { advance: false })"
              :disabled="grading[modalSub.id].saving"
              class="border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-bold bg-purple text-dark shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-50">
              {{ grading[modalSub.id].saving ? 'กำลังบันทึก...' : 'บันทึกคะแนน' }}
            </button>
            <button v-if="nextSubmission" type="button" @click="saveGrading(modalSub, { advance: true })"
              :disabled="grading[modalSub.id].saving"
              class="inline-flex w-full sm:w-auto justify-center items-center gap-1 border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-bold bg-orange text-dark shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-50">
              บันทึกและไปคนถัดไป
              <ChevronRight :size="15" :stroke-width="3" />
            </button>
          </template>
          <template v-else>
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
  </div>
</template>
