<script setup>
import { ref, computed } from 'vue'
import { supabase } from '../../lib/supabase.js'
import { toast } from '../../composables/useToast.js'
import { extractQuizImagePaths } from '../../lib/quizMedia.js'
import { getWorkPublishStatus } from '../../lib/workPublish.js'
import BaseModal from '../BaseModal.vue'
import CreateWorkModal from './CreateWorkModal.vue'
import AssignmentModal from './AssignmentModal.vue'
import QuizModal from './QuizModal.vue'
import {
  ClipboardList, FileQuestion, Calendar, Plus, Search, Trash2, Pencil,
  AlertTriangle, X, FileEdit, Clock, Send,
} from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  assignments: { type: Array, default: () => [] },
  assignmentsLoading: { type: Boolean, default: false },
  submissions: { type: Array, default: () => [] },
  submissionsLoading: { type: Boolean, default: false },
  quizzes: { type: Array, default: () => [] },
  quizzesLoading: { type: Boolean, default: false },
  quizSubmissions: { type: Array, default: () => [] },
  memberCount: { type: Number, default: 0 },
  getSubmissionUrl: { type: Function, required: true },
  fetchSubmissionItems: { type: Function, required: true },
  formatDate: { type: Function, required: true },
  isLate: { type: Function, required: true },
})

const emit = defineEmits(['reload-assignments', 'reload-submissions', 'reload-quizzes'])

const searchQuery = ref('')
const filterKind = ref('all') // 'all' | 'assignment' | 'quiz' | 'unpublished'
const publishingKey = ref(null)

const allItems = computed(() => {
  const items = [
    ...props.assignments.map((a) => ({ ...a, kind: 'assignment', publishStatus: getWorkPublishStatus(a) })),
    ...props.quizzes.map((q) => ({ ...q, kind: 'quiz', publishStatus: getWorkPublishStatus(q) })),
  ]
  return items.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
})

const unpublishedCount = computed(() =>
  allItems.value.filter((i) => i.publishStatus !== 'published').length
)

const filters = computed(() => {
  const base = [
    { id: 'all', label: 'ทั้งหมด', icon: null },
    { id: 'assignment', label: 'การบ้าน', icon: ClipboardList },
    { id: 'quiz', label: 'Quiz', icon: FileQuestion },
  ]
  if (unpublishedCount.value > 0) {
    base.push({ id: 'unpublished', label: `ฉบับร่าง/รอปล่อย (${unpublishedCount.value})`, icon: FileEdit })
  }
  return base
})

const combinedItems = computed(() => {
  let result = allItems.value

  if (filterKind.value === 'unpublished') {
    result = result.filter((item) => item.publishStatus !== 'published')
  } else if (filterKind.value !== 'all') {
    result = result.filter((item) => item.kind === filterKind.value)
  }

  const q = searchQuery.value.trim().toLowerCase()
  if (q) {
    result = result.filter((item) => item.title?.toLowerCase().includes(q))
  }

  return result
})

async function publishNow(item) {
  const key = `${item.kind}-${item.id}`
  if (publishingKey.value) return
  publishingKey.value = key
  try {
    const { error } = await supabase.rpc('set_work_publish_state', {
      p_kind: item.kind,
      p_work_id: item.id,
      p_is_published: true,
      p_publish_at: null,
    })
    if (error) throw error
    const label = item.kind === 'quiz' ? 'แบบทดสอบ' : 'การบ้าน'
    toast.success(`เผยแพร่${label} "${item.title}" ให้นักเรียนเห็นแล้ว`)
    if (item.kind === 'quiz') emit('reload-quizzes')
    else emit('reload-assignments')
  } catch (err) {
    console.error('publishNow error:', err)
    toast.error(err?.message || 'เผยแพร่งานไม่สำเร็จ ลองใหม่อีกครั้ง')
  } finally {
    publishingKey.value = null
  }
}

