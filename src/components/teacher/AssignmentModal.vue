<script setup>
import { ref, computed, onMounted } from 'vue'
import { supabase } from '../../lib/supabase'
import { toast } from '../../composables/useToast.js'
import BaseModal from '../BaseModal.vue'
import ThaiDateTimePicker from '../ThaiDateTimePicker.vue'
import {
  isSafeHttpUrl, validateUploadFile, getFileExtension,
  MAX_UPLOAD_FILE_SIZE, MAX_UPLOAD_ITEMS,
} from '../../lib/security.js'
import {
  getWorkPublishStatus, isoToLocalDateTime, buildPublishPayload, validatePublishSchedule,
} from '../../lib/workPublish.js'
import {
  X, Paperclip, Link2, Upload, Plus, ChevronLeft, AlertTriangle, Send, FileEdit, Clock,
} from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  assignmentId: { type: String, default: null }, // มีค่า = โหมดแก้ไข
  showBack: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'back', 'created', 'updated'])

const isEdit = computed(() => !!props.assignmentId)

const title = ref('')
const description = ref('')
const dueDateDate = ref('')
const dueDateTime = ref('23:59')
const publishMode = ref('now') // 'now' | 'draft' | 'schedule'
const publishDate = ref('')
const publishTime = ref('08:00')
const initialPublishState = ref({ mode: 'now', date: '', time: '08:00' })
const maxScore = ref(100)
const saving = ref(false)
const loading = ref(false)
const loadFailed = ref(false)
const errorMsg = ref('')
const fieldErrors = ref({})
const originalMaxScore = ref(null)

// ยืนยันลดคะแนนเต็มแบบ inline (แทน window.confirm)
const scoreReductionWarning = ref(null) // { count, newMaxScore } | null
const scoreReductionConfirmed = ref(false)

// ยืนยันปิดเมื่อมีการแก้ไขค้างอยู่
const confirmDiscard = ref(false)
const initialSnapshot = ref('')

const maxFileSize = MAX_UPLOAD_FILE_SIZE
const maxItems = MAX_UPLOAD_ITEMS

const items = ref([])
const originalItems = ref([])

const showLinkInput = ref(false)
const linkDraft = ref('')
const linkError = ref('')

function makeSnapshot() {
  return JSON.stringify({
    title: title.value,
    description: description.value,
    dueDateDate: dueDateDate.value,
    dueDateTime: dueDateTime.value,
    publishMode: publishMode.value,
    publishDate: publishDate.value,
    publishTime: publishTime.value,
    maxScore: maxScore.value,
    items: items.value.map((i) => ({ kind: i.kind, url: i.url || '', label: i.label })),
  })
}

const submitButtonText = computed(() => {
  if (saving.value) return 'กำลังบันทึก...'
  if (isEdit.value) {
    if (publishMode.value === 'draft') return 'บันทึกฉบับร่าง'
    if (publishMode.value === 'schedule') return 'บันทึกเวลาปล่อย'
    return 'บันทึกการแก้ไข'
  }
  if (publishMode.value === 'draft') return 'บันทึกฉบับร่าง'
  if (publishMode.value === 'schedule') return 'ตั้งเวลาปล่อย'
  return 'สร้างการบ้าน'
})

const isDirty = computed(() => {
  if (loading.value || loadFailed.value) return false
  return makeSnapshot() !== initialSnapshot.value
})

function isStoragePath(url) {
  return !!url && !/^https?:\/\//.test(url)
}

function handleRequestClose() {
  if (saving.value) return
  if (isDirty.value && !confirmDiscard.value) {
    confirmDiscard.value = true
    return
  }
  emit('close')
}

