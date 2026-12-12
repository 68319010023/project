<script setup>
// แท็บ "ผู้ใช้": ค้นหา + กรองตามบทบาท + แบ่งหน้า
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { Search, X, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { supabase } from '../../lib/supabase.js'
import { fmt, fmtDate, fullName, roleLabel, roleBadge, card, th } from '../../lib/adminFormat.js'

const PAGE_SIZE = 20

const error = ref('')
const users = ref([])
const search = ref('')
const roleFilter = ref('all')
const loadingUsers = ref(true)
const currentPage = ref(1)

const roleFilters = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'student', label: 'นักเรียน' },
  { key: 'teacher', label: 'ครู' },
  { key: 'admin', label: 'ผู้ดูแลระบบ' },
]

let usersReq = 0
async function loadUsers() {
  const req = ++usersReq
  loadingUsers.value = true
  error.value = ''
  const { data, error: e } = await supabase.rpc('admin_list_users', {
    p_search: search.value.trim() || null,
    p_role: roleFilter.value === 'all' ? null : roleFilter.value,
  })
  if (req !== usersReq) return // มีคำค้นใหม่กว่าแล้ว ทิ้งผลเก่า
  loadingUsers.value = false
  if (e) {
    console.error('loadUsers error:', e)
    error.value = 'โหลดรายชื่อผู้ใช้ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    return
  }
  users.value = data ?? []
  currentPage.value = 1
}

const totalPages = computed(() => Math.max(1, Math.ceil(users.value.length / PAGE_SIZE)))
const pagedUsers = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE
  return users.value.slice(start, start + PAGE_SIZE)
})

let timer
watch(search, () => {
  clearTimeout(timer)
  timer = setTimeout(loadUsers, 300)
})
watch(roleFilter, loadUsers)
onMounted(loadUsers)
onBeforeUnmount(() => clearTimeout(timer))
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
        @click="loadUsers"
        class="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-dark font-bold text-[12.5px] shadow-offset-xs hover:bg-gray-light transition"
      >
        <RefreshCw :size="14" :stroke-width="2.5" aria-hidden="true" />
        ลองใหม่
      </button>
    </div>

    <section :class="card" class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-3 justify-between">
        <div class="flex gap-2 flex-wrap" role="group" aria-label="กรองตามบทบาท">
          <button
            v-for="f in roleFilters"
            :key="f.key"
            type="button"
            @click="roleFilter = f.key"
            :aria-pressed="roleFilter === f.key"
            class="min-h-[44px] px-3.5 py-1.5 rounded-lg border-2 border-dark text-[12.5px] font-bold transition"
            :class="roleFilter === f.key ? 'bg-orange text-dark' : 'bg-white text-dark hover:bg-gray-light'"
          >
            {{ f.label }}
          </button>
        </div>

        <div class="flex items-center gap-2 w-full sm:w-auto">
          <span
            v-if="loadingUsers && users.length > 0"
            role="status"
            class="text-[12px] text-gray whitespace-nowrap"
          >
            กำลังอัปเดต...
          </span>
          <div class="relative min-w-0 flex-1 sm:flex-none sm:w-[250px]">
            <Search
              :size="15"
              :stroke-width="2.5"
              class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none"
              aria-hidden="true"
            />
            <input
              v-model="search"
              type="text"
              placeholder="ค้นหาชื่อ / อีเมล..."
              aria-label="ค้นหาผู้ใช้"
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
      </div>

      <div class="overflow-x-auto -mx-1 px-1">
        <table class="block md:table w-full text-[13px] [overflow-wrap:anywhere]">
          <thead class="sr-only md:not-sr-only">
            <tr>
              <th scope="col" :class="th">ชื่อ</th>
              <th scope="col" :class="th">อีเมล</th>
              <th scope="col" :class="th">สมัครเมื่อ</th>
              <th scope="col" :class="th">บทบาท</th>
            </tr>
          </thead>
          <tbody v-if="loadingUsers && users.length === 0" class="block md:table-row-group">
            <tr v-for="n in 6" :key="n" class="grid grid-cols-[minmax(0,1fr)_auto] md:table-row border-t-2 border-dark/10 animate-pulse">
              <td class="py-3 pr-3"><div class="h-4 w-36 max-w-full bg-dark/10 rounded"></div></td>
              <td class="col-span-2 pb-3 md:py-3 pr-3"><div class="h-4 w-48 max-w-full bg-dark/10 rounded"></div></td>
              <td class="col-span-2 pb-3 md:py-3 pr-3"><div class="h-4 w-24 bg-dark/10 rounded"></div></td>
              <td class="row-start-1 col-start-2 py-3"><div class="h-6 w-20 bg-dark/10 rounded-lg"></div></td>
            </tr>
          </tbody>
          <tbody v-else class="block md:table-row-group" :class="{ 'opacity-60 transition-opacity': loadingUsers }">
            <tr
              v-for="u in pagedUsers"
              :key="u.id"
              class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 py-3 md:table-row border-t-2 border-dark/10 hover:bg-gray-light/60 transition-colors"
            >
              <td class="md:py-2.5 md:pr-3 font-semibold text-dark">{{ fullName(u) }}</td>
              <td class="col-span-2 md:py-2.5 md:pr-3 text-gray">{{ u.email }}</td>
              <td class="col-span-2 md:py-2.5 md:pr-3 text-gray md:whitespace-nowrap tabular-nums">
                <span class="md:hidden">สมัครเมื่อ </span>{{ fmtDate(u.created_at) }}
              </td>
              <td class="row-start-1 col-start-2 md:py-2.5">
                <span
                  class="inline-block border-2 border-dark rounded-lg px-2.5 py-0.5 text-[11.5px] font-bold whitespace-nowrap"
                  :class="roleBadge(u.role)"
                >
                  {{ roleLabel(u.role) }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>

        <p
          v-if="!loadingUsers && users.length === 0"
          class="border-2 border-dashed border-dark/30 rounded-xl p-6 mt-3 text-center text-gray text-[13.5px]"
        >
          ไม่พบผู้ใช้ที่ตรงกับเงื่อนไข
        </p>
      </div>

      <!-- Pagination & count -->
      <div
        v-if="users.length > 0"
        class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t-2 border-dark/10"
      >
        <p class="text-[12.5px] text-gray tabular-nums">
          แสดง {{ fmt((currentPage - 1) * PAGE_SIZE + 1) }}–{{ fmt(Math.min(currentPage * PAGE_SIZE, users.length)) }}
          จาก {{ fmt(users.length) }} รายการ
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
