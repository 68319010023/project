<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { LogOut } from 'lucide-vue-next'
import { formatFullName, getNameInitials } from '../lib/formatName'
import { useAuth } from '../composables/useAuth'
import { useToast } from '../composables/useToast'
import BaseModal from './BaseModal.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const router = useRouter()
const { user, profile, signOut } = useAuth()
const { toast } = useToast()

const signingOut = ref(false)
const errorMsg = ref('')

const avatarInitials = computed(() =>
  getNameInitials(profile.value?.name, profile.value?.lastname)
)

watch(
  () => props.modelValue,
  (open) => {
    if (open) errorMsg.value = ''
  }
)

function close() {
  if (signingOut.value) return
  emit('update:modelValue', false)
}

async function confirmSignOut() {
  if (signingOut.value) return
  signingOut.value = true
  errorMsg.value = ''
  try {
    const { error } = await signOut()
    if (error) {
      errorMsg.value = user.value
        ? 'ออกจากระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
        : 'ออกจากระบบบนเครื่องนี้แล้ว แต่เซิร์ฟเวอร์ยังไม่ยืนยันคำขอ'
      toast.error(errorMsg.value)
      if (user.value) return
    }
    emit('update:modelValue', false)
    router.replace('/login')
  } finally {
    signingOut.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    @update:model-value="emit('update:modelValue', $event)"
    aria-label="ยืนยันการออกจากระบบ"
    max-width="max-w-[380px]"
    :busy="signingOut"
    body-class="px-6 pt-8 pb-6 text-center"
  >
    <template #default="{ titleId }">
      <!-- ไอคอน -->
      <div
        class="mx-auto w-16 h-16 rounded-full border-3 border-dark bg-red-100 shadow-offset-sm flex items-center justify-center"
      >
        <LogOut :size="26" :stroke-width="2.5" class="text-danger-text" aria-hidden="true" />
      </div>

      <h3 :id="titleId" class="font-mali font-bold text-[20px] text-dark mt-5">
        ออกจากระบบใช่หรือไม่?
      </h3>
      <p class="text-[13px] text-gray mt-1.5">คุณจะออกจากบัญชีนี้</p>

      <!-- บัญชีที่จะออก -->
      <div
        class="mt-4 flex items-center gap-3 px-3 py-2.5 rounded-xl border-2 border-dark bg-gray-light text-left"
      >
        <div
          class="w-9 h-9 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-purple-light flex items-center justify-center font-mali font-bold text-[12px] text-dark"
        >
          <img v-if="profile?.img" :src="profile.img" class="w-full h-full object-cover" alt="" />
          <span v-else aria-hidden="true">{{ avatarInitials }}</span>
        </div>
        <div class="min-w-0">
          <p class="text-[13px] font-semibold text-dark truncate">
            {{ formatFullName(profile?.name, profile?.lastname) }}
          </p>
          <p class="text-[11.5px] text-gray truncate">{{ profile?.email }}</p>
        </div>
      </div>

      <p
        v-if="errorMsg"
        role="alert"
        class="mt-4 text-left text-[12.5px] font-medium text-danger-text border-2 border-danger bg-red-50 rounded-xl px-3 py-2 error-pop"
      >
        {{ errorMsg }}
      </p>

      <!-- ปุ่ม: โฟกัสที่ปุ่มยกเลิกก่อน กันเผลอกด Enter แล้วออก -->
      <div class="flex gap-3 mt-6">
        <button
          data-autofocus
          type="button"
          @click="close"
          :disabled="signingOut"
          class="flex-1 px-4 py-2.5 rounded-xl border-2 border-dark bg-white text-dark text-[13.5px] font-bold shadow-offset-sm hover:-translate-y-0.5 hover:bg-gray-light active:translate-y-0.5 active:shadow-none disabled:opacity-50 transition"
        >
          ยกเลิก
        </button>
        <button
          type="button"
          @click="confirmSignOut"
          :disabled="signingOut"
          class="flex-1 px-4 py-2.5 rounded-xl border-2 border-dark bg-danger text-white text-[13.5px] font-bold shadow-offset-sm hover:-translate-y-0.5 hover:bg-red-700 active:translate-y-0.5 active:shadow-none disabled:opacity-50 transition"
        >
          {{ signingOut ? 'กำลังออก...' : 'ออกจากระบบ' }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
