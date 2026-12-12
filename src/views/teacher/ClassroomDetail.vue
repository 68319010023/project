<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '../../composables/useAuth.js'
import { toast } from '../../composables/useToast.js'
import { deleteClassroom } from '../../composables/classroomActions.js'
import DeleteModal from '../../components/teacher/DeleteModal.vue'
import EditClassroomModal from '../../components/teacher/EditModal.vue'
import { useClassroomDetail } from '../../composables/useClassroomDetail.js'
import AppNavbar from '../../components/AppNavbar.vue'
import HeroSection from '../../components/HeroSection.vue'
import TabNav from '../../components/TabNav.vue'
import Overview from '../../components/teacher/Overview.vue'
import ClassroomAnnouncements from '../../components/ClassroomAnnouncements.vue'
import ClassroomMembers from '../../components/teacher/Members.vue'
import ClassroomAssignments from '../../components/teacher/Assignments.vue'
import Gradebook from '../../components/teacher/Gradebook.vue'
import AiClassroomSummary from '../../components/teacher/AiSummary.vue'

const props = defineProps({
  classroomId: { type: String, required: true },
})

const {
  classroom, loading, reportIncomplete,
  members, membersLoading, loadMembers,
  assignments, assignmentsLoading, loadAssignments,
  submissions, submissionsLoading, loadSubmissions,
  quizzes, quizzesLoading, loadQuizzes,
  quizSubmissions, quizSubmissionsLoading, loadQuizSubmissions,
  memberCount, assignmentCount, submittedCount,
  loadAll, loadClassroom, fetchSubmissionItems,
  getSubmissionUrl, formatDate, isLate,
} = useClassroomDetail(props.classroomId)

const route = useRoute()
const router = useRouter()
const { profile } = useAuth()

const TEACHER_TABS = [
  { id: 'overview', label: 'ภาพรวม' },
  { id: 'announcements', label: 'ประกาศ/สื่อ' },
  { id: 'assignments', label: 'การบ้าน' },
  { id: 'gradebook', label: 'สมุดคะแนน' },
  { id: 'members', label: 'สมาชิก' },
]
const VALID_TABS = TEACHER_TABS.map((t) => t.id)

function resolveTab(tabQuery) {
  return typeof tabQuery === 'string' && VALID_TABS.includes(tabQuery) ? tabQuery : 'overview'
}

const activeTab = ref(resolveTab(route.query.tab))

watch(
  () => route.query.tab,
  (tab) => {
    const resolved = resolveTab(tab)
    if (activeTab.value !== resolved) activeTab.value = resolved
  }
)

watch(activeTab, (tab) => {
  const current = resolveTab(route.query.tab)
  if (current === tab && (tab !== 'overview' || !route.query.tab)) return
  const nextQuery = { ...route.query }
  if (tab === 'overview') delete nextQuery.tab
  else nextQuery.tab = tab
  router.replace({ query: nextQuery })
})

const latestActivityAt = computed(() => {
  const timestamps = [
    ...assignments.value.map((a) => a.created_at),
    ...quizzes.value.map((q) => q.created_at),
    ...submissions.value.map((s) => s.submitted_at),
    ...quizSubmissions.value.map((s) => s.submitted_at),
  ]
    .filter(Boolean)
    .map((t) => new Date(t).getTime())
    .filter((ms) => !Number.isNaN(ms))

  return timestamps.length ? Math.max(...timestamps) : null
})

onMounted(async () => {
  await loadAll()
})

const canManage = computed(
  () => !!classroom.value && classroom.value.teacher_id === profile.value?.id
)

const classroomForModal = computed(() => classroom.value && {
  id: classroom.value.id,
  name: classroom.value.name,
  gradeLevel: classroom.value.grade_level,
})

// --- แก้ไข ---
const showEditModal = ref(false)

async function handleEditSaved() {
  showEditModal.value = false
  await loadClassroom({ silent: true })
}

// --- ลบ ---
const showDeleteModal = ref(false)
const deleting = ref(false)
const deleteError = ref('')

function openDeleteModal() {
  deleteError.value = ''
  showDeleteModal.value = true
}

function closeDeleteModal() {
  if (deleting.value) return
  showDeleteModal.value = false
}

