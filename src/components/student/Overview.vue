<script setup>
import { ref, computed, watch } from 'vue'
import {
  Users, ClipboardList, CheckCircle2, PartyPopper,
  AlertTriangle, CalendarClock, FileQuestion, ChevronRight, ChevronLeft, ArrowRight,
} from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  memberCount: { type: Number, default: 0 },
  assignmentCount: { type: Number, default: 0 },
  submittedCount: { type: Number, default: 0 },
  dueSoonCount: { type: Number, default: 0 },
  submittedLabel: { type: String, default: 'ส่งแล้ว' },
  loading: { type: Boolean, default: false },
  upcomingAssignments: { type: Array, default: () => [] },
})

const emit = defineEmits(['go-tab'])

const progressPercent = computed(() => {
  if (!props.assignmentCount) return 0
  return Math.min(100, Math.round((props.submittedCount / props.assignmentCount) * 100))
})

const remaining = computed(() => Math.max(0, props.assignmentCount - props.submittedCount))

const cheerText = computed(() => {
  if (props.assignmentCount === 0) return 'ยังไม่มีงานในห้องนี้'
  if (remaining.value === 0) return 'ส่งครบทุกงานแล้ว เก่งที่สุด!'
  if (progressPercent.value >= 60) return `เหลืออีก ${remaining.value} งาน ใกล้แล้ว สู้ ๆ!`
  return `เหลืออีก ${remaining.value} งาน ค่อย ๆ ทำไปทีละชิ้นนะ`
})

// แยกกลุ่มตาม daysLeft
const overdue = computed(() => props.upcomingAssignments.filter((a) => a.daysLeft <= 0))
const upcoming = computed(() =>
  props.upcomingAssignments.filter((a) => a.daysLeft > 0).sort((a, b) => a.daysLeft - b.daysLeft)
)

// --- แบ่งหน้า (หน้าละ 4 ใบ = 2 แถว x 2 คอลัมน์) ---
const pageSize = 4

const overduePage = ref(1)
const upcomingPage = ref(1)

const overdueTotalPages = computed(() => Math.max(1, Math.ceil(overdue.value.length / pageSize)))
const upcomingTotalPages = computed(() => Math.max(1, Math.ceil(upcoming.value.length / pageSize)))

const pagedOverdue = computed(() => {
  const start = (overduePage.value - 1) * pageSize
  return overdue.value.slice(start, start + pageSize)
})
const pagedUpcoming = computed(() => {
  const start = (upcomingPage.value - 1) * pageSize
  return upcoming.value.slice(start, start + pageSize)
})

watch(overdueTotalPages, (n) => {
  if (overduePage.value > n) overduePage.value = n
})
watch(upcomingTotalPages, (n) => {
  if (upcomingPage.value > n) upcomingPage.value = n
})

const linkFor = (a) =>
  a.kind === 'quiz'
    ? { name: 'student-quiz-detail', params: { id: props.classroomId, quizId: a.id } }
    : { name: 'student-assignment-detail', params: { id: props.classroomId, assignmentId: a.id } }

const timeText = (a) => {
  if (a.daysLeft < 0) return `เลยมา ${Math.abs(a.daysLeft)} วัน`
  if (a.daysLeft === 0) return 'ครบกำหนดแล้ว'
  if (a.daysLeft === 1) return 'พรุ่งนี้!'
  return `อีก ${a.daysLeft} วัน`
}

