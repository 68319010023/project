<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { supabase } from '../../lib/supabase.js'
import { toast } from '../../composables/useToast.js'
import BaseModal from '../BaseModal.vue'
import { X, ChevronLeft, Plus, Trash2, CircleCheck, Lock } from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  quizId: { type: String, default: null }, // มีค่า = โหมดแก้ไข
})

const emit = defineEmits(['close', 'back', 'created', 'updated'])

const isEdit = computed(() => !!props.quizId)

const title = ref('')
const dueDateDate = ref('')
const dueDateTime = ref('23:59')

const saving = ref(false)
const loading = ref(false)
const loadFailed = ref(false)
const questionsLocked = ref(false)
const submittedCount = ref(0)
const errorMsg = ref('')
const fieldErrors = ref({})

const confirmDiscard = ref(false)
const initialSnapshot = ref('')

function newQuestion(type = 'mc') {
  return {
    tempId: crypto.randomUUID(),
    type,
    question: '',
    choices: ['', ''],
    correctIndex: null,
    points: 1,
  }
}

const questions = ref([newQuestion()])

const maxScore = computed(() =>
  questions.value.reduce((sum, q) => sum + (Number(q.points) || 0), 0)
)

function makeSnapshot() {
  return JSON.stringify({
    title: title.value,
    dueDateDate: dueDateDate.value,
    dueDateTime: dueDateTime.value,
    questions: questions.value.map((q) => ({
      type: q.type,
      question: q.question,
      choices: q.choices,
      correctIndex: q.correctIndex,
      points: q.points,
    })),
  })
}

const isDirty = computed(() => {
  if (loading.value || loadFailed.value) return false
  return makeSnapshot() !== initialSnapshot.value
})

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

  const [quizRes, questionsRes, subsRes] = await Promise.all([
    supabase.from('quizzes').select('id, title, due_date').eq('id', props.quizId).single(),
    supabase
      .from('quiz_questions')
      .select('id, question, type, points, choices, correct_answer, created_at')
      .eq('quiz_id', props.quizId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('quiz_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('quiz_id', props.quizId),
  ])

  loading.value = false

  if (quizRes.error || !quizRes.data || questionsRes.error) {
    console.error('load quiz error:', quizRes.error, questionsRes.error)
    loadFailed.value = true
    errorMsg.value = 'โหลดข้อมูลแบบทดสอบไม่สำเร็จ'
    return
  }

  const quiz = quizRes.data
  title.value = quiz.title || ''
  if (quiz.due_date) {
    dueDateDate.value = quiz.due_date.slice(0, 10)
    dueDateTime.value = quiz.due_date.slice(11, 16) || '23:59'
  }

  submittedCount.value = subsRes.count || 0
  questionsLocked.value = submittedCount.value > 0

  const loaded = (questionsRes.data || []).map((row) => {
    const choices = row.type === 'mc' && Array.isArray(row.choices) ? [...row.choices] : ['', '']
    while (row.type === 'mc' && choices.length < 2) choices.push('')
    const idx = row.type === 'mc' ? choices.indexOf(row.correct_answer) : -1
    return {
      tempId: crypto.randomUUID(),
      type: row.type || 'mc',
      question: row.question || '',
      choices,
      correctIndex: idx >= 0 ? idx : null,
      points: row.points ?? 1,
    }
  })

  questions.value = loaded.length > 0 ? loaded : [newQuestion()]
  initialSnapshot.value = makeSnapshot()
})

function addQuestion(type) {
  questions.value.push(newQuestion(type))
}

function removeQuestion(tempId) {
  if (questions.value.length <= 1) return
  questions.value = questions.value.filter((q) => q.tempId !== tempId)
}

function addChoice(q) {
  if (q.choices.length >= 6) return
  q.choices.push('')
}
function removeChoice(q, idx) {
  if (q.choices.length <= 2) return
  q.choices.splice(idx, 1)
  if (q.correctIndex === idx) q.correctIndex = null
  else if (q.correctIndex > idx) q.correctIndex -= 1
}

