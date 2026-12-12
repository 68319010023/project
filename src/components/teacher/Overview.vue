<script setup>
import { ref, computed, watch } from 'vue'
import { isWorkVisibleToStudents } from '../../lib/workPublish'
import {
  Users, ClipboardList, FileQuestion, PartyPopper, BellRing,
  ChevronRight, ChevronLeft, Hourglass, ArrowRight, Flame,
} from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  memberCount: { type: Number, default: 0 },
  assignments: { type: Array, default: () => [] },
  submissions: { type: Array, default: () => [] },
  quizzes: { type: Array, default: () => [] },
  quizSubmissions: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['go-tab'])

const items = computed(() => {
  const a = props.assignments.map((x) => {
    const subs = props.submissions.filter((s) => s.assignment_id === x.id && s.submitted_at)
    return {
      id: x.id,
      kind: 'assignment',
      title: x.title,
      due_date: x.due_date,
      visible: isWorkVisibleToStudents(x),
      submitted: subs.length,
      pending: subs.filter((s) => s.score == null).length,
    }
  })
  const q = props.quizzes.map((x) => {
    const subs = props.quizSubmissions.filter((s) => s.quiz_id === x.id && s.submitted_at)
    return {
      id: x.id,
      kind: 'quiz',
      title: x.title,
      due_date: x.due_date,
      visible: isWorkVisibleToStudents(x),
      submitted: subs.length,
      pending: subs.filter((s) => !s.is_graded).length,
    }
  })
  return [...a, ...q]
})

const totalPending = computed(() => items.value.reduce((sum, i) => sum + i.pending, 0))
const hasWork = computed(() => items.value.length > 0)

const pendingItems = computed(() =>
  items.value.filter((i) => i.pending > 0).sort((a, b) => b.pending - a.pending)
)

const pageSize = 4
const page = ref(1)
const totalPages = computed(() => Math.max(1, Math.ceil(pendingItems.value.length / pageSize)))
const pagedPending = computed(() => {
  const start = (page.value - 1) * pageSize
  return pendingItems.value.slice(start, start + pageSize)
})
watch(totalPages, (n) => {
  if (page.value > n) page.value = n
})

const dueSoonMissing = computed(() => {
  const now = new Date()
  return items.value
    .filter((i) => i.visible && i.due_date)
    .map((i) => {
      const due = new Date(i.due_date)
      return {
        ...i,
        due,
        daysLeft: Math.ceil((due - now) / (1000 * 60 * 60 * 24)),
        missing: Math.max(0, props.memberCount - i.submitted),
      }
    })
    .filter((i) => i.due >= now && i.daysLeft <= 3 && i.missing > 0)
    .sort((a, b) => a.due - b.due)
    .slice(0, 4)
})

const linkFor = (i) =>
  i.kind === 'quiz'
    ? { name: 'teacher-quiz-detail', params: { id: props.classroomId, quizId: i.id } }
    : { name: 'teacher-assignment-detail', params: { id: props.classroomId, assignmentId: i.id } }

const percent = (i) => {
  if (!props.memberCount) return 0
  return Math.min(100, Math.round((i.submitted / props.memberCount) * 100))
}

const fmtDate = (d) =>
  new Date(d).toLocaleDateString('th-TH', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  })

const dueText = (daysLeft) => {
  if (daysLeft <= 0) return 'วันนี้!'
  if (daysLeft === 1) return 'พรุ่งนี้!'
  return `อีก ${daysLeft} วัน`
}

