<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { Upload, Camera } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { formatFullName, getNameInitials } from '../lib/formatName'
import { useAuth } from '../composables/useAuth'
import { useToast } from '../composables/useToast'
import AvatarPicker from './AvatarPicker.vue'
import BaseModal from './BaseModal.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const { profile, updateProfile } = useAuth()
const { toast } = useToast()

const profileImageBucket = 'profile-images'
const maxAvatarSize = 5 * 1024 * 1024

const avatarInitials = computed(() =>
  getNameInitials(profile.value?.name, profile.value?.lastname)
)

const pendingAvatar = ref(null)
const pendingFile = ref(null)
const pendingPreview = ref(null)
const saving = ref(false)
const errorMsg = ref('')

const canSave = computed(
  () =>
    !!profile.value &&
    !!pendingAvatar.value &&
    pendingAvatar.value !== profile.value.img &&
    !saving.value
)

function revokePreview() {
  if (pendingPreview.value) {
    URL.revokeObjectURL(pendingPreview.value)
    pendingPreview.value = null
  }
}

function close() {
  if (saving.value) return
  emit('update:modelValue', false)
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      errorMsg.value = ''
      pendingFile.value = null
      revokePreview()
      pendingAvatar.value = profile.value?.img ?? null
    } else {
      revokePreview()
      pendingFile.value = null
      pendingAvatar.value = null
      errorMsg.value = ''
    }
  }
)

onBeforeUnmount(() => {
  revokePreview()
})

function selectPresetAvatar(path) {
  pendingFile.value = null
  revokePreview()
  errorMsg.value = ''
  pendingAvatar.value = path
}

function handleCustomAvatarChange(event) {
  const file = event.target.files?.[0]
  if (!file) return

  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    errorMsg.value = 'กรุณาเลือกรูป JPG, PNG หรือ WebP'
    event.target.value = ''
    return
  }
  if (file.size > maxAvatarSize) {
    errorMsg.value = 'รูปโปรไฟล์ต้องมีขนาดไม่เกิน 5 MB'
    event.target.value = ''
    return
  }

  errorMsg.value = ''
  revokePreview()
  pendingFile.value = file
  pendingPreview.value = URL.createObjectURL(file)
  pendingAvatar.value = pendingPreview.value
  event.target.value = ''
}

async function save() {
  if (!canSave.value) return

  errorMsg.value = ''
  saving.value = true

  try {
    let url = pendingAvatar.value

    if (pendingFile.value) {
      const file = pendingFile.value
      const mimeExt = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
      const extension = mimeExt[file.type] || 'jpg'
      const filePath = `${profile.value.id}/${crypto.randomUUID()}.${extension}`

      const { error: uploadError } = await supabase.storage
        .from(profileImageBucket)
        .upload(filePath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: false,
        })
      if (uploadError) throw uploadError

      url = supabase.storage.from(profileImageBucket).getPublicUrl(filePath).data.publicUrl
    }

    const res = await updateProfile({ img: url })
    if (res?.error) throw res.error

    saving.value = false
    toast.success('เปลี่ยนรูปโปรไฟล์เรียบร้อยแล้ว')
    emit('update:modelValue', false)
  } catch (err) {
    console.error('save avatar error:', err)
    errorMsg.value = 'บันทึกรูปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    @update:model-value="emit('update:modelValue', $event)"
    title="เปลี่ยนรูปโปรไฟล์"
    max-width="max-w-[460px]"
    :busy="saving"
    body-class="p-4 sm:p-6 flex flex-col gap-5"
  >
    <template #icon>
      <div class="w-9 h-9 shrink-0 rounded-xl border-2 border-dark bg-white flex items-center justify-center">
        <Camera :size="18" :stroke-width="2.5" class="text-dark" />
      </div>
    </template>

    <!-- ตัวอย่าง -->
    <div class="flex items-center gap-4">
      <div
        class="w-20 h-20 shrink-0 rounded-full border-3 border-dark overflow-hidden bg-purple-light flex items-center justify-center font-mali font-bold text-xl text-dark"
      >
        <img
          v-if="pendingAvatar"
          :src="pendingAvatar"
          class="w-full h-full object-cover"
          alt="ตัวอย่างรูปโปรไฟล์"
        />
        <span v-else>{{ avatarInitials }}</span>
      </div>
      <div class="min-w-0">
        <p class="font-semibold text-[14.5px] text-dark truncate">
          {{ formatFullName(profile?.name, profile?.lastname) }}
        </p>
        <p class="text-[12.5px] text-gray mt-0.5">
          {{ pendingFile ? 'รูปที่คุณอัปโหลด' : 'ตัวอย่างรูปโปรไฟล์' }}
        </p>
      </div>
    </div>

    <!-- อวตาร -->
    <div class="flex flex-col gap-2.5">
      <p class="text-[12.5px] font-semibold text-dark">เลือกอวตาร</p>
      <AvatarPicker :model-value="pendingAvatar" @update:model-value="selectPresetAvatar" />
    </div>

    <div class="flex items-center gap-3" aria-hidden="true">
      <span class="flex-1 h-0.5 bg-dark/15"></span>
      <span class="text-[12px] text-gray">หรือ</span>
      <span class="flex-1 h-0.5 bg-dark/15"></span>
    </div>

    <!-- อัปโหลดเอง -->
    <label
      class="flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-dashed border-dark cursor-pointer hover:bg-gray-light transition focus-within:outline focus-within:outline-[3px] focus-within:outline-purple-dark focus-within:outline-offset-2"
      :class="saving && 'opacity-50 pointer-events-none'"
    >
      <img
        v-if="pendingPreview"
        :src="pendingPreview"
        class="w-11 h-11 shrink-0 rounded-lg border-2 border-dark object-cover"
        alt="รูปที่อัปโหลด"
      />
      <div
        v-else
        class="w-11 h-11 shrink-0 rounded-lg border-2 border-dark bg-orange flex items-center justify-center"
      >
        <Upload :size="18" :stroke-width="2.5" class="text-dark" />
      </div>
      <div class="min-w-0 flex-1">
        <p class="text-[13.5px] font-semibold text-dark [overflow-wrap:anywhere]">
          {{ pendingPreview ? 'เลือกไฟล์อื่น' : 'อัปโหลดรูปของฉัน' }}
        </p>
      </div>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        class="sr-only"
        :disabled="saving"
        @change="handleCustomAvatarChange"
      />
    </label>

    <p
      v-if="errorMsg"
      role="alert"
      class="text-[13px] font-medium text-danger-text border-2 border-danger bg-red-50 rounded-xl px-3.5 py-2.5 error-pop"
    >
      {{ errorMsg }}
    </p>

    <template #footer>
      <div class="flex gap-3">
        <button
          data-autofocus
          type="button"
          @click="close"
          :disabled="saving"
          class="flex-1 px-3 sm:px-5 py-2.5 rounded-xl border-2 border-dark bg-white text-dark text-[13.5px] font-bold shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 disabled:pointer-events-none transition"
        >
          ยกเลิก
        </button>
        <button
          type="button"
          @click="save"
          :disabled="!canSave"
          class="flex-1 px-3 sm:px-5 py-2.5 rounded-xl border-2 border-dark bg-purple text-dark text-[13.5px] font-bold shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-40 disabled:shadow-none disabled:pointer-events-none transition"
        >
          {{ saving ? 'กำลังบันทึก...' : 'บันทึกรูป' }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
