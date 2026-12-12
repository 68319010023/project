<script setup>
import { ref, computed, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Settings, ChevronRight, ArrowLeft, Search, X } from 'lucide-vue-next'
import { useAuth } from '../composables/useAuth'
import { getNameInitials } from '../lib/formatName'
import NotificationBell from './NotificationBell.vue'

const emit = defineEmits(['open-create', 'open-join', 'update:searchQuery'])

const { profile } = useAuth()
const router = useRouter()

const props = defineProps({
  searchQuery: { type: String, default: '' },
  showSearch: { type: Boolean, default: true },
  // [{ label: 'หน้ารวมห้องเรียน', to: '/student' }, { label: 'ชื่อห้อง' }]
  // ตัวสุดท้ายในลิสต์ถือเป็นหน้าปัจจุบัน (ไม่มี to = กดไม่ได้)
  breadcrumb: {
    type: Array,
    default: () => [{ label: 'หน้ารวมห้องเรียน', to: null }],
  },
})

const homeRoute = computed(() => {
  const role = profile.value?.role
  if (role === 'admin') return '/admin'
  if (role === 'teacher') return '/teacher'
  if (role === 'student') return '/student'
  return '/'
})

const avatarInitials = computed(() =>
  getNameInitials(profile.value?.name, profile.value?.lastname)
)

const previousCrumb = computed(() => {
  for (let i = props.breadcrumb.length - 2; i >= 0; i--) {
    if (props.breadcrumb[i]?.to) return props.breadcrumb[i]
  }
  return null
})

const currentCrumb = computed(() => props.breadcrumb[props.breadcrumb.length - 1] ?? null)

const mobileSearchOpen = ref(false)
const mobileSearchInput = ref(null)

async function toggleMobileSearch() {
  mobileSearchOpen.value = !mobileSearchOpen.value
  if (mobileSearchOpen.value) {
    await nextTick()
    mobileSearchInput.value?.focus()
  }
}

function closeMobileSearch() {
  mobileSearchOpen.value = false
}

watch(
  () => props.showSearch,
  (visible) => {
    if (!visible) mobileSearchOpen.value = false
  }
)

function goToProfile() {
  router.push('/profile')
}

function goToSettings() {
  router.push('/settings')
}
</script>

