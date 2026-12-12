<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Compass, Home } from 'lucide-vue-next'
import { useAuth } from '../composables/useAuth'

const route = useRoute()
const router = useRouter()
const { user, profile } = useAuth()

const homeTarget = computed(() => {
  if (!user.value || !profile.value) {
    return { to: '/', label: 'กลับหน้าแรก' }
  }

  const { role, teacher_status: teacherStatus } = profile.value
  if (role === 'admin') {
    return { to: '/admin', label: 'กลับหน้าผู้ดูแลระบบ' }
  }
  if (role === 'teacher') {
    return { to: '/teacher', label: 'กลับหน้ารวมห้องเรียน' }
  }
  if (role === 'student' && (teacherStatus === 'pending' || teacherStatus === 'rejected')) {
    return { to: '/teacher/pending', label: 'กลับหน้าสถานะคำขอ' }
  }
  return { to: '/student', label: 'กลับหน้ารวมห้องเรียน' }
})

function goBack() {
  if (window.history.length > 1) {
    router.back()
  } else {
    router.push(homeTarget.value.to)
  }
}
</script>

<template>
  <main
    class="min-h-screen supports-[height:100dvh]:min-h-dvh bg-gray-light font-mitr flex items-center justify-center px-4 py-12"
  >
    <section
      class="w-full max-w-[520px] bg-white border-3 border-dark rounded-2xl shadow-offset p-6 sm:p-10 text-center"
    >
      <div
        class="mx-auto w-20 h-20 rounded-2xl border-3 border-dark bg-purple-light shadow-offset-sm flex items-center justify-center"
        aria-hidden="true"
      >
        <Compass :size="38" :stroke-width="2.5" class="text-dark" />
      </div>

      <p
        class="mt-6 font-mali font-bold text-[56px] sm:text-[68px] leading-none text-dark tracking-tight"
        aria-hidden="true"
      >
        404
      </p>

      <h1 class="mt-3 font-mali font-bold text-2xl sm:text-[26px] text-dark">
        ไม่พบหน้าที่คุณค้นหา
      </h1>

      <p class="mt-2.5 text-[14px] sm:text-[15px] text-gray leading-relaxed">
        ลิงก์อาจถูกย้าย ลบไปแล้ว หรือพิมพ์ที่อยู่เว็บไม่ถูกต้อง
      </p>

      <p
        class="mt-4 inline-block max-w-full px-3 py-1.5 rounded-lg border-2 border-dark bg-gray-light font-mono text-[12.5px] text-dark truncate"
        :title="route.fullPath"
      >
        {{ route.fullPath }}
      </p>

      <div class="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
        <button
          type="button"
          @click="goBack"
          class="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border-2 border-dark bg-white text-dark text-[14px] font-bold shadow-offset-sm hover:-translate-y-0.5 hover:bg-gray-light active:translate-y-0.5 active:shadow-none transition"
        >
          <ArrowLeft :size="16" :stroke-width="2.5" />
          ย้อนกลับ
        </button>

        <router-link
          :to="homeTarget.to"
          class="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark text-[14px] font-bold shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition"
        >
          <Home :size="16" :stroke-width="2.5" />
          {{ homeTarget.label }}
        </router-link>
      </div>
    </section>
  </main>
</template>
