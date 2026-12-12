<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Calendar, Star, MessageSquareText, Plus,
  Paperclip, Link2, Upload, ExternalLink, X, Send, ImageIcon,
  ArrowLeft, Check, Lock, Hourglass, Sparkles,
} from 'lucide-vue-next'
import { useClassroomDetail } from '../../composables/useClassroomDetail.js'
import { useAuth } from '../../composables/useAuth.js'
import { toast } from '../../composables/useToast.js'
import { supabase } from '../../lib/supabase.js'
import {
  prepareAssignmentSubmission, commitAssignmentSubmission, removeUnusedSubmissionUploads,
} from '../../lib/assignmentSubmission.js'
import { getClassroomColorById } from '../../lib/classroomColors'
import { formatFullName, getNameInitials } from '../../lib/formatName'
import {
  isPreviewableImage, isSafeHttpUrl, openExternalUrl,
  validateUploadFile, MAX_UPLOAD_ITEMS,
} from '../../lib/security.js'
import AppNavbar from '../../components/AppNavbar.vue'

const route = useRoute()
const router = useRouter()
const classroomId = computed(() => String(route.params.id || ''))
const assignmentId = computed(() => String(route.params.assignmentId || ''))

const { user } = useAuth()
const roomColor = computed(() => getClassroomColorById(classroomId.value))

const {
  assignmentDetail, assignmentDetailLoading, loadAssignmentDetail,
  mySubmission, mySubmissionLoading, loadMySubmission,
  submissionItems, submissionItemsLoading,
  unsubmit,
  getSubmissionUrl, getAssignmentAttachmentUrl, formatDate, isLate,
} = useClassroomDetail(classroomId)

function isImageLabel(label) {
  return isPreviewableImage(label)
}

// --- เอกสารประกอบจากครู (หลายไฟล์/ลิงก์) ---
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

// --- staging: ยังไม่ยิงขึ้น DB จนกว่าจะกด "ส่ง" ---
const pendingFiles = ref([])
const pendingLinks = ref([])

const linkUrlInput = ref('')
const linkError = ref('')
const fileInput = ref(null)

const submitting = ref(false)
const submitError = ref('')
const retryBatch = ref(null)
const stagingLocked = computed(() => submitting.value || !!retryBatch.value)
let disposed = false

// --- ยกเลิกการส่ง ---
const unsubmitting = ref(false)
const confirmingUnsubmit = ref(false)

// --- preview url ของไฟล์รูปที่ส่งไปแล้ว ---
const itemPreviewUrls = ref({})

const isGraded = computed(
  () => mySubmission.value?.score !== null && mySubmission.value?.score !== undefined
)
const hasSubmitted = computed(() => submissionItems.value.length > 0 || isGraded.value)
const hasPending = computed(() => pendingFiles.value.length > 0 || pendingLinks.value.length > 0)

const imageItems = computed(() =>
  submissionItems.value.filter((i) => i.type === 'file' && isImageLabel(i.label))
)
const otherItems = computed(() =>
  submissionItems.value.filter((i) => !(i.type === 'file' && isImageLabel(i.label)))
)

const teacherProfile = computed(() => assignmentDetail.value?.classrooms?.profiles ?? null)
const teacherName = computed(() =>
  teacherProfile.value ? formatFullName(teacherProfile.value.name, teacherProfile.value.lastname) : ''
)
const teacherInitials = computed(() =>
  getNameInitials(teacherProfile.value?.name, teacherProfile.value?.lastname)
)

const dueChip = computed(() => {
  const due = assignmentDetail.value?.due_date
  if (!due) return null

  if (hasSubmitted.value) {
    return isLate(due, mySubmission.value?.submitted_at)
      ? { text: 'ส่งล่าช้า', cls: 'bg-[#ffcdd2] text-danger-text' }
      : { text: 'ส่งตรงเวลา', cls: 'bg-[#c8e6c9] text-dark' }
  }
  if (isLate(due)) return { text: 'เลยกำหนดส่งแล้ว', cls: 'bg-[#ffcdd2] text-danger-text' }

  const daysLeft = Math.ceil((new Date(due) - new Date()) / (1000 * 60 * 60 * 24))
  if (daysLeft <= 1) return { text: 'ส่งภายในพรุ่งนี้!', cls: 'bg-orange text-dark' }
  if (daysLeft <= 3) return { text: `เหลืออีก ${daysLeft} วัน`, cls: 'bg-orange text-dark' }
  return { text: `เหลืออีก ${daysLeft} วัน`, cls: 'bg-white text-dark' }
})

