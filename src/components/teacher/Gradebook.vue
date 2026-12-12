<script setup>
import { ref, computed } from 'vue'
import { buildGradebook, downloadGradebookCsv } from '../../lib/gradebook.js'
import { toast } from '../../composables/useToast.js'
import {
  Table2, Download, Search, X, ClipboardList, FileQuestion,
  Users, TrendingUp, CheckCircle2,
} from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  classroomName: { type: String, default: '' },
  members: { type: Array, default: () => [] },
  assignments: { type: Array, default: () => [] },
  submissions: { type: Array, default: () => [] },
  quizzes: { type: Array, default: () => [] },
  quizSubmissions: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
})

const searchQuery = ref('')
const kindFilter = ref('all') // 'all' | 'assignment' | 'quiz'

const FILTERS = [
  { id: 'all', label: 'ทั้งหมด', icon: null },
  { id: 'assignment', label: 'การบ้าน', icon: ClipboardList },
  { id: 'quiz', label: 'Quiz', icon: FileQuestion },
]

const gradebook = computed(() =>
  buildGradebook({
    members: props.members,
    assignments: props.assignments,
    submissions: props.submissions,
    quizzes: props.quizzes,
    quizSubmissions: props.quizSubmissions,
    kindFilter: kindFilter.value,
  })
)

const filteredRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return gradebook.value.rows
  return gradebook.value.rows.filter((r) => r.fullName.toLowerCase().includes(q))
})

function workRouteFor(col) {
  return col.kind === 'quiz'
    ? { name: 'teacher-quiz-detail', params: { id: props.classroomId, quizId: col.id } }
    : { name: 'teacher-assignment-detail', params: { id: props.classroomId, assignmentId: col.id } }
}

function cellToneClass(cell) {
  if (cell.status === 'graded') {
    const ratio = cell.maxScore > 0 ? cell.score / cell.maxScore : 1
    if (ratio >= 0.8) return 'bg-green-50 text-green-dark font-bold'
    if (ratio < 0.5) return 'bg-red-50 text-danger-text font-bold'
    return 'bg-white text-dark font-semibold'
  }
  if (cell.status === 'pending') return 'bg-[#fff0d6] text-dark font-semibold'
  if (cell.status === 'missing') return 'bg-red-50 text-danger-text font-semibold'
  return 'bg-white text-gray'
}

function percentToneClass(pct) {
  if (pct === null) return 'bg-gray-light text-gray'
  if (pct >= 80) return 'bg-[#c8e6c9] text-green-dark'
  if (pct >= 50) return 'bg-[#fff0d6] text-dark'
  return 'bg-[#ffcdd2] text-danger-text'
}