onMounted(async () => {
  if (!isEdit.value) {
    initialSnapshot.value = makeSnapshot()
    return
  }
  loading.value = true

  let [aRes, attRes] = await Promise.all([
    supabase
      .from('assignments')
      .select('id, title, description, due_date, max_score, is_published, publish_at')
      .eq('id', props.assignmentId)
      .single(),
    supabase
      .from('assignment_attachments')
      .select('id, type, url, label, created_at')
      .eq('assignment_id', props.assignmentId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
  ])

  if (aRes.error?.code === '42703') {
    aRes = await supabase
      .from('assignments')
      .select('id, title, description, due_date, max_score')
      .eq('id', props.assignmentId)
      .single()
  }

  loading.value = false

  if (aRes.error || !aRes.data || attRes.error) {
    console.error('load assignment error:', aRes.error, attRes.error)
    loadFailed.value = true
    errorMsg.value = 'โหลดข้อมูลงานไม่สำเร็จ'
    return
  }

  const data = aRes.data
  title.value = data.title || ''
  description.value = data.description || ''
  maxScore.value = data.max_score
  originalMaxScore.value = data.max_score

  if (data.due_date) {
    dueDateDate.value = data.due_date.slice(0, 10)
    dueDateTime.value = data.due_date.slice(11, 16) || '23:59'
  }

  const pubStatus = getWorkPublishStatus(data)
  if (pubStatus === 'draft') {
    publishMode.value = 'draft'
  } else if (pubStatus === 'scheduled') {
    publishMode.value = 'schedule'
    const localPub = isoToLocalDateTime(data.publish_at)
    publishDate.value = localPub.date
    publishTime.value = localPub.time
  } else {
    publishMode.value = 'now'
  }
  initialPublishState.value = {
    mode: publishMode.value,
    date: publishDate.value,
    time: publishTime.value,
  }

  const existing = (attRes.data || []).map((row) => ({
    key: row.id,
    kind: 'existing',
    type: row.type,
    url: row.url,
    label: row.label || row.url,
  }))
  items.value = existing
  originalItems.value = existing.map((e) => ({ ...e }))
  initialSnapshot.value = makeSnapshot()
})

function handleFilesChange(event) {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  if (files.length === 0) return

  errorMsg.value = ''
  for (const file of files) {
    if (items.value.length >= maxItems) {
      errorMsg.value = `แนบได้สูงสุด ${maxItems} รายการ`
      break
    }
    const check = validateUploadFile(file, { maxSizeBytes: maxFileSize })
    if (!check.ok) {
      errorMsg.value = check.error
      continue
    }
    items.value.push({
      key: crypto.randomUUID(),
      kind: 'file',
      label: file.name,
      file,
    })
  }
}

function addLink() {
  linkError.value = ''
  const url = linkDraft.value.trim()
  if (!isSafeHttpUrl(url)) {
    linkError.value = 'ลิงก์ไม่ถูกต้อง กรุณาใส่ URL ที่ขึ้นต้นด้วย http:// หรือ https://'
    return
  }
  if (items.value.length >= maxItems) {
    linkError.value = `แนบได้สูงสุด ${maxItems} รายการ`
    return
  }
  items.value.push({ key: crypto.randomUUID(), kind: 'link', url, label: url })
  linkDraft.value = ''
  showLinkInput.value = false
}

function cancelLink() {
  linkDraft.value = ''
  linkError.value = ''
  showLinkInput.value = false
}

function removeItem(key) {
  items.value = items.value.filter((i) => i.key !== key)
}

async function uploadOne(file) {
  const extension = getFileExtension(file.name) || 'file'
  const filePath = `${props.classroomId}/${crypto.randomUUID()}.${extension}`

  const { error } = await supabase.storage
    .from('assignment-files')
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: false,
    })

  if (error) throw new Error(`อัปโหลด "${file.name}" ไม่สำเร็จ กรุณาลองใหม่`)
  return filePath
}

async function removeStorageFiles(paths) {
  if (!paths.length) return
  try {
    await supabase.storage.from('assignment-files').remove(paths)
  } catch (e) {
    console.warn('remove storage files failed:', e)
  }
}

