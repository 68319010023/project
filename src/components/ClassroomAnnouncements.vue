<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../composables/useAuth.js'
import { toast } from '../composables/useToast.js'
import { formatFullName, getNameInitials } from '../lib/formatName.js'
import {
  isSafeHttpUrl, openExternalUrl, validateUploadFile, getFileExtension,
  isPreviewableImage, MAX_UPLOAD_FILE_SIZE, MAX_UPLOAD_ITEMS,
} from '../lib/security.js'
import BaseModal from './BaseModal.vue'
import ImageLightbox from './ImageLightbox.vue'
import {
  Megaphone, Plus, Pin, Pencil, Trash2, Paperclip, Link2, Upload,
  ExternalLink, X, Search, AlertTriangle, FileText, ZoomIn,
} from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  canManage: { type: Boolean, default: false },
  formatDate: { type: Function, required: true },
})

const { user } = useAuth()

const announcements = ref([])
const loading = ref(true)
const tableMissing = ref(false)
const searchQuery = ref('')
const previewUrls = ref({})
const openingUrl = ref('')
const lightboxSrc = ref('')

function isStoragePath(url) {
  return !!url && !/^https?:\/\//.test(url)
}

const filteredAnnouncements = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return announcements.value
  return announcements.value.filter(
    (a) =>
      a.title?.toLowerCase().includes(q) ||
      a.content?.toLowerCase().includes(q) ||
      (Array.isArray(a.attachments) && a.attachments.some((att) => att.label?.toLowerCase().includes(q)))
  )
})

async function loadImagePreviews(list) {
  const imagePaths = []
  for (const ann of list) {
    for (const att of ann.attachments || []) {
      if (att?.type === 'file' && isStoragePath(att.url) && isPreviewableImage(att.label || att.url)) {
        imagePaths.push(att.url)
      }
    }
  }
  const unique = [...new Set(imagePaths)]
  if (unique.length === 0) {
    previewUrls.value = {}
    return
  }
  try {
    const { data, error } = await supabase.storage
      .from('assignment-files')
      .createSignedUrls(unique, 60 * 30)
    if (!error && Array.isArray(data)) {
      const map = {}
      for (const item of data) {
        if (item?.path && item?.signedUrl) map[item.path] = item.signedUrl
      }
      previewUrls.value = map
    }
  } catch {
    // non-fatal
  }
}

async function loadAnnouncements() {
  loading.value = true
  tableMissing.value = false
  try {
    const { data, error } = await supabase
      .from('classroom_announcements')
      .select('id, classroom_id, author_id, title, content, is_pinned, attachments, created_at, updated_at, profiles:author_id(name, lastname, img)')
      .eq('classroom_id', props.classroomId)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        tableMissing.value = true
      } else {
        console.error('loadAnnouncements error:', error)
      }
      announcements.value = []
      return
    }
    announcements.value = data || []
    await loadImagePreviews(announcements.value)
  } catch (err) {
    console.error('loadAnnouncements unexpected error:', err)
    announcements.value = []
  } finally {
    loading.value = false
  }
}

async function openAttachment(att) {
  if (!att?.url) return
  if (att.type === 'link') {
    if (!openExternalUrl(att.url)) {
      toast.error('ลิงก์ไม่ถูกต้องหรือไม่ปลอดภัย ไม่สามารถเปิดได้')
    }
    return
  }
  openingUrl.value = att.url
  try {
    const { data, error } = await supabase.storage
      .from('assignment-files')
      .createSignedUrl(att.url, 60 * 10)
    if (error || !data?.signedUrl || !openExternalUrl(data.signedUrl)) {
      toast.error('เปิดไฟล์แนบไม่สำเร็จ ลองใหม่อีกครั้ง')
    }
  } finally {
    openingUrl.value = ''
  }
}

// --- Modal สร้าง / แก้ไขประกาศ ---
const showComposer = ref(false)
const editingId = ref(null)
const formTitle = ref('')
const formContent = ref('')
const formPinned = ref(false)
const formItems = ref([]) // { key, kind: 'existing' | 'file' | 'link', type, url, label, file? }
const originalStoragePaths = ref([])
const showLinkInput = ref(false)
const linkDraft = ref('')
const linkError = ref('')
const formError = ref('')
const saving = ref(false)

