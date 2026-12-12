<script setup>
// แท็บ "บันทึกการทำงาน": ประวัติการกระทำของแอดมิน + กรองประเภท + ค้นหา + แบ่งหน้า
import { ref, computed, watch, onMounted } from 'vue'
import {
  Search, X, RefreshCw, ChevronLeft, ChevronRight,
  UserCheck, UserX, Trash2, Shield, Activity,
} from 'lucide-vue-next'
import { supabase } from '../../lib/supabase.js'
import { fmt, fmtDateTime, roleLabel, card } from '../../lib/adminFormat.js'

const FETCH_LIMIT = 100
const PAGE_SIZE = 20

const error = ref('')
const auditLog = ref([])
const loadingAudit = ref(true)
const actionFilter = ref('all')
const search = ref('')
const currentPage = ref(1)

const ACTION_META = {
  approve_teacher: { label: 'อนุมัติครู', icon: UserCheck, badge: 'bg-green-100 text-green-dark' },
  reject_teacher: { label: 'ปฏิเสธครู', icon: UserX, badge: 'bg-red-50 text-danger-text' },
  delete_classroom: { label: 'ลบห้องเรียน', icon: Trash2, badge: 'bg-red-50 text-danger-text' },
  set_role: { label: 'เปลี่ยนบทบาท', icon: Shield, badge: 'bg-purple-light text-dark' },
}

const filterOptions = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'approve_teacher', label: 'อนุมัติครู' },
  { key: 'reject_teacher', label: 'ปฏิเสธครู' },
  { key: 'delete_classroom', label: 'ลบห้องเรียน' },
  { key: 'set_role', label: 'เปลี่ยนบทบาท' },
]

function actionMeta(action) {
  return ACTION_META[action] ?? { label: 'การดำเนินการอื่น', icon: Activity, badge: 'bg-gray-light text-dark' }
}

async function loadAudit() {
  loadingAudit.value = true
  error.value = ''
  const { data, error: e } = await supabase.rpc('admin_list_audit_log', { p_limit: FETCH_LIMIT })
  loadingAudit.value = false
  if (e) {
    console.error('loadAudit error:', e)
    error.value = 'โหลดบันทึกการทำงานไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    return
  }
  auditLog.value = data ?? []
}

onMounted(loadAudit)

function auditText(a) {
  const d = a.detail ?? {}
  if (a.action === 'set_role') {
    return `เปลี่ยนบทบาท ${d.target_name || d.target_email || 'ผู้ใช้'} จาก ${roleLabel(d.from)} เป็น ${roleLabel(d.to)}`
  }
  if (a.action === 'delete_classroom') {
    return `ลบห้องเรียน "${d.name ?? '-'}"${d.grade_level ? ` (${d.grade_level})` : ''}`
  }
  if (a.action === 'approve_teacher') {
    return `อนุมัติ ${d.target_name || d.email || 'ผู้ใช้'} เป็นครู`
  }
  if (a.action === 'reject_teacher') {
    return `ปฏิเสธคำขอเป็นครูของ ${d.target_name || d.email || 'ผู้ใช้'}`
  }
  return 'ดำเนินการจัดการระบบ'
}

const filteredLog = computed(() => {
  const q = search.value.trim().toLowerCase()
  return auditLog.value.filter((a) => {
    if (actionFilter.value !== 'all' && a.action !== actionFilter.value) return false
    if (!q) return true
    const text = `${auditText(a)} ${a.admin_name ?? ''}`.toLowerCase()
    return text.includes(q)
  })
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredLog.value.length / PAGE_SIZE)))
const pagedLog = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE
  return filteredLog.value.slice(start, start + PAGE_SIZE)
})