async function handleSubmit() {
  errorMsg.value = ''
  fieldErrors.value = {}
  confirmDiscard.value = false

  if (!title.value.trim()) {
    fieldErrors.value.title = 'กรุณากรอกชื่อการบ้าน'
  }
  if (maxScore.value === null || maxScore.value === '' || maxScore.value <= 0) {
    fieldErrors.value.maxScore = 'กรุณากรอกคะแนนเต็มให้ถูกต้อง'
  }
  const scheduleCheck = validatePublishSchedule({
    mode: publishMode.value,
    publishDate: publishDate.value,
    publishTime: publishTime.value,
    dueDate: dueDateDate.value,
    dueTime: dueDateTime.value,
  })
  if (!scheduleCheck.ok) {
    fieldErrors.value.publishAt = scheduleCheck.error
  }
  if (Object.keys(fieldErrors.value).length > 0) return

  saving.value = true
  const uploadedPaths = []

  try {
    // โหมดแก้ไข: ถ้าลดคะแนนเต็ม ตรวจเช็คว่ามีนักเรียนได้คะแนนสูงกว่าค่าใหม่ไหม -> แสดง inline warning แทน window.confirm
    if (
      isEdit.value &&
      originalMaxScore.value !== null &&
      maxScore.value < originalMaxScore.value &&
      !scoreReductionConfirmed.value
    ) {
      const { count } = await supabase
        .from('assignment_submissions')
        .select('id', { count: 'exact', head: true })
        .eq('assignment_id', props.assignmentId)
        .gt('score', maxScore.value)

      if (count > 0) {
        scoreReductionWarning.value = { count, newMaxScore: maxScore.value }
        saving.value = false
        return
      }
    }

    scoreReductionWarning.value = null

    const newFiles = items.value.filter((i) => i.kind === 'file')
    const results = await Promise.allSettled(newFiles.map((i) => uploadOne(i.file)))

    const pathByKey = {}
    let uploadError = null
    results.forEach((r, idx) => {
      if (r.status === 'fulfilled') {
        pathByKey[newFiles[idx].key] = r.value
        uploadedPaths.push(r.value)
      } else if (!uploadError) {
        uploadError = r.reason
      }
    })
    if (uploadError) throw uploadError

    const finalItems = items.value.map((i) => {
      if (i.kind === 'file') {
        return { type: 'file', url: pathByKey[i.key], label: i.label }
      }
      if (i.kind === 'link') {
        return { type: 'link', url: i.url, label: i.label }
      }
      return { type: i.type, url: i.url, label: i.label }
    })

    const due_date = dueDateDate.value
      ? `${dueDateDate.value}T${dueDateTime.value || '23:59'}:00`
      : null

    let assignmentId = props.assignmentId
    const publishPayload = buildPublishPayload(publishMode.value, publishDate.value, publishTime.value)

    if (isEdit.value) {
      const { error } = await supabase.rpc('update_assignment', {
        p_assignment_id: assignmentId,
        p_title: title.value.trim(),
        p_description: description.value.trim() || null,
        p_due_date: due_date,
        p_max_score: maxScore.value,
      })
      if (error) throw error

      const publishChanged =
        publishMode.value !== initialPublishState.value.mode ||
        publishDate.value !== initialPublishState.value.date ||
        publishTime.value !== initialPublishState.value.time

      if (publishChanged) {
        const { error: pubErr } = await supabase.rpc('set_work_publish_state', {
          p_kind: 'assignment',
          p_work_id: assignmentId,
          p_is_published: publishPayload.is_published,
          p_publish_at: publishPayload.publish_at,
        })
        if (pubErr) {
          if (pubErr.code === '42883' || pubErr.code === 'PGRST202') {
            throw new Error('กรุณารันไฟล์ SQL work_publish_schedule.sql ใน Supabase ก่อนใช้ระบบฉบับร่าง/ตั้งเวลาปล่อย')
          }
          throw pubErr
        }
      }
    } else {
      let { data, error } = await supabase
        .from('assignments')
        .insert({
          classroom_id: props.classroomId,
          title: title.value.trim(),
          description: description.value.trim() || null,
          due_date,
          max_score: maxScore.value,
          ...publishPayload,
        })
        .select('id')
        .single()

      if (error?.code === '42703') {
        if (publishMode.value !== 'now') {
          throw new Error('กรุณารันไฟล์ SQL work_publish_schedule.sql ใน Supabase ก่อนใช้ระบบฉบับร่าง/ตั้งเวลาปล่อย')
        }
        const legacy = await supabase
          .from('assignments')
          .insert({
            classroom_id: props.classroomId,
            title: title.value.trim(),
            description: description.value.trim() || null,
            due_date,
            max_score: maxScore.value,
          })
          .select('id')
          .single()
        data = legacy.data
        error = legacy.error
      }
      if (error) throw error
      assignmentId = data.id
    }

    if (isEdit.value || finalItems.length > 0) {
      const { error: attError } = await supabase.rpc('set_assignment_attachments', {
        p_assignment_id: assignmentId,
        p_items: finalItems,
      })
      if (attError) throw attError
    }

    if (isEdit.value) {
      const keptUrls = new Set(finalItems.map((i) => i.url))
      const toRemove = originalItems.value
        .filter((o) => isStoragePath(o.url) && !keptUrls.has(o.url))
        .map((o) => o.url)
      await removeStorageFiles(toRemove)
    }

    const successMsg = isEdit.value
      ? 'บันทึกการแก้ไขการบ้านเรียบร้อยแล้ว'
      : publishMode.value === 'draft'
        ? 'บันทึกฉบับร่างการบ้านเรียบร้อยแล้ว'
        : publishMode.value === 'schedule'
          ? 'ตั้งเวลาปล่อยการบ้านเรียบร้อยแล้ว'
          : 'สร้างการบ้านเรียบร้อยแล้ว'
    toast.success(successMsg)
    emit(isEdit.value ? 'updated' : 'created')
    emit('close')
  } catch (err) {
    console.error('save assignment error:', err)
    await removeStorageFiles(uploadedPaths)
    errorMsg.value =
      err.message ||
      (isEdit.value ? 'บันทึกการแก้ไขไม่สำเร็จ ลองใหม่อีกครั้ง' : 'สร้างการบ้านไม่สำเร็จ ลองใหม่อีกครั้ง')
  } finally {
    saving.value = false
  }
}