async function validate() {
  fieldErrors.value = {}
  let firstInvalidAnchor = null

  if (!title.value.trim()) {
    fieldErrors.value.title = 'กรุณากรอกชื่อแบบทดสอบ'
    firstInvalidAnchor = 'quiz-title-input'
  }

  if (!questionsLocked.value) {
    questions.value.forEach((q, idx) => {
      if (!q.question.trim()) {
        fieldErrors.value[q.tempId] = `ข้อที่ ${idx + 1}: กรุณากรอกคำถาม`
        if (!firstInvalidAnchor) firstInvalidAnchor = `quiz-q-${q.tempId}`
        return
      }
      if (!q.points || q.points <= 0) {
        fieldErrors.value[q.tempId] = `ข้อที่ ${idx + 1}: กรุณากรอกคะแนนให้ถูกต้อง`
        if (!firstInvalidAnchor) firstInvalidAnchor = `quiz-q-${q.tempId}`
        return
      }
      if (q.type === 'mc') {
        const filledChoices = q.choices.filter((c) => c.trim())
        if (filledChoices.length < 2) {
          fieldErrors.value[q.tempId] = `ข้อที่ ${idx + 1}: ปรนัยต้องมีตัวเลือกอย่างน้อย 2 ข้อ`
          if (!firstInvalidAnchor) firstInvalidAnchor = `quiz-q-${q.tempId}`
          return
        }
        if (q.correctIndex === null || !q.choices[q.correctIndex]?.trim()) {
          fieldErrors.value[q.tempId] = `ข้อที่ ${idx + 1}: กรุณาเลือกคำตอบที่ถูกต้อง`
          if (!firstInvalidAnchor) firstInvalidAnchor = `quiz-q-${q.tempId}`
        }
      }
    })
  }

  if (firstInvalidAnchor) {
    const count = Object.keys(fieldErrors.value).length
    errorMsg.value = `กรุณาตรวจสอบข้อมูลให้ครบถ้วน (พบ ${count} จุดที่ต้องแก้ไข)`
    await nextTick()
    document.getElementById(firstInvalidAnchor)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return false
  }

  return true
}