const steps = computed(() => [
  { label: 'มอบหมาย', done: true },
  { label: 'ส่งแล้ว', done: hasSubmitted.value },
  { label: 'ตรวจแล้ว', done: isGraded.value },
])

const scorePercent = computed(() => {
  const max = assignmentDetail.value?.max_score
  if (!isGraded.value || !max) return 0
  return Math.min(100, Math.round((mySubmission.value.score / max) * 100))
})
const scoreBg = computed(() => {
  if (scorePercent.value >= 80) return 'bg-[#c8e6c9]'
  if (scorePercent.value >= 50) return 'bg-[#ffe0b2]'
  return 'bg-[#ffcdd2]'
})
const scoreCheer = computed(() => {
  if (scorePercent.value === 100) return 'เต็มเลย! เก่งมาก'
  if (scorePercent.value >= 80) return 'ยอดเยี่ยม!'
  if (scorePercent.value >= 50) return 'ทำได้ดี พัฒนาต่อไปนะ'
  return 'ไม่เป็นไร ลองอ่านความเห็นครูแล้วพยายามต่อนะ'
})

watch(submissionItems, async (items) => {
  for (const item of items) {
    if (item.type === 'file' && isImageLabel(item.label) && !itemPreviewUrls.value[item.id]) {
      const url = await getSubmissionUrl(item.url)
      if (url) itemPreviewUrls.value = { ...itemPreviewUrls.value, [item.id]: url }
    }
  }
}, { immediate: true })

function triggerFilePicker() {
  fileInput.value?.click()
}

function handleFileSelect(e) {
  const files = Array.from(e.target.files || [])
  submitError.value = ''
  const errors = []

  for (const file of files) {
    if (pendingFiles.value.length + pendingLinks.value.length >= MAX_UPLOAD_ITEMS) {
      errors.push(`แนบได้สูงสุด ${MAX_UPLOAD_ITEMS} รายการ`)
      break
    }
    const check = validateUploadFile(file)
    if (!check.ok) {
      errors.push(check.error)
      continue
    }
    const previewUrl =
      file.type.startsWith('image/') && isPreviewableImage(file.name)
        ? URL.createObjectURL(file)
        : null
    pendingFiles.value.push({
      tempId: crypto.randomUUID(),
      file,
      previewUrl,
    })
  }
  if (errors.length > 0) {
    submitError.value = errors[0]
  }
  e.target.value = ''
}