function confirmScoreReduction() {
  scoreReductionConfirmed.value = true
  handleSubmit()
}
</script>

<template>
  <BaseModal :model-value="true" :busy="saving" :close-on-backdrop="!isDirty" max-width="max-w-xl"
    @close="handleRequestClose">
    <template #header="{ titleId }">
      <div class="shrink-0 flex items-center gap-2 sm:gap-2.5 px-3 sm:px-6 py-3 sm:py-4 border-b-3 border-dark bg-purple-light">
        <button v-if="showBack && !isEdit" type="button" @click="emit('back')" :disabled="saving"
          aria-label="กลับไปเลือกประเภทงาน"
          class="w-11 h-11 sm:w-9 sm:h-9 rounded-full border-2 border-dark bg-white flex items-center justify-center hover:bg-orange transition shrink-0 disabled:opacity-40">
          <ChevronLeft :size="16" :stroke-width="3" />
        </button>
        <h2 :id="titleId" class="font-mali text-[18px] sm:text-xl font-bold text-dark flex-1 min-w-0 leading-snug [overflow-wrap:anywhere]">
          {{ isEdit ? 'แก้ไขการบ้าน' : 'สร้างการบ้าน' }}
        </h2>
        <button type="button" @click="handleRequestClose" :disabled="saving" aria-label="ปิดหน้าต่าง"
          class="w-11 h-11 sm:w-10 sm:h-10 -mr-1 rounded-full border-2 border-dark bg-white flex items-center justify-center hover:bg-orange transition shrink-0 disabled:opacity-40">
          <X :size="16" :stroke-width="3" />
        </button>
      </div>
    </template>

    <!-- ยืนยันทิ้งการแก้ไข -->
    <div v-if="confirmDiscard"
      class="mb-4 rounded-xl border-2 border-dark bg-[#fff0d6] p-3.5 flex flex-col gap-2.5">
      <p class="text-[13px] font-bold text-dark">คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการปิดหน้าต่างนี้ไหม?</p>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <button type="button" @click="confirmDiscard = false"
          class="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-[12.5px] font-semibold hover:bg-gray-light transition">
          แก้ไขต่อ
        </button>
        <button type="button" @click="emit('close')"
          class="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-danger text-white text-[12.5px] font-bold hover:bg-red-700 transition">
          ปิดโดยไม่บันทึก
        </button>
      </div>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading" class="space-y-4 animate-pulse py-2">
      <div class="h-11 bg-gray-100 rounded-lg" />
      <div class="h-24 bg-gray-100 rounded-lg" />
      <div class="h-11 bg-gray-100 rounded-lg" />
    </div>

    <p v-else-if="loadFailed" role="alert"
      class="text-danger-text text-[13px] font-medium bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2.5">
      {{ errorMsg }}
    </p>

    <form v-else id="assignment-modal-form" @submit.prevent="handleSubmit" class="flex flex-col gap-4">
      <div>
        <label for="assignment-title" class="block text-[13px] font-bold mb-1.5">ชื่อการบ้าน *</label>
        <input id="assignment-title" data-autofocus v-model="title" type="text"
          class="w-full border-2 rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition"
          :class="fieldErrors.title ? 'border-danger bg-red-50' : 'border-dark'" placeholder="เช่น แบบฝึกหัดบทที่ 3" />
        <p v-if="fieldErrors.title" class="text-danger-text text-[12px] font-medium mt-1">{{ fieldErrors.title }}</p>
      </div>

      <div>
        <label for="assignment-desc" class="block text-[13px] font-bold mb-1.5">รายละเอียด</label>
        <textarea id="assignment-desc" v-model="description" rows="3"
          class="w-full border-2 border-dark rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition"
          placeholder="รายละเอียดเพิ่มเติม" />
      </div>

      <!-- การเผยแพร่: เผยแพร่ทันที / ฉบับร่าง / ตั้งเวลาปล่อย -->
      <div class="rounded-xl border-2 border-dark bg-gray-light/40 p-2.5 sm:p-3.5 flex flex-col gap-3">
        <span class="block text-[13px] font-bold text-dark">การเผยแพร่</span>
        <div class="grid grid-cols-1 min-[480px]:grid-cols-3 gap-1.5 p-1 rounded-xl border-2 border-dark bg-white">
          <button type="button" @click="publishMode = 'now'" :disabled="saving"
            class="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[12px] sm:text-[12.5px] font-bold transition"
            :class="publishMode === 'now' ? 'bg-dark text-white' : 'text-dark hover:bg-gray-light'">
            <Send :size="13" :stroke-width="2.5" />
            เผยแพร่ทันที
          </button>
          <button type="button" @click="publishMode = 'draft'" :disabled="saving"
            class="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[12px] sm:text-[12.5px] font-bold transition"
            :class="publishMode === 'draft' ? 'bg-dark text-white' : 'text-dark hover:bg-gray-light'">
            <FileEdit :size="13" :stroke-width="2.5" />
            ฉบับร่าง
          </button>
          <button type="button" @click="publishMode = 'schedule'" :disabled="saving"
            class="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[12px] sm:text-[12.5px] font-bold transition"
            :class="publishMode === 'schedule' ? 'bg-dark text-white' : 'text-dark hover:bg-gray-light'">
            <Clock :size="13" :stroke-width="2.5" />
            ตั้งเวลาปล่อย
          </button>
        </div>

        <p v-if="publishMode === 'draft'" class="text-[12px] text-dark/80 leading-relaxed">
          บันทึกเก็บไว้เฉพาะฝั่งครู นักเรียนจะยังไม่เห็นงานนี้จนกว่าครูจะกดปุ่ม "เผยแพร่เลย"
        </p>

        <div v-else-if="publishMode === 'schedule'" class="flex flex-col gap-1.5">
          <label for="assignment-publish-at" class="block text-[12.5px] font-bold text-dark">
            วันและเวลาที่จะปล่อยให้นักเรียนเห็น *
          </label>
          <ThaiDateTimePicker
            input-id="assignment-publish-at"
            v-model:date="publishDate"
            v-model:time="publishTime"
            :disabled="saving"
          />
          <p v-if="fieldErrors.publishAt" class="text-danger-text text-[12px] font-medium">{{ fieldErrors.publishAt }}</p>
        </div>
      </div>

      <!-- กำหนดส่ง: ปฏิทินภาษาไทย (วัน/เดือน/ปี) + เวลา 24 ชั่วโมง -->
      <div>
        <label for="assignment-due-date" class="block text-[13px] font-bold mb-1.5">กำหนดส่ง</label>
        <ThaiDateTimePicker
          input-id="assignment-due-date"
          v-model:date="dueDateDate"
          v-model:time="dueDateTime"
          :disabled="saving"
        />
      </div>

      <div>
        <label for="assignment-max-score" class="block text-[13px] font-bold mb-1.5">คะแนนเต็ม *</label>
        <input id="assignment-max-score" v-model.number="maxScore" type="number" min="1"
          @input="scoreReductionConfirmed = false; scoreReductionWarning = null"
          class="w-full sm:w-44 border-2 rounded-lg px-3 py-2.5 text-[14px] font-mono font-bold tabular-nums focus:outline-none focus:bg-purple-light/20 transition"
          :class="fieldErrors.maxScore ? 'border-danger bg-red-50' : 'border-dark'" />
        <p v-if="fieldErrors.maxScore" class="text-danger-text text-[12px] font-medium mt-1">{{ fieldErrors.maxScore }}</p>
      </div>

      <!-- เอกสารประกอบ -->
      <div>
        <label class="block text-[13px] font-bold mb-1.5">
          เอกสารประกอบ
        </label>

        <ul v-if="items.length > 0" class="flex flex-col gap-2 mb-2.5">
          <li v-for="item in items" :key="item.key"
            class="flex items-center gap-2 border-2 border-dark rounded-lg px-3 py-2 bg-gray-light">
            <component :is="item.kind === 'link' || item.type === 'link' ? Link2 : Paperclip" :size="14"
              :stroke-width="2.5" class="shrink-0 text-gray" />
            <span class="flex-1 min-w-0 text-[13px] line-clamp-2 [overflow-wrap:anywhere]">{{ item.label }}</span>
            <span v-if="item.kind !== 'existing'"
              class="shrink-0 text-[10.5px] font-bold px-1.5 py-0.5 rounded border border-dark bg-purple-light">ใหม่</span>
            <button type="button" @click="removeItem(item.key)" title="เอาออก" aria-label="เอาเอกสารนี้ออก"
              class="shrink-0 w-11 h-11 sm:w-7 sm:h-7 rounded-full border-2 border-dark flex items-center justify-center hover:bg-white transition">
              <X :size="12" :stroke-width="2.5" />
            </button>
          </li>
        </ul>

        <div class="flex gap-2">
          <label
            class="flex-1 flex items-center justify-center gap-1.5 border-2 border-dashed border-dark rounded-lg py-2.5 text-[13px] font-semibold cursor-pointer hover:bg-gray-light transition"
            :class="items.length >= maxItems ? 'opacity-40 pointer-events-none' : ''">
            <Upload :size="14" :stroke-width="2.5" />
            แนบไฟล์เพิ่ม
            <input type="file" multiple class="sr-only" @change="handleFilesChange" />
          </label>
          <button type="button" @click="showLinkInput = !showLinkInput" :disabled="items.length >= maxItems"
            class="flex-1 flex items-center justify-center gap-1.5 border-2 border-dashed border-dark rounded-lg py-2.5 text-[13px] font-semibold hover:bg-gray-light transition disabled:opacity-40"
            :class="showLinkInput ? 'bg-purple-light' : ''">
            <Link2 :size="14" :stroke-width="2.5" />
            แนบลิงก์เพิ่ม
          </button>
        </div>

        <div v-if="showLinkInput" class="mt-2.5 grid grid-cols-2 sm:flex gap-2">
          <input v-model="linkDraft" type="url" placeholder="https://..." @keydown.enter.prevent="addLink"
            aria-label="วางลิงก์เอกสารประกอบ"
            class="col-span-2 w-full sm:w-auto flex-1 min-w-0 border-2 rounded-lg px-3 py-2 text-[13.5px] focus:outline-none focus:bg-purple-light/20 transition"
            :class="linkError ? 'border-danger bg-red-50' : 'border-dark'" />
          <button type="button" @click="addLink"
            class="min-h-[44px] sm:min-h-0 shrink-0 inline-flex items-center justify-center gap-1 border-2 border-dark rounded-lg px-3 py-2 text-[13px] font-bold bg-orange hover:bg-white transition">
            <Plus :size="13" :stroke-width="3" />
            เพิ่ม
          </button>
          <button type="button" @click="cancelLink"
            class="min-h-[44px] sm:min-h-0 shrink-0 border-2 border-dark rounded-lg px-3 py-2 text-[13px] font-semibold hover:bg-gray-light transition">
            ยกเลิก
          </button>
        </div>
        <p v-if="linkError" class="text-danger-text text-[12px] font-medium mt-1">{{ linkError }}</p>
      </div>

      <!-- Inline warning แทน window.confirm เมื่อลดคะแนนเต็ม -->
      <div v-if="scoreReductionWarning" role="alert"
        class="rounded-xl border-2 border-dark bg-[#fff0d6] p-3.5 flex flex-col gap-2.5">
        <p class="flex items-start gap-2 text-[13px] text-dark leading-relaxed">
          <AlertTriangle :size="16" :stroke-width="2.5" class="shrink-0 mt-0.5 text-orange-dark" />
          <span>
            มีนักเรียน <b>{{ scoreReductionWarning.count }} คน</b> ที่ได้คะแนนสูงกว่า
            <b>{{ scoreReductionWarning.newMaxScore }}</b> ที่คุณกำลังตั้งเป็นคะแนนเต็มใหม่ ต้องการบันทึกต่อหรือไม่?
          </span>
        </p>
        <div class="flex flex-col min-[480px]:flex-row justify-end gap-2">
          <button type="button" @click="scoreReductionWarning = null"
            class="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-[12.5px] font-semibold hover:bg-gray-light transition">
            กลับไปแก้ไข
          </button>
          <button type="button" @click="confirmScoreReduction" :disabled="saving"
            class="min-h-[44px] sm:min-h-0 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-orange text-dark text-[12.5px] font-bold shadow-offset-xs hover:-translate-y-0.5 transition">
            ยืนยันบันทึกคะแนนเต็มใหม่
          </button>
        </div>
      </div>

      <p v-if="errorMsg" role="alert"
        class="[overflow-wrap:anywhere] text-danger-text text-[13px] font-medium bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2">
        {{ errorMsg }}
      </p>
    </form>

    <template v-if="!loading && !loadFailed" #footer>
      <div class="flex justify-end gap-2">
        <button type="button" @click="handleRequestClose" :disabled="saving"
          class="border-2 border-dark rounded-xl shrink-0 min-h-[44px] sm:min-h-0 px-2.5 sm:px-4 py-2.5 font-semibold text-[13.5px] bg-white hover:bg-gray-light transition disabled:opacity-50">
          ยกเลิก
        </button>
        <button type="submit" form="assignment-modal-form" :disabled="saving"
          class="border-2 border-dark rounded-xl flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-2.5 sm:px-5 py-2.5 font-bold text-[13.5px] bg-orange text-dark shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-50 disabled:hover:translate-y-0">
          {{ submitButtonText }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
