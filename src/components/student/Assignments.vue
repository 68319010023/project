<script setup>
import { ref, computed } from 'vue'
import { ClipboardList, FileQuestion, Calendar, Star, ChevronRight, Search, X } from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  assignments: { type: Array, default: () => [] },
  assignmentsLoading: { type: Boolean, default: false },
  submissionsLoading: { type: Boolean, default: false },
  mySubmissionFor: { type: Function, required: true },
  quizzes: { type: Array, default: () => [] },
  quizzesLoading: { type: Boolean, default: false },
  myQuizSubmissionFor: { type: Function, required: true },
  formatDate: { type: Function, required: true },
  isLate: { type: Function, required: true },
})

const searchQuery = ref('')
const filterKind = ref('all') // 'all' | 'assignment' | 'quiz'
const filterStatus = ref('all') // 'all' | 'pending' | 'submitted' | 'graded' | 'overdue'

const KIND_FILTERS = [
  { id: 'all', label: 'ทั้งหมด', icon: null },
  { id: 'assignment', label: 'การบ้าน', icon: ClipboardList },
  { id: 'quiz', label: 'Quiz', icon: FileQuestion },
]

const STATUS_FILTERS = [
  { id: 'all', label: 'ทุกสถานะ' },
  { id: 'pending', label: 'ยังไม่ส่ง' },
  { id: 'overdue', label: 'เลยกำหนด' },
  { id: 'submitted', label: 'ส่งแล้ว' },
  { id: 'graded', label: 'ตรวจแล้ว' },
]

function itemStatus(item) {
  if (item.kind === 'assignment') {
    const sub = props.mySubmissionFor(item.id)
    if (sub?.score !== null && sub?.score !== undefined) return 'graded'
    if (sub) return 'submitted'
    return props.isLate(item.due_date) ? 'overdue' : 'pending'
  }
  const sub = props.myQuizSubmissionFor(item.id)
  if (sub?.is_graded) return 'graded'
  if (sub) return 'submitted'
  return props.isLate(item.due_date) ? 'overdue' : 'pending'
}

const allItems = computed(() => {
  const items = [
    ...props.assignments.map((a) => ({ ...a, kind: 'assignment' })),
    ...props.quizzes.map((q) => ({ ...q, kind: 'quiz' })),
  ]
  return items.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
})

const combinedItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return allItems.value.filter((item) => {
    if (filterKind.value !== 'all' && item.kind !== filterKind.value) return false
    if (filterStatus.value !== 'all' && itemStatus(item) !== filterStatus.value) return false
    if (q && !item.title?.toLowerCase().includes(q)) return false
    return true
  })
})

const hasActiveFilter = computed(
  () => !!searchQuery.value.trim() || filterKind.value !== 'all' || filterStatus.value !== 'all'
)

