<script setup>
// แท็บ "ห้องเรียน": ค้นหา กรองระดับชั้น แบ่งหน้า + ลบห้อง (มี modal ยืนยัน + ลบไฟล์ Storage ถ้ามี)
import { ref, computed, watch, onMounted } from 'vue'
import { Trash2, Search, X, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { supabase } from '../../lib/supabase.js'
import { toast } from '../../composables/useToast.js'
import { fmt, card, th, thRight } from '../../lib/adminFormat.js'
import ConfirmModal from './ConfirmModal.vue'

const PAGE_SIZE = 20

const error = ref('')
const actionError = ref('')
const rooms = ref([])
const loadingRooms = ref(true)
const search = ref('')
const gradeFilter = ref('all')
const currentPage = ref(1)

async function loadRooms() {
  loadingRooms.value = true
  error.value = ''
  const { data, error: e } = await supabase.rpc('admin_list_classrooms')
  loadingRooms.value = false
  if (e) {
    console.error('loadRooms error:', e)
    error.value = 'โหลดรายชื่อห้องเรียนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    return
  }
  rooms.value = data ?? []
}

onMounted(loadRooms)

const gradeOptions = computed(() => {
  const unique = new Set()
  for (const r of rooms.value) {
    if (r.grade_level) unique.add(r.grade_level)
  }
  return ['all', ...Array.from(unique).sort((a, b) => String(a).localeCompare(String(b), 'th'))]
})

const filteredRooms = computed(() => {
  const q = search.value.trim().toLowerCase()
  return rooms.value.filter((r) => {
    if (gradeFilter.value !== 'all' && r.grade_level !== gradeFilter.value) return false
    if (!q) return true
    return [r.name, r.grade_level, r.teacher_name].some((v) =>
      String(v ?? '').toLowerCase().includes(q)
    )
  })
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredRooms.value.length / PAGE_SIZE)))
const pagedRooms = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE
  return filteredRooms.value.slice(start, start + PAGE_SIZE)
})

watch([search, gradeFilter], () => {
  currentPage.value = 1
})
watch(totalPages, (tp) => {
  if (currentPage.value > tp) currentPage.value = tp
})

// ============ ยืนยันก่อนลบห้องเรียน ============
const dlg = ref({ open: false, room: null })
const confirming = ref(false)

const dlgOpen = computed({
  get: () => dlg.value.open,
  set: (v) => {
    if (!v && !confirming.value) dlg.value.open = false
  },
})

function askDeleteRoom(r) {
  actionError.value = ''
  dlg.value = { open: true, room: r }
}

const dlgInfo = computed(() => ({
  title: 'ลบห้องเรียนนี้?',
  confirmText: 'ลบห้องเรียน',
  danger: true,
  message: `ห้อง "${dlg.value.room?.name ?? ''}" และข้อมูลทั้งหมดในห้องจะถูกลบถาวร ย้อนกลับไม่ได้`,
}))

async function cleanupReturnedStorage(data) {
  // ถ้า RPC คืนรายการไฟล์แนบ/ไฟล์ส่งงาน (เหมือน delete_classroom) ให้ลบออกจาก Storage ด้วย
  const submissionFiles = Array.isArray(data?.submission_files) ? data.submission_files : []
  const assignmentFiles = Array.isArray(data?.assignment_files) ? data.assignment_files : []

  if (submissionFiles.length > 0) {
    const { error: removeError } = await supabase.storage
      .from('submission-files')
      .remove(submissionFiles)
    if (removeError) console.error('admin remove submission files error:', removeError)
  }

  if (assignmentFiles.length > 0) {
    const { error: removeError } = await supabase.storage
      .from('assignment-files')
      .remove(assignmentFiles)
    if (removeError) console.error('admin remove assignment files error:', removeError)
  }
}