function removePendingFile(tempId) {
  const target = pendingFiles.value.find((f) => f.tempId === tempId)
  if (target?.file && target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
  pendingFiles.value = pendingFiles.value.filter((f) => f.tempId !== tempId)
}

function handleAddLinkToPending() {
  linkError.value = ''
  const url = linkUrlInput.value.trim()
  if (!url) return

  if (!isSafeHttpUrl(url)) {
    linkError.value = 'ลิงก์ไม่ถูกต้อง กรุณาใส่ URL ที่ขึ้นต้นด้วย http:// หรือ https://'
    return
  }

  if (pendingFiles.value.length + pendingLinks.value.length >= MAX_UPLOAD_ITEMS) {
    linkError.value = `แนบได้สูงสุด ${MAX_UPLOAD_ITEMS} รายการ`
    return
  }

  pendingLinks.value.push({
    tempId: crypto.randomUUID(),
    url: new URL(url).href,
    label: url,
  })
  linkUrlInput.value = ''
}

function removePendingLink(tempId) {
  pendingLinks.value = pendingLinks.value.filter((l) => l.tempId !== tempId)
}

async function handleSubmitAll() {
  if (submitting.value || mySubmissionLoading.value || submissionItemsLoading.value) return
  submitError.value = ''

  if (!user.value) {
    toast.error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง')
    router.push('/login')
    return
  }

  // ถ้านักเรียนพิมพ์ลิงก์ค้างไว้ในช่องแต่ลืมกดปุ่ม "+ เพิ่ม" ให้ลองเพิ่มให้ก่อน
  if (!retryBatch.value && linkUrlInput.value.trim()) {
    handleAddLinkToPending()
    if (linkError.value) return
  }

  if (!hasPending.value) {
    submitError.value = 'กรุณาแนบไฟล์หรือลิงก์อย่างน้อย 1 อย่างก่อนส่ง'
    return
  }

  const targetAssignment = assignmentId.value
  const studentId = user.value.id
  const isCurrent = () => !disposed && targetAssignment === assignmentId.value && studentId === user.value?.id
  submitting.value = true
  try {
    const batch = retryBatch.value ?? await prepareAssignmentSubmission(
      supabase.storage, targetAssignment, studentId, [...pendingFiles.value], [...pendingLinks.value]
    )
    if (studentId !== user.value?.id) {
      if (!batch.uncertain) await removeUnusedSubmissionUploads(supabase.storage, batch.uploaded)
      return
    }
    const result = await commitAssignmentSubmission(supabase, batch)
    if (!isCurrent()) return
    if (!result.data) {
      retryBatch.value = result.retry
      submitError.value = result.message
      return
    }

    retryBatch.value = null
    mySubmission.value = result.data.submission
    submissionItems.value = result.data.items
    pendingFiles.value.forEach((f) => f.file && f.previewUrl && URL.revokeObjectURL(f.previewUrl))
    pendingFiles.value = []
    pendingLinks.value = []
    if (result.data.existing) toast.info('พบงานที่ส่งไว้แล้ว กำลังแสดงรายการที่บันทึกไว้')
    else toast.success('ส่งการบ้านเรียบร้อยแล้ว!')
  } catch (error) {
    if (isCurrent()) submitError.value = error.message || 'ส่งงานไม่สำเร็จ ลองใหม่อีกครั้ง'
  } finally {
    if (isCurrent()) submitting.value = false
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

async function handleUnsubmit() {
  if (isGraded.value) {
    confirmingUnsubmit.value = false
    return
  }

  if (!user.value) {
    toast.error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง')
    router.push('/login')
    return
  }

  if (!mySubmission.value?.id) {
    toast.error('ไม่พบข้อมูลการส่งงาน ลองรีเฟรชหน้าใหม่อีกครั้ง')
    return
  }

  unsubmitting.value = true
  const previousItems = [...submissionItems.value]
  const { error } = await unsubmit(mySubmission.value.id)

  unsubmitting.value = false
  confirmingUnsubmit.value = false

  if (error) {
    toast.error('ยกเลิกการส่งไม่สำเร็จ ลองใหม่อีกครั้ง')
    return
  }

  for (const item of previousItems) {
    if (item.type === 'file') {
      pendingFiles.value.push({
        tempId: crypto.randomUUID(),
        existingUrl: item.url,
        label: item.label,
        previewUrl: itemPreviewUrls.value[item.id] || null,
      })
    } else {
      pendingLinks.value.push({
        tempId: crypto.randomUUID(),
        url: item.url,
        label: item.label,
      })
    }
  }
  toast.info('ยกเลิกการส่งแล้ว คุณสามารถแก้ไขไฟล์และส่งใหม่ได้')
}

async function loadPageData() {
  if (!user.value) {
    router.push('/login')
    return
  }
  pendingFiles.value.forEach((f) => f.file && f.previewUrl && URL.revokeObjectURL(f.previewUrl))
  pendingFiles.value = []
  pendingLinks.value = []
  itemPreviewUrls.value = {}
  confirmingUnsubmit.value = false
  submitError.value = ''
  linkError.value = ''

  const target = assignmentId.value
  const studentId = user.value.id
  await loadAssignmentDetail(target)
  if (disposed) return
  await loadMySubmission(target, studentId)
  if (!disposed) await loadTeacherAttachments()
}

onMounted(loadPageData)
onBeforeUnmount(() => {
  disposed = true
  pendingFiles.value.forEach((f) => f.file && f.previewUrl && URL.revokeObjectURL(f.previewUrl))
})
</script>

<template>
  <div class="bg-gray-light min-h-screen font-mitr">
    <!-- Header -->
    <AppNavbar :show-search="false" :breadcrumb="[
      { label: 'หน้ารวมห้องเรียน', to: '/student' },
      { label: assignmentDetail?.classrooms?.name ?? '...', to: { name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } } },
      { label: assignmentDetail?.title ?? '...' }
    ]" />

    <!-- Skeleton loading -->
    <div v-if="assignmentDetailLoading" class="animate-pulse">
      <div class="border-b-3 border-dark px-4 sm:px-6 py-6 sm:py-8 bg-gray-light">
        <div class="max-w-[1000px] mx-auto space-y-3">
          <div class="h-8 w-32 bg-gray-300 rounded-full" />
          <div class="h-9 w-2/3 bg-gray-300 rounded-lg" />
          <div class="flex gap-2">
            <div class="h-7 w-28 bg-gray-200 rounded-full" />
            <div class="h-7 w-36 bg-gray-200 rounded-full" />
            <div class="h-7 w-24 bg-gray-200 rounded-full" />
          </div>
        </div>
      </div>
      <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6">
        <div class="h-[260px] bg-white border-3 border-dark rounded-2xl p-6 space-y-3">
          <div class="h-5 w-32 bg-gray-200 rounded" />
          <div class="h-4 w-full bg-gray-100 rounded" />
          <div class="h-4 w-5/6 bg-gray-100 rounded" />
          <div class="h-4 w-2/3 bg-gray-100 rounded" />
        </div>
        <div class="h-[320px] bg-white border-3 border-dark rounded-2xl p-5 space-y-4">
          <div class="h-5 w-28 bg-gray-200 rounded" />
          <div class="h-12 w-full bg-gray-100 rounded-xl" />
          <div class="h-10 w-full bg-gray-100 rounded-lg" />
          <div class="h-11 w-full bg-gray-200 rounded-xl" />
        </div>
      </div>
    </div>

    <div v-else-if="!assignmentDetail" class="flex flex-col items-center gap-4 text-center py-20 px-4">
      <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 max-w-md w-full flex flex-col items-center gap-4">
        <p class="font-mali font-bold text-lg text-dark">ไม่พบการบ้านนี้</p>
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

        <div class="max-w-[1000px] mx-auto relative">
          <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'assignments' } }"
            class="inline-flex items-center gap-1.5 mb-4 h-11 sm:h-9 px-3.5 rounded-full border-2 border-dark bg-white text-[12.5px] font-bold text-dark
                   shadow-offset-sm hover:-translate-y-0.5 transition">
            <ArrowLeft :size="14" :stroke-width="3" />
            กลับห้องเรียน
          </router-link>

          <h1 class="font-mali font-bold text-[24px] sm:text-3xl text-dark break-words">{{ assignmentDetail.title }}</h1>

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

            <span v-if="assignmentDetail.due_date"
              class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-3 py-1 bg-white text-[11.5px] sm:text-[12.5px] font-semibold text-dark">
              <Calendar :size="14" :stroke-width="2.5" />
              ส่งภายใน {{ formatDate(assignmentDetail.due_date) }}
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
              {{ assignmentDetail.max_score }} คะแนน
            </span>
          </div>
        </div>
      </div>

      <main class="[overflow-wrap:anywhere] max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        <!-- ซ้าย: เนื้อหางาน -->
        <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-6">
          <h2 class="font-mali font-bold text-[16px] text-dark mb-3">รายละเอียดงาน</h2>

          <p v-if="assignmentDetail.description" class="text-[14.5px] text-dark leading-relaxed whitespace-pre-wrap">
            {{ assignmentDetail.description }}
          </p>
          <p v-else class="text-[13.5px] text-gray">ไม่มีรายละเอียดเพิ่มเติม</p>

          <!-- เอกสารประกอบจากครู -->
          <div v-if="teacherAttachments.length > 0" class="mt-6 pt-5 border-t-3 border-dashed border-dark/20">
            <p class="text-[12px] font-bold text-gray font-mono uppercase mb-2.5">
              เอกสารประกอบจากครู ({{ teacherAttachments.length }})
            </p>

            <ul class="flex flex-col gap-2.5">
              <li v-for="att in teacherAttachments" :key="att.id">
                <button type="button" @click="openTeacherAttachment(att)" :disabled="openingAttachmentId === att.id"
                  class="w-full flex items-center gap-3 border-3 border-dark rounded-xl px-4 py-3 bg-purple-light
                         shadow-offset-sm hover:-translate-y-0.5 hover:bg-purple transition disabled:opacity-50">
                  <div
                    class="w-11 h-11 shrink-0 rounded-lg border-2 border-dark bg-white overflow-hidden flex items-center justify-center">
                    <img v-if="teacherPreviewUrls[att.id]" :src="teacherPreviewUrls[att.id]"
                      class="w-full h-full object-cover" :alt="att.label || 'เอกสารประกอบ'" />
                    <ImageIcon v-else-if="att.type === 'file' && isImageLabel(att.label)" :size="18" :stroke-width="2"
                      class="text-gray" />
                    <Link2 v-else-if="att.type === 'link'" :size="18" :stroke-width="2.5" />
                    <Paperclip v-else :size="18" :stroke-width="2.5" />
                  </div>
                  <div class="flex-1 min-w-0 text-left">
                    <p class="text-[13.5px] font-bold text-dark truncate">
                      {{ att.label || 'เอกสารประกอบ' }}
                    </p>
                    <p class="text-[11.5px] text-dark/70">
                      {{ att.type === 'link' ? 'กดเพื่อเปิดลิงก์' : 'กดเพื่อเปิดไฟล์จากครู' }}
                    </p>
                  </div>
                  <ExternalLink :size="16" :stroke-width="2.5" class="shrink-0" />
                </button>
              </li>
            </ul>
          </div>

          <!-- ลิงก์ด่วนไปถาม AI ติวเตอร์เกี่ยวกับงานนี้ -->
          <div class="mt-6 pt-5 border-t-3 border-dashed border-dark/20 flex items-center justify-between gap-3 flex-wrap">
            <p class="text-[12.5px] text-gray">ไม่เข้าใจโจทย์หรืออยากให้ช่วยอธิบายแนวคิด?</p>
            <router-link
              :to="{ name: 'student-tutor-chat', params: { id: classroomId }, query: { assignment: assignmentId } }"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-dark bg-purple-light text-dark font-bold text-[12.5px]
                     shadow-offset-sm hover:-translate-y-0.5 hover:bg-purple transition">
              <Sparkles :size="14" :stroke-width="2.5" />
              ถาม AI ติวเตอร์เกี่ยวกับงานนี้
            </router-link>
          </div>
        </div>

        <!-- ขวา: งานของคุณ -->
        <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-5 flex flex-col gap-4
                    lg:sticky lg:top-[calc(var(--navbar-height)+20px)]">
          <div class="flex items-center justify-between">
            <h2 class="font-mali font-bold text-[16px] text-dark">งานของคุณ</h2>

            <span v-if="mySubmissionLoading" class="h-6 w-16 rounded-2xl bg-gray-200 animate-pulse" />
            <span v-else-if="isGraded"
              class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-green-100 text-green-dark">
              ✓ ตรวจแล้ว
            </span>
            <span v-else-if="hasSubmitted && isLate(assignmentDetail.due_date, mySubmission?.submitted_at)"
              class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-red-50 text-danger-text">
              ส่งล่าช้า
            </span>
            <span v-else-if="hasSubmitted"
              class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-purple-light text-dark">
              ส่งแล้ว
            </span>
            <span v-else-if="isLate(assignmentDetail.due_date)"
              class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-red-50 text-danger-text">
              เลยกำหนดส่ง
            </span>
            <span v-else
              class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-orange text-dark">
              ยังไม่ส่ง
            </span>
          </div>

          <!-- ไทม์ไลน์สถานะ -->
          <ol class="flex items-start px-1">
            <li v-for="(s, idx) in steps" :key="s.label" class="flex items-start" :class="idx < steps.length - 1 ? 'flex-1' : ''">
              <div class="flex flex-col items-center gap-1">
                <span class="w-7 h-7 rounded-full border-3 border-dark flex items-center justify-center transition"
                  :class="s.done ? 'bg-[#c8e6c9]' : 'bg-white'">
                  <Check v-if="s.done" :size="14" :stroke-width="3.5" />
                </span>
                <span class="text-[11px] font-semibold" :class="s.done ? 'text-dark' : 'text-gray'">{{ s.label }}</span>
              </div>
              <div v-if="idx < steps.length - 1" class="flex-1 h-[3px] mx-1.5 mt-[12px] rounded"
                :class="steps[idx + 1].done ? 'bg-dark' : 'bg-dark/20'" />
            </li>
          </ol>

          <!-- การ์ดคะแนน -->
          <div v-if="isGraded" class="rounded-xl border-3 border-dark p-4 flex flex-col gap-3" :class="scoreBg">
            <div class="flex items-end gap-2 tabular-nums">
              <span class="text-[44px] leading-none font-bold text-dark">{{ mySubmission.score }}</span>
              <span class="text-[20px] leading-none font-bold text-dark/55 mb-1">/ {{ assignmentDetail.max_score }}</span>
              <span class="ml-auto font-mono text-[12px] font-bold border-2 border-dark bg-white rounded-lg px-2 py-0.5">
                {{ scorePercent }}%
              </span>
            </div>
            <div class="h-3 border-2 border-dark rounded-full bg-white overflow-hidden">
              <div class="h-full bg-dark transition-all duration-500" :style="{ width: scorePercent + '%' }" />
            </div>
            <p class="text-[12.5px] font-medium text-dark">{{ scoreCheer }}</p>
          </div>

          <!-- ความเห็นจากครู -->
          <div v-if="isGraded && mySubmission.feedback" class="flex items-start gap-2.5">
            <span class="w-8 h-8 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-purple-light flex items-center justify-center
                         text-[11px] font-bold font-mali">
              <img v-if="teacherProfile?.img" :src="teacherProfile.img" class="w-full h-full object-cover" alt="" />
              <span v-else>{{ teacherInitials }}</span>
            </span>
            <div class="flex-1 min-w-0 border-2 border-dark rounded-xl rounded-tl-none px-3 py-2 bg-white shadow-offset-sm">
              <p class="flex items-center gap-1.5 text-[11px] font-bold text-gray mb-1">
                <MessageSquareText :size="12" :stroke-width="2.5" />
                ความเห็นจากครู
              </p>
              <p class="text-[13px] text-dark leading-relaxed whitespace-pre-wrap break-words">{{ mySubmission.feedback }}</p>
            </div>
          </div>

          <!-- STATE 2: ส่งแล้ว -->
          <template v-if="hasSubmitted">
            <div v-if="submissionItemsLoading" class="flex flex-col gap-2 animate-pulse">
              <div class="h-10 rounded-lg bg-gray-100 border-2 border-dark/20" />
              <div class="h-10 rounded-lg bg-gray-100 border-2 border-dark/20" />
            </div>
            <template v-else>
              <p class="text-[12px] font-bold text-gray font-mono uppercase">สิ่งที่คุณส่ง</p>

              <!-- รูปภาพ -->
              <div v-if="imageItems.length > 0" class="grid grid-cols-4 gap-2">
                <button v-for="item in imageItems" :key="item.id" type="button" @click="openItem(item)"
                  :aria-label="`เปิดรูปภาพ ${item.label}`"
                  class="aspect-square rounded-lg overflow-hidden border-2 border-dark hover:-translate-y-0.5 transition">
                  <img v-if="itemPreviewUrls[item.id]" :src="itemPreviewUrls[item.id]" :alt="item.label"
                    class="w-full h-full object-cover" />
                  <div v-else class="w-full h-full flex items-center justify-center bg-gray-light">
                    <ImageIcon :size="16" :stroke-width="2" class="text-gray" />
                  </div>
                </button>
              </div>

              <!-- ไฟล์อื่น + ลิงก์ -->
              <ul v-if="otherItems.length > 0" class="flex flex-col gap-2">
                <li v-for="item in otherItems" :key="item.id">
                  <button type="button" @click="openItem(item)"
                    class="w-full flex items-center gap-2 border-2 border-dark rounded-lg px-3 py-2 bg-white
                           hover:bg-gray-light hover:-translate-y-0.5 transition">
                    <Link2 v-if="item.type === 'link'" :size="14" :stroke-width="2.5" class="shrink-0 text-purple-dark" />
                    <Paperclip v-else :size="14" :stroke-width="2.5" class="shrink-0 text-gray" />
                    <span class="flex-1 min-w-0 text-left text-[13px] text-dark truncate">{{ item.label }}</span>
                    <ExternalLink :size="12" :stroke-width="2.5" class="shrink-0 text-gray" />
                  </button>
                </li>
              </ul>
            </template>

            <div v-if="isGraded"
              class="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-dark/30 px-3 py-2 text-[12.5px] text-gray">
              <Lock :size="13" :stroke-width="2.5" />
              งานนี้ตรวจแล้ว ไม่สามารถยกเลิกการส่งได้
            </div>

            <template v-else>
              <button v-if="!confirmingUnsubmit" type="button" @click="confirmingUnsubmit = true"
                class="w-full text-center border-2 border-danger bg-white py-2 text-[12.5px] text-danger-text rounded-lg font-bold
                       hover:bg-red-50 transition">
                ยกเลิกการส่ง
              </button>

              <div v-else class="rounded-lg border-2 border-dark bg-[#fff0d6] p-3 flex flex-col gap-2.5">
                <p class="text-[12.5px] text-dark leading-relaxed">
                  ยกเลิกการส่งทั้งหมดใช่ไหม? ไฟล์ที่ส่งไปจะกลับมาอยู่ในรายการเตรียมส่ง แก้ไขแล้วส่งใหม่ได้
                </p>
                <div class="flex gap-2">
                  <button type="button" @click="confirmingUnsubmit = false" :disabled="unsubmitting"
                    class="flex-1 border-2 border-dark bg-white rounded-lg py-2 text-[12.5px] font-semibold hover:bg-gray-light transition disabled:opacity-50">
                    ไม่ยกเลิก
                  </button>
                  <button type="button" @click="handleUnsubmit" :disabled="unsubmitting"
                    class="flex-1 border-2 border-dark bg-danger text-white rounded-lg py-2 text-[12.5px] font-bold hover:bg-red-700 transition disabled:opacity-50">
                    {{ unsubmitting ? 'กำลังยกเลิก...' : 'ยืนยัน' }}
                  </button>
                </div>
              </div>
            </template>
          </template>

          <!-- STATE 1: ยังไม่ส่ง -->
          <template v-else>
            <ul v-if="hasPending" class="flex flex-col gap-2">
              <li v-for="pending in pendingFiles" :key="pending.tempId"
                class="flex items-center gap-2 border-2 border-dark rounded-lg px-3 py-2 bg-gray-light/60">
                <img v-if="pending.previewUrl" :src="pending.previewUrl" class="w-8 h-8 rounded object-cover shrink-0" alt="" />
                <Paperclip v-else :size="14" :stroke-width="2.5" class="shrink-0 text-gray" />
                <span class="flex-1 min-w-0 text-[13px] text-dark truncate">{{ pending.file ? pending.file.name : pending.label }}</span>
                <span v-if="pending.existingUrl" class="shrink-0 text-[10px] text-gray font-mono">เดิม</span>
                <button type="button" @click="removePendingFile(pending.tempId)" :disabled="stagingLocked" aria-label="เอาไฟล์นี้ออก"
                  class="shrink-0 w-11 h-11 -my-1.5 -mr-2 sm:w-7 sm:h-7 sm:m-0 rounded-full flex items-center justify-center text-danger-text hover:bg-red-50">
                  <X :size="14" :stroke-width="2.5" />
                </button>
              </li>
              <li v-for="pending in pendingLinks" :key="pending.tempId"
                class="flex items-center gap-2 border-2 border-dark rounded-lg px-3 py-2 bg-gray-light/60">
                <Link2 :size="14" :stroke-width="2.5" class="shrink-0 text-purple-dark" />
                <span class="flex-1 min-w-0 text-[13px] text-dark truncate">{{ pending.label }}</span>
                <button type="button" @click="removePendingLink(pending.tempId)" :disabled="stagingLocked" aria-label="เอาลิงก์นี้ออก"
                  class="shrink-0 w-11 h-11 -my-1.5 -mr-2 sm:w-7 sm:h-7 sm:m-0 rounded-full flex items-center justify-center text-danger-text hover:bg-red-50">
                  <X :size="14" :stroke-width="2.5" />
                </button>
              </li>
            </ul>

            <!-- ฟอร์มแนบ -->
            <div class="flex flex-col gap-2.5 pt-3 border-t-3 border-dashed border-dark/20">
              <div class="flex flex-col gap-1.5">
                <div class="flex flex-col min-[390px]:flex-row gap-2">
                  <input v-model="linkUrlInput" type="url" :disabled="stagingLocked" placeholder="วางลิงก์ https://..." aria-label="วางลิงก์ส่งงาน"
                    class="flex-1 min-w-0 min-h-11 sm:min-h-0 px-3 py-2 rounded-lg border-2 text-base sm:text-[13px] outline-none focus:bg-gray-light transition"
                    :class="linkError ? 'border-danger' : 'border-dark'"
                    @keyup.enter="handleAddLinkToPending" />
                  <button type="button" @click="handleAddLinkToPending" :disabled="stagingLocked || !linkUrlInput.trim()"
                    class="shrink-0 inline-flex items-center justify-center min-h-11 sm:min-h-0 gap-1 px-3 py-2 rounded-lg border-2 border-dark bg-purple-light text-dark font-bold text-[12.5px]
                           shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-40 disabled:pointer-events-none">
                    <Plus :size="14" :stroke-width="3" />
                    เพิ่มลิงก์
                  </button>
                </div>
                <p v-if="linkError" class="text-[12px] text-danger-text font-medium">{{ linkError }}</p>
              </div>

              <input ref="fileInput" type="file" multiple :disabled="stagingLocked" class="hidden" @change="handleFileSelect" />
              <button type="button" @click="triggerFilePicker" :disabled="stagingLocked"
                class="w-full flex items-center justify-center gap-2 border-2 border-dark rounded-lg px-3 py-2.5 font-semibold text-[13px]
                       bg-white shadow-offset-sm hover:-translate-y-0.5 transition">
                <Upload :size="14" :stroke-width="2.5" />
                แนบไฟล์
              </button>
              <p class="text-[11px] text-gray">รองรับ JPG/PNG/WebP, PDF, Office, TXT, ZIP (ไม่เกิน 10 MB · สูงสุด {{ MAX_UPLOAD_ITEMS }} รายการ)</p>
            </div>

            <p v-if="submitError" role="alert"
              class="text-[12px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
              {{ submitError }}
            </p>

            <button type="button" @click="handleSubmitAll" :disabled="submitting || mySubmissionLoading || submissionItemsLoading || (!hasPending && !linkUrlInput.trim())"
              class="w-full flex items-center justify-center gap-2 text-center border-dark border-3 bg-orange p-2.5 text-[14px] text-dark rounded-xl font-bold
                     shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-50 disabled:pointer-events-none">
              <Send :size="15" :stroke-width="2.5" />
              {{ submitting ? 'กำลังส่ง...' : 'ส่งการบ้าน' }}
            </button>
          </template>
        </div>
      </main>
    </template>
  </div>
</template>