watch([actionFilter, search], () => {
  currentPage.value = 1
})
watch(totalPages, (tp) => {
  if (currentPage.value > tp) currentPage.value = tp
})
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
        @click="loadAudit"
        class="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-dark font-bold text-[12.5px] shadow-offset-xs hover:bg-gray-light transition"
      >
        <RefreshCw :size="14" :stroke-width="2.5" aria-hidden="true" />
        ลองใหม่
      </button>
    </div>

    <section :class="card" class="flex flex-col gap-4">
      <!-- กรองประเภท + ค้นหา -->
      <div class="flex flex-wrap items-center gap-3 justify-between">
        <div class="flex gap-2 flex-wrap" role="group" aria-label="กรองตามประเภทการทำงาน">
          <button
            v-for="f in filterOptions"
            :key="f.key"
            type="button"
            @click="actionFilter = f.key"
            :aria-pressed="actionFilter === f.key"
            class="min-h-[44px] px-3.5 py-1.5 rounded-lg border-2 border-dark text-[12.5px] font-bold transition"
            :class="actionFilter === f.key ? 'bg-orange text-dark' : 'bg-white text-dark hover:bg-gray-light'"
          >
            {{ f.label }}
          </button>
        </div>

        <div class="relative w-full sm:w-[250px]">
          <Search
            :size="15"
            :stroke-width="2.5"
            class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none"
            aria-hidden="true"
          />
          <input
            v-model="search"
            type="text"
            placeholder="ค้นหารายละเอียด / ผู้ดูแล..."
            aria-label="ค้นหาบันทึกการทำงาน"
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

      <!-- Skeleton loading -->
      <div v-if="loadingAudit && auditLog.length === 0" class="divide-y-2 divide-dark/10">
        <div v-for="n in 5" :key="n" class="py-3.5 flex items-start gap-3 animate-pulse">
          <div class="h-6 w-24 rounded-lg bg-dark/10 shrink-0"></div>
          <div class="flex-1 min-w-0 flex flex-col gap-2">
            <div class="h-4 w-64 max-w-full bg-dark/10 rounded"></div>
            <div class="h-3 w-44 max-w-full bg-dark/10 rounded"></div>
          </div>
        </div>
      </div>

      <p
        v-else-if="filteredLog.length === 0"
        class="border-2 border-dashed border-dark/30 rounded-xl p-6 text-center text-gray text-[13.5px]"
      >
        {{ auditLog.length === 0 ? 'ยังไม่มีบันทึกการทำงาน' : 'ไม่พบบันทึกที่ตรงกับเงื่อนไข' }}
      </p>

      <ul v-else class="divide-y-2 divide-dark/10">
        <li
          v-for="a in pagedLog"
          :key="a.id"
          class="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3"
        >
          <span
            class="self-start sm:self-center shrink-0 inline-flex items-center gap-1.5 border-2 border-dark rounded-lg px-2.5 py-1 text-[11.5px] font-bold"
            :class="actionMeta(a.action).badge"
          >
            <component :is="actionMeta(a.action).icon" :size="13" :stroke-width="2.5" aria-hidden="true" />
            {{ actionMeta(a.action).label }}
          </span>

          <div class="min-w-0 flex-1">
            <p class="text-[13.5px] font-semibold text-dark break-words">{{ auditText(a) }}</p>
            <p class="text-[12px] text-gray tabular-nums mt-0.5 [overflow-wrap:anywhere]">
              โดย {{ a.admin_name || 'ผู้ดูแลระบบ' }} · {{ fmtDateTime(a.created_at) }}
            </p>
          </div>
        </li>
      </ul>

      <!-- Pagination & cap notice -->
      <div
        v-if="filteredLog.length > 0"
        class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t-2 border-dark/10"
      >
        <p class="text-[12.5px] text-gray tabular-nums">
          แสดง {{ fmt((currentPage - 1) * PAGE_SIZE + 1) }}–{{ fmt(Math.min(currentPage * PAGE_SIZE, filteredLog.length)) }}
          จาก {{ fmt(filteredLog.length) }} รายการ
          <span v-if="auditLog.length >= FETCH_LIMIT"> (เก็บแสดงสูงสุด {{ fmt(FETCH_LIMIT) }} รายการล่าสุด)</span>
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
  </div>
</template>