const showCreateModal = ref(false)

function submissionsFor(assignmentId) {
  return props.submissions.filter((s) => s.assignment_id === assignmentId)
}

function pendingAssignmentsFor(assignmentId) {
  return submissionsFor(assignmentId).filter((s) => s.submitted_at && s.score == null).length
}

function quizSubmissionsFor(quizId) {
  return props.quizSubmissions.filter((s) => s.quiz_id === quizId)
}

function pendingQuizzesFor(quizId) {
  return quizSubmissionsFor(quizId).filter((s) => s.submitted_at && !s.is_graded).length
}

async function handleCreated() {
  emit('reload-assignments')
  emit('reload-submissions')
  emit('reload-quizzes')
}

// ---------- แก้ไขงาน ----------
const editingAssignmentId = ref(null)
const editingQuizId = ref(null)

function startEdit(item) {
  if (item.kind === 'assignment') editingAssignmentId.value = item.id
  else editingQuizId.value = item.id
}

function handleAssignmentUpdated() {
  editingAssignmentId.value = null
  emit('reload-assignments')
}

function handleQuizUpdated() {
  editingQuizId.value = null
  emit('reload-quizzes')
}

// ---------- ลบงาน ----------
const deleteTarget = ref(null)
const deleting = ref(false)
const deleteError = ref('')

const showDeleteModal = computed({
  get: () => !!deleteTarget.value,
  set: (v) => {
    if (!v) cancelDelete()
  },
})

const deleteSubmittedCount = computed(() => {
  if (!deleteTarget.value) return 0
  return deleteTarget.value.kind === 'assignment'
    ? submissionsFor(deleteTarget.value.id).length
    : quizSubmissionsFor(deleteTarget.value.id).length
})

function askDelete(item) {
  deleteError.value = ''
  deleteTarget.value = item
}