const urgencyClass = (a) => {
  if (a.daysLeft <= 0) return { card: 'bg-[#ffe0e0]', chip: 'bg-danger text-white', icon: 'bg-[#ffb4b4]' }
  if (a.daysLeft <= 2) return { card: 'bg-[#fff0d6]', chip: 'bg-orange text-dark', icon: 'bg-[#ffd699]' }
  return { card: 'bg-white', chip: 'bg-purple-light text-dark', icon: 'bg-purple-light' }
}
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
    <!-- Loading -->
    <div v-if="loading" class="grid grid-cols-1 sm:grid-cols-3 gap-4 animate-pulse">
      <div class="sm:col-span-2 h-[168px] border-3 border-dark rounded-2xl bg-white" />
      <div class="grid grid-cols-2 sm:grid-cols-1 gap-4">
        <div class="h-[76px] border-3 border-dark rounded-2xl bg-white" />
        <div class="h-[76px] border-3 border-dark rounded-2xl bg-white" />
      </div>
    </div>

    <template v-else>
      <!-- ===== แถวสรุป ===== -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <!-- การ์ดความคืบหน้า -->
        <button
          type="button"
          class="sm:col-span-2 text-left bg-[#c8e6c9] border-3 border-dark rounded-2xl p-5
                 shadow-offset hover:-translate-y-1 hover:shadow-offset-lg transition"
          @click="emit('go-tab', 'assignments')"
        >
          <div class="flex items-center justify-between gap-2 mb-3">
            <div class="flex items-center gap-2">
              <CheckCircle2 :size="22" :stroke-width="2.5" />
              <span class="font-mali font-bold text-[16px]">{{ submittedLabel }}</span>
            </div>
            <span class="inline-flex items-center gap-1 text-[12px] font-bold text-dark/80">
              ดูงานทั้งหมด
              <ArrowRight :size="14" :stroke-width="2.5" />
            </span>
          </div>

          <div class="flex items-end gap-2 tabular-nums">
            <span class="text-[40px] sm:text-[48px] leading-none font-bold">{{ submittedCount }}</span>
            <span class="text-[18px] sm:text-[22px] leading-none font-bold text-dark/55 mb-1">/ {{ assignmentCount }}</span>
            <span class="ml-auto font-mono text-[12px] sm:text-[13px] font-bold border-2 border-dark bg-white rounded-lg px-2.5 py-1">
              {{ progressPercent }}%
            </span>
          </div>

          <div class="mt-4 h-4 border-3 border-dark rounded-full bg-white overflow-hidden">
            <div
              class="h-full bg-green-dark transition-all duration-500"
              :style="{ width: progressPercent + '%' }"
            />
          </div>

          <p class="text-[12.5px] sm:text-[13px] mt-3 font-medium text-dark">{{ cheerText }}</p>
        </button>

        <!-- การ์ดเล็ก 2 ใบซ้อนกัน (ปุ่มลัดไปยังแท็บ) -->
        <div class="grid grid-cols-2 sm:grid-cols-1 gap-4">
          <button
            type="button"
            class="bg-white border-3 border-dark rounded-2xl px-2.5 sm:px-4 py-3 flex items-center gap-2 sm:gap-3 text-left
                   shadow-offset hover:-translate-y-1 hover:shadow-offset-lg transition"
            @click="emit('go-tab', 'assignments')"
          >
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-[#bbdefb] flex items-center justify-center">
              <ClipboardList :size="20" :stroke-width="2.5" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-[22px] leading-none font-bold tabular-nums">{{ assignmentCount }}</p>
              <p class="text-[12px] text-gray mt-1">งานทั้งหมด</p>
            </div>
            <ChevronRight :size="16" :stroke-width="2.5" class="shrink-0 text-gray hidden sm:block" />
          </button>

          <button
            type="button"
            class="bg-white border-3 border-dark rounded-2xl px-2.5 sm:px-4 py-3 flex items-center gap-2 sm:gap-3 text-left
                   shadow-offset hover:-translate-y-1 hover:shadow-offset-lg transition"
            @click="emit('go-tab', 'members')"
          >
            <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-[#f8bbd0] flex items-center justify-center">
              <Users :size="20" :stroke-width="2.5" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-[22px] leading-none font-bold tabular-nums">{{ memberCount }}</p>
              <p class="text-[12px] text-gray mt-1">สมาชิก</p>
            </div>
            <ChevronRight :size="16" :stroke-width="2.5" class="shrink-0 text-gray hidden sm:block" />
          </button>
        </div>
      </div>

      <!-- ===== รายการงาน ===== -->
      <div class="mt-8">
        <!-- ยังไม่มีงานเลย -->
        <div
          v-if="assignmentCount === 0"
          class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-[13.5px] text-gray flex flex-col items-center gap-2"
        >
          <ClipboardList :size="26" :stroke-width="2.5" />
          ครูยังไม่ได้มอบหมายงานในห้องนี้
        </div>

        <!-- ไม่มีงานค้างแล้ว -->
        <div
          v-else-if="upcomingAssignments.length === 0"
          class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-[13.5px] text-gray flex flex-col items-center gap-3"
        >
          <PartyPopper :size="26" :stroke-width="2.5" class="text-purple-dark" />
          <span>ไม่มีงานค้างที่ใกล้กำหนดส่งแล้ว เก่งมาก!</span>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 border-2 border-dark rounded-xl px-4 py-2 bg-purple-light text-dark font-bold text-[13px] shadow-offset-sm hover:-translate-y-0.5 transition"
            @click="emit('go-tab', 'assignments')"
          >
            ดูงานทั้งหมด
            <ArrowRight :size="14" :stroke-width="2.5" />
          </button>
        </div>

        <template v-else>
          <!-- กลุ่ม: เลยกำหนด -->
          <section v-if="overdue.length" class="mb-8">
            <div class="flex items-center justify-between gap-3 mb-3 flex-wrap">
              <h3 class="font-mali font-bold text-[17px] flex items-center gap-2">
                <AlertTriangle :size="20" :stroke-width="2.5" class="text-danger" />
                เลยกำหนดแล้ว
                <span class="font-mono text-[12px] bg-danger text-white border-2 border-dark rounded-full px-2 py-0.5 tabular-nums">
                  {{ overdue.length }}
                </span>
              </h3>
              <button
                type="button"
                class="inline-flex items-center gap-1 text-[12.5px] font-bold text-purple-dark hover:underline"
                @click="emit('go-tab', 'assignments')"
              >
                ดูงานทั้งหมด
                <ArrowRight :size="13" :stroke-width="2.5" />
              </button>
            </div>

            <ul class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <li v-for="a in pagedOverdue" :key="`${a.kind}-${a.id}`">
                <router-link
                  :to="linkFor(a)"
                  class="group grid grid-cols-[auto_minmax(0,1fr)_auto] lg:flex items-center gap-x-3 gap-y-2 border-3 border-dark rounded-2xl px-3.5 py-3
                         shadow-offset-sm hover:-translate-y-1 hover:shadow-offset transition"
                  :class="urgencyClass(a).card"
                >
                  <div
                    class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark flex items-center justify-center"
                    :class="urgencyClass(a).icon"
                  >
                    <FileQuestion v-if="a.kind === 'quiz'" :size="20" :stroke-width="2.5" />
                    <ClipboardList v-else :size="20" :stroke-width="2.5" />
                  </div>

                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-[14px] text-dark line-clamp-2 [overflow-wrap:anywhere]">{{ a.title }}</p>
                    <p class="text-[12px] text-dark/70 mt-0.5">กำหนดส่ง {{ a.due_date }}</p>
                  </div>

                  <span class="col-start-2 row-start-2 justify-self-start shrink-0 inline-flex items-center gap-1 border-2 border-dark rounded-xl px-2 py-1 text-[11px] font-mono font-bold whitespace-nowrap"
                    :class="urgencyClass(a).chip">
                    {{ timeText(a) }}
                  </span>
                  <ChevronRight :size="18" :stroke-width="2.5" class="col-start-3 row-start-1 shrink-0 text-dark group-hover:translate-x-0.5 transition" />
                </router-link>
              </li>
            </ul>

            <!-- เปลี่ยนหน้า: เลยกำหนด -->
            <div v-if="overdueTotalPages > 1" class="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                aria-label="หน้าก่อนหน้า (งานเลยกำหนด)"
                :disabled="overduePage === 1"
                class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark bg-white flex items-center justify-center
                       hover:bg-gray-light hover:-translate-y-0.5 disabled:opacity-40 disabled:pointer-events-none transition"
                @click="overduePage--"
              >
                <ChevronLeft :size="16" :stroke-width="3" />
              </button>

              <button
                v-for="p in overdueTotalPages"
                :key="p"
                type="button"
                :aria-current="p === overduePage ? 'page' : undefined"
                class="min-w-11 h-11 sm:min-w-10 sm:h-10 px-2 rounded-lg border-2 border-dark text-[13px] font-bold tabular-nums transition"
                :class="p === overduePage
                  ? 'bg-orange text-dark shadow-offset-xs'
                  : 'bg-white text-dark hover:bg-gray-light hover:-translate-y-0.5'"
                @click="overduePage = p"
              >
                {{ p }}
              </button>

              <button
                type="button"
                aria-label="หน้าถัดไป (งานเลยกำหนด)"
                :disabled="overduePage === overdueTotalPages"
                class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark bg-white flex items-center justify-center
                       hover:bg-gray-light hover:-translate-y-0.5 disabled:opacity-40 disabled:pointer-events-none transition"
                @click="overduePage++"
              >
                <ChevronRight :size="16" :stroke-width="3" />
              </button>
            </div>
          </section>

          <!-- กลุ่ม: ใกล้ครบกำหนด -->
          <section v-if="upcoming.length">
            <div class="flex items-center justify-between gap-3 mb-3 flex-wrap">
              <h3 class="font-mali font-bold text-[17px] flex items-center gap-2">
                <CalendarClock :size="20" :stroke-width="2.5" class="text-purple-dark" />
                ใกล้กำหนดส่ง
                <span class="font-mono text-[12px] bg-purple-light border-2 border-dark rounded-full px-2 py-0.5 tabular-nums">
                  {{ upcoming.length }}
                </span>
              </h3>
              <button
                type="button"
                class="inline-flex items-center gap-1 text-[12.5px] font-bold text-purple-dark hover:underline"
                @click="emit('go-tab', 'assignments')"
              >
                ดูงานทั้งหมด
                <ArrowRight :size="13" :stroke-width="2.5" />
              </button>
            </div>

            <ul class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <li v-for="a in pagedUpcoming" :key="`${a.kind}-${a.id}`">
                <router-link
                  :to="linkFor(a)"
                  class="group grid grid-cols-[auto_minmax(0,1fr)_auto] lg:flex items-center gap-x-3 gap-y-2 border-3 border-dark rounded-2xl px-3.5 py-3
                         shadow-offset-sm hover:-translate-y-1 hover:shadow-offset transition"
                  :class="urgencyClass(a).card"
                >
                  <div
                    class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark flex items-center justify-center"
                    :class="urgencyClass(a).icon"
                  >
                    <FileQuestion v-if="a.kind === 'quiz'" :size="20" :stroke-width="2.5" />
                    <ClipboardList v-else :size="20" :stroke-width="2.5" />
                  </div>

                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-[14px] text-dark line-clamp-2 [overflow-wrap:anywhere]">{{ a.title }}</p>
                    <p class="text-[12px] text-gray mt-0.5">กำหนดส่ง {{ a.due_date }}</p>
                  </div>

                  <span class="col-start-2 row-start-2 justify-self-start shrink-0 inline-flex items-center gap-1 border-2 border-dark rounded-xl px-2 py-1 text-[11px] font-mono font-bold whitespace-nowrap"
                    :class="urgencyClass(a).chip">
                    {{ timeText(a) }}
                  </span>
                  <ChevronRight :size="18" :stroke-width="2.5" class="col-start-3 row-start-1 shrink-0 text-dark group-hover:translate-x-0.5 transition" />
                </router-link>
              </li>
            </ul>

            <!-- เปลี่ยนหน้า: ใกล้กำหนดส่ง -->
            <div v-if="upcomingTotalPages > 1" class="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                aria-label="หน้าก่อนหน้า (งานใกล้กำหนดส่ง)"
                :disabled="upcomingPage === 1"
                class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark bg-white flex items-center justify-center
                       hover:bg-gray-light hover:-translate-y-0.5 disabled:opacity-40 disabled:pointer-events-none transition"
                @click="upcomingPage--"
              >
                <ChevronLeft :size="16" :stroke-width="3" />
              </button>

              <button
                v-for="p in upcomingTotalPages"
                :key="p"
                type="button"
                :aria-current="p === upcomingPage ? 'page' : undefined"
                class="min-w-11 h-11 sm:min-w-10 sm:h-10 px-2 rounded-lg border-2 border-dark text-[13px] font-bold tabular-nums transition"
                :class="p === upcomingPage
                  ? 'bg-orange text-dark shadow-offset-xs'
                  : 'bg-white text-dark hover:bg-gray-light hover:-translate-y-0.5'"
                @click="upcomingPage = p"
              >
                {{ p }}
              </button>

              <button
                type="button"
                aria-label="หน้าถัดไป (งานใกล้กำหนดส่ง)"
                :disabled="upcomingPage === upcomingTotalPages"
                class="w-11 h-11 sm:w-10 sm:h-10 rounded-lg border-2 border-dark bg-white flex items-center justify-center
                       hover:bg-gray-light hover:-translate-y-0.5 disabled:opacity-40 disabled:pointer-events-none transition"
                @click="upcomingPage++"
              >
                <ChevronRight :size="16" :stroke-width="3" />
              </button>
            </div>
          </section>
        </template>
      </div>
    </template>
  </div>
</template>