function handleExportCsv() {
  if (gradebook.value.rows.length === 0) {
    toast.error('ยังไม่มีรายชื่อนักเรียนสำหรับส่งออก')
    return
  }
  downloadGradebookCsv({
    classroomName: props.classroomName,
    columns: gradebook.value.columns,
    rows: filteredRows.value,
    summary: gradebook.value.summary,
  })
  toast.success('ดาวน์โหลดไฟล์สมุดคะแนน CSV เรียบร้อยแล้ว (เปิดใน Excel ได้ทันที)')
}
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-5">
    <!-- หัวข้อ + ปุ่ม Export CSV -->
    <div class="flex items-center justify-between gap-3 flex-wrap">
      <div>
        <h2 class="font-mali text-xl font-bold text-dark flex items-center gap-2">
          <Table2 :size="21" :stroke-width="2.5" />
          สมุดคะแนนทั้งห้อง
        </h2>
        <p class="text-[12.5px] text-gray mt-0.5">
          แสดงเฉพาะงานและแบบทดสอบที่เผยแพร่แล้ว · คลิกชื่อนักเรียนหรือชื่องานเพื่อเข้าไปตรวจได้ทันที
        </p>
      </div>

      <button type="button" @click="handleExportCsv" :disabled="loading || gradebook.rows.length === 0"
        class="inline-flex min-h-[44px] sm:min-h-0 items-center gap-2 border-2 border-dark rounded-xl px-4 py-2 font-bold text-[13px]
               bg-[#c8e6c9] text-dark shadow-offset-sm hover:-translate-y-0.5 hover:bg-green-200 transition disabled:opacity-40 disabled:pointer-events-none">
        <Download :size="15" :stroke-width="2.5" />
        ส่งออก CSV (Excel)
      </button>
    </div>

    <!-- การ์ดสรุป 3 ช่อง -->
    <div v-if="!loading" class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div class="bg-white border-3 border-dark rounded-2xl px-4 py-3 flex items-center gap-3 shadow-offset-sm">
        <div class="w-10 h-10 shrink-0 rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center">
          <TrendingUp :size="18" :stroke-width="2.5" />
        </div>
        <div class="min-w-0">
          <p class="text-[20px] leading-none font-bold font-mono tabular-nums text-dark">
            {{ gradebook.summary.classAvgPercent !== null ? `${gradebook.summary.classAvgPercent}%` : '-' }}
          </p>
          <p class="text-[12px] text-gray mt-1">คะแนนเฉลี่ยทั้งห้อง</p>
        </div>
      </div>

      <div class="bg-white border-3 border-dark rounded-2xl px-4 py-3 flex items-center gap-3 shadow-offset-sm">
        <div class="w-10 h-10 shrink-0 rounded-xl border-2 border-dark bg-[#c8e6c9] flex items-center justify-center">
          <CheckCircle2 :size="18" :stroke-width="2.5" />
        </div>
        <div class="min-w-0">
          <p class="text-[20px] leading-none font-bold font-mono tabular-nums text-dark">
            {{ gradebook.summary.submissionRate }}%
          </p>
          <p class="text-[12px] text-gray mt-1">อัตราการส่งงานรวม</p>
        </div>
      </div>

      <div class="bg-white border-3 border-dark rounded-2xl px-4 py-3 flex items-center gap-3 shadow-offset-sm">
        <div class="w-10 h-10 shrink-0 rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center">
          <Users :size="18" :stroke-width="2.5" />
        </div>
        <div class="min-w-0">
          <p class="text-[20px] leading-none font-bold font-mono tabular-nums text-dark">
            {{ gradebook.summary.studentCount }} คน · {{ gradebook.summary.workCount }} ชิ้น
          </p>
          <p class="text-[12px] text-gray mt-1">คะแนนเต็มรวม {{ gradebook.summary.totalMaxScore }} คะแนน</p>
        </div>
      </div>
    </div>

    <!-- แถบค้นหา + กรองประเภท -->
    <div class="flex items-center justify-between gap-3 flex-wrap">
      <div class="grid w-full grid-cols-3 sm:inline-flex sm:w-auto items-center gap-0.5 p-1 bg-white border-2 border-dark rounded-xl shadow-offset-xs">
        <button v-for="f in FILTERS" :key="f.id" type="button" @click="kindFilter = f.id"
          class="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-3.5 py-1.5 min-h-[44px] sm:min-h-0 rounded-lg text-[12.5px] font-bold transition"
          :class="kindFilter === f.id ? 'bg-dark text-white' : 'text-gray hover:bg-gray-light hover:text-dark'">
          <component :is="f.icon" v-if="f.icon" :size="13" :stroke-width="2.5" />
          {{ f.label }}
        </button>
      </div>

      <div class="relative w-full sm:w-[240px]">
        <Search :size="15" :stroke-width="2.5" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none" />
        <input v-model="searchQuery" type="text" placeholder="ค้นหาชื่อนักเรียน..." aria-label="ค้นหาชื่อนักเรียนในสมุดคะแนน"
          class="w-full min-h-[44px] sm:min-h-0 pl-9 pr-9 py-2 rounded-xl border-2 border-dark bg-white text-[13px] text-dark
                 placeholder:text-gray outline-none focus:bg-purple-light/20 transition" />
        <button v-if="searchQuery" type="button" @click="searchQuery = ''" aria-label="ล้างคำค้นหา"
          class="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center hover:bg-orange transition">
          <X :size="13" :stroke-width="3" />
        </button>
      </div>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading" class="h-64 bg-white border-3 border-dark rounded-2xl animate-pulse" />

    <!-- Empty states -->
    <div v-else-if="gradebook.rows.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px] [overflow-wrap:anywhere]">
      ยังไม่มีนักเรียนในห้องนี้
    </div>

    <div v-else-if="gradebook.columns.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px] [overflow-wrap:anywhere]">
      ยังไม่มีงานหรือแบบทดสอบที่เผยแพร่แล้วในหมวดหมู่นี้
    </div>

    <div v-else-if="filteredRows.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px] [overflow-wrap:anywhere]">
      ไม่พบนักเรียนที่ตรงกับ "{{ searchQuery }}"
    </div>

    <!-- ตารางสมุดคะแนน -->
    <div v-else class="bg-white border-3 border-dark rounded-2xl shadow-offset overflow-hidden">
      <p class="sm:hidden text-[12px] text-gray px-3 py-2 border-b-2 border-dark">
        เลื่อนตารางซ้ายขวาเพื่อดูคะแนนแต่ละงาน
      </p>
      <div class="overflow-x-auto overscroll-x-contain scroll-pl-[112px] sm:scroll-pl-[180px] sm:scroll-pr-[115px]"
        tabindex="0" role="region" aria-label="ตารางคะแนนของนักเรียน">
        <table class="w-full border-collapse text-[12.5px]">
          <thead>
            <tr class="bg-purple-light/50 border-b-3 border-dark text-dark">
              <th scope="col"
                class="sticky left-0 z-10 bg-purple-light text-left px-2 sm:px-3.5 py-3 font-mali font-bold text-[13px] min-w-[112px] sm:min-w-[180px] border-r-2 border-dark">
                นักเรียน ({{ filteredRows.length }})
              </th>
              <th v-for="col in gradebook.columns" :key="col.key" scope="col"
                class="px-3 py-2.5 text-center min-w-[116px] max-w-[160px] border-r border-dark/20 align-top">
                <router-link :to="workRouteFor(col)" class="group block hover:text-purple-dark transition">
                  <span class="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border border-dark/50 mb-1"
                    :class="col.kind === 'quiz' ? 'bg-purple-light' : 'bg-[#fff0d6]'">
                    {{ col.kind === 'quiz' ? 'Quiz' : 'การบ้าน' }}
                  </span>
                  <span class="block font-bold text-[12px] leading-snug line-clamp-2 [overflow-wrap:anywhere] group-hover:underline" :title="col.title">
                    {{ col.title }}
                  </span>
                  <span class="block text-[10.5px] font-mono text-gray mt-0.5 tabular-nums">
                    เต็ม {{ col.maxScore }}
                  </span>
                </router-link>
              </th>
              <th scope="col"
                class="sm:sticky sm:right-0 sm:z-10 bg-purple-light text-center px-1 sm:px-3.5 py-3 font-mali font-bold text-[12px] sm:text-[13px] min-w-[76px] sm:min-w-[115px] border-l-2 border-dark">
                คะแนนรวม
              </th>
            </tr>
          </thead>

          <tbody class="divide-y divide-dark/15">
            <tr v-for="row in filteredRows" :key="row.studentId" class="hover:bg-gray-light/40 transition">
              <!-- คอลัมน์ชื่อนักเรียน (Sticky Left) -->
              <td class="sticky left-0 z-10 bg-white px-2 sm:px-3.5 py-2.5 border-r-2 border-dark">
                <router-link :to="{ name: 'teacher-student-overview', params: { id: classroomId, studentId: row.studentId } }"
                  class="flex items-center gap-2.5 group min-h-[44px] sm:min-h-0 max-w-[94px] sm:max-w-[220px]">
                  <span class="w-8 h-8 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-purple-light hidden sm:flex items-center justify-center font-mali font-bold text-[11px]">
                    <img v-if="row.img" :src="row.img" class="w-full h-full object-cover" alt="" />
                    <span v-else>{{ row.initials }}</span>
                  </span>
                  <span class="font-semibold text-[13px] text-dark line-clamp-3 sm:line-clamp-2 [overflow-wrap:anywhere] group-hover:text-purple-dark group-hover:underline">
                    {{ row.fullName }}
                  </span>
                </router-link>
              </td>

              <!-- ช่องคะแนนรายชิ้นงาน -->
              <td v-for="(cell, ci) in row.cells" :key="gradebook.columns[ci].key"
                class="px-2.5 py-2.5 text-center border-r border-dark/15 font-mono tabular-nums"
                :class="cellToneClass(cell)">
                <router-link :to="workRouteFor(gradebook.columns[ci])" class="flex min-h-[44px] sm:min-h-0 items-center justify-center hover:underline">
                  <template v-if="cell.status === 'graded'">
                    <span>{{ cell.score }}</span>
                    <span class="text-[10.5px] opacity-60">/{{ cell.maxScore }}</span>
                  </template>
                  <template v-else-if="cell.status === 'pending'">
                    <span class="text-[11px] font-mitr">รอตรวจ</span>
                  </template>
                  <template v-else-if="cell.status === 'missing'">
                    <span class="text-[11px] font-mitr">ไม่ส่ง</span>
                  </template>
                  <template v-else>
                    <span>-</span>
                  </template>
                </router-link>
              </td>

              <!-- คอลัมน์รวม (Sticky Right) -->
              <td class="sm:sticky sm:right-0 sm:z-10 bg-white px-1 sm:px-3 py-2.5 text-center border-l-2 border-dark tabular-nums">
                <p class="font-mono font-bold text-[13px] text-dark">
                  {{ row.earnedTotal }}<span class="text-[11px] text-gray font-normal">/{{ row.totalMaxScore }}</span>
                </p>
                <span class="inline-block mt-0.5 px-2 py-0.5 rounded-full border border-dark font-mono text-[10.5px] font-bold"
                  :class="percentToneClass(row.percent)">
                  {{ row.percent !== null ? `${row.percent}%` : '-' }}
                </span>
              </td>
            </tr>
          </tbody>

          <!-- แถวสรุปค่าเฉลี่ยทั้งห้อง -->
          <tfoot>
            <tr class="bg-gray-light border-t-3 border-dark font-bold text-dark">
              <td class="sticky left-0 z-10 bg-gray-light px-2 sm:px-3.5 py-2.5 border-r-2 border-dark text-[12.5px]">
                ค่าเฉลี่ยทั้งห้อง
              </td>
              <td v-for="(avg, ci) in gradebook.summary.columnAverages" :key="gradebook.columns[ci].key"
                class="px-2.5 py-2.5 text-center border-r border-dark/15 font-mono tabular-nums text-[12px]">
                {{ avg !== null ? avg : '-' }}
              </td>
              <td class="sm:sticky sm:right-0 sm:z-10 bg-gray-light px-1 sm:px-3 py-2.5 text-center border-l-2 border-dark font-mono tabular-nums text-[12px]">
                {{ gradebook.summary.classAvgPercent !== null ? `${gradebook.summary.classAvgPercent}%` : '-' }}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  </div>
</template>