const assignmentTotal = computed(() => props.assignments.length)
const quizTotal = computed(() => props.quizzes.length)
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
    <!-- Loading -->
    <div v-if="loading" class="grid grid-cols-1 sm:grid-cols-3 gap-4 animate-pulse">
      <div class="sm:col-span-2 h-[196px] border-3 border-dark rounded-2xl bg-white" />
      <div class="grid grid-cols-3 sm:grid-cols-1 gap-2">
        <div class="h-[60px] border-3 border-dark rounded-2xl bg-white" />
        <div class="h-[60px] border-3 border-dark rounded-2xl bg-white" />
        <div class="h-[60px] border-3 border-dark rounded-2xl bg-white" />
      </div>
    </div>

    <template v-else>
      <!-- ===== แถวสรุป ===== -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <!-- การ์ดใหญ่: รอตรวจ -->
        <button
          type="button"
          class="sm:col-span-2 text-left border-3 border-dark rounded-2xl p-5
                 shadow-offset hover:-translate-y-1 hover:shadow-offset-lg transition"
          :class="totalPending > 0 ? 'bg-[#ffd699]' : 'bg-[#c8e6c9]'"
          @click="emit('go-tab', 'assignments')"
        >
          <div class="flex items-center gap-2 mb-3">
            <BellRing v-if="totalPending > 0" :size="22" :stroke-width="2.5" />
            <PartyPopper v-else :size="22" :stroke-width="2.5" />
            <span class="font-mali font-bold text-[16px]">
              {{ totalPending > 0 ? 'รอตรวจ' : 'ตรวจครบแล้ว' }}
            </span>
          </div>

          <div class="flex items-end gap-2 tabular-nums">
            <span class="text-[44px] sm:text-[48px] leading-none font-bold">{{ totalPending }}</span>
            <span class="text-[18px] leading-none font-bold text-dark/65 mb-1">ชิ้น</span>
          </div>

          <p class="text-[13px] mt-3 font-medium flex items-center gap-1.5 text-dark">
            <template v-if="!hasWork">ยังไม่ได้สร้างงานในห้องนี้</template>
            <template v-else-if="totalPending > 0">
              ไปที่แท็บการบ้านเพื่อเริ่มตรวจ
              <ArrowRight :size="14" :stroke-width="3" />
            </template>
            <template v-else>ไม่มีงานค้างตรวจ เยี่ยมมาก!</template>
          </p>
        </button>

        <!-- การ์ดเล็ก (ปุ่มลัดไปยังแท็บ) -->
        <div class="grid grid-cols-3 sm:grid-cols-1 gap-2 sm:gap-3.5">
          <button
            type="button"
            class="bg-white border-3 border-dark rounded-2xl px-1 sm:px-3.5 py-3 flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center sm:text-left
                   shadow-offset-sm hover:-translate-y-1 hover:shadow-offset transition"
            @click="emit('go-tab', 'members')"
          >
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-[#f8bbd0] flex items-center justify-center">
              <Users :size="18" :stroke-width="2.5" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-[20px] sm:text-[22px] leading-none font-bold tabular-nums">{{ memberCount }}</p>
              <p class="text-[12px] text-gray mt-1">นักเรียน</p>
            </div>
            <ChevronRight :size="16" :stroke-width="2.5" class="shrink-0 text-gray hidden sm:block" />
          </button>

          <button
            type="button"
            class="bg-white border-3 border-dark rounded-2xl px-1 sm:px-3.5 py-3 flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center sm:text-left
                   shadow-offset-sm hover:-translate-y-1 hover:shadow-offset transition"
            @click="emit('go-tab', 'assignments')"
          >
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-[#bbdefb] flex items-center justify-center">
              <ClipboardList :size="18" :stroke-width="2.5" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-[20px] sm:text-[22px] leading-none font-bold tabular-nums">{{ assignmentTotal }}</p>
              <p class="text-[12px] text-gray mt-1">การบ้าน</p>
            </div>
            <ChevronRight :size="16" :stroke-width="2.5" class="shrink-0 text-gray hidden sm:block" />
          </button>

          <button
            type="button"
            class="bg-white border-3 border-dark rounded-2xl px-1 sm:px-3.5 py-3 flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center sm:text-left
                   shadow-offset-sm hover:-translate-y-1 hover:shadow-offset transition"
            @click="emit('go-tab', 'assignments')"
          >
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-purple-light flex items-center justify-center">
              <FileQuestion :size="18" :stroke-width="2.5" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-[20px] sm:text-[22px] leading-none font-bold tabular-nums">{{ quizTotal }}</p>
              <p class="text-[12px] text-gray mt-1">Quiz</p>
            </div>
            <ChevronRight :size="16" :stroke-width="2.5" class="shrink-0 text-gray hidden sm:block" />
          </button>
        </div>
      </div>

      <!-- ยังไม่มีงานเลย -->
      <div
        v-if="!hasWork"
        class="mt-8 bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-[13.5px] text-gray flex flex-col items-center gap-3"
      >
        <ClipboardList :size="26" :stroke-width="2.5" />
        ยังไม่ได้มอบหมายงานในห้องนี้
        <button
          type="button"
          class="border-3 border-dark rounded-xl px-4 py-2 bg-orange text-dark font-bold
                 shadow-offset-sm hover:-translate-y-0.5 transition"
          @click="emit('go-tab', 'assignments')"
        >
          ไปสร้างงานแรก
        </button>
      </div>

      <template v-else>
        <!-- ===== งานที่ต้องตรวจ ===== -->
        <section class="mt-8">
          <h3 class="font-mali font-bold text-[17px] mb-3 flex items-center gap-2">
            <BellRing :size="20" :stroke-width="2.5" />
            งานที่ต้องตรวจ
            <span
              v-if="pendingItems.length"
              class="font-mono text-[12px] bg-orange border-2 border-dark rounded-full px-2 py-0.5 tabular-nums"
            >
              {{ pendingItems.length }}
            </span>
          </h3>

          <div
            v-if="pendingItems.length === 0"
            class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-[13.5px] text-gray flex flex-col items-center gap-2"
          >
            <PartyPopper :size="26" :stroke-width="2.5" class="text-purple-dark" />
            ไม่มีงานรอตรวจ
          </div>

          <template v-else>
            <ul class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <li v-for="i in pagedPending" :key="i.kind + i.id">
                <router-link
                  :to="linkFor(i)"
                  class="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 sm:flex sm:gap-3 border-3 border-dark rounded-2xl px-3.5 py-3 bg-white
                         shadow-offset-sm hover:-translate-y-1 hover:shadow-offset transition"
                >
                  <div
                    class="row-span-2 w-10 h-10 shrink-0 rounded-xl border-3 border-dark flex items-center justify-center"
                    :class="i.kind === 'quiz' ? 'bg-purple-light' : 'bg-[#bbdefb]'"
                  >
                    <FileQuestion v-if="i.kind === 'quiz'" :size="20" :stroke-width="2.5" />
                    <ClipboardList v-else :size="20" :stroke-width="2.5" />
                  </div>

                  <div class="col-span-2 min-w-0 flex-1">
                    <p class="font-semibold text-[14px] text-dark line-clamp-2 [overflow-wrap:anywhere]">{{ i.title }}</p>
                    <div class="flex items-center gap-2 mt-1.5">
                      <div class="flex-1 h-2.5 border-2 border-dark rounded-full bg-white overflow-hidden">
                        <div class="h-full bg-green-dark transition-all duration-500" :style="{ width: percent(i) + '%' }" />
                      </div>
                      <span class="shrink-0 text-[11.5px] text-gray tabular-nums">ส่งแล้ว {{ i.submitted }}/{{ memberCount }}</span>
                    </div>
                  </div>

                  <span class="justify-self-start shrink-0 font-mono text-[11.5px] font-bold border-2 border-dark rounded-lg px-2 py-1 bg-orange text-dark tabular-nums">
                    รอตรวจ {{ i.pending }}
                  </span>
                  <ChevronRight :size="18" :stroke-width="3" class="shrink-0 group-hover:translate-x-0.5 transition" />
                </router-link>
              </li>
            </ul>

            <!-- เปลี่ยนหน้า -->
            <div v-if="totalPages > 1" class="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                aria-label="หน้าก่อนหน้า"
                :disabled="page === 1"
                class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark bg-white flex items-center justify-center
                       hover:bg-gray-light hover:-translate-y-0.5 disabled:opacity-40 disabled:pointer-events-none transition"
                @click="page--"
              >
                <ChevronLeft :size="16" :stroke-width="3" />
              </button>

              <button
                v-for="p in totalPages"
                :key="p"
                type="button"
                :aria-current="p === page ? 'page' : undefined"
                class="min-w-[44px] h-11 sm:min-w-[40px] sm:h-10 px-2 rounded-lg border-2 border-dark text-[13px] font-bold tabular-nums transition"
                :class="p === page
                  ? 'bg-orange text-dark shadow-offset-xs'
                  : 'bg-white text-dark hover:bg-gray-light hover:-translate-y-0.5'"
                @click="page = p"
              >
                {{ p }}
              </button>

              <button
                type="button"
                aria-label="หน้าถัดไป"
                :disabled="page === totalPages"
                class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark bg-white flex items-center justify-center
                       hover:bg-gray-light hover:-translate-y-0.5 disabled:opacity-40 disabled:pointer-events-none transition"
                @click="page++"
              >
                <ChevronRight :size="16" :stroke-width="3" />
              </button>
            </div>
          </template>
        </section>

        <!-- ===== ใกล้ครบกำหนด แต่ยังมีคนไม่ส่ง ===== -->
        <section v-if="dueSoonMissing.length" class="mt-8">
          <h3 class="font-mali font-bold text-[17px] mb-3 flex items-center gap-2">
            <Hourglass :size="20" :stroke-width="2.5" />
            ใกล้ครบกำหนด ยังมีคนไม่ส่ง
          </h3>

          <ul class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <li v-for="i in dueSoonMissing" :key="i.kind + i.id">
              <router-link
                :to="linkFor(i)"
                class="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 sm:flex sm:gap-3 border-3 border-dark rounded-2xl px-3.5 py-3 bg-[#fff0d6]
                       shadow-offset-sm hover:-translate-y-1 hover:shadow-offset transition"
              >
                <div class="row-span-2 w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-[#ffd699] flex items-center justify-center">
                  <FileQuestion v-if="i.kind === 'quiz'" :size="20" :stroke-width="2.5" />
                  <ClipboardList v-else :size="20" :stroke-width="2.5" />
                </div>

                <div class="col-span-2 min-w-0 flex-1">
                  <p class="font-semibold text-[14px] text-dark line-clamp-2 [overflow-wrap:anywhere]">{{ i.title }}</p>
                  <p class="text-[12px] text-dark/70 mt-0.5 tabular-nums">
                    กำหนดส่ง {{ fmtDate(i.due_date) }} · ยังไม่ส่ง {{ i.missing }} คน
                  </p>
                </div>

                <span class="justify-self-start shrink-0 font-mono text-[11.5px] font-bold border-2 border-dark rounded-lg px-2 py-1 bg-orange text-dark flex items-center gap-1 whitespace-nowrap">
                  <Flame :size="12" :stroke-width="3" />
                  {{ dueText(i.daysLeft) }}
                </span>
                <ChevronRight :size="18" :stroke-width="3" class="shrink-0 group-hover:translate-x-0.5 transition" />
              </router-link>
            </li>
          </ul>
        </section>
      </template>
    </template>
  </div>
</template>
