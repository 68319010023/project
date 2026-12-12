<script setup>
import { computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowLeft, Bot } from 'lucide-vue-next'
import { useClassroomDetail } from '../../composables/useClassroomDetail.js'
import { getClassroomColorById } from '../../lib/classroomColors.js'
import AppNavbar from '../../components/AppNavbar.vue'
import TutorChat from '../../components/student/TutorChat.vue'

const route = useRoute()
const classroomId = computed(() => String(route.params.id || ''))
const initialAssignmentId = computed(() =>
  typeof route.query.assignment === 'string' ? route.query.assignment : null
)
const initialAnnouncementId = computed(() =>
  typeof route.query.announcement === 'string' ? route.query.announcement : null
)

const roomColor = computed(() => getClassroomColorById(classroomId.value))
const {
  classroom, loading,
  assignments, assignmentsLoading,
  announcements, announcementsLoading,
  loadClassroom, loadAssignments, loadAnnouncements,
} = useClassroomDetail(classroomId)

async function loadData() {
  await Promise.all([loadClassroom(), loadAssignments(), loadAnnouncements()])
}

onMounted(loadData)
watch(classroomId, loadData)
</script>

<template>
  <div class="bg-gray-light h-dvh flex flex-col [&>header]:shrink-0 font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[
      { label: 'หน้ารวมห้องเรียน', to: '/student' },
      { label: classroom?.name ?? '...', to: { name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'tutor' } } },
      { label: 'AI ติวเตอร์' },
    ]" />

    <!-- หัวห้องเรียนแบบกะทัดรัด -->
    <div class="relative shrink-0 overflow-hidden border-b-3 border-dark px-3 sm:px-6 py-2 sm:py-3.5 [@media(max-height:420px)]:hidden"
      :style="{ background: `linear-gradient(135deg, ${roomColor.from} 0%, ${roomColor.to} 100%)` }">
      <div class="absolute inset-0 pointer-events-none opacity-[0.12]"
        style="background-image: radial-gradient(#1a1a1a 1.5px, transparent 1.5px); background-size: 18px 18px;" />

      <div class="max-w-[960px] mx-auto relative flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 shrink-0 rounded-xl border-3 border-dark bg-white flex items-center justify-center shadow-offset-sm -rotate-3">
            <Bot :size="20" :stroke-width="2.5" class="text-dark" />
          </div>
          <div class="min-w-0">
            <h1 class="font-mali font-bold text-[18px] sm:text-xl text-dark truncate">
              <span v-if="loading" class="inline-block h-6 w-40 rounded bg-white/50 animate-pulse align-middle" />
              <template v-else>{{ classroom?.name ?? 'AI ติวเตอร์' }}</template>
            </h1>
          </div>
        </div>

        <router-link :to="{ name: 'classroom-detail', params: { id: classroomId }, query: { tab: 'tutor' } }"
          class="inline-flex items-center gap-1.5 h-11 sm:h-9 px-3.5 rounded-full border-2 border-dark bg-white text-[12.5px] font-bold text-dark shrink-0
                 shadow-offset-sm hover:-translate-y-0.5 transition">
          <ArrowLeft :size="14" :stroke-width="3" />
          กลับห้องเรียน
        </router-link>
      </div>
    </div>

    <!-- Skeleton loading -->
    <div v-if="loading" class="flex-1 min-h-0 w-full max-w-[960px] mx-auto px-3 sm:px-6 py-4 animate-pulse">
      <div class="h-full bg-white border-3 border-dark rounded-2xl flex flex-col overflow-hidden">
        <div class="h-16 bg-purple-light/40 border-b-3 border-dark" />
        <div class="flex-1 p-6 space-y-4">
          <div class="h-12 w-2/3 bg-gray-100 rounded-2xl" />
          <div class="h-12 w-1/2 bg-gray-100 rounded-2xl ml-auto" />
          <div class="h-16 w-3/4 bg-gray-100 rounded-2xl" />
        </div>
        <div class="h-20 border-t-3 border-dark bg-gray-light/50" />
      </div>
    </div>

    <div v-else-if="!classroom" class="flex flex-col items-center gap-4 text-center py-20 px-4">
      <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 max-w-md w-full flex flex-col items-center gap-4">
        <p class="font-mali font-bold text-lg text-dark">ไม่พบห้องเรียนนี้</p>
        <router-link to="/student"
          class="px-5 py-2.5 rounded-xl border-2 border-dark bg-purple text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 transition">
          กลับหน้ารวมห้องเรียน
        </router-link>
      </div>
    </div>

    <TutorChat v-else
      :key="classroomId"
      :classroom-id="classroomId"
      :classroom="classroom"
      :assignments="assignments"
      :assignments-loading="assignmentsLoading"
      :announcements="announcements"
      :announcements-loading="announcementsLoading"
      :initial-assignment-id="initialAssignmentId"
      :initial-announcement-id="initialAnnouncementId"
      :standalone="true" />
  </div>
</template>
