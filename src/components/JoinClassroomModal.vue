<script setup>
import { ref } from 'vue'
import { KeyRound } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../composables/useAuth'
import { useToast } from '../composables/useToast'
import BaseModal from './BaseModal.vue'

const emit = defineEmits(['close', 'joined'])
const { profile } = useAuth()
const { toast } = useToast()

const code = ref('')
const loading = ref(false)
const errorMsg = ref('')

function onCodeInput(event) {
  // Trim/strip whitespace BEFORE limiting to 6 chars so pasted codes like " A3F9K2 " never lose trailing chars
  const cleaned = String(event.target.value ?? '')
    .replace(/\s+/g, '')
    .toUpperCase()
    .slice(0, 6)
  code.value = cleaned
  if (event.target.value !== cleaned) {
    event.target.value = cleaned
  }
  if (errorMsg.value) errorMsg.value = ''
}

async function handleJoin() {
  if (loading.value) return
  const codeInput = code.value.trim().toUpperCase()
  if (!codeInput) {
    errorMsg.value = 'กรุณากรอกรหัสห้องเรียน'
    return
  }

  if (!profile.value?.id) {
    errorMsg.value = 'กรุณาเข้าสู่ระบบก่อนเข้าร่วมห้องเรียน'
    return
  }

  errorMsg.value = ''
  loading.value = true

  try {
    const { data: results, error: findError } = await supabase.rpc('find_classroom_by_code', {
      input_code: codeInput,
    })

    const classroom = results?.[0]

    if (findError || !classroom) {
      errorMsg.value = 'ไม่พบห้องเรียนที่ใช้รหัสนี้ กรุณาตรวจสอบรหัสอีกครั้ง'
      return
    }

    const { error: insertError } = await supabase.from('classroom_enrollments').insert({
      classroom_id: classroom.id,
      student_id: profile.value.id,
      status: 'accepted',
      invited_by: 'code',
    })

    if (insertError) {
      console.error('joinClassroom error:', insertError)
      errorMsg.value =
        insertError.code === '23505'
          ? 'คุณเข้าร่วมห้องนี้อยู่แล้ว'
          : 'เข้าร่วมห้องเรียนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      return
    }

    toast.success(`เข้าร่วมห้อง "${classroom.name ?? codeInput}" เรียบร้อยแล้ว`)
    emit('joined', classroom)
  } catch (err) {
    console.error('joinClassroom unexpected error:', err)
    errorMsg.value = 'เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <BaseModal
    title="เข้าร่วมห้องเรียน"
    max-width="max-w-[420px]"
    :busy="loading"
    @close="emit('close')"
  >
    <template #icon>
      <div class="w-9 h-9 shrink-0 rounded-xl border-2 border-dark bg-orange flex items-center justify-center">
        <KeyRound :size="18" :stroke-width="2.5" class="text-dark" />
      </div>
    </template>

    <form id="join-classroom-form" @submit.prevent="handleJoin" class="flex flex-col gap-3.5" novalidate>
      <p
        v-if="errorMsg"
        role="alert"
        class="text-danger-text text-[13px] font-medium bg-red-50 border-2 border-danger rounded-xl py-2.5 px-3.5 error-pop"
      >
        {{ errorMsg }}
      </p>

      <div>
        <label for="join-classroom-code" class="block text-[13px] font-semibold text-dark">
          รหัสห้องเรียน 6 หลัก <span class="text-danger-text">*</span>
        </label>
        <input
          id="join-classroom-code"
          data-autofocus
          :value="code"
          @input="onCodeInput"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          required
          :disabled="loading"
          placeholder="เช่น A3F9K2"
          class="w-full mt-1.5 px-3.5 py-2.5 rounded-xl border-2 border-dark text-[16px] text-dark bg-white uppercase tracking-[0.25em] font-code font-bold disabled:opacity-60"
        />
        <p class="text-[12px] text-gray mt-1.5">
          ขอรหัสห้องเรียน 6 ตัวอักษรจากครูผู้สอนของคุณ
        </p>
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
          form="join-classroom-form"
          :disabled="loading"
          class="flex-1 px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[13.5px] shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-40 transition"
        >
          {{ loading ? 'กำลังเข้าร่วม...' : 'เข้าร่วม' }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
