<script setup>
import { ref } from 'vue'
import { supabase } from '../../lib/supabase'
import { toast } from '../../composables/useToast.js'
import BaseModal from '../BaseModal.vue'

const props = defineProps({
  classroom: { type: Object, required: true }, // { id, name, gradeLevel }
})

const emit = defineEmits(['close', 'saved'])

const name = ref(props.classroom.name ?? '')
const gradeLevel = ref(props.classroom.gradeLevel ?? '')
const saving = ref(false)
const errorMsg = ref('')
const fieldErrors = ref({})

async function handleSubmit() {
  errorMsg.value = ''
  fieldErrors.value = {}

  if (!name.value.trim()) {
    fieldErrors.value.name = 'กรุณากรอกชื่อห้องเรียน'
    return
  }

  saving.value = true

  try {
    const { data, error } = await supabase
      .from('classrooms')
      .update({
        name: name.value.trim(),
        grade_level: gradeLevel.value.trim(),
      })
      .eq('id', props.classroom.id)
      .select('id')
      .maybeSingle()

    if (error) throw error
    if (!data) throw new Error('บันทึกไม่สำเร็จ (ไม่มีสิทธิ์แก้ไขห้องนี้)')

    toast.success('บันทึกข้อมูลห้องเรียนเรียบร้อยแล้ว')
    emit('saved')
    emit('close')
  } catch (err) {
    console.error('update classroom error:', err)
    errorMsg.value = err.message || 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseModal :model-value="true" title="แก้ไขห้องเรียน" :busy="saving" max-width="max-w-md" @close="emit('close')">
    <form id="edit-classroom-form" @submit.prevent="handleSubmit" class="flex flex-col gap-4">
      <div>
        <label for="edit-classroom-name" class="block text-[13px] font-bold mb-1.5">ชื่อห้องเรียน *</label>
        <input id="edit-classroom-name" data-autofocus v-model="name" type="text"
          class="w-full border-2 rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition"
          :class="fieldErrors.name ? 'border-danger bg-red-50' : 'border-dark'" />
        <p v-if="fieldErrors.name" class="text-danger-text text-[12px] font-medium mt-1">{{ fieldErrors.name }}</p>
      </div>

      <div>
        <label for="edit-classroom-grade" class="block text-[13px] font-bold mb-1.5">ระดับชั้น</label>
        <input id="edit-classroom-grade" v-model="gradeLevel" type="text"
          class="w-full border-2 border-dark rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition" />
      </div>

      <p v-if="errorMsg" role="alert"
        class="text-danger-text text-[13px] font-medium bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2">
        {{ errorMsg }}
      </p>
    </form>

    <template #footer>
      <div class="flex justify-end gap-2">
        <button type="button" @click="emit('close')" :disabled="saving"
          class="border-2 border-dark rounded-xl px-4 py-2.5 font-semibold text-[13.5px] bg-white hover:bg-gray-light transition disabled:opacity-50">
          ยกเลิก
        </button>
        <button type="submit" form="edit-classroom-form" :disabled="saving"
          class="border-2 border-dark rounded-xl px-5 py-2.5 font-bold text-[13.5px] bg-orange text-dark shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-50 disabled:hover:translate-y-0">
          {{ saving ? 'กำลังบันทึก...' : 'บันทึก' }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
