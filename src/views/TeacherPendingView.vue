<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { Hourglass, XCircle, LogOut, Check, X, RefreshCw } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../composables/useAuth.js'
import { toast } from '../composables/useToast'

const router = useRouter()
const { user, profile, fetchProfile, signOut } = useAuth()

const rejected = computed(() => profile.value?.teacher_status === 'rejected')
const checking = ref(false)
const signingOut = ref(false)
const lastCheckedAt = ref(null)

const lastCheckedLabel = computed(() => {
  if (!lastCheckedAt.value) return ''
  return lastCheckedAt.value.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
})

let realtimeChannel = null
let pollTimer = null

async function checkStatus({ silent = false } = {}) {
  const userId = user.value?.id
  if (!userId || checking.value) return

  checking.value = true
  try {
    const updated = await fetchProfile(userId)
    lastCheckedAt.value = new Date()

    if (updated?.role === 'teacher') {
      toast.success('บัญชีครูของคุณได้รับการอนุมัติแล้ว')
      router.replace('/teacher')
      return
    }
    if (!silent) {
      if (updated?.teacher_status === 'rejected') {
        toast.warning('คำขอของคุณไม่ได้รับการอนุมัติ')
      } else {
        toast.info('ยังอยู่ระหว่างรอผู้ดูแลระบบตรวจสอบ')
      }
    }
  } catch (err) {
    console.error('TeacherPendingView checkStatus error:', err)
    if (!silent) {
      toast.error('ตรวจสอบสถานะไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    }
  } finally {
    checking.value = false
  }
}

watch(
  () => profile.value?.role,
  (role) => {
    if (role === 'teacher') {
      router.replace('/teacher')
    }
  },
  { immediate: true }
)

function onVisibilityChange() {
  if (document.visibilityState === 'visible') {
    checkStatus({ silent: true })
  }
}

onMounted(() => {
  const userId = user.value?.id
  if (!userId) return

  lastCheckedAt.value = new Date()

  // Realtime subscription บนตาราง profiles ของผู้ใช้คนนี้
  realtimeChannel = supabase
    .channel(`teacher-pending-${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      () => {
        checkStatus({ silent: true })
      }
    )
    .subscribe()

  // Fallback polling ทุก 20 วินาที (เผื่อ Realtime หลุดหรือยังไม่ได้เปิด publication)
  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && !rejected.value) {
      checkStatus({ silent: true })
    }
  }, 20000)

  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel)
    realtimeChannel = null
  }
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

async function logout() {
  if (signingOut.value) return
  signingOut.value = true
  try {
    const { error } = await signOut()
    if (error) {
      toast.error(user.value
        ? 'ออกจากระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
        : 'ออกจากระบบบนเครื่องนี้แล้ว แต่เซิร์ฟเวอร์ยังไม่ยืนยันคำขอ')
      if (user.value) return
    }
    router.replace('/')
  } finally {
    signingOut.value = false
  }
}
</script>

<template>
  <div class="bg-gray-light min-h-screen supports-[height:100dvh]:min-h-dvh font-mitr flex flex-col">

    <!-- ========== NAVBAR ========== -->
    <header class="sticky top-0 z-30 bg-dark border-b-4 border-purple h-[var(--navbar-height)] box-border">
      <div class="h-full flex items-center gap-2 md:gap-4 px-3 sm:px-4 md:px-6">
        <div class="flex items-center gap-2 md:gap-2.5 min-w-0">
          <img src="/img/logo.png"
            class="w-9 h-9 md:w-11 md:h-11 object-cover rounded-lg shrink-0"
            alt="" />
          <span class="font-mali font-bold text-sm sm:text-base md:text-lg text-white whitespace-nowrap">
            ห้องเรียนของฉัน
          </span>
        </div>

        <div class="flex-1"></div>

        <button type="button" @click="logout" :disabled="signingOut" aria-label="ออกจากระบบ"
          class="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] rounded-xl text-[13px] sm:text-[14px] text-gray-200 font-semibold hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap">
          <LogOut :size="17" :stroke-width="2.5" aria-hidden="true" />
          <span class="hidden sm:inline">ออกจากระบบ</span>
        </button>
      </div>
    </header>

    <!-- ========== เนื้อหา ========== -->
    <main
      class="relative overflow-hidden flex-auto flex items-center justify-center px-4 sm:px-6 py-8 sm:py-10">

      <!-- ของตกแต่งพื้นหลัง (ลอยเบาๆ) -->
      <div aria-hidden="true" class="pointer-events-none absolute inset-0">
        <div
          class="pending-deco pending-float-a hidden sm:block w-24 h-24 rounded-2xl bg-orange border-[3px] border-dark top-[12%] left-[7%] rotate-12">
        </div>
        <div
          class="pending-deco pending-float-b w-14 h-14 rounded-full bg-purple border-[3px] border-dark top-[18%] right-[9%]">
        </div>
        <div
          class="pending-deco pending-float-b hidden sm:block w-16 h-16 rounded-xl bg-purple-light border-[3px] border-dark bottom-[14%] left-[12%] -rotate-12">
        </div>
        <div
          class="pending-deco pending-float-a w-20 h-20 rounded-full bg-orange border-[3px] border-dark bottom-[10%] right-[7%]">
        </div>
        <div
          class="pending-deco pending-float-c hidden md:block w-8 h-8 rounded-md bg-white border-[3px] border-dark top-[55%] left-[3%]">
        </div>
        <div
          class="pending-deco pending-float-c hidden md:block w-6 h-6 rounded-full bg-purple border-[3px] border-dark top-[8%] left-[45%]">
        </div>
      </div>

      <!-- การ์ดหลัก -->
      <div
        class="pending-pop-in relative z-10 w-full max-w-[420px] bg-white border-3 border-dark rounded-2xl shadow-offset p-5 sm:p-8 flex flex-col items-center text-center">

        <!-- ป้ายสถานะ -->
        <span
          class="pending-fade-up inline-flex items-center gap-2 px-3 py-1 rounded-full border-2 border-dark text-[11.5px] sm:text-[12px] font-bold"
          :class="rejected ? 'bg-red-100 text-danger-text' : 'bg-[#fff0d6] text-dark'"
          style="animation-delay: 0.15s">
          <span class="relative flex w-2.5 h-2.5" aria-hidden="true">
            <span v-if="!rejected"
              class="absolute inline-flex w-full h-full rounded-full bg-orange opacity-75 motion-safe:animate-ping"></span>
            <span class="relative inline-flex w-2.5 h-2.5 rounded-full border border-dark"
              :class="rejected ? 'bg-danger' : 'bg-orange'"></span>
          </span>
          {{ rejected ? 'ไม่ได้รับการอนุมัติ' : 'กำลังรอตรวจสอบ' }}
        </span>

        <!-- ไอคอนหลัก + วงคลื่น -->
        <div class="pending-fade-up relative mt-6 w-20 h-20 flex items-center justify-center"
          style="animation-delay: 0.25s" aria-hidden="true">
          <template v-if="!rejected">
            <span class="pending-ring absolute inset-0 rounded-full border-3 border-orange"></span>
            <span class="pending-ring absolute inset-0 rounded-full border-3 border-orange"
              style="animation-delay: 1.1s"></span>
          </template>

          <div class="relative w-20 h-20 rounded-full border-3 border-dark flex items-center justify-center"
            :class="rejected ? 'bg-red-100 text-danger-text pending-shake' : 'bg-[#fff0d6] text-dark'">
            <XCircle v-if="rejected" :size="36" :stroke-width="2.5" />
            <Hourglass v-else :size="36" :stroke-width="2.5" class="pending-hourglass" />
          </div>
        </div>

        <!-- หัวข้อ + คำอธิบาย -->
        <div class="pending-fade-up mt-5" style="animation-delay: 0.35s">
          <template v-if="rejected">
            <h1 class="font-mali font-bold text-xl text-dark">คำขอไม่ได้รับการอนุมัติ</h1>
            <p class="text-[13px] sm:text-[13.5px] text-gray leading-relaxed mt-2">
              ผู้ดูแลระบบไม่อนุมัติบัญชีครูของคุณ หากคิดว่าเป็นความผิดพลาด กรุณาติดต่อผู้ดูแลระบบของสถานศึกษา
              หรือออกจากระบบเพื่อสมัครใช้งานในบทบาทนักเรียนแทน
            </p>
          </template>
          <template v-else>
            <h1 class="font-mali font-bold text-xl text-dark">รออนุมัติบัญชีครู</h1>
            <p class="text-[13px] sm:text-[13.5px] text-gray leading-relaxed mt-2">
              บัญชีครูของคุณอยู่ระหว่างรอผู้ดูแลระบบตรวจสอบ เมื่ออนุมัติแล้วหน้านี้จะพาคุณเข้าสู่ระบบครูให้อัตโนมัติ
            </p>
          </template>
        </div>

        <!-- ขั้นตอน 3 ขั้น (HTML ถูกต้อง: li ทั้งหมดอยู่ใต้ ol) -->
        <ol aria-label="ขั้นตอนการอนุมัติบัญชีครู"
          class="pending-fade-up relative mt-7 w-full grid grid-cols-3 items-start"
          style="animation-delay: 0.5s">
          <!-- 1: ส่งคำขอ -->
          <li class="relative flex flex-col items-center gap-1.5">
            <span aria-hidden="true"
              class="absolute top-[15px] left-[calc(50%+18px)] right-[calc(-50%+18px)] h-[3px] rounded bg-dark"></span>
            <span
              class="pending-step-pop relative z-10 w-8 h-8 rounded-full border-2 border-dark bg-[#c8e6c9] flex items-center justify-center"
              style="animation-delay: 0.7s">
              <Check :size="16" :stroke-width="3" aria-hidden="true" />
            </span>
            <span class="text-[11px] sm:text-[11.5px] font-semibold text-dark">ส่งคำขอ</span>
          </li>

          <!-- 2: ตรวจสอบ -->
          <li class="relative flex flex-col items-center gap-1.5"
            :aria-current="!rejected ? 'step' : undefined">
            <span aria-hidden="true"
              class="absolute top-[15px] left-[calc(50%+18px)] right-[calc(-50%+18px)] h-[3px] rounded overflow-hidden"
              :class="rejected ? 'bg-dark' : 'bg-dark/15'">
              <span v-if="!rejected" class="pending-shimmer block h-full w-1/2 bg-orange"></span>
            </span>
            <span v-if="rejected"
              class="pending-step-pop relative z-10 w-8 h-8 rounded-full border-2 border-dark bg-[#c8e6c9] flex items-center justify-center"
              style="animation-delay: 0.9s">
              <Check :size="16" :stroke-width="3" aria-hidden="true" />
            </span>
            <span v-else
              class="pending-step-pulse relative z-10 w-8 h-8 rounded-full border-2 border-dark bg-orange flex items-center justify-center font-mali font-bold text-[13px]">
              2
            </span>
            <span class="text-[11px] sm:text-[11.5px] font-semibold text-dark">ตรวจสอบ</span>
          </li>

          <!-- 3: ผลการอนุมัติ -->
          <li class="relative flex flex-col items-center gap-1.5"
            :aria-current="rejected ? 'step' : undefined">
            <span v-if="rejected"
              class="pending-step-pop relative z-10 w-8 h-8 rounded-full border-2 border-dark bg-red-100 text-danger-text flex items-center justify-center"
              style="animation-delay: 1.1s">
              <X :size="16" :stroke-width="3" aria-hidden="true" />
            </span>
            <span v-else
              class="relative z-10 w-8 h-8 rounded-full border-2 border-dashed border-dark/40 bg-white flex items-center justify-center font-mali font-bold text-[13px] text-dark/50">
              3
            </span>
            <span class="text-[11px] sm:text-[11.5px] font-semibold"
              :class="rejected ? 'text-danger-text' : 'text-gray'">
              {{ rejected ? 'ไม่อนุมัติ' : 'อนุมัติ' }}
            </span>
          </li>
        </ol>

        <!-- ปุ่มควบคุม + สถานะตรวจสอบอัตโนมัติ -->
        <div class="pending-fade-up mt-6 w-full flex flex-col items-center gap-3" style="animation-delay: 0.65s">
          <div class="w-full flex flex-col sm:flex-row gap-2.5">
            <button type="button" @click="checkStatus({ silent: false })" :disabled="checking"
              class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-dark text-[13px] font-bold shadow-offset-xs hover:-translate-y-0.5 disabled:opacity-50 transition"
              :class="rejected ? 'bg-white text-dark hover:bg-gray-light' : 'bg-orange text-dark'">
              <RefreshCw :size="15" :stroke-width="2.5" :class="checking && 'animate-spin'" aria-hidden="true" />
              {{ checking ? 'กำลังตรวจสอบ...' : 'ตรวจสอบสถานะตอนนี้' }}
            </button>

            <button v-if="rejected" type="button" @click="logout" :disabled="signingOut"
              class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-dark text-white text-[13px] font-bold shadow-offset-xs hover:-translate-y-0.5 transition">
              <LogOut :size="15" :stroke-width="2.5" aria-hidden="true" />
              ออกจากระบบ
            </button>
          </div>

          <p v-if="!rejected" role="status"
            class="inline-flex flex-wrap items-center justify-center gap-2 text-[11.5px] sm:text-[12px] text-gray">
            <span class="pending-dots" aria-hidden="true"><i></i><i></i><i></i></span>
            <span>ตรวจสอบสถานะให้อัตโนมัติ ไม่ต้องรีเฟรช</span>
            <span v-if="lastCheckedLabel" class="tabular-nums">· ล่าสุด {{ lastCheckedLabel }} น.</span>
          </p>
        </div>
      </div>
    </main>
  </div>
</template>