function resetFilters() {
  searchQuery.value = ''
  filterKind.value = 'all'
  filterStatus.value = 'all'
}
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
    <div class="flex items-center justify-between gap-3 mb-4 flex-wrap">
      <h2 class="font-mali text-xl font-bold text-dark flex items-center gap-2">
        <ClipboardList :size="20" :stroke-width="2.5" />
        งานทั้งหมด
        <span class="text-[13px] text-gray font-mitr font-normal tabular-nums">
          ({{ combinedItems.length }}{{ combinedItems.length !== allItems.length ? ` จาก ${allItems.length}` : '' }})
        </span>
      </h2>

      <div v-if="allItems.length > 0" class="relative w-full sm:w-[240px]">
        <Search :size="15" :stroke-width="2.5" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none" />
        <input v-model="searchQuery" type="text" placeholder="ค้นหาชื่องาน..." aria-label="ค้นหาชื่องาน"
          class="w-full pl-9 pr-9 py-2 rounded-xl border-3 border-dark bg-white text-dark text-[13px]
                 placeholder-gray focus:outline-none focus:bg-purple-light/20 transition" />
        <button v-if="searchQuery" type="button" @click="searchQuery = ''" aria-label="ล้างคำค้นหา"
          class="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-dark hover:bg-orange transition">
          <X :size="13" :stroke-width="3" />
        </button>
      </div>
    </div>

    <!-- แถบกรองประเภทและสถานะ -->
    <div v-if="allItems.length > 0" class="flex flex-wrap items-center gap-2.5 mb-5">
      <div class="inline-flex items-center gap-0.5 p-1 bg-white border-2 border-dark rounded-xl shadow-offset-xs">
        <button v-for="f in KIND_FILTERS" :key="f.id" type="button" @click="filterKind = f.id"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-bold transition"
          :class="filterKind === f.id ? 'bg-dark text-white' : 'text-gray hover:bg-gray-light hover:text-dark'">
          <component :is="f.icon" v-if="f.icon" :size="13" :stroke-width="2.5" />
          {{ f.label }}
        </button>
      </div>

      <div class="flex items-center gap-1.5 flex-wrap">
        <button v-for="s in STATUS_FILTERS" :key="s.id" type="button" @click="filterStatus = s.id"
          class="px-3 py-1.5 rounded-full border-2 border-dark text-[12px] font-bold transition"
          :class="filterStatus === s.id
            ? 'bg-orange text-dark shadow-offset-xs'
            : 'bg-white text-dark hover:bg-purple-light/40'">
          {{ s.label }}
        </button>
      </div>
    </div>

    <!-- Skeleton loading -->
    <div v-if="assignmentsLoading || submissionsLoading || quizzesLoading" class="flex flex-col gap-4 animate-pulse">
      <div v-for="n in 3" :key="n" class="h-[104px] bg-white border-3 border-dark rounded-2xl p-4 sm:p-5 flex items-center gap-3">
        <div class="w-10 h-10 rounded-lg bg-gray-200 shrink-0" />
        <div class="flex-1 space-y-2.5">
          <div class="h-4 w-2/5 bg-gray-200 rounded" />
          <div class="h-3 w-3/5 bg-gray-100 rounded" />
        </div>
        <div class="h-6 w-20 rounded-full bg-gray-200 shrink-0" />
      </div>
    </div>

    <div v-else-if="allItems.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
      ยังไม่มีงานในห้องนี้
    </div>

    <div v-else-if="combinedItems.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px] flex flex-col items-center gap-3">
      <p>ไม่พบงานที่ตรงกับตัวกรองที่เลือก</p>
      <button v-if="hasActiveFilter" type="button" @click="resetFilters"
        class="px-4 py-1.5 rounded-xl border-2 border-dark bg-white text-dark font-bold text-[12.5px] shadow-offset-xs hover:bg-orange transition">
        ล้างตัวกรองทั้งหมด
      </button>
    </div>

    <ul v-else class="flex flex-col gap-4 sm:gap-5">
      <li v-for="item in combinedItems" :key="`${item.kind}-${item.id}`">
        <!-- การ์ดการบ้าน -->
        <router-link v-if="item.kind === 'assignment'"
          :to="{ name: 'student-assignment-detail', params: { id: classroomId, assignmentId: item.id } }"
          class="flex items-start gap-3 bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-5
                 hover:-translate-y-1 hover:shadow-offset-lg transition">
          <div class="w-10 h-10 shrink-0 rounded-lg border-2 border-dark bg-orange flex items-center justify-center">
            <ClipboardList :size="18" :stroke-width="2.5" class="text-dark" />
          </div>
          <div class="flex-1 min-w-0 flex flex-col sm:flex-row items-start justify-between gap-3 sm:gap-4">
            <div class="min-w-0">
              <p class="font-mali font-bold text-[16px] sm:text-[17px] text-dark break-words">{{ item.title }}</p>
              <p v-if="item.description" class="text-[12.5px] sm:text-[13px] text-gray mt-1.5 line-clamp-1">
                {{ item.description }}
              </p>
              <div class="flex items-center gap-4 mt-2.5 flex-wrap">
                <span v-if="item.due_date" class="inline-flex items-center gap-1.5 text-[11.5px] sm:text-[12px] text-gray font-mono">
                  <Calendar :size="13" :stroke-width="2.5" />
                  ส่งภายใน {{ formatDate(item.due_date) }}
                </span>
                <span class="inline-flex items-center gap-1.5 text-[11.5px] sm:text-[12px] text-gray font-mono tabular-nums">
                  <Star :size="13" :stroke-width="2.5" />
                  {{ item.max_score }} คะแนน
                </span>
              </div>
            </div>

            <div class="shrink-0 flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <span v-if="mySubmissionFor(item.id)?.score !== null && mySubmissionFor(item.id)?.score !== undefined"
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-green-100 text-green-dark whitespace-nowrap tabular-nums">
                ✓ {{ mySubmissionFor(item.id).score }}/{{ item.max_score }}
              </span>
              <span v-else-if="mySubmissionFor(item.id)"
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold whitespace-nowrap"
                :class="isLate(item.due_date, mySubmissionFor(item.id).submitted_at) ? 'bg-red-50 text-danger-text' : 'bg-purple-light text-dark'">
                ✓ {{ isLate(item.due_date, mySubmissionFor(item.id).submitted_at) ? 'ส่งล่าช้า' : 'ส่งแล้ว' }}
              </span>
              <span v-else
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold whitespace-nowrap"
                :class="isLate(item.due_date) ? 'bg-red-50 text-danger-text' : 'bg-orange text-dark'">
                {{ isLate(item.due_date) ? 'เลยกำหนดส่งแล้ว' : 'ยังไม่ส่ง' }}
              </span>
              <ChevronRight :size="18" :stroke-width="2.5" class="text-gray shrink-0" />
            </div>
          </div>
        </router-link>

        <!-- การ์ด Quiz -->
        <router-link v-else
          :to="{ name: 'student-quiz-detail', params: { id: classroomId, quizId: item.id } }"
          class="flex items-start gap-3 bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-5
                 hover:-translate-y-1 hover:shadow-offset-lg transition">
          <div class="w-10 h-10 shrink-0 rounded-lg border-2 border-dark bg-purple-light flex items-center justify-center">
            <FileQuestion :size="18" :stroke-width="2.5" class="text-dark" />
          </div>
          <div class="flex-1 min-w-0 flex flex-col sm:flex-row items-start justify-between gap-3 sm:gap-4">
            <div class="min-w-0">
              <p class="font-mali font-bold text-[16px] sm:text-[17px] text-dark break-words">{{ item.title }}</p>
              <div class="flex items-center gap-4 mt-2.5 flex-wrap">
                <span v-if="item.due_date" class="inline-flex items-center gap-1.5 text-[11.5px] sm:text-[12px] text-gray font-mono">
                  <Calendar :size="13" :stroke-width="2.5" />
                  ส่งภายใน {{ formatDate(item.due_date) }}
                </span>
                <span class="inline-flex items-center gap-1.5 text-[11.5px] sm:text-[12px] text-gray font-mono tabular-nums">
                  <Star :size="13" :stroke-width="2.5" />
                  {{ item.max_score }} คะแนน
                </span>
              </div>
            </div>

            <div class="shrink-0 flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <span v-if="myQuizSubmissionFor(item.id)?.is_graded"
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold bg-green-100 text-green-dark whitespace-nowrap tabular-nums">
                ✓ {{ myQuizSubmissionFor(item.id).score }}/{{ item.max_score }}
              </span>
              <span v-else-if="myQuizSubmissionFor(item.id)"
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold whitespace-nowrap"
                :class="isLate(item.due_date, myQuizSubmissionFor(item.id).submitted_at) ? 'bg-red-50 text-danger-text' : 'bg-purple-light text-dark'">
                ✓ {{ isLate(item.due_date, myQuizSubmissionFor(item.id).submitted_at) ? 'ส่งล่าช้า (รอตรวจ)' : 'ส่งแล้ว (รอตรวจ)' }}
              </span>
              <span v-else
                class="border-2 border-dark rounded-2xl px-3 py-1 font-mono text-[11px] font-bold whitespace-nowrap"
                :class="isLate(item.due_date) ? 'bg-red-50 text-danger-text' : 'bg-orange text-dark'">
                {{ isLate(item.due_date) ? 'เลยกำหนดส่งแล้ว' : 'ยังไม่ทำ' }}
              </span>
              <ChevronRight :size="18" :stroke-width="2.5" class="text-gray shrink-0" />
            </div>
          </div>
        </router-link>
      </li>
    </ul>
  </div>
</template>
