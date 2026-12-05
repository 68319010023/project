<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import AppNavbar from '../components/AppNavbar.vue'
import TeacherClassroomDetail from './teacher/ClassroomDetail.vue'
import StudentClassroomDetail from './student/ClassroomDetail.vue'

const route = useRoute()
const { profile, loading } = useAuth()

const classroomId = computed(() => String(route.params.id || ''))
const fallbackHome = computed(() => {
  if (profile.value?.role === 'admin') return '/admin'
  if (profile.value?.role === 'teacher') return '/teacher'
  if (profile.value?.role === 'student') return '/student'
  return '/'
})
</script>

<template>
  <TeacherClassroomDetail
    v-if="profile?.role === 'teacher'"
    :key="`teacher-${classroomId}`"
    :classroom-id="classroomId"
  />
  <StudentClassroomDetail
    v-else-if="profile?.role === 'student'"
    :key="`student-${classroomId}`"
    :classroom-id="classroomId"
  />
  <div v-else-if="loading || !profile" class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[{ label: 'กำลังโหลดห้องเรียน...' }]" />
    <div class="animate-pulse">
      <div class="border-b-3 border-dark px-6 py-10 bg-gray-light">
        <div class="max-w-[1000px] mx-auto">
          <div class="h-8 w-52 bg-gray-300 rounded-lg" />
          <div class="h-5 w-28 bg-gray-300 rounded-full mt-3" />
        </div>
      </div>
      <div class="border-b-3 border-dark bg-white px-6 flex gap-6 max-w-[1000px] mx-auto">
        <div class="h-10 w-20 bg-gray-200 rounded my-3" />
        <div class="h-10 w-20 bg-gray-200 rounded my-3" />
        <div class="h-10 w-20 bg-gray-200 rounded my-3" />
      </div>
      <div class="max-w-[1000px] mx-auto px-6 py-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="sm:col-span-2 h-[150px] border-3 border-dark rounded-2xl bg-white" />
        <div class="h-[150px] border-3 border-dark rounded-2xl bg-white" />
      </div>
    </div>
  </div>
  <div v-else class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[{ label: 'ไม่สามารถเข้าถึงห้องเรียน' }]" />
    <main class="max-w-[600px] mx-auto px-4 sm:px-6 py-20 text-center flex flex-col items-center gap-4">
      <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 w-full flex flex-col items-center gap-4">
        <h1 class="font-mali font-bold text-xl text-dark">บัญชีนี้ไม่สามารถเปิดหน้าห้องเรียนได้</h1>
        <p class="text-[13.5px] text-gray leading-relaxed">
          หน้าห้องเรียนรองรับเฉพาะบัญชีครูและนักเรียน กรุณากลับไปยังหน้าหลักของคุณ
        </p>
        <router-link :to="fallbackHome"
          class="px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 transition">
          กลับหน้าหลัก
        </router-link>
      </div>
    </main>
  </div>
</template>
