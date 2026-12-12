<script setup>
import { RouterView, useRoute, useRouter } from 'vue-router'
import { computed, ref, watch, onMounted, onBeforeUnmount, onErrorCaptured } from 'vue'
import { Plus, AlertTriangle, RefreshCw, Home } from 'lucide-vue-next'
import { useAuth } from './composables/useAuth'
import { useClassroomModals } from './composables/useModals'
import { useCardPress } from './composables/useCardPress'
import { useToast } from './composables/useToast'
import CreateClassroomModal from './components/CreateClassroomModal.vue'
import JoinClassroomModal from './components/JoinClassroomModal.vue'
import ToastContainer from './components/ToastContainer.vue'

const route = useRoute()
const router = useRouter()
const { profile, user } = useAuth()
const { showCreate, showJoin, refreshTrigger } = useClassroomModals()
const { toast } = useToast()
useCardPress()

const isDashboard = computed(
  () => route.name === 'student-home' || route.name === 'teacher-home'
)

const fabLabel = computed(() =>
  profile.value?.role === 'teacher' ? 'สร้างห้องเรียนใหม่' : 'เข้าร่วมห้องเรียนด้วยรหัส'
)

const homeRoute = computed(() => {
  const role = profile.value?.role
  if (role === 'admin') return '/admin'
  if (role === 'teacher') return '/teacher'
  if (role === 'student') return '/student'
  return '/'
})

const fatalError = ref(null)
const viewKey = ref(0)
const routerViewKey = computed(() => {
  if (route.name === 'student-quiz-detail' || route.name === 'student-assignment-detail') {
    return `${viewKey.value}:${route.path}:${user.value?.id ?? ''}`
  }
  return viewKey.value
})

function recoverView() {
  fatalError.value = null
  viewKey.value++
}

function reloadPage() {
  window.location.reload()
}

function goHomeFromError() {
  fatalError.value = null
  viewKey.value++
  router.push(homeRoute.value)
}

onErrorCaptured((err, instance, info) => {
  console.error('[App ErrorBoundary]', { info, err })
  const isRenderError =
    typeof info === 'string' &&
    (info.includes('render') || info.includes('setup') || info.includes('mounted'))

  if (isRenderError) {
    fatalError.value = {
      message: err instanceof Error ? err.message : String(err ?? 'เกิดข้อผิดพลาดในการแสดงผล'),
    }
    return false
  }

  toast.error('เกิดข้อผิดพลาดที่ไม่คาดคิด กรุณาลองใหม่อีกครั้ง')
  return false
})

function onGlobalAppError(event) {
  const detail = event?.detail ?? {}
  const info = String(detail.info ?? '')
  if (info.includes('render') || info.includes('setup')) {
    fatalError.value = {
      message: detail.message || 'เกิดข้อผิดพลาดในการแสดงผล',
    }
    return
  }
  toast.error('เกิดข้อผิดพลาดที่ไม่คาดคิด กรุณาลองใหม่อีกครั้ง')
}

watch(
  () => route.fullPath,
  () => {
    if (fatalError.value) fatalError.value = null
  }
)

onMounted(() => {
  window.addEventListener('app:error', onGlobalAppError)
})

onBeforeUnmount(() => {
  window.removeEventListener('app:error', onGlobalAppError)
})

function openPrimaryAction() {
  if (profile.value?.role === 'teacher') {
    showCreate.value = true
  } else {
    showJoin.value = true
  }
}

function onCreated() {
  showCreate.value = false
  refreshTrigger.value++
}

function onJoined() {
  showJoin.value = false
  refreshTrigger.value++
}
</script>

<template>
  <a href="#main-content" class="skip-link">ข้ามไปยังเนื้อหาหลัก</a>

  <div id="main-content" tabindex="-1" class="outline-none">
    <div
      v-if="fatalError"
      role="alert"
      class="min-h-screen bg-gray-light flex items-center justify-center p-6"
    >
      <div class="w-full max-w-[440px] bg-white border-3 border-dark rounded-2xl shadow-offset p-6 sm:p-8 text-center">
        <div class="mx-auto w-14 h-14 rounded-2xl border-3 border-dark bg-orange/30 flex items-center justify-center mb-4">
          <AlertTriangle :size="28" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
        </div>
        <h1 class="font-mali font-bold text-xl text-dark">
          เกิดข้อผิดพลาดในการแสดงผลหน้านี้
        </h1>
        <p class="text-[13.5px] text-gray mt-2 mb-6 leading-relaxed">
          ขออภัย ระบบพบปัญหาชั่วคราว คุณสามารถลองโหลดหน้านี้ใหม่หรือกลับไปยังหน้าหลักได้
        </p>
        <div class="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            @click="recoverView"
            class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition"
          >
            <RefreshCw :size="16" :stroke-width="2.5" aria-hidden="true" />
            ลองใหม่
          </button>
          <button
            type="button"
            @click="reloadPage"
            class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dark bg-white text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 hover:bg-gray-light active:translate-y-0.5 active:shadow-none transition"
          >
            รีเฟรชหน้า
          </button>
        </div>
        <button
          type="button"
          @click="goHomeFromError"
          class="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2 text-[13px] font-semibold text-purple-dark hover:underline"
        >
          <Home :size="15" :stroke-width="2.5" aria-hidden="true" />
          กลับหน้าหลัก
        </button>
      </div>
    </div>

    <RouterView v-else :key="routerViewKey" />
  </div>

  <div
    v-if="!fatalError && profile && isDashboard"
    class="group fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 sm:bottom-8 sm:right-8 z-20"
  >
    <span
      role="tooltip"
      class="pointer-events-none opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-200 absolute bottom-full right-0 mb-3 w-max max-w-[calc(100vw-3rem)] bg-dark text-white text-[13px] font-mitr font-medium px-3.5 py-2 rounded-xl border-2 border-dark shadow-offset-sm"
    >
      {{ fabLabel }}
      <span
        aria-hidden="true"
        class="absolute -bottom-[6px] right-6 w-2.5 h-2.5 bg-dark border-r-2 border-b-2 border-dark rotate-45"
      ></span>
    </span>

    <button
      type="button"
      @click="openPrimaryAction"
      :aria-label="fabLabel"
      class="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-orange border-3 border-dark shadow-offset flex items-center justify-center text-dark shrink-0 hover:-translate-y-0.5 hover:shadow-offset-lg active:translate-y-0.5 active:shadow-offset-xs transition-all duration-150"
    >
      <Plus :size="28" :stroke-width="2.75" />
    </button>
  </div>

  <CreateClassroomModal
    v-if="showCreate"
    @close="showCreate = false"
    @created="onCreated"
  />
  <JoinClassroomModal
    v-if="showJoin"
    @close="showJoin = false"
    @joined="onJoined"
  />

  <ToastContainer />
</template>
