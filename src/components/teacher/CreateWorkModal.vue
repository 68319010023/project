<script setup>
import { ref } from 'vue'
import { ClipboardList, FileQuestion } from 'lucide-vue-next'
import BaseModal from '../BaseModal.vue'
import AssignmentModal from './AssignmentModal.vue'
import QuizModal from './QuizModal.vue'

defineProps({
  classroomId: { type: String, required: true },
})

const emit = defineEmits(['close', 'created'])

// step: 'choose' | 'assignment' | 'quiz'
const step = ref('choose')

function chooseAssignment() {
  step.value = 'assignment'
}
function chooseQuiz() {
  step.value = 'quiz'
}
function backToChoose() {
  step.value = 'choose'
}

function handleCreated() {
  emit('created')
  emit('close')
}
</script>

<template>
  <!-- STEP: เลือกประเภทงาน -->
  <BaseModal v-if="step === 'choose'" :model-value="true" title="สร้างงานใหม่" max-width="max-w-md" @close="emit('close')">
    <p class="text-[13px] text-gray mb-4">เลือกประเภทงานที่ต้องการสร้างให้นักเรียน</p>

    <div class="flex flex-col gap-3">
      <button type="button" @click="chooseAssignment"
        class="flex items-center gap-3 border-2 border-dark rounded-xl px-4 py-4 text-left bg-white shadow-offset-xs hover:bg-purple-light/40 hover:-translate-y-0.5 transition">
        <div class="w-11 h-11 shrink-0 rounded-lg border-2 border-dark bg-orange flex items-center justify-center">
          <ClipboardList :size="20" :stroke-width="2.5" class="text-dark" />
        </div>
        <div class="min-w-0">
          <p class="font-mali font-bold text-[15px] text-dark">การบ้าน</p>
          <p class="text-[12px] text-gray">นักเรียนแนบไฟล์หรือลิงก์ส่งงาน ครูตรวจให้คะแนนเอง</p>
        </div>
      </button>

      <button type="button" @click="chooseQuiz"
        class="flex items-center gap-3 border-2 border-dark rounded-xl px-4 py-4 text-left bg-white shadow-offset-xs hover:bg-purple-light/40 hover:-translate-y-0.5 transition">
        <div class="w-11 h-11 shrink-0 rounded-lg border-2 border-dark bg-purple-light flex items-center justify-center">
          <FileQuestion :size="20" :stroke-width="2.5" class="text-dark" />
        </div>
        <div class="min-w-0">
          <p class="font-mali font-bold text-[15px] text-dark">แบบทดสอบ (Quiz)</p>
          <p class="text-[12px] text-gray">ตั้งคำถามปรนัย/อัตนัย ระบบตรวจปรนัยให้อัตโนมัติ</p>
        </div>
      </button>
    </div>
  </BaseModal>

  <!-- STEP: ฟอร์มการบ้าน (รองรับปุ่มย้อนกลับเหมือน QuizModal) -->
  <AssignmentModal v-else-if="step === 'assignment'" :classroom-id="classroomId" :show-back="true"
    @close="emit('close')" @back="backToChoose" @created="handleCreated" />

  <!-- STEP: ฟอร์ม Quiz -->
  <QuizModal v-else-if="step === 'quiz'" :classroom-id="classroomId"
    @close="emit('close')" @back="backToChoose" @created="handleCreated" />
</template>