function openCreateModal() {
  editingId.value = null
  formTitle.value = ''
  formContent.value = ''
  formPinned.value = false
  formItems.value = []
  originalStoragePaths.value = []
  showLinkInput.value = false
  linkDraft.value = ''
  linkError.value = ''
  formError.value = ''
  showComposer.value = true
}

function openEditModal(ann) {
  editingId.value = ann.id
  formTitle.value = ann.title || ''
  formContent.value = ann.content || ''
  formPinned.value = !!ann.is_pinned
  const existing = (Array.isArray(ann.attachments) ? ann.attachments : []).map((att) => ({
    key: crypto.randomUUID(),
    kind: 'existing',
    type: att.type || (isStoragePath(att.url) ? 'file' : 'link'),
    url: att.url,
    label: att.label || att.url,
  }))
  formItems.value = existing
  originalStoragePaths.value = existing.filter((i) => isStoragePath(i.url)).map((i) => i.url)
  showLinkInput.value = false
  linkDraft.value = ''
  linkError.value = ''
  formError.value = ''
  showComposer.value = true
}

function handleFilesChange(event) {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  formError.value = ''
  for (const file of files) {
    if (formItems.value.length >= MAX_UPLOAD_ITEMS) {
      formError.value = `แนบได้สูงสุด ${MAX_UPLOAD_ITEMS} รายการ`
      break
    }
    const check = validateUploadFile(file, { maxSizeBytes: MAX_UPLOAD_FILE_SIZE })
    if (!check.ok) {
      formError.value = check.error
      continue
    }
    formItems.value.push({
      key: crypto.randomUUID(),
      kind: 'file',
      type: 'file',
      label: file.name,
      file,
    })
  }
}

function addLink() {
  linkError.value = ''
  const url = linkDraft.value.trim()
  if (!isSafeHttpUrl(url)) {
    linkError.value = 'กรุณาใส่ลิงก์ที่ขึ้นต้นด้วย http:// หรือ https://'
    return
  }
  if (formItems.value.length >= MAX_UPLOAD_ITEMS) {
    linkError.value = `แนบได้สูงสุด ${MAX_UPLOAD_ITEMS} รายการ`
    return
  }
  formItems.value.push({ key: crypto.randomUUID(), kind: 'link', type: 'link', url, label: url })
  linkDraft.value = ''
  showLinkInput.value = false
}

function removeFormItem(key) {
  formItems.value = formItems.value.filter((i) => i.key !== key)
}