<template>
  <header class="sticky top-0 z-30 bg-nav border-b-4 border-purple h-[var(--navbar-height)] box-border transition-colors duration-200">
    <div class="h-full flex items-center gap-1 sm:gap-3 md:gap-4 px-2 sm:px-4 md:px-6">
      <!-- Mobile back button when inside nested pages -->
      <router-link
        v-if="previousCrumb"
        :to="previousCrumb.to"
        :aria-label="`กลับไป${previousCrumb.label}`"
        :title="`กลับไป${previousCrumb.label}`"
        class="lg:hidden w-11 h-11 -ml-1 rounded-xl flex items-center justify-center text-white hover:bg-white/10 transition shrink-0"
      >
        <ArrowLeft :size="20" :stroke-width="2.5" />
      </router-link>

      <!-- Clickable Brand Home Link -->
      <router-link
        :to="homeRoute"
        aria-label="หน้าหลัก ห้องเรียนของฉัน"
        class="flex items-center gap-2 md:gap-2.5 min-w-0 rounded-xl py-1 sm:pr-1.5 hover:opacity-95 transition"
        :class="previousCrumb && 'shrink-0'"
      >
        <img
          src="/img/logo.png"
          :class="!previousCrumb && 'hidden min-[400px]:block'"
          class="w-9 h-9 md:w-11 md:h-11 object-cover rounded-lg shrink-0 hover:scale-105 transition-transform duration-200"
          alt=""
        />
        <span
          class="font-mali font-bold text-sm sm:text-base md:text-lg text-white truncate"
          :class="previousCrumb ? 'hidden sm:inline' : 'inline'"
        >
          ห้องเรียนของฉัน
        </span>
      </router-link>

      <!-- Mobile current page title when deep-linked -->
      <span
        v-if="previousCrumb && currentCrumb?.label"
        :title="currentCrumb.label"
        class="lg:hidden text-[13px] font-semibold text-purple-light truncate min-w-0"
      >
        {{ currentCrumb.label }}
      </span>

      <!-- Desktop Breadcrumb -->
      <nav aria-label="Breadcrumb" class="hidden lg:flex items-center gap-1.5 ml-2 min-w-0">
        <template v-for="(crumb, i) in breadcrumb" :key="i">
          <router-link
            v-if="crumb.to"
            :to="crumb.to"
            :title="crumb.label"
            class="px-3 py-1.5 rounded-lg text-[13px] lg:text-[14px] text-gray-300 font-semibold hover:bg-white/10 hover:text-white transition-colors truncate"
          >
            {{ crumb.label }}
          </router-link>
          <span
            v-else
            aria-current="page"
            :title="crumb.label"
            class="px-3 py-1.5 rounded-lg text-[13px] lg:text-[14px] bg-purple text-dark font-semibold truncate max-w-[180px] lg:max-w-[240px]"
          >
            {{ crumb.label }}
          </span>
          <ChevronRight
            v-if="i < breadcrumb.length - 1"
            :size="14"
            :stroke-width="2.5"
            aria-hidden="true"
            class="text-gray-400 shrink-0"
          />
        </template>
      </nav>

      <div class="flex-1"></div>

      <!-- Desktop Search (lg+) -->
      <div v-if="showSearch" class="relative hidden lg:block ml-2 w-[220px] xl:w-[260px]">
        <Search
          :size="15"
          :stroke-width="2.5"
          aria-hidden="true"
          class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-300 pointer-events-none"
        />
        <input
          :value="searchQuery"
          @input="emit('update:searchQuery', $event.target.value)"
          type="search"
          aria-label="ค้นหาห้องเรียน"
          placeholder="ค้นหาห้องเรียน วิชา ครู..."
          class="w-full pl-9 pr-8 py-1.5 rounded-lg bg-white/10 border-2 border-gray-500 text-white text-[13px] placeholder-gray-300 focus:border-purple focus:bg-white/15 transition"
        />
        <button
          v-if="searchQuery"
          type="button"
          @click="emit('update:searchQuery', '')"
          aria-label="ล้างคำค้นหา"
          class="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-gray-200 hover:bg-orange hover:text-dark transition"
        >
          <X :size="13" :stroke-width="3" />
        </button>
      </div>

      <!-- Action cluster -->
      <div class="flex items-center sm:gap-1.5 shrink-0">
        <!-- Mobile / Tablet Search Toggle (< lg) -->
        <button
          v-if="showSearch"
          type="button"
          @click="toggleMobileSearch"
          :aria-expanded="mobileSearchOpen"
          aria-label="ค้นหาห้องเรียน"
          title="ค้นหาห้องเรียน"
          class="lg:hidden relative w-11 h-11 rounded-xl flex items-center justify-center text-white hover:bg-white/10 transition shrink-0"
        >
          <X v-if="mobileSearchOpen" :size="20" :stroke-width="2.5" />
          <Search v-else :size="20" :stroke-width="2.5" />
          <span
            v-if="searchQuery && !mobileSearchOpen"
            aria-hidden="true"
            class="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-orange border border-dark"
          />
        </button>

        <NotificationBell />

        <button
          v-if="profile?.role !== 'admin'"
          type="button"
          @click="goToSettings"
          aria-label="ตั้งค่า"
          title="ตั้งค่า"
          class="w-11 h-11 rounded-xl flex items-center justify-center text-white hover:bg-white/10 transition shrink-0"
        >
          <Settings :size="20" :stroke-width="2.2" />
        </button>

        <button
          v-if="profile?.role !== 'admin'"
          type="button"
          @click="goToProfile"
          aria-label="โปรไฟล์ของฉัน"
          title="โปรไฟล์ของฉัน"
          class="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-white/10 transition shrink-0"
        >
          <span
            class="w-9 h-9 rounded-full border-2 border-white overflow-hidden bg-purple-light flex items-center justify-center font-mali font-bold text-[12px] text-dark"
          >
            <img
              v-if="profile?.img"
              :src="profile.img"
              class="w-full h-full object-cover"
              :alt="profile?.name ? `รูปโปรไฟล์ ${profile.name}` : 'รูปโปรไฟล์'"
            />
            <span v-else aria-hidden="true">{{ avatarInitials }}</span>
          </span>
        </button>

        <div
          v-else
          aria-label="บัญชีผู้ดูแลระบบ"
          class="w-11 h-11 flex items-center justify-center shrink-0"
        >
          <span
            class="w-9 h-9 rounded-full border-2 border-white overflow-hidden bg-purple-light flex items-center justify-center font-mali font-bold text-[12px] text-dark"
          >
            <img
              v-if="profile?.img"
              :src="profile.img"
              class="w-full h-full object-cover"
              alt="รูปโปรไฟล์ผู้ดูแลระบบ"
            />
            <span v-else aria-hidden="true">{{ avatarInitials }}</span>
          </span>
        </div>
      </div>
    </div>

    <!-- Mobile / Tablet expandable search tray (overlays below navbar without changing --navbar-height) -->
    <Transition name="slide-down">
      <div
        v-if="showSearch && mobileSearchOpen"
        class="lg:hidden absolute left-0 right-0 top-full bg-nav border-b-4 border-purple px-3 sm:px-4 py-2.5 shadow-navbar"
      >
        <div class="relative max-w-[640px] mx-auto">
          <Search
            :size="16"
            :stroke-width="2.5"
            aria-hidden="true"
            class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-300 pointer-events-none"
          />
          <input
            ref="mobileSearchInput"
            :value="searchQuery"
            @input="emit('update:searchQuery', $event.target.value)"
            @keydown.esc="closeMobileSearch"
            type="search"
            aria-label="ค้นหาห้องเรียน"
            placeholder="ค้นหาชื่อห้อง ระดับชั้น หรือครูผู้สอน..."
            class="w-full pl-9 pr-10 py-2 rounded-xl bg-white/10 border-2 border-gray-500 text-white text-[14px] placeholder-gray-300 focus:border-purple focus:bg-white/15 transition"
          />
          <button
            v-if="searchQuery"
            type="button"
            @click="emit('update:searchQuery', '')"
            aria-label="ล้างคำค้นหา"
            class="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-gray-200 hover:bg-orange hover:text-dark transition"
          >
            <X :size="15" :stroke-width="3" />
          </button>
        </div>
      </div>
    </Transition>
  </header>
</template>
