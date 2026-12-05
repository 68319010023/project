<script setup>
import { ref } from 'vue'
import { Plus } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../composables/useAuth'
import { useToast } from '../composables/useToast'
import { generateSecureCode } from '../lib/security'
import BaseModal from './BaseModal.vue'

const emit = defineEmits(['close', 'created'])
const { profile } = useAuth()
const { toast } = useToast()

const name = ref('')
const gradeLevel = ref('')
const loading = ref(false)
const errorMsg = ref('')

async function handleCreate() {
  if (loading.value) return
  if (!name.value.trim()) {
    errorMsg.value = 'กรุณากรอกชื่อห้องเรียน'
    return
  }
  if (!profile.value?.id) {
    errorMsg.value = 'กรุณาเข้าสู่ระบบก่อนสร้างห้องเรียน'
    return
  }

  errorMsg.value = ''
  loading.value = true

  try {
    let attempt = 0
    while (attempt < 5) {
      const code = generateSecureCode(6)
      const { data, error } = await supabase
        .from('classrooms')
        .insert({
          teacher_id: profile.value.id,
          name: name.value.trim(),
          grade_level: gradeLevel.value.trim() || null,
          class_code: code,
        })
        .select()
        .single()

      if (!error) {
        toast.success(`สร้างห้อง "${data.name}" เรียบร้อยแล้ว`)
        emit('created', data)
        return
      }
      if (error.code === '23505') {
        attempt++
        continue
      }
      console.error('createClassroom error:', error)
      errorMsg.value = 'สร้างห้องไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      return
    }
    errorMsg.value = 'สร้างห้องไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } catch (err) {
    console.error('createClassroom unexpected error:', err)
    errorMsg.value = 'เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <BaseModal
    title="สร้างห้องเรียนใหม่"
    max-width="max-w-[420px]"
    :busy="loading"
    @close="emit('close')"
  >
    <template #icon>
      <div class="w-9 h-9 shrink-0 rounded-xl border-2 border-dark bg-orange flex items-center justify-center">
        <Plus :size="18" :stroke-width="2.75" class="text-dark" />
      </div>
    </template>

    <form id="create-classroom-form" @submit.prevent="handleCreate" class="flex flex-col gap-4" novalidate>
      <p
        v-if="errorMsg"
        role="alert"
        class="text-danger-text text-[13px] font-medium bg-red-50 border-2 border-danger rounded-xl py-2.5 px-3.5 error-pop"
      >
        {{ errorMsg }}
      </p>

      <div>
        <label for="create-classroom-name" class="block text-[13px] font-semibold text-dark">
          ชื่อห้องเรียน <span class="text-danger-text">*</span>
        </label>
        <input
          id="create-classroom-name"
          data-autofocus
          v-model="name"
          type="text"
          maxlength="80"
          required
          :disabled="loading"
          placeholder="เช่น คณิตศาสตร์ ม.3/1"
          class="w-full mt-1.5 px-3.5 py-2.5 rounded-xl border-2 border-dark text-[14px] text-dark bg-white disabled:opacity-60"
        />
      </div>

      <div>
        <label for="create-classroom-grade" class="block text-[13px] font-semibold text-dark">
          ระดับชั้น <span class="text-gray font-normal">(ถ้ามี)</span>
        </label>
        <input
          id="create-classroom-grade"
          v-model="gradeLevel"
          type="text"
          maxlength="40"
          :disabled="loading"
          placeholder="เช่น ปวส.2/3"
          class="w-full mt-1.5 px-3.5 py-2.5 rounded-xl border-2 border-dark text-[14px] text-dark bg-white disabled:opacity-60"
        />
      </div>
    </form>

    <template #footer="{ close }">
      <div class="flex gap-3">
        <button
          type="button"
          @click="close"
          :disabled="loading"
          class="flex-1 px-5 py-2.5 rounded-xl border-2 border-dark bg-white text-dark font-bold text-[13.5px] shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 transition"
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          form="create-classroom-form"
          :disabled="loading"
          class="flex-1 px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[13.5px] shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-40 transition"
        >
          {{ loading ? 'กำลังสร้าง...' : 'สร้างห้อง' }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