async function handleDeleteConfirm() {
  deleting.value = true
  deleteError.value = ''
  try {
    const result = await deleteClassroom(props.classroomId)
    if (!result.success) {
      deleteError.value = result.error
      return
    }
    showDeleteModal.value = false
    toast.success('ลบห้องเรียนเรียบร้อยแล้ว')
    router.replace('/teacher')
  } catch (err) {
    console.error('handleDeleteConfirm error:', err)
    deleteError.value = 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง'
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="bg-gray-light min-h-screen font-mitr">
    <AppNavbar :show-search="false" :breadcrumb="[
      { label: 'หน้ารวมห้องเรียน', to: '/teacher' },
      { label: classroom?.name ?? '...' }
    ]" />

    <!-- Skeleton loading -->
    <div v-if="loading" class="animate-pulse">
      <div class="border-b-3 border-dark px-4 sm:px-6 py-8 sm:py-10 bg-gray-light">
        <div class="max-w-[1000px] mx-auto">
          <div class="h-8 w-52 bg-gray-300 rounded-lg" />
          <div class="h-5 w-28 bg-gray-300 rounded-full mt-3" />
        </div>
      </div>
      <div class="border-b-3 border-dark bg-dark px-4 sm:px-6">
        <div class="max-w-[1000px] mx-auto flex gap-3 py-2.5">
          <div class="h-9 w-20 bg-white/20 rounded-lg" />
          <div class="h-9 w-20 bg-white/10 rounded-lg" />
          <div class="h-9 w-20 bg-white/10 rounded-lg" />
        </div>
      </div>
      <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="sm:col-span-2 h-[180px] border-3 border-dark rounded-2xl bg-white" />
        <div class="h-[180px] border-3 border-dark rounded-2xl bg-white" />
      </div>
    </div>

    <div v-else-if="!classroom" class="flex flex-col items-center gap-4 text-center py-20 px-4">
      <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-8 max-w-md w-full flex flex-col items-center gap-4">
        <p class="font-mali font-bold text-lg text-dark">ไม่พบห้องเรียนนี้</p>
        <p class="text-gray text-[13.5px]">ห้องเรียนอาจถูกลบไปแล้ว หรือคุณไม่มีสิทธิ์เข้าถึงห้องนี้</p>
        <router-link to="/teacher"
          class="px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 transition">
          กลับหน้ารวมห้องเรียน
        </router-link>
      </div>
    </div>

    <template v-else>
      <HeroSection :classroom="classroom" :classroom-id="classroomId" :can-manage="canManage"
        @edit="showEditModal = true" @delete="openDeleteModal" />

      <TabNav v-model:active-tab="activeTab" :tabs="TEACHER_TABS" />

      <main>
      <div v-if="reportIncomplete && (activeTab === 'overview' || activeTab === 'gradebook')"
        role="alert" class="max-w-[1000px] mx-auto px-4 sm:px-6 py-8">
        <p class="font-semibold text-danger-text">โหลดข้อมูลสมุดคะแนนไม่ครบ กรุณาลองอีกครั้ง</p>
        <button type="button" class="mt-3 px-4 py-2 border-2 border-dark rounded-xl bg-white font-bold" @click="loadAll">
          ลองโหลดใหม่
        </button>
      </div>
      <Overview v-else-if="activeTab === 'overview'" :classroom-id="classroomId" :member-count="memberCount"
        :assignments="assignments" :submissions="submissions" :quizzes="quizzes" :quiz-submissions="quizSubmissions"
        :loading="loading || membersLoading || assignmentsLoading || submissionsLoading || quizzesLoading || quizSubmissionsLoading"
        @go-tab="activeTab = $event" />

      <ClassroomAnnouncements v-else-if="activeTab === 'announcements'" :classroom-id="classroomId"
        :can-manage="canManage" :format-date="formatDate" />

      <ClassroomMembers v-else-if="activeTab === 'members'" :classroom-id="classroomId"
        :class-code="classroom.class_code" :members="members" :members-loading="membersLoading"
        @reload-members="loadMembers" />

      <ClassroomAssignments v-else-if="activeTab === 'assignments'" :classroom-id="classroomId"
        :assignments="assignments" :assignments-loading="assignmentsLoading" :submissions="submissions"
        :submissions-loading="submissionsLoading" :quizzes="quizzes" :quizzes-loading="quizzesLoading"
        :quiz-submissions="quizSubmissions" :member-count="memberCount" :get-submission-url="getSubmissionUrl"
        :fetch-submission-items="fetchSubmissionItems" :format-date="formatDate" :is-late="isLate"
        @reload-assignments="loadAssignments" @reload-submissions="loadSubmissions"
        @reload-quizzes="async () => { await loadQuizzes(); await loadQuizSubmissions() }" />

      <Gradebook v-else-if="activeTab === 'gradebook'" :classroom-id="classroomId" :classroom-name="classroom.name"
        :members="members" :assignments="assignments" :submissions="submissions"
        :quizzes="quizzes" :quiz-submissions="quizSubmissions"
        :loading="membersLoading || assignmentsLoading || submissionsLoading || quizzesLoading || quizSubmissionsLoading" />

      <AiClassroomSummary
        v-if="activeTab === 'overview' && !reportIncomplete"
        :classroom-id="classroomId"
        :work-count="assignmentCount"
        :submission-count="submittedCount"
        :latest-activity-at="latestActivityAt"
      />
      </main>
    </template>

    <EditClassroomModal v-if="showEditModal && classroomForModal" :classroom="classroomForModal"
      @saved="handleEditSaved" @close="showEditModal = false" />
    <DeleteModal v-if="showDeleteModal && classroomForModal" :classroom="classroomForModal" :loading="deleting"
      :error="deleteError" @confirm="handleDeleteConfirm" @close="closeDeleteModal" />
  </div>
</template>
