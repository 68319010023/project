<script setup>
// หน้า Admin (เปลือก): sidebar + เลือกแท็บ (เก็บใน URL ?tab=...) แต่ละแท็บโหลดข้อมูลของตัวเอง
import { ref, computed, onMounted, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { LayoutDashboard, Users, UserCheck, School, Sparkles, ScrollText, LogOut } from 'lucide-vue-next'
import { supabase } from '../../lib/supabase.js'
import AppNavbar from '../../components/AppNavbar.vue'
import LogoutModal from '../../components/LogoutModal.vue'
import AdminOverviewTab from '../../components/admin/AdminOverviewTab.vue'

const AdminUsersTab = defineAsyncComponent(() => import('../../components/admin/AdminUsersTab.vue'))
const AdminRequestsTab = defineAsyncComponent(() => import('../../components/admin/AdminRequestsTab.vue'))
const AdminRoomsTab = defineAsyncComponent(() => import('../../components/admin/AdminRoomsTab.vue'))
const AdminAiTab = defineAsyncComponent(() => import('../../components/admin/AdminAiTab.vue'))
const AdminAuditTab = defineAsyncComponent(() => import('../../components/admin/AdminAuditTab.vue'))

const route = useRoute()
const router = useRouter()

const tabs = [
  { key: 'overview', label: 'ภาพรวม', icon: LayoutDashboard, desc: 'สรุปการใช้งานระบบและ AI เดือนนี้' },
  { key: 'users', label: 'ผู้ใช้', icon: Users, desc: 'ค้นหาและกรองผู้ใช้ตามบทบาท' },
  { key: 'requests', label: 'คำขอเป็นครู', icon: UserCheck, desc: 'อนุมัติหรือปฏิเสธผู้ที่ขอสิทธิ์ครู' },
  { key: 'rooms', label: 'ห้องเรียน', icon: School, desc: 'ดูและจัดการห้องเรียนทั้งหมด' },
  { key: 'ai', label: 'การใช้ AI', icon: Sparkles, desc: 'การใช้ AI แยกตามห้องเรียน เดือนนี้ (เวลาไทย)' },
  { key: 'audit', label: 'บันทึกการทำงาน', icon: ScrollText, desc: 'ประวัติการกระทำของแอดมิน' },
]

const activeTab = computed(() =>
  tabs.some((t) => t.key === route.query.tab) ? route.query.tab : 'overview'
)
const activeMeta = computed(() => tabs.find((t) => t.key === activeTab.value))

function selectTab(key) {
  if (key !== activeTab.value) router.replace({ query: { ...route.query, tab: key } })
}

const showLogoutModal = ref(false)
const pendingCount = ref(0)

async function loadPendingCount() {
  const { data, error } = await supabase.rpc('admin_list_teacher_requests')
  if (!error) pendingCount.value = (data ?? []).length
}

function onRequestsCount(count) {
  if (typeof count === 'number') pendingCount.value = count
}

onMounted(() => {
  // ถ้าเปิดที่แท็บคำขอเป็นครูโดยตรง ให้ AdminRequestsTab โหลดและส่ง count กลับมาแทน (กันเรียก RPC ซ้ำ)
  if (activeTab.value !== 'requests') {
    loadPendingCount()
  }
})
</script>

<template>
  <div class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[{ label: 'ผู้ดูแลระบบ' }]" />

    <div class="w-full max-w-[1480px] mx-auto px-4 sm:px-6 xl:px-10 py-6 sm:py-8 flex flex-col lg:flex-row gap-6 items-start">

      <!-- ============ Sidebar ============ -->
      <aside class="w-full lg:w-[240px] shrink-0 lg:sticky lg:top-[calc(var(--navbar-height)+20px)]">
        <div class="relative">
          <nav
            aria-label="เมนูผู้ดูแลระบบ"
            class="no-scrollbar bg-white border-3 border-dark rounded-2xl shadow-offset p-2 flex flex-row lg:flex-col gap-1 overflow-x-auto lg:overflow-visible"
          >
            <button
              v-for="t in tabs"
              :key="t.key"
              type="button"
              @click="selectTab(t.key)"
              :aria-current="activeTab === t.key ? 'page' : undefined"
              class="min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl font-semibold text-[13px] sm:text-[13.5px] whitespace-nowrap text-left transition shrink-0 lg:shrink"
              :class="activeTab === t.key ? 'bg-dark text-white' : 'text-dark hover:bg-dark/10'"
            >
              <component :is="t.icon" :size="16" :stroke-width="2.5" class="shrink-0" aria-hidden="true" />
              <span>{{ t.label }}</span>
              <span
                v-if="t.key === 'requests' && pendingCount > 0"
                class="ml-1 lg:ml-auto min-w-[20px] px-1.5 py-0.5 rounded-full bg-danger text-white text-[11px] font-bold text-center tabular-nums"
                :aria-label="`${pendingCount} คำขอที่รออนุมัติ`"
              >
                {{ pendingCount }}
              </span>
            </button>

            <div class="hidden lg:block h-0.5 bg-dark/10 my-1 mx-2" role="separator"></div>

            <!-- Desktop logout inside sidebar; mobile logout lives separately below to prevent accidental taps while scrolling tabs -->
            <button
              type="button"
              @click="showLogoutModal = true"
              class="hidden lg:flex min-h-[44px] items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-danger-text font-semibold text-[13.5px] whitespace-nowrap text-left hover:bg-red-50 transition"
            >
              <LogOut :size="16" :stroke-width="2.5" class="shrink-0" aria-hidden="true" />
              ออกจากระบบ
            </button>
          </nav>

          <!-- Subtle right fade cue for horizontal scroll on mobile -->
          <div
            class="pointer-events-none lg:hidden absolute top-[3px] right-[3px] bottom-[3px] w-8 rounded-r-[13px]"
            style="background: linear-gradient(to left, var(--surface), rgb(var(--surface-rgb) / 0.75), transparent);"
            aria-hidden="true"
          ></div>
        </div>
      </aside>

      <!-- ============ เนื้อหาหลัก ============ -->
      <main class="flex-1 min-w-0 w-full flex flex-col gap-5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h1 class="font-mali font-bold text-xl sm:text-2xl text-dark">{{ activeMeta.label }}</h1>
            <p class="text-[12.5px] sm:text-[13px] text-gray mt-1">{{ activeMeta.desc }}</p>
          </div>

          <button
            type="button"
            @click="showLogoutModal = true"
            class="lg:hidden shrink-0 min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border-2 border-dark bg-white text-danger-text font-semibold text-[13px] shadow-offset-xs hover:bg-red-50 active:translate-y-0.5 transition"
          >
            <LogOut :size="15" :stroke-width="2.5" aria-hidden="true" />
            ออกจากระบบ
          </button>
        </div>

        <!-- แต่ละแท็บ mount ใหม่ทุกครั้งที่สลับ จึงโหลดข้อมูลสดเสมอ -->
        <AdminOverviewTab v-if="activeTab === 'overview'" @go-tab="selectTab" />
        <AdminUsersTab v-else-if="activeTab === 'users'" />
        <AdminRequestsTab
          v-else-if="activeTab === 'requests'"
          @count="onRequestsCount"
          @changed="onRequestsCount"
        />
        <AdminRoomsTab v-else-if="activeTab === 'rooms'" />
        <AdminAiTab v-else-if="activeTab === 'ai'" />
        <AdminAuditTab v-else-if="activeTab === 'audit'" />
      </main>
    </div>

    <LogoutModal v-model="showLogoutModal" />
  </div>
</template>