async function handleSubmit() {
  errorMsg.value = ''
  confirmDiscard.value = false
  if (!(await validate())) return

  saving.value = true

  try {
    const due_date = dueDateDate.value
      ? `${dueDateDate.value}T${dueDateTime.value || '23:59'}:00`
      : null

    if (isEdit.value) {
      const params = {
        p_quiz_id: props.quizId,
        p_title: title.value.trim(),
        p_due_date: due_date,
      }

      if (!questionsLocked.value) {
        params.p_questions = questions.value.map((q) => ({
          question: q.question.trim(),
          type: q.type,
          points: Number(q.points),
          choices: q.type === 'mc' ? q.choices.filter((c) => c.trim()) : null,
          correct_answer: q.type === 'mc' ? q.choices[q.correctIndex].trim() : null,
        }))
      }

      const { error } = await supabase.rpc('update_quiz', params)
      if (error) throw error

      toast.success('บันทึกการแก้ไขแบบทดสอบเรียบร้อยแล้ว')
      emit('updated')
      return
    }

    const { data: quiz, error: quizError } = await supabase
      .from('quizzes')
      .insert({
        classroom_id: props.classroomId,
        title: title.value.trim(),
        due_date,
        max_score: maxScore.value,
      })
      .select('id')
      .single()

    if (quizError) throw quizError

    const questionRows = questions.value.map((q) => ({
      quiz_id: quiz.id,
      question: q.question.trim(),
      type: q.type,
      points: Number(q.points),
      choices: q.type === 'mc' ? q.choices.filter((c) => c.trim()) : null,
      correct_answer: q.type === 'mc' ? q.choices[q.correctIndex].trim() : null,
    }))

    const { error: questionsError } = await supabase
      .from('quiz_questions')
      .insert(questionRows)

    if (questionsError) throw questionsError

    toast.success('สร้างแบบทดสอบเรียบร้อยแล้ว')
    emit('created')
  } catch (err) {
    console.error('save quiz error:', err)
    errorMsg.value = err.message || (isEdit.value ? 'บันทึกการแก้ไขไม่สำเร็จ ลองใหม่อีกครั้ง' : 'สร้างแบบทดสอบไม่สำเร็จ ลองใหม่อีกครั้ง')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseModal :model-value="true" :busy="saving" :close-on-backdrop="!isDirty" max-width="max-w-2xl"
    @close="handleRequestClose">
    <template #header="{ titleId }">
      <div class="shrink-0 flex items-center gap-2.5 px-5 sm:px-6 py-4 border-b-3 border-dark bg-purple-light">
        <button v-if="!isEdit" type="button" @click="emit('back')" :disabled="saving"
          aria-label="กลับไปเลือกประเภทงาน"
          class="w-9 h-9 rounded-full border-2 border-dark bg-white flex items-center justify-center hover:bg-orange transition shrink-0 disabled:opacity-40">
          <ChevronLeft :size="16" :stroke-width="3" />
        </button>
        <h2 :id="titleId" class="font-mali text-[18px] sm:text-xl font-bold text-dark flex-1 truncate">
          {{ isEdit ? 'แก้ไขแบบทดสอบ' : 'สร้างแบบทดสอบ' }}
        </h2>
        <button type="button" @click="handleRequestClose" :disabled="saving" aria-label="ปิดหน้าต่าง"
          class="w-10 h-10 -mr-1 rounded-full border-2 border-dark bg-white flex items-center justify-center hover:bg-orange transition shrink-0 disabled:opacity-40">
          <X :size="16" :stroke-width="3" />
        </button>
      </div>
    </template>

    <!-- ยืนยันทิ้งการแก้ไข -->
    <div v-if="confirmDiscard"
      class="mb-4 rounded-xl border-2 border-dark bg-[#fff0d6] p-3.5 flex flex-col gap-2.5">
      <p class="text-[13px] font-bold text-dark">คุณมีคำถามหรือข้อมูลที่ยังไม่ได้บันทึก ต้องการปิดหน้าต่างนี้ไหม?</p>
      <div class="flex items-center justify-end gap-2">
        <button type="button" @click="confirmDiscard = false"
          class="px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-[12.5px] font-semibold hover:bg-gray-light transition">
          แก้ไขต่อ
        </button>
        <button type="button" @click="emit('close')"
          class="px-3.5 py-1.5 rounded-lg border-2 border-dark bg-danger text-white text-[12.5px] font-bold hover:bg-red-700 transition">
          ปิดโดยไม่บันทึก
        </button>
      </div>
    </div>

    <!-- Loading skeleton -->
    <div v-if="loading" class="space-y-4 animate-pulse py-2">
      <div class="h-11 bg-gray-100 rounded-lg" />
      <div class="h-11 bg-gray-100 rounded-lg" />
      <div class="h-36 bg-gray-100 rounded-xl" />
    </div>

    <p v-else-if="loadFailed" role="alert"
      class="text-danger-text text-[13px] font-medium bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2.5">
      {{ errorMsg }}
    </p>

    <form v-else id="quiz-modal-form" @submit.prevent="handleSubmit" class="flex flex-col gap-5">
      <div>
        <label for="quiz-title-input" class="block text-[13px] font-bold mb-1.5">ชื่อแบบทดสอบ *</label>
        <input id="quiz-title-input" data-autofocus v-model="title" type="text"
          class="w-full border-2 rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition"
          :class="fieldErrors.title ? 'border-danger bg-red-50' : 'border-dark'" placeholder="เช่น แบบทดสอบบทที่ 3" />
        <p v-if="fieldErrors.title" class="text-danger-text text-[12px] font-medium mt-1">{{ fieldErrors.title }}</p>
      </div>

      <!-- กำหนดส่ง: แถวเต็มความกว้าง ไม่บีบช่องวันที่บนมือถือ -->
      <div class="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-3">
        <div>
          <label for="quiz-due-date" class="block text-[13px] font-bold mb-1.5">กำหนดส่ง (ถ้ามี)</label>
          <div class="grid grid-cols-1 sm:grid-cols-[1fr_130px] gap-2">
            <input id="quiz-due-date" v-model="dueDateDate" type="date"
              class="w-full border-2 border-dark rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition" />
            <input v-model="dueDateTime" type="time" aria-label="เวลากำหนดส่ง"
              class="w-full border-2 border-dark rounded-lg px-3 py-2.5 text-[14px] focus:outline-none focus:bg-purple-light/20 transition" />
          </div>
        </div>
        <div>
          <span class="block text-[13px] font-bold mb-1.5">คะแนนเต็ม</span>
          <div class="border-2 border-dark rounded-lg px-3 py-2.5 text-[14px] bg-gray-light font-mono font-bold tabular-nums">
            {{ maxScore }} คะแนน
            <span class="text-[11px] text-gray font-normal font-mitr block sm:inline">({{ questions.length }} ข้อ)</span>
          </div>
        </div>
      </div>

      <hr class="border-t-2 border-dashed border-dark/20" />

      <!-- คำถามถูกล็อก (มีคนส่งแล้ว) -->
      <template v-if="questionsLocked">
        <div class="flex items-start gap-2.5 border-2 border-dark rounded-xl px-4 py-3 bg-purple-light/40">
          <Lock :size="16" :stroke-width="2.5" class="shrink-0 mt-0.5" />
          <p class="text-[12.5px] leading-relaxed text-dark">
            มีนักเรียนส่งแล้ว <b>{{ submittedCount }} คน</b> จึงแก้คำถาม ตัวเลือก เฉลย และคะแนนรายข้อไม่ได้
            เพราะจะทำให้คะแนนที่ตรวจไปแล้วผิดพลาด แก้ได้เฉพาะชื่อและกำหนดส่ง
            (ถ้าต้องการเปลี่ยนคำถาม ให้สร้างแบบทดสอบใหม่)
          </p>
        </div>

        <div v-for="(q, qIndex) in questions" :key="q.tempId"
          class="border-2 border-dark rounded-xl p-4 flex flex-col gap-2 bg-gray-light/40">
          <div class="flex items-center justify-between">
            <span class="font-mali font-bold text-[14px]">ข้อที่ {{ qIndex + 1 }}
              <span class="text-[11.5px] text-gray font-normal">({{ q.type === 'mc' ? 'ปรนัย' : 'อัตนัย' }})</span>
            </span>
            <span class="font-mono text-[12px] text-gray tabular-nums">{{ q.points }} คะแนน</span>
          </div>
          <p class="text-[13.5px] whitespace-pre-wrap break-words">{{ q.question }}</p>
          <ul v-if="q.type === 'mc'" class="flex flex-col gap-1">
            <li v-for="(c, ci) in q.choices" :key="ci" class="flex items-center gap-2 text-[13px]"
              :class="q.correctIndex === ci ? 'font-bold text-green-dark' : 'text-gray'">
              <CircleCheck :size="14" :stroke-width="2.5" :class="q.correctIndex === ci ? '' : 'opacity-0'" />
              {{ c }}
            </li>
          </ul>
        </div>
      </template>

      <!-- รายการคำถาม (แก้ไขได้) -->
      <template v-else>
        <div v-for="(q, qIndex) in questions" :key="q.tempId" :id="`quiz-q-${q.tempId}`"
          class="border-2 rounded-xl p-4 flex flex-col gap-3 bg-gray-light/40"
          :class="fieldErrors[q.tempId] ? 'border-danger bg-red-50/40' : 'border-dark'">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mali font-bold text-[14px]">ข้อที่ {{ qIndex + 1 }}</span>
            <div class="flex items-center gap-2">
              <div class="flex border-2 border-dark rounded-lg overflow-hidden text-[11.5px] font-semibold">
                <button type="button" @click="q.type = 'mc'"
                  class="px-2.5 py-1.5 transition" :class="q.type === 'mc' ? 'bg-purple-light font-bold' : 'bg-white hover:bg-gray-light'">
                  ปรนัย
                </button>
                <button type="button" @click="q.type = 'essay'"
                  class="px-2.5 py-1.5 transition border-l-2 border-dark" :class="q.type === 'essay' ? 'bg-purple-light font-bold' : 'bg-white hover:bg-gray-light'">
                  อัตนัย
                </button>
              </div>
              <button type="button" @click="removeQuestion(q.tempId)" :disabled="questions.length <= 1"
                :aria-label="`ลบคำถามข้อที่ ${qIndex + 1}`"
                class="w-8 h-8 rounded-full border-2 border-danger flex items-center justify-center text-danger-text bg-white hover:bg-red-50 transition disabled:opacity-30">
                <Trash2 :size="14" :stroke-width="2.5" />
              </button>
            </div>
          </div>

          <textarea v-model="q.question" rows="2" :aria-label="`คำถามข้อที่ ${qIndex + 1}`"
            class="w-full border-2 border-dark rounded-lg px-3 py-2 text-[13.5px] bg-white focus:outline-none focus:bg-purple-light/20 transition"
            placeholder="พิมพ์คำถาม..." />

          <!-- ตัวเลือกปรนัย -->
          <div v-if="q.type === 'mc'" class="flex flex-col gap-2">
            <div v-for="(choice, cIndex) in q.choices" :key="cIndex" class="flex items-center gap-2">
              <button type="button" @click="q.correctIndex = cIndex" title="เลือกเป็นคำตอบที่ถูก"
                :aria-label="`เลือกตัวเลือกที่ ${cIndex + 1} เป็นคำตอบที่ถูก`"
                class="shrink-0 w-8 h-8 rounded-full border-2 flex items-center justify-center transition"
                :class="q.correctIndex === cIndex ? 'border-green-dark bg-green-100 text-green-dark' : 'border-dark bg-white text-gray hover:bg-gray-light'">
                <CircleCheck :size="16" :stroke-width="2.5" />
              </button>
              <input v-model="q.choices[cIndex]" type="text"
                class="flex-1 min-w-0 border-2 border-dark rounded-lg px-3 py-1.5 text-[13px] bg-white focus:outline-none focus:bg-purple-light/20 transition"
                :placeholder="`ตัวเลือกที่ ${cIndex + 1}`" />
              <button type="button" @click="removeChoice(q, cIndex)" :disabled="q.choices.length <= 2"
                :aria-label="`ลบตัวเลือกที่ ${cIndex + 1}`"
                class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-gray hover:bg-gray-light transition disabled:opacity-30">
                <X :size="14" :stroke-width="2.5" />
              </button>
            </div>
            <button type="button" @click="addChoice(q)" :disabled="q.choices.length >= 6"
              class="self-start inline-flex items-center gap-1 text-[12.5px] font-bold text-purple-dark hover:underline transition disabled:opacity-40">
              <Plus :size="14" :stroke-width="2.5" />
              เพิ่มตัวเลือก
            </button>
            <p class="text-[11px] text-gray">คลิกวงกลมหน้าตัวเลือกเพื่อกำหนดคำตอบที่ถูก</p>
          </div>
          <p v-else class="text-[11.5px] text-gray bg-white border-2 border-dashed border-dark/20 rounded-lg px-3 py-2">
            ข้ออัตนัย — นักเรียนพิมพ์คำตอบเอง ครูต้องเข้ามาตรวจให้คะแนนทีหลัง
          </p>

          <div class="flex items-center gap-2">
            <label :for="`q-points-${q.tempId}`" class="text-[12.5px] font-semibold text-gray">คะแนนข้อนี้</label>
            <input :id="`q-points-${q.tempId}`" v-model.number="q.points" type="number" min="1"
              class="w-20 border-2 border-dark rounded-lg px-2 py-1 text-[13px] bg-white font-mono font-bold tabular-nums focus:outline-none focus:bg-purple-light/20 transition" />
          </div>

          <p v-if="fieldErrors[q.tempId]" class="text-danger-text text-[12px] font-semibold">{{ fieldErrors[q.tempId] }}</p>
        </div>

        <div class="flex gap-2">
          <button type="button" @click="addQuestion('mc')"
            class="flex-1 inline-flex items-center justify-center gap-1.5 border-2 border-dashed border-dark rounded-xl py-2.5 text-[13px] font-bold bg-white hover:bg-gray-light transition">
            <Plus :size="14" :stroke-width="2.5" />
            เพิ่มข้อปรนัย
          </button>
          <button type="button" @click="addQuestion('essay')"
            class="flex-1 inline-flex items-center justify-center gap-1.5 border-2 border-dashed border-dark rounded-xl py-2.5 text-[13px] font-bold bg-white hover:bg-gray-light transition">
            <Plus :size="14" :stroke-width="2.5" />
            เพิ่มข้ออัตนัย
          </button>
        </div>
      </template>
    </form>

    <template v-if="!loading && !loadFailed" #footer>
      <div class="flex flex-col gap-2.5">
        <p v-if="errorMsg" role="alert"
          class="text-danger-text text-[12.5px] font-semibold bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
          {{ errorMsg }}
        </p>
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="text-[12.5px] font-mono font-bold text-dark tabular-nums">
            รวม {{ questions.length }} ข้อ · {{ maxScore }} คะแนน
          </span>
          <div class="flex items-center gap-2 ml-auto">
            <button type="button" @click="handleRequestClose" :disabled="saving"
              class="border-2 border-dark rounded-xl px-4 py-2 font-semibold text-[13.5px] bg-white hover:bg-gray-light transition disabled:opacity-50">
              ยกเลิก
            </button>
            <button type="submit" form="quiz-modal-form" :disabled="saving"
              class="border-2 border-dark rounded-xl px-5 py-2 font-bold text-[13.5px] bg-orange text-dark shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-50 disabled:hover:translate-y-0">
              {{ saving ? 'กำลังบันทึก...' : (isEdit ? 'บันทึกการแก้ไข' : 'สร้างแบบทดสอบ') }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </BaseModal>
</template>
