<script setup>
import { ref } from 'vue'
import { supabase } from '../lib/supabase'
import { useAuth } from '../composables/useAuth'
import BaseModal from './BaseModal.vue'

const emit = defineEmits(['close', 'joined'])
const { profile } = useAuth()

const code = ref('')
const loading = ref(false)
const errorMsg = ref('')

async function handleJoin() {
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

    const { data: results, error: findError } = await supabase
        .rpc('find_classroom_by_code', { input_code: codeInput })

    const classroom = results?.[0]

    if (findError || !classroom) {
        errorMsg.value = 'ไม่พบห้องเรียนที่ใช้รหัสนี้'
        loading.value = false
        return
    }

    const { error: insertError } = await supabase
        .from('classroom_enrollments')
        .insert({
            classroom_id: classroom.id,
            student_id: profile.value.id,
            status: 'accepted',
            invited_by: 'code'
        })

    if (insertError) {
        console.error('joinClassroom error:', insertError)
        errorMsg.value = insertError.code === '23505'
            ? 'คุณเข้าร่วมห้องนี้อยู่แล้ว'
            : 'เข้าร่วมห้องเรียนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
        loading.value = false
        return
    }

    emit('joined', classroom)
    loading.value = false
}
</script>

<template>
    <BaseModal title="เข้าร่วมห้องเรียน" max-width="max-w-[420px]" @close="emit('close')">
        <form id="join-classroom-form" @submit.prevent="handleJoin">
            <p v-if="errorMsg" role="alert"
                class="text-danger-text text-[13px] mb-3 bg-red-50 border-2 border-danger rounded-lg py-2 px-3">
                {{ errorMsg }}
            </p>

            <label for="join-classroom-code" class="text-[13px] font-semibold">รหัสห้องเรียน</label>
            <input id="join-classroom-code" v-model="code" type="text" placeholder="เช่น A3F9K2" maxlength="6"
                class="w-full mt-1 px-3 py-2.5 rounded-lg border-2 border-dark text-base sm:text-[14px] uppercase tracking-widest font-mono" />
        </form>

        <template #footer="{ close }">
            <div class="flex gap-3">
                <button type="button" @click="close"
                    class="flex-1 min-h-11 px-2 sm:px-5 py-2.5 rounded-[10px] border-2 border-dark bg-white font-semibold shadow-offset-sm hover:-translate-y-0.5 transition">
                    ยกเลิก
                </button>
                <button type="submit" form="join-classroom-form" :disabled="loading"
                    class="flex-1 min-h-11 px-2 sm:px-5 py-2.5 rounded-[10px] border-2 border-dark bg-orange text-dark font-semibold shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-40">
                    {{ loading ? 'กำลังเข้าร่วม...' : 'เข้าร่วม' }}
                </button>
            </div>
        </template>
    </BaseModal>
</template>
