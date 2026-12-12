<script setup>
import { AlertTriangle } from 'lucide-vue-next'
import BaseModal from '../BaseModal.vue'

defineProps({
  classroom: { type: Object, required: true },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
})

const emit = defineEmits(['confirm', 'close'])
</script>

<template>
  <BaseModal :model-value="true" title="ลบห้องเรียน" :busy="loading" header-bg="bg-red-50" max-width="max-w-md"
    @close="emit('close')">
    <template #icon>
      <div class="w-8 h-8 shrink-0 rounded-full border-2 border-danger bg-white flex items-center justify-center">
        <AlertTriangle :size="16" :stroke-width="2.5" class="text-danger" />
      </div>
    </template>

    <div class="flex flex-col gap-3">
      <p class="text-[14px] text-dark leading-relaxed [overflow-wrap:anywhere]">
        ต้องการลบห้องเรียน
        <span class="font-bold">"{{ classroom.name }}"</span>
        ใช่ไหม?
      </p>

      <p class="text-[13px] text-dark/80 bg-gray-light border-2 border-dashed border-dark/30 rounded-xl px-3.5 py-2.5 leading-relaxed">
        การบ้าน แบบทดสอบ งานที่นักเรียนส่ง ไฟล์แนบ และคะแนนทั้งหมดของห้องนี้จะถูกลบถาวร
        <span class="font-bold text-danger-text">กู้คืนไม่ได้</span>
      </p>

      <p v-if="error" role="alert"
        class="[overflow-wrap:anywhere] text-[12.5px] text-danger-text font-semibold bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
        {{ error }}
      </p>
    </div>

    <template #footer>
      <div class="grid grid-cols-2 gap-3">
        <button type="button" @click="emit('close')" :disabled="loading"
          class="py-2.5 border-2 border-dark rounded-xl font-bold text-[14px] bg-white shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-50 disabled:hover:translate-y-0">
          ยกเลิก
        </button>
        <button type="button" @click="emit('confirm')" :disabled="loading"
          class="py-2.5 border-2 border-dark rounded-xl font-bold text-[14px] text-white bg-danger shadow-offset-xs hover:bg-red-700 hover:-translate-y-0.5 transition disabled:opacity-50 disabled:hover:translate-y-0">
          {{ loading ? 'กำลังลบ...' : 'ลบห้องเรียน' }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