async function uploadOneFile(file) {
  const ext = getFileExtension(file.name) || 'file'
  const filePath = `${props.classroomId}/ann-${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage
    .from('assignment-files')
    .upload(filePath, file, {
      cacheControl: '3600',
      ...(file.type ? { contentType: file.type } : {}),
      upsert: false,
    })
  if (error) throw new Error(`อัปโหลด "${file.name}" ไม่สำเร็จ กรุณาลองใหม่`)
  return filePath
}

async function removeStoragePaths(paths) {
  if (!paths.length) return
  try {
    await supabase.storage.from('assignment-files').remove(paths)
  } catch (e) {
    console.warn('remove announcement files failed:', e)
  }
}

async function saveAnnouncement() {
  formError.value = ''
  if (!formTitle.value.trim()) {
    formError.value = 'กรุณากรอกหัวข้อประกาศหรือชื่อสื่อการสอน'
    return
  }
  if (!user.value?.id) return

  saving.value = true
  const newlyUploaded = []
  let persisted = false

  try {
    const newFiles = formItems.value.filter((i) => i.kind === 'file')
    const pathByKey = {}
    const results = await Promise.allSettled(newFiles.map((f) => uploadOneFile(f.file)))
    let uploadErr = null
    results.forEach((r, idx) => {
      if (r.status === 'fulfilled') {
        pathByKey[newFiles[idx].key] = r.value
        newlyUploaded.push(r.value)
      } else if (!uploadErr) {
        uploadErr = r.reason
      }
    })
    if (uploadErr) throw uploadErr

    const finalAttachments = formItems.value.map((i) => {
      if (i.kind === 'file') return { type: 'file', url: pathByKey[i.key], label: i.label }
      return { type: i.type, url: i.url, label: i.label }
    })

    if (editingId.value) {
      const { error } = await supabase
        .from('classroom_announcements')
        .update({
          title: formTitle.value.trim(),
          content: formContent.value.trim(),
          is_pinned: formPinned.value,
          attachments: finalAttachments,
          updated_at: new Date().toISOString(),
        })
        .eq('id', editingId.value)
      if (error) throw error
      persisted = true

      const kept = new Set(finalAttachments.map((a) => a.url))
      const removed = originalStoragePaths.value.filter((p) => !kept.has(p))
      await removeStoragePaths(removed)
      toast.success('บันทึกการแก้ไขประกาศเรียบร้อยแล้ว')
    } else {
      const { data: created, error } = await supabase
        .from('classroom_announcements')
        .insert({
          classroom_id: props.classroomId,
          author_id: user.value.id,
          title: formTitle.value.trim(),
          content: formContent.value.trim(),
          is_pinned: formPinned.value,
          attachments: finalAttachments,
        })
        .select('id')
        .single()
      if (error) throw error
      persisted = true

      // แจ้งเตือนนักเรียนในห้อง (PostgrestBuilder ไม่มี .catch() จึงใช้ .then(ok, err) แบบไม่บล็อก)
      supabase
        .rpc('notify_classroom_announcement', { p_announcement_id: created.id })
        .then(() => {}, () => {})
      toast.success('โพสต์ประกาศเรียบร้อยแล้ว')
    }

    showComposer.value = false
    await loadAnnouncements()
  } catch (err) {
    if (!persisted) {
      await removeStoragePaths(newlyUploaded)
    }
    console.error('saveAnnouncement error:', err)
    formError.value = err?.message || 'บันทึกประกาศไม่สำเร็จ ลองใหม่อีกครั้ง'
  } finally {
    saving.value = false
  }
}

async function togglePin(ann) {
  const nextPinned = !ann.is_pinned
  const { error } = await supabase
    .from('classroom_announcements')
    .update({ is_pinned: nextPinned, updated_at: new Date().toISOString() })
    .eq('id', ann.id)
  if (error) {
    toast.error('เปลี่ยนสถานะปักหมุดไม่สำเร็จ')
    return
  }
  toast.success(nextPinned ? 'ปักหมุดประกาศไว้ด้านบนแล้ว' : 'เลิกปักหมุดแล้ว')
  await loadAnnouncements()
}

// --- ลบประกาศ ---
const deleteTarget = ref(null)
const deleting = ref(false)
const showDeleteModal = computed({
  get: () => !!deleteTarget.value,
  set: (v) => { if (!v && !deleting.value) deleteTarget.value = null },
})

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return
  deleting.value = true
  const target = deleteTarget.value
  try {
    const { error } = await supabase
      .from('classroom_announcements')
      .delete()
      .eq('id', target.id)
    if (error) throw error

    const paths = (Array.isArray(target.attachments) ? target.attachments : [])
      .filter((a) => a?.type === 'file' && isStoragePath(a.url))
      .map((a) => a.url)
    await removeStoragePaths(paths)

    deleteTarget.value = null
    toast.success('ลบประกาศเรียบร้อยแล้ว')
    await loadAnnouncements()
  } catch (err) {
    console.error('deleteAnnouncement error:', err)
    toast.error('ลบประกาศไม่สำเร็จ ลองใหม่อีกครั้ง')
  } finally {
    deleting.value = false
  }
}

onMounted(loadAnnouncements)
watch(() => props.classroomId, loadAnnouncements)
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8 [overflow-wrap:anywhere]">
    <div class="flex items-center justify-between gap-3 mb-5 flex-wrap">
      <div>
        <h2 class="font-mali text-xl font-bold text-dark flex items-center gap-2">
          <Megaphone :size="20" :stroke-width="2.5" />
          ประกาศและสื่อการสอน
        </h2>
        <p class="text-[12.5px] text-gray mt-0.5">
          {{ canManage ? 'โพสต์ข่าวสาร สไลด์ หรือชีทบทเรียนให้นักเรียนอ่านและให้ AI ติวเตอร์ใช้อ้างอิงได้' : 'ข่าวสาร สไลด์ และเอกสารประกอบการเรียนจากครูประจำวิชา' }}
        </p>
      </div>

      <div class="flex items-center gap-2.5 ml-auto flex-wrap sm:flex-nowrap w-full sm:w-auto">
        <div v-if="announcements.length > 0" class="relative w-full sm:w-[220px]">
          <Search :size="15" :stroke-width="2.5" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none" />
          <input v-model="searchQuery" type="text" placeholder="ค้นหาประกาศ/สื่อ..." aria-label="ค้นหาประกาศและสื่อการสอน"
            class="pl-9 pr-11 py-2 rounded-xl border-3 border-dark bg-white text-dark text-[13px]
                   placeholder-gray focus:outline-none focus:bg-purple-light/20 transition w-full" />
          <button v-if="searchQuery" type="button" @click="searchQuery = ''" aria-label="ล้างคำค้นหา"
            class="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 sm:right-2 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-dark hover:bg-orange transition">
            <X :size="13" :stroke-width="3" />
          </button>
        </div>

        <button v-if="canManage && !tableMissing" type="button" @click="openCreateModal"
          class="inline-flex w-full sm:w-auto min-h-11 sm:min-h-0 justify-center items-center gap-1.5 border-2 border-dark rounded-xl px-4 py-2
                 font-bold text-[13px] bg-orange text-dark shadow-offset-sm hover:-translate-y-0.5 transition shrink-0">
          <Plus :size="15" :stroke-width="3" />
          โพสต์ประกาศ / สื่อ
        </button>
      </div>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading" class="flex flex-col gap-4 animate-pulse">
      <div v-for="n in 2" :key="n" class="h-36 bg-white border-3 border-dark rounded-2xl p-5 space-y-3">
        <div class="h-5 w-1/3 bg-gray-200 rounded" />
        <div class="h-4 w-3/4 bg-gray-100 rounded" />
        <div class="h-4 w-1/2 bg-gray-100 rounded" />
      </div>
    </div>

    <!-- แจ้งเตือนกรณียังไม่ได้รัน SQL -->
    <div v-else-if="tableMissing"
      class="bg-[#fff0d6] border-3 border-dark rounded-2xl p-6 text-center flex flex-col items-center gap-2 text-[13.5px] text-dark">
      <AlertTriangle :size="22" :stroke-width="2.5" />
      <p class="font-bold">ยังไม่ได้สร้างตารางประกาศใน Supabase</p>
      <p class="text-[12.5px] text-dark/80">
        {{ canManage ? 'กรุณารันไฟล์ SQL quiz_timer_and_announcements.sql ใน Supabase SQL Editor เพื่อเปิดใช้งานฟีเจอร์นี้' : 'ครูยังไม่ได้เปิดใช้งานระบบประกาศในห้องเรียนนี้' }}
      </p>
    </div>

    <!-- Empty states -->
    <div v-else-if="announcements.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-10 text-center text-gray text-[13.5px] flex flex-col items-center gap-3">
      <Megaphone :size="28" :stroke-width="2" class="text-gray" />
      <p>{{ canManage ? 'ยังไม่มีประกาศหรือสื่อการสอน กดปุ่ม "โพสต์ประกาศ / สื่อ" ด้านบนเพื่อเริ่มต้น' : 'ยังไม่มีประกาศหรือสื่อการสอนในห้องนี้' }}</p>
    </div>

    <div v-else-if="filteredAnnouncements.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
      ไม่พบประกาศที่ตรงกับ "{{ searchQuery }}"
    </div>

    <!-- รายการประกาศ -->
    <ul v-else class="flex flex-col gap-4">
      <li v-for="ann in filteredAnnouncements" :key="ann.id"
        class="border-3 border-dark rounded-2xl shadow-offset-sm p-4 sm:p-5 flex flex-col gap-3 transition"
        :class="ann.is_pinned ? 'bg-[#fff9eb]' : 'bg-white'">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div class="flex items-start gap-3 min-w-0 flex-1">
            <div class="w-10 h-10 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-purple-light flex items-center justify-center font-mali font-bold text-[12px]">
              <img v-if="ann.profiles?.img" :src="ann.profiles.img" class="w-full h-full object-cover" alt="" />
              <span v-else>{{ getNameInitials(ann.profiles?.name, ann.profiles?.lastname) }}</span>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="font-mali font-bold text-[16px] sm:text-[17px] text-dark">{{ ann.title }}</h3>
                <span v-if="ann.is_pinned"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border-2 border-dark bg-orange text-dark text-[10.5px] font-bold">
                  <Pin :size="10" :stroke-width="2.5" />
                  ปักหมุด
                </span>
              </div>
              <p class="text-[11.5px] text-gray mt-0.5">
                ครู{{ formatFullName(ann.profiles?.name, ann.profiles?.lastname) }} · {{ formatDate(ann.created_at) }}
              </p>
            </div>
          </div>

          <div v-if="canManage" class="flex self-end sm:self-start items-center gap-1.5 shrink-0">
            <button type="button" @click="togglePin(ann)" :title="ann.is_pinned ? 'เลิกปักหมุด' : 'ปักหมุดไว้บนสุด'"
              :aria-label="ann.is_pinned ? 'เลิกปักหมุด' : 'ปักหมุดประกาศ'"
              class="w-11 h-11 lg:w-8 lg:h-8 rounded-lg border-2 border-dark flex items-center justify-center transition"
              :class="ann.is_pinned ? 'bg-orange text-dark' : 'bg-white text-dark hover:bg-purple-light'">
              <Pin :size="14" :stroke-width="2.5" />
            </button>
            <button type="button" @click="openEditModal(ann)" title="แก้ไข" aria-label="แก้ไขประกาศ"
              class="w-11 h-11 lg:w-8 lg:h-8 rounded-lg border-2 border-dark bg-white flex items-center justify-center hover:bg-purple-light transition">
              <Pencil :size="14" :stroke-width="2.5" />
            </button>
            <button type="button" @click="deleteTarget = ann" title="ลบ" aria-label="ลบประกาศ"
              class="w-11 h-11 lg:w-8 lg:h-8 rounded-lg border-2 border-dark bg-white text-danger-text flex items-center justify-center hover:bg-danger hover:text-white transition">
              <Trash2 :size="14" :stroke-width="2.5" />
            </button>
          </div>
        </div>

        <p v-if="ann.content" class="text-[14px] text-dark/90 whitespace-pre-wrap break-words leading-relaxed">
          {{ ann.content }}
        </p>

        <!-- ไฟล์แนบ / รูปภาพ / ลิงก์ -->
        <div v-if="Array.isArray(ann.attachments) && ann.attachments.length > 0" class="flex flex-col gap-2.5 pt-1">
          <!-- รูปภาพพรีวิว -->
          <div v-if="ann.attachments.some((att) => att.type === 'file' && previewUrls[att.url])"
            class="flex flex-wrap gap-2.5">
            <button v-for="(att, idx) in ann.attachments.filter((a) => a.type === 'file' && previewUrls[a.url])"
              :key="`img-${idx}`" type="button" @click="lightboxSrc = previewUrls[att.url]"
              class="group relative max-w-full rounded-xl border-2 border-dark bg-white p-1.5 shadow-offset-xs hover:-translate-y-0.5 transition">
              <img :src="previewUrls[att.url]" :alt="att.label || 'ภาพประกอบ'"
                class="max-h-44 max-w-[min(100%,260px)] object-contain rounded-lg" />
              <span class="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-full border-2 border-dark bg-white/95 text-dark flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                <ZoomIn :size="13" :stroke-width="2.5" />
              </span>
            </button>
          </div>

          <!-- ไฟล์เอกสารและลิงก์ -->
          <div class="flex flex-wrap gap-2">
            <button v-for="(att, idx) in ann.attachments" :key="`att-${idx}`" type="button"
              @click="openAttachment(att)" :disabled="openingUrl === att.url"
              class="inline-flex items-center gap-2 max-w-full px-3 py-2 rounded-xl border-2 border-dark bg-white hover:bg-purple-light/40 text-[12.5px] font-semibold text-dark transition disabled:opacity-50">
              <Link2 v-if="att.type === 'link'" :size="14" :stroke-width="2.5" class="shrink-0 text-purple-dark" />
              <FileText v-else :size="14" :stroke-width="2.5" class="shrink-0 text-orange-dark" />
              <span class="truncate max-w-[260px]">{{ att.label || att.url }}</span>
              <ExternalLink :size="12" :stroke-width="2.5" class="shrink-0 text-gray" />
            </button>
          </div>
        </div>
      </li>
    </ul>

    <!-- Modal สร้าง / แก้ไขประกาศ -->
    <BaseModal v-model="showComposer" :title="editingId ? 'แก้ไขประกาศ / สื่อการสอน' : 'โพสต์ประกาศ / สื่อการสอน'"
      :busy="saving" max-width="max-w-xl" header-bg="bg-purple-light">
      <form id="announcement-form" @submit.prevent="saveAnnouncement" class="flex flex-col gap-4 [overflow-wrap:anywhere]">
        <div>
          <label for="ann-title" class="block text-[13px] font-bold mb-1.5">หัวข้อ *</label>
          <input id="ann-title" data-autofocus v-model="formTitle" type="text"
            placeholder="เช่น สไลด์บทที่ 4 แรงและการเคลื่อนที่ หรือ แจ้งวันสอบกลางภาค"
            class="w-full border-2 border-dark rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition" />
        </div>

        <div>
          <label for="ann-content" class="block text-[13px] font-bold mb-1.5">รายละเอียด / สรุปเนื้อหา</label>
          <textarea id="ann-content" v-model="formContent" rows="4"
            placeholder="พิมพ์รายละเอียดประกาศ หรือสรุปเนื้อหาบทเรียน..."
            class="w-full border-2 border-dark rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition" />
        </div>

        <label class="inline-flex items-center gap-2 cursor-pointer text-[13px] font-semibold text-dark select-none">
          <input type="checkbox" v-model="formPinned" :disabled="saving" class="w-4 h-4 accent-dark" />
          <Pin :size="13" :stroke-width="2.5" />
          ปักหมุดประกาศนี้ไว้ด้านบนสุดของห้อง
        </label>

        <!-- ไฟล์แนบและลิงก์ -->
        <div>
          <span class="block text-[13px] font-bold mb-1.5">ไฟล์สื่อการสอน / ลิงก์</span>
          <ul v-if="formItems.length > 0" class="flex flex-col gap-2 mb-2.5">
            <li v-for="item in formItems" :key="item.key"
              class="flex items-center gap-2 border-2 border-dark rounded-lg px-3 py-2 bg-gray-light">
              <component :is="item.type === 'link' ? Link2 : Paperclip" :size="14" :stroke-width="2.5" class="shrink-0 text-gray" />
              <span class="flex-1 min-w-0 text-[13px] truncate">{{ item.label }}</span>
              <button type="button" @click="removeFormItem(item.key)" aria-label="เอาไฟล์ออก"
                class="shrink-0 w-11 h-11 sm:w-7 sm:h-7 rounded-full border-2 border-dark bg-white flex items-center justify-center hover:bg-danger hover:text-white transition">
                <X :size="12" :stroke-width="2.5" />
              </button>
            </li>
          </ul>

          <div class="flex gap-2">
            <label class="flex-1 flex items-center justify-center gap-1.5 border-2 border-dashed border-dark rounded-lg px-2.5 py-2.5 text-[13px] font-semibold cursor-pointer hover:bg-gray-light transition"
              :class="formItems.length >= MAX_UPLOAD_ITEMS ? 'opacity-40 pointer-events-none' : ''">
              <Upload :size="14" :stroke-width="2.5" class="shrink-0" />
              <span>แนบไฟล์ (PDF/สไลด์/รูป)</span>
              <input type="file" multiple class="sr-only" @change="handleFilesChange" />
            </label>
            <button type="button" @click="showLinkInput = !showLinkInput" :disabled="formItems.length >= MAX_UPLOAD_ITEMS"
              class="flex-1 flex items-center justify-center gap-1.5 border-2 border-dashed border-dark rounded-lg px-2.5 py-2.5 text-[13px] font-semibold hover:bg-gray-light transition disabled:opacity-40"
              :class="showLinkInput ? 'bg-purple-light' : ''">
              <Link2 :size="14" :stroke-width="2.5" class="shrink-0" />
              <span>แนบลิงก์</span>
            </button>
          </div>

          <div v-if="showLinkInput" class="mt-2.5 flex flex-col min-[390px]:flex-row gap-2">
            <input v-model="linkDraft" type="url" placeholder="https://..." @keydown.enter.prevent="addLink"
              class="flex-1 min-w-0 border-2 border-dark rounded-lg px-3 py-2 text-[13.5px] focus:outline-none focus:bg-purple-light/20" />
            <button type="button" @click="addLink"
              class="shrink-0 border-2 border-dark rounded-lg px-3 py-2 text-[13px] font-bold bg-orange hover:bg-white transition">
              เพิ่ม
            </button>
          </div>
          <p v-if="linkError" class="text-danger-text text-[12px] font-medium mt-1">{{ linkError }}</p>
        </div>

        <p v-if="formError" role="alert"
          class="text-danger-text text-[12.5px] font-semibold bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2">
          {{ formError }}
        </p>
      </form>

      <template #footer>
        <div class="flex justify-end gap-2">
          <button type="button" @click="showComposer = false" :disabled="saving"
            class="border-2 border-dark rounded-xl px-4 py-2 font-semibold text-[13.5px] bg-white hover:bg-gray-light transition disabled:opacity-50">
            ยกเลิก
          </button>
          <button type="submit" form="announcement-form" :disabled="saving"
            class="border-2 border-dark rounded-xl px-3 sm:px-5 py-2 font-bold text-[13.5px] bg-orange text-dark shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-50">
            {{ saving ? 'กำลังบันทึก...' : (editingId ? 'บันทึกการแก้ไข' : 'โพสต์เลย') }}
          </button>
        </div>
      </template>
    </BaseModal>

    <!-- Modal ยืนยันลบประกาศ -->
    <BaseModal v-model="showDeleteModal" title="ลบประกาศนี้?" :busy="deleting" header-bg="bg-red-50" max-width="max-w-sm">
      <p v-if="deleteTarget" class="text-[13.5px] text-dark leading-relaxed [overflow-wrap:anywhere]">
        ต้องการลบประกาศ <b>"{{ deleteTarget.title }}"</b> และไฟล์แนบทั้งหมดใช่ไหม? การลบนี้กู้คืนไม่ได้
      </p>
      <template #footer>
        <div class="flex justify-end gap-2">
          <button type="button" @click="deleteTarget = null" :disabled="deleting"
            class="border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-semibold bg-white hover:bg-gray-light transition">
            ยกเลิก
          </button>
          <button type="button" @click="confirmDelete" :disabled="deleting"
            class="border-2 border-dark rounded-xl px-4 py-2 text-[13px] font-bold bg-danger text-white shadow-offset-xs hover:bg-red-700 transition">
            {{ deleting ? 'กำลังลบ...' : 'ลบเลย' }}
          </button>
        </div>
      </template>
    </BaseModal>

    <ImageLightbox :src="lightboxSrc" @close="lightboxSrc = ''" />
  </div>
</template>
