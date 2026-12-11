<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useClassroomDetail } from '../../composables/useClassroomDetail.js'
import { useAuth } from '../../composables/useAuth.js'
import AppNavbar from '../../components/AppNavbar.vue'
import HeroSection from '../../components/HeroSection.vue'
import TabNav from '../../components/TabNav.vue'
import Overview from '../../components/student/Overview.vue'
import ClassroomAnnouncements from '../../components/ClassroomAnnouncements.vue'
import Members from '../../components/student/Members.vue'
import Assignments from '../../components/student/Assignments.vue'
import TutorChat from '../../components/student/TutorChat.vue'

const props = defineProps({
  classroomId: { type: String, required: true },
})

const {
  classroom, loading,
  members, membersLoading,
  assignments, assignmentsLoading,
  announcements, announcementsLoading,
  submissions, submissionsLoading,
  quizzes, quizzesLoading,
  quizSubmissions, quizSubmissionsLoading,
  memberCount, assignmentCount, dueSoonCount,
  mySubmittedCount, upcomingAssignments, isLate,
  loadAll, formatDate,
} = useClassroomDetail(props.classroomId)

const route = useRoute()
const router = useRouter()
const { user } = useAuth()

const STUDENT_TABS = [
  { id: 'overview', label: 'ภาพรวม' },
  { id: 'announcements', label: 'ประกาศ/สื่อ' },
  { id: 'assignments', label: 'การบ้าน' },
  { id: 'tutor', label: 'AI ติวเตอร์', icon: 'sparkles', accent: true },
  { id: 'members', label: 'สมาชิก' },
]
const VALID_TABS = STUDENT_TABS.map((t) => t.id)

function resolveTab(tabQuery) {
  return typeof tabQuery === 'string' && VALID_TABS.includes(tabQuery) ? tabQuery : 'overview'
}

const activeTab = ref(resolveTab(route.query.tab))
const hasOpenedTutor = ref(activeTab.value === 'tutor')

watch(
  () => route.query.tab,
  (tab) => {
    const resolved = resolveTab(tab)
    if (activeTab.value !== resolved) activeTab.value = resolved
  }
)

watch(activeTab, (tab) => {
  if (tab === 'tutor') hasOpenedTutor.value = true
  const current = resolveTab(route.query.tab)
  if (current === tab && (tab !== 'overview' || !route.query.tab)) return
  const nextQuery = { ...route.query }
  if (tab === 'overview') delete nextQuery.tab
  else nextQuery.tab = tab
  router.replace({ query: nextQuery })
})

const mySubmittedCountRef = computed(() =>
  user.value?.id ? mySubmittedCount(user.value.id).value : 0
)
const myUpcomingAssignments = computed(() =>
  user.value?.id ? upcomingAssignments(user.value.id).value : []
)

function mySubmissionFor(assignmentId) {
  return submissions.value.find(
    (s) => s.assignment_id === assignmentId && s.student_id === user.value?.id
  )
}

function myQuizSubmissionFor(quizId) {
  return quizSubmissions.value.find(
    (s) => s.quiz_id === quizId && s.student_id === user.value?.id
  )
}

onMounted(async () => {
  await loadAll()
})
</script>

<template>
  <div class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[
      { label: 'หน้ารวมห้องเรียน', to: '/student' },
      { label: classroom?.name ?? '...' }
    ]" />

    <!-- Skeleton loading -->
    <div v-if="loading" class="animate-pulse">
      <div class="border-b-3 border-dark px-4 sm:px-6 py-8 sm:py-10 bg-gray-light">
        <div class="max-w-[1000px] mx-auto">
          <div class="h-8 w-48 bg-gray-300 rounded-lg" />
          <div class="h-5 w-24 bg-gray-300 rounded-full mt-3" />
        </div>
      </div>
      <div class="border-b-3 border-dark bg-dark px-4 sm:px-6">
        <div class="max-w-[1000px] mx-auto flex gap-3 py-2.5">
          <div class="h-9 w-20 bg-white/20 rounded-lg" />
          <div class="h-9 w-20 bg-white/10 rounded-lg" />
          <div class="h-9 w-20 bg-white/10 rounded-lg" />
          <div class="h-9 w-24 bg-white/10 rounded-lg" />
        </div>
      </div>
      <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="sm:col-span-2 h-[150px] border-3 border-dark rounded-2xl bg-white" />
        <div class="h-[150px] border-3 border-dark rounded-2xl bg-white" />
      </div>
    </div>

    <div v-else-if="!classroom" class="flex flex-col items-center gap-4 text-center py-20 px-4">
      <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 max-w-md w-full flex flex-col items-center gap-4">
        <p class="font-mali font-bold text-lg text-dark">ไม่พบห้องเรียนนี้</p>
        <p class="text-gray text-[13.5px]">ห้องเรียนอาจถูกลบไปแล้ว หรือคุณไม่ได้เป็นสมาชิกของห้องนี้</p>
        <router-link to="/student"
          class="px-5 py-2.5 rounded-xl border-2 border-dark bg-purple text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 transition">
          กลับหน้ารวมห้องเรียน
        </router-link>
      </div>
    </div>

    <template v-else>
      <HeroSection :classroom="classroom" :classroom-id="classroomId" />

      <TabNav v-model:active-tab="activeTab" :tabs="STUDENT_TABS" />

      <main>
        <Overview
          v-if="activeTab === 'overview'"
          :classroom-id="classroomId"
          :member-count="memberCount"
          :assignment-count="assignmentCount"
          :submitted-count="mySubmittedCountRef"
          :due-soon-count="dueSoonCount"
          :upcoming-assignments="myUpcomingAssignments"
          :loading="loading || membersLoading || assignmentsLoading || submissionsLoading || quizzesLoading || quizSubmissionsLoading"
          @go-tab="activeTab = $event"
        />

        <ClassroomAnnouncements
          v-else-if="activeTab === 'announcements'"
          :classroom-id="classroomId"
          :can-manage="false"
          :format-date="formatDate"
        />

        <Members
          v-else-if="activeTab === 'members'"
          :classroom="classroom"
          :members="members"
          :current-user-id="user?.id"
          :members-loading="membersLoading"
        />

        <Assignments
          v-else-if="activeTab === 'assignments'"
          :classroom-id="classroomId"
          :assignments="assignments"
          :assignments-loading="assignmentsLoading"
          :submissions-loading="submissionsLoading"
          :my-submission-for="mySubmissionFor"
          :format-date="formatDate"
          :is-late="isLate"
          :quizzes="quizzes"
          :quizzes-loading="quizzesLoading || quizSubmissionsLoading"
          :my-quiz-submission-for="myQuizSubmissionFor"
        />

        <!-- คง instance ของ TutorChat ไว้ด้วย v-show เพื่อไม่ให้หลุดสถานะหรือกระพริบตอนสลับแท็บ -->
        <TutorChat
          v-if="hasOpenedTutor"
          v-show="activeTab === 'tutor'"
          :classroom-id="classroomId"
          :classroom="classroom"
          :assignments="assignments"
          :assignments-loading="assignmentsLoading"
          :announcements="announcements"
          :announcements-loading="announcementsLoading"
          :initial-assignment-id="typeof route.query.assignment === 'string' ? route.query.assignment : null"
          :initial-announcement-id="typeof route.query.announcement === 'string' ? route.query.announcement : null"
          :active="activeTab === 'tutor'"
        />
      </main>
    </template>
  </div>
</template>