function cancelDelete() {
  if (deleting.value) return
  deleteTarget.value = null
  deleteError.value = ''
}

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return
  deleting.value = true
  deleteError.value = ''

  const target = deleteTarget.value

  let attachmentPaths = []
  if (target.kind === 'assignment') {
    const { data } = await supabase
      .from('assignment_attachments')
      .select('url')
      .eq('assignment_id', target.id)
    attachmentPaths = (data || [])
      .map((r) => r.url)
      .filter((u) => u && !/^https?:\/\//.test(u))
  } else {
    const { data } = await supabase
      .from('quiz_questions')
      .select('question, choices')
      .eq('quiz_id', target.id)
    attachmentPaths = extractQuizImagePaths(data || [])
  }

  const { error } =
    target.kind === 'assignment'
      ? await supabase.rpc('delete_assignment', { p_assignment_id: target.id })
      : await supabase.rpc('delete_quiz', { p_quiz_id: target.id })

  if (error) {
    deleting.value = false
    console.error('delete error', error)
    deleteError.value = 'ลบงานไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    return
  }

  if (attachmentPaths.length > 0) {
    try {
      await supabase.storage.from('assignment-files').remove(attachmentPaths)
    } catch (e) {
      console.warn('remove attachments failed:', e)
    }
  }

  deleting.value = false
  const wasAssignment = target.kind === 'assignment'
  const label = wasAssignment ? 'การบ้าน' : 'แบบทดสอบ'
  deleteTarget.value = null
  toast.success(`ลบ${label}เรียบร้อยแล้ว`)
  if (wasAssignment) {
    emit('reload-assignments')
    emit('reload-submissions')
  } else {
    emit('reload-quizzes')
  }
}
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
    <div class="flex items-center justify-between gap-3 mb-4 flex-wrap">
      <h2 class="font-mali text-xl font-bold text-dark">งานทั้งหมด</h2>

      <div class="flex items-center gap-2.5 ml-auto flex-wrap sm:flex-nowrap w-full sm:w-auto">
        <div class="relative min-w-0 flex-1 sm:flex-none sm:w-[220px]">
          <Search :size="15" :stroke-width="2.5" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none" />
          <input v-model="searchQuery" type="text" placeholder="ค้นหาชื่องาน..." aria-label="ค้นหาชื่องาน"
            class="min-h-[44px] sm:min-h-0 pl-9 pr-9 py-2 rounded-xl border-3 border-dark bg-white text-dark text-[13px]
                   placeholder-gray focus:outline-none focus:bg-purple-light/20 transition w-full" />
          <button v-if="searchQuery" type="button" @click="searchQuery = ''" aria-label="ล้างคำค้นหา"
            class="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-dark hover:bg-orange transition">
            <X :size="13" :stroke-width="3" />
          </button>
        </div>

        <button type="button" @click="showCreateModal = true"
          class="inline-flex items-center gap-1.5 border-2 border-dark rounded-xl min-h-[44px] sm:min-h-0 px-3 sm:px-4 py-2
                 font-bold text-[13px] bg-orange text-dark shadow-offset-sm hover:-translate-y-0.5 transition shrink-0">
          <Plus :size="15" :stroke-width="3" />
          สร้างงาน
        </button>
      </div>
    </div>

    <!-- Segmented filter เดียว (ตัด dropdown ซ้ำซ้อนออกแล้ว) -->
    <div class="grid w-full grid-cols-3 sm:inline-flex sm:w-auto items-center gap-0.5 p-1 mb-5 bg-white border-2 border-dark rounded-xl shadow-offset-xs">
      <button v-for="f in filters" :key="f.id" type="button" @click="filterKind = f.id"
        class="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-3.5 py-1.5 min-h-[44px] sm:min-h-0 rounded-lg text-[12.5px] font-bold transition"
        :class="[f.id === 'unpublished' && 'col-span-3', filterKind === f.id ? 'bg-dark text-white' : 'text-gray hover:bg-gray-light hover:text-dark']">
        <component :is="f.icon" v-if="f.icon" :size="13" :stroke-width="2.5" />
        {{ f.label }}
      </button>
    </div>

    <!-- Skeleton loading -->
    <div v-if="assignmentsLoading || submissionsLoading || quizzesLoading" class="flex flex-col gap-4 animate-pulse">
      <div v-for="n in 3" :key="n" class="h-[104px] bg-white border-3 border-dark rounded-2xl p-4 sm:p-5 flex items-center gap-3">
        <div class="w-10 h-10 rounded-lg bg-gray-200 shrink-0" />
        <div class="flex-1 space-y-2.5">
          <div class="h-4 w-2/5 bg-gray-200 rounded" />
          <div class="h-3 w-3/5 bg-gray-100 rounded" />
        </div>
        <div class="h-7 w-24 rounded-full bg-gray-200 shrink-0" />
      </div>
    </div>

    <div v-else-if="combinedItems.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px] [overflow-wrap:anywhere]">
      <template v-if="searchQuery.trim()">ไม่พบงานที่ตรงกับ "{{ searchQuery }}"</template>
      <template v-else-if="filterKind === 'unpublished'">ไม่มีฉบับร่างหรืองานที่ตั้งเวลาปล่อย</template>
      <template v-else-if="filterKind !== 'all'">ไม่มี{{ filterKind === 'quiz' ? ' Quiz ' : 'การบ้าน' }}ในห้องนี้</template>
      <template v-else>ยังไม่มีงานในห้องนี้ กดปุ่ม "สร้างงาน" ด้านบนเพื่อเริ่มต้น</template>
    </div>

    <ul v-else class="flex flex-col gap-4">
      <li v-for="item in combinedItems" :key="`${item.kind}-${item.id}`">
        <!-- การ์ดการบ้าน -->
        <router-link v-if="item.kind === 'assignment'"
          :to="{ name: 'teacher-assignment-detail', params: { id: classroomId, assignmentId: item.id } }"
          class="flex items-start gap-2 sm:gap-3 border-3 border-dark rounded-2xl shadow-offset p-3 sm:p-5
                 hover:-translate-y-1 hover:shadow-offset-lg transition"
          :class="item.publishStatus !== 'published' ? 'bg-[#faf6ee] border-dashed' : 'bg-white'">
          <div class="w-10 h-10 shrink-0 rounded-lg border-2 border-dark flex items-center justify-center"
            :class="item.publishStatus !== 'published' ? 'bg-gray-200' : 'bg-orange'">
            <ClipboardList :size="18" :stroke-width="2.5" class="text-dark" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex md:items-start justify-between gap-3 md:gap-4 flex-col md:flex-row">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <p class="font-mali font-bold text-[16px] sm:text-[17px] text-dark [overflow-wrap:anywhere]">{{ item.title }}</p>
                  <span v-if="item.publishStatus === 'draft'"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border-2 border-dark bg-gray-200 text-dark text-[10.5px] font-bold">
                    <FileEdit :size="10" :stroke-width="2.5" />
                    ฉบับร่าง
                  </span>
                  <span v-else-if="item.publishStatus === 'scheduled'"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border-2 border-dark bg-[#fff0d6] text-dark text-[10.5px] font-bold">
                    <Clock :size="10" :stroke-width="2.5" />
                    ปล่อย {{ formatDate(item.publish_at) }}
                  </span>
                </div>
                <p v-if="item.description" class="text-[12.5px] sm:text-[13px] text-gray mt-1.5 line-clamp-1">
                  {{ item.description }}
                </p>
              </div>
              <div class="flex items-center gap-2 shrink-0 flex-wrap">
                <template v-if="item.publishStatus !== 'published'">
                  <button type="button" @click.prevent.stop="publishNow(item)"
                    :disabled="publishingKey === `${item.kind}-${item.id}`"
                    class="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-dark bg-[#c8e6c9] text-dark text-[11.5px] font-bold
                           hover:bg-green-300 transition disabled:opacity-50 whitespace-nowrap">
                    <Send :size="12" :stroke-width="2.5" />
                    {{ publishingKey === `${item.kind}-${item.id}` ? 'กำลังเผยแพร่...' : 'เผยแพร่เลย' }}
                  </button>
                </template>
                <template v-else>
                  <span v-if="pendingAssignmentsFor(item.id) > 0"
                    class="border-2 border-dark rounded-2xl px-2.5 py-1 font-mono text-[11px] font-bold bg-orange text-dark tabular-nums whitespace-nowrap">
                    รอตรวจ {{ pendingAssignmentsFor(item.id) }}
                  </span>
                  <span
                    class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-purple-light text-dark tabular-nums whitespace-nowrap">
                    ส่งแล้ว {{ submissionsFor(item.id).length }}/{{ memberCount }}
                  </span>
                </template>
                <div class="flex items-center gap-2">
                  <button type="button" title="แก้ไข" :aria-label="`แก้ไขการบ้าน ${item.title}`"
                    @click.prevent.stop="startEdit(item)"
                    class="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg border-2 border-dark bg-white hover:bg-purple-light transition">
                    <Pencil :size="15" :stroke-width="2.5" />
                  </button>
                  <button type="button" title="ลบ" :aria-label="`ลบการบ้าน ${item.title}`"
                    @click.prevent.stop="askDelete(item)"
                    class="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg border-2 border-dark bg-white text-danger-text hover:bg-danger hover:text-white transition">
                    <Trash2 :size="15" :stroke-width="2.5" />
                  </button>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-4 mt-3 flex-wrap">
              <span v-if="item.due_date" class="inline-flex items-center gap-1.5 text-[11.5px] sm:text-[12px] text-gray font-mono">
                <Calendar :size="13" :stroke-width="2.5" />
                {{ formatDate(item.due_date) }}
              </span>
              <span class="text-[11.5px] sm:text-[12px] text-gray font-mono tabular-nums">{{ item.max_score }} คะแนนเต็ม</span>
              <span v-if="item.time_limit_minutes" class="inline-flex items-center gap-1 text-[11.5px] sm:text-[12px] text-purple-dark font-mono font-bold tabular-nums">
                <Clock :size="12" :stroke-width="2.5" />
                จำกัดเวลา {{ item.time_limit_minutes }} นาที
              </span>
            </div>
          </div>
        </router-link>

        <!-- การ์ด Quiz -->
        <router-link v-else
          :to="{ name: 'teacher-quiz-detail', params: { id: classroomId, quizId: item.id } }"
          class="flex items-start gap-2 sm:gap-3 border-3 border-dark rounded-2xl shadow-offset p-3 sm:p-5
                 hover:-translate-y-1 hover:shadow-offset-lg transition"
          :class="item.publishStatus !== 'published' ? 'bg-[#faf6ee] border-dashed' : 'bg-white'">
          <div class="w-10 h-10 shrink-0 rounded-lg border-2 border-dark flex items-center justify-center"
            :class="item.publishStatus !== 'published' ? 'bg-gray-200' : 'bg-purple-light'">
            <FileQuestion :size="18" :stroke-width="2.5" class="text-dark" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex md:items-start justify-between gap-3 md:gap-4 flex-col md:flex-row">
              <div class="flex items-center gap-2 flex-wrap min-w-0">
                <p class="font-mali font-bold text-[16px] sm:text-[17px] text-dark [overflow-wrap:anywhere]">{{ item.title }}</p>
                <span v-if="item.publishStatus === 'draft'"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border-2 border-dark bg-gray-200 text-dark text-[10.5px] font-bold">
                  <FileEdit :size="10" :stroke-width="2.5" />
                  ฉบับร่าง
                </span>
                <span v-else-if="item.publishStatus === 'scheduled'"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border-2 border-dark bg-[#fff0d6] text-dark text-[10.5px] font-bold">
                  <Clock :size="10" :stroke-width="2.5" />
                  ปล่อย {{ formatDate(item.publish_at) }}
                </span>
              </div>
              <div class="flex items-center gap-2 shrink-0 flex-wrap">
                <template v-if="item.publishStatus !== 'published'">
                  <button type="button" @click.prevent.stop="publishNow(item)"
                    :disabled="publishingKey === `${item.kind}-${item.id}`"
                    class="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-dark bg-[#c8e6c9] text-dark text-[11.5px] font-bold
                           hover:bg-green-300 transition disabled:opacity-50 whitespace-nowrap">
                    <Send :size="12" :stroke-width="2.5" />
                    {{ publishingKey === `${item.kind}-${item.id}` ? 'กำลังเผยแพร่...' : 'เผยแพร่เลย' }}
                  </button>
                </template>
                <template v-else>
                  <span v-if="pendingQuizzesFor(item.id) > 0"
                    class="border-2 border-dark rounded-2xl px-2.5 py-1 font-mono text-[11px] font-bold bg-orange text-dark tabular-nums whitespace-nowrap">
                    รอตรวจ {{ pendingQuizzesFor(item.id) }}
                  </span>
                  <span
                    class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-purple-light text-dark tabular-nums whitespace-nowrap">
                    ส่งแล้ว {{ quizSubmissionsFor(item.id).length }}/{{ memberCount }}
                  </span>
                </template>
                <div class="flex items-center gap-2">
                  <button type="button" title="แก้ไข" :aria-label="`แก้ไขแบบทดสอบ ${item.title}`"
                    @click.prevent.stop="startEdit(item)"
                    class="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg border-2 border-dark bg-white hover:bg-purple-light transition">
                    <Pencil :size="15" :stroke-width="2.5" />
                  </button>
                  <button type="button" title="ลบ" :aria-label="`ลบแบบทดสอบ ${item.title}`"
                    @click.prevent.stop="askDelete(item)"
                    class="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg border-2 border-dark bg-white text-danger-text hover:bg-danger hover:text-white transition">
                    <Trash2 :size="15" :stroke-width="2.5" />
                  </button>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-4 mt-3 flex-wrap">
              <span v-if="item.due_date" class="inline-flex items-center gap-1.5 text-[11.5px] sm:text-[12px] text-gray font-mono">
                <Calendar :size="13" :stroke-width="2.5" />
                {{ formatDate(item.due_date) }}
              </span>
              <span class="text-[11.5px] sm:text-[12px] text-gray font-mono tabular-nums">{{ item.max_score }} คะแนนเต็ม</span>
              <span v-if="item.time_limit_minutes" class="inline-flex items-center gap-1 text-[11.5px] sm:text-[12px] text-purple-dark font-mono font-bold tabular-nums">
                <Clock :size="12" :stroke-width="2.5" />
                จำกัดเวลา {{ item.time_limit_minutes }} นาที
              </span>
            </div>
          </div>
        </router-link>
      </li>
    </ul>

    <CreateWorkModal v-if="showCreateModal" :classroom-id="classroomId" @close="showCreateModal = false"
      @created="handleCreated" />

    <AssignmentModal v-if="editingAssignmentId" :classroom-id="classroomId" :assignment-id="editingAssignmentId"
      @close="editingAssignmentId = null" @updated="handleAssignmentUpdated" />
    <QuizModal v-if="editingQuizId" :classroom-id="classroomId" :quiz-id="editingQuizId" @close="editingQuizId = null"
      @updated="handleQuizUpdated" />

    <!-- Modal ยืนยันลบ -->
    <BaseModal v-model="showDeleteModal"
      :title="deleteTarget ? `ลบ${deleteTarget.kind === 'quiz' ? ' Quiz' : 'การบ้าน'}นี้?` : 'ลบงาน'"
      :busy="deleting" header-bg="bg-red-50" max-width="max-w-[420px]">
      <template #icon>
        <div class="w-8 h-8 shrink-0 rounded-lg border-2 border-dark bg-danger flex items-center justify-center">
          <AlertTriangle :size="16" :stroke-width="2.5" class="text-white" />
        </div>
      </template>

      <div v-if="deleteTarget" class="flex flex-col gap-3">
        <p class="text-[14px] text-dark font-bold break-words">"{{ deleteTarget.title }}"</p>

        <div class="border-2 border-dashed border-dark/40 rounded-xl px-3.5 py-3 bg-gray-light text-[13px] text-dark leading-relaxed">
          <template v-if="deleteSubmittedCount > 0">
            มีนักเรียนส่งแล้ว <b>{{ deleteSubmittedCount }} คน</b>
            คะแนนและงานที่ส่งทั้งหมดจะถูกลบไปด้วย
          </template>
          <template v-else>ยังไม่มีนักเรียนส่งงานนี้</template>
          <span class="block font-bold mt-1 text-danger-text">การลบนี้กู้คืนไม่ได้</span>
        </div>

        <p v-if="deleteError" role="alert"
          class="text-[12.5px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-lg px-3 py-2 break-words">
          {{ deleteError }}
        </p>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2.5">
          <button type="button" @click="cancelDelete" :disabled="deleting"
            class="border-2 border-dark rounded-xl px-4 py-2.5 font-semibold text-[13.5px] bg-white hover:bg-gray-light transition disabled:opacity-50">
            ยกเลิก
          </button>
          <button type="button" @click="confirmDelete" :disabled="deleting"
            class="border-2 border-dark rounded-xl px-5 py-2.5 font-bold text-[13.5px] bg-danger text-white shadow-offset-sm hover:bg-red-700 hover:-translate-y-0.5 transition disabled:opacity-50">
            {{ deleting ? 'กำลังลบ...' : 'ลบเลย' }}
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>