async function runConfirm() {
  const room = dlg.value.room
  if (!room || confirming.value) return
  confirming.value = true
  actionError.value = ''
  try {
    const { data, error: e } = await supabase.rpc('admin_delete_classroom', { p_classroom_id: room.id })
    if (e) throw e
    await cleanupReturnedStorage(data)
    toast.success(`ลบห้องเรียน "${room.name}" เรียบร้อยแล้ว`)
    await loadRooms()
  } catch (e) {
    console.error('delete classroom error:', e)
    const msg = 'ลบห้องเรียนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    actionError.value = msg
    toast.error(msg)
  } finally {
    confirming.value = false
    dlg.value.open = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <div
      v-if="error"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-danger bg-red-50 px-4 py-3 text-[13px] text-danger-text"
    >
      <span>{{ error }}</span>
      <button
        type="button"
        @click="loadRooms"
        class="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-dark font-bold text-[12.5px] shadow-offset-xs hover:bg-gray-light transition"
      >
        <RefreshCw :size="14" :stroke-width="2.5" aria-hidden="true" />
        ลองใหม่
      </button>
    </div>

    <div
      v-if="actionError"
      role="alert"
      class="flex items-center justify-between gap-3 text-[13px] text-danger-text border-2 border-danger rounded-xl bg-red-50 px-4 py-2.5"
    >
      <span>{{ actionError }}</span>
      <button
        type="button"
        @click="actionError = ''"
        aria-label="ปิดข้อความแจ้งเตือน"
        class="w-11 h-11 shrink-0 rounded-lg flex items-center justify-center hover:bg-red-100 transition"
      >
        <X :size="15" :stroke-width="2.5" aria-hidden="true" />
      </button>
    </div>

    <section :class="card" class="flex flex-col gap-4">
      <!-- แถบค้นหา + กรองระดับชั้น -->
      <div class="flex flex-wrap items-center gap-3 justify-between">
        <div v-if="gradeOptions.length > 1" class="flex gap-2 flex-wrap" role="group" aria-label="กรองตามระดับชั้น">
          <button
            v-for="g in gradeOptions"
            :key="g"
            type="button"
            @click="gradeFilter = g"
            :aria-pressed="gradeFilter === g"
            class="min-h-[44px] px-3.5 py-1.5 rounded-lg border-2 border-dark text-[12.5px] font-bold transition"
            :class="gradeFilter === g ? 'bg-orange text-dark' : 'bg-white text-dark hover:bg-gray-light'"
          >
            {{ g === 'all' ? 'ทุกระดับชั้น' : g }}
          </button>
        </div>

        <div class="relative w-full sm:w-[260px] sm:ml-auto">
          <Search
            :size="15"
            :stroke-width="2.5"
            class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none"
            aria-hidden="true"
          />
          <input
            v-model="search"
            type="text"
            placeholder="ค้นหาชื่อห้อง / ครู / ระดับชั้น..."
            aria-label="ค้นหาห้องเรียน"
            class="w-full min-h-[44px] pl-9 pr-11 py-2 rounded-lg border-2 border-dark bg-white text-[13.5px] text-dark placeholder:text-gray focus:bg-gray-light transition"
          />
          <button
            v-if="search"
            type="button"
            @click="search = ''"
            aria-label="ล้างคำค้นหา"
            class="absolute right-0 top-0 w-11 h-full rounded-lg flex items-center justify-center text-dark hover:bg-orange transition"
          >
            <X :size="14" :stroke-width="3" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div class="overflow-x-auto -mx-1 px-1">
        <table class="block md:table w-full text-[13px] [overflow-wrap:anywhere]">
          <thead class="sr-only md:not-sr-only">
            <tr>
              <th scope="col" :class="th">ห้องเรียน</th>
              <th scope="col" :class="th">ระดับชั้น</th>
              <th scope="col" :class="th">ครู</th>
              <th scope="col" :class="thRight">สมาชิก</th>
              <th scope="col" class="py-2.5 w-[64px] text-right"><span class="sr-only">จัดการ</span></th>
            </tr>
          </thead>
          <tbody v-if="loadingRooms && rooms.length === 0" class="block md:table-row-group">
            <tr v-for="n in 5" :key="n" class="grid grid-cols-[minmax(0,1fr)_auto] md:table-row border-t-2 border-dark/10 animate-pulse">
              <td class="py-3 pr-3"><div class="h-4 w-40 bg-dark/10 rounded"></div></td>
              <td class="pb-2 md:py-3 pr-3"><div class="h-4 w-16 bg-dark/10 rounded"></div></td>
              <td class="pb-2 md:py-3 pr-3"><div class="h-4 w-28 bg-dark/10 rounded"></div></td>
              <td class="pb-3 md:py-3 pr-3"><div class="h-4 w-10 bg-dark/10 rounded md:ml-auto"></div></td>
              <td class="row-start-1 row-span-4 col-start-2 self-center py-3"><div class="h-9 w-9 bg-dark/10 rounded-lg ml-auto"></div></td>
            </tr>
          </tbody>
          <tbody v-else class="block md:table-row-group">
            <tr
              v-for="r in pagedRooms"
              :key="r.id"
              class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-3 md:table-row border-t-2 border-dark/10 hover:bg-gray-light/60 transition-colors"
            >
              <td class="md:py-2.5 md:pr-3 font-semibold text-dark">{{ r.name }}</td>
              <td class="md:py-2.5 md:pr-3 text-gray"><span class="md:hidden">ระดับชั้น </span>{{ r.grade_level ?? '-' }}</td>
              <td class="md:py-2.5 md:pr-3 text-gray"><span class="md:hidden">ครู </span>{{ r.teacher_name ?? '-' }}</td>
              <td class="md:py-2.5 md:pr-3 md:text-right md:font-mono tabular-nums">
                <span class="md:hidden">สมาชิก </span>{{ fmt(r.member_count) }}<span class="md:hidden"> คน</span>
              </td>
              <td class="row-start-1 row-span-4 col-start-2 self-center md:py-2.5 text-right">
                <button
                  type="button"
                  @click="askDeleteRoom(r)"
                  :aria-label="`ลบห้อง ${r.name}`"
                  class="w-11 h-11 inline-flex items-center justify-center rounded-xl border-2 border-dark bg-white text-danger-text hover:bg-red-50 active:translate-y-0.5 transition"
                >
                  <Trash2 :size="16" :stroke-width="2.5" aria-hidden="true" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>

        <p
          v-if="!loadingRooms && filteredRooms.length === 0"
          class="border-2 border-dashed border-dark/30 rounded-xl p-6 mt-3 text-center text-gray text-[13.5px]"
        >
          {{ rooms.length === 0 ? 'ยังไม่มีห้องเรียนในระบบ' : 'ไม่พบห้องเรียนที่ตรงกับเงื่อนไข' }}
        </p>
      </div>

      <!-- Pagination & count -->
      <div
        v-if="filteredRooms.length > 0"
        class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t-2 border-dark/10"
      >
        <p class="text-[12.5px] text-gray tabular-nums">
          แสดง {{ fmt((currentPage - 1) * PAGE_SIZE + 1) }}–{{ fmt(Math.min(currentPage * PAGE_SIZE, filteredRooms.length)) }}
          จาก {{ fmt(filteredRooms.length) }} ห้องเรียน
        </p>

        <div v-if="totalPages > 1" class="flex items-center gap-2">
          <button
            type="button"
            :disabled="currentPage <= 1"
            @click="currentPage--"
            aria-label="หน้าก่อนหน้า"
            class="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 px-3 rounded-xl border-2 border-dark bg-white text-dark text-[12.5px] font-bold shadow-offset-xs hover:bg-gray-light disabled:opacity-40 disabled:pointer-events-none transition"
          >
            <ChevronLeft :size="16" :stroke-width="2.5" aria-hidden="true" />
            <span class="hidden sm:inline">ก่อนหน้า</span>
          </button>
          <span class="px-2 text-[12.5px] font-mono font-bold text-dark tabular-nums">
            หน้า {{ fmt(currentPage) }} / {{ fmt(totalPages) }}
          </span>
          <button
            type="button"
            :disabled="currentPage >= totalPages"
            @click="currentPage++"
            aria-label="หน้าถัดไป"
            class="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 px-3 rounded-xl border-2 border-dark bg-white text-dark text-[12.5px] font-bold shadow-offset-xs hover:bg-gray-light disabled:opacity-40 disabled:pointer-events-none transition"
          >
            <span class="hidden sm:inline">ถัดไป</span>
            <ChevronRight :size="16" :stroke-width="2.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>

    <ConfirmModal
      v-model="dlgOpen"
      :title="dlgInfo.title"
      :confirm-text="dlgInfo.confirmText"
      :danger="dlgInfo.danger"
      :loading="confirming"
      @confirm="runConfirm"
    >
      {{ dlgInfo.message }}
    </ConfirmModal>
  </div>
</template>
