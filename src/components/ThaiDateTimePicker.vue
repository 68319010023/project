<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import {
  Calendar as CalendarIcon,
  Clock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
} from 'lucide-vue-next'
import {
  THAI_MONTHS_FULL,
  THAI_WEEKDAYS_SHORT,
  parseIsoDate,
  formatThaiSlashDate,
  parseTime24,
  formatTime24,
  offsetTodayIso,
  buildCalendarCells,
} from '../lib/thaiDate.js'

const THAI_MONTHS_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.',
  'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.',
  'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
]

const props = defineProps({
  date: { type: String, default: '' },
  time: { type: String, default: '23:59' },
  inputId: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:date', 'update:time'])

const BASE_TIME_SLOTS = (() => {
  const slots = new Set(['11:59', '23:59'])
  for (let h = 0; h < 24; h++) {
    slots.add(formatTime24(h, 0))
    slots.add(formatTime24(h, 30))
  }
  return Array.from(slots).sort()
})()

const open = ref(false)
const pickingMonth = ref(false)
const rootRef = ref(null)
const panelRef = ref(null)
const timeListRef = ref(null)

const now = new Date()
const viewYear = ref(now.getFullYear())
const viewMonth = ref(now.getMonth() + 1)

const formattedDate = computed(() => formatThaiSlashDate(props.date))
const parsedTime = computed(() => parseTime24(props.time))
const formattedTime = computed(() => formatTime24(parsedTime.value.hour, parsedTime.value.minute))

const timeSlots = computed(() => {
  if (BASE_TIME_SLOTS.includes(formattedTime.value)) return BASE_TIME_SLOTS
  return [...BASE_TIME_SLOTS, formattedTime.value].sort()
})

const calendarCells = computed(() => buildCalendarCells(viewYear.value, viewMonth.value))

// ตัดแถวสุดท้ายออกถ้าทั้ง 7 วันเป็นเดือนถัดไป (showOutsideDays = false)
const visibleCells = computed(() => {
  const cells = calendarCells.value
  const lastRow = cells.slice(35, 42)
  return lastRow.every((c) => !c.inMonth) ? cells.slice(0, 35) : cells
})

const summaryDateText = computed(() => {
  const p = parseIsoDate(props.date)
  if (!p) return ''
  const d = new Date(p.year, p.month - 1, p.day)
  return d.toLocaleDateString('th-TH', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
})

function syncViewToDate() {
  const p = parseIsoDate(props.date)
  if (p) {
    viewYear.value = p.year
    viewMonth.value = p.month
  } else {
    const today = new Date()
    viewYear.value = today.getFullYear()
    viewMonth.value = today.getMonth() + 1
  }
}

async function toggleOpen() {
  if (props.disabled) return
  if (open.value) {
    closePanel()
    return
  }
  syncViewToDate()
  pickingMonth.value = false
  open.value = true
  await nextTick()
  const listEl = timeListRef.value
  const activeTimeEl = listEl?.querySelector('[data-active="true"]')
  if (listEl && activeTimeEl) {
    listEl.scrollTop = Math.max(
      0,
      activeTimeEl.offsetTop - listEl.clientHeight / 2 + activeTimeEl.clientHeight / 2,
    )
  }
  panelRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function closePanel() {
  open.value = false
  pickingMonth.value = false
}

function prevStep() {
  if (pickingMonth.value) {
    viewYear.value -= 1
    return
  }
  if (viewMonth.value === 1) {
    viewMonth.value = 12
    viewYear.value -= 1
  } else {
    viewMonth.value -= 1
  }
}

function nextStep() {
  if (pickingMonth.value) {
    viewYear.value += 1
    return
  }
  if (viewMonth.value === 12) {
    viewMonth.value = 1
    viewYear.value += 1
  } else {
    viewMonth.value += 1
  }
}

function chooseMonth(monthNum) {
  viewMonth.value = monthNum
  pickingMonth.value = false
}

function selectDate(iso) {
  emit('update:date', iso)
  if (!props.time) emit('update:time', '23:59')
}

function selectToday() {
  const todayIso = offsetTodayIso(0)
  const p = parseIsoDate(todayIso)
  if (p) {
    viewYear.value = p.year
    viewMonth.value = p.month
  }
  pickingMonth.value = false
  selectDate(todayIso)
}

function selectTime(t) {
  emit('update:time', t)
  if (!props.date) emit('update:date', offsetTodayIso(0))
}

function clearAll() {
  emit('update:date', '')
  closePanel()
}

function onPointerDownOutside(e) {
  if (!open.value) return
  if (rootRef.value?.contains(e.target)) return
  closePanel()
}

function onKeydownCapture(e) {
  if (!open.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    if (pickingMonth.value) {
      pickingMonth.value = false
    } else {
      closePanel()
    }
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    window.addEventListener('mousedown', onPointerDownOutside, true)
    window.addEventListener('keydown', onKeydownCapture, true)
  } else {
    window.removeEventListener('mousedown', onPointerDownOutside, true)
    window.removeEventListener('keydown', onKeydownCapture, true)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('mousedown', onPointerDownOutside, true)
  window.removeEventListener('keydown', onKeydownCapture, true)
})
</script>

<template>
  <div ref="rootRef" class="date-picker w-full min-w-0">
    <!-- ปุ่ม Trigger Dropdown (โทนม่วง-ดำ ไม่ชนกับปุ่มส้มสร้างงาน) -->
    <div class="relative flex items-center">
      <button
        :id="inputId || undefined"
        type="button"
        :disabled="disabled"
        :aria-expanded="open"
        aria-haspopup="dialog"
        @click="toggleOpen"
        class="group w-full min-h-[48px] pl-2.5 pr-2.5 py-1.5 rounded-xl border-2 border-dark text-[14px] flex items-center justify-between gap-2 text-left transition disabled:opacity-50"
        :class="
          open
            ? 'bg-purple-light/30 shadow-none translate-y-[1px]'
            : 'bg-white shadow-offset-xs hover:-translate-y-0.5 hover:bg-gray-light/60'
        "
      >
        <span class="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            class="w-8 h-8 shrink-0 rounded-lg border-2 border-dark flex items-center justify-center transition-colors"
            :class="formattedDate ? 'bg-purple-light text-dark' : 'bg-gray-light text-gray group-hover:bg-purple-light/60 group-hover:text-dark'"
          >
            <CalendarIcon :size="15" :stroke-width="2.5" aria-hidden="true" />
          </span>

          <template v-if="formattedDate">
            <span class="flex items-center gap-2 min-w-0 flex-wrap">
              <span class="font-mono font-bold text-[14px] text-dark tabular-nums">
                {{ formattedDate }}
              </span>
              <span
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border-2 border-dark bg-purple-light/70 font-mono font-bold text-[12px] text-dark tabular-nums"
              >
                <Clock :size="12" :stroke-width="2.5" aria-hidden="true" />
                {{ formattedTime }}
              </span>
            </span>
          </template>
          <span v-else class="text-gray font-normal text-[13.5px]">
            เลือกวัน/เดือน/ปี · เวลา 24 ชม.
          </span>
        </span>

        <span class="flex items-center gap-1.5 shrink-0">
          <span
            class="w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-all duration-150"
            :class="
              open
                ? 'bg-dark border-dark text-white'
                : 'bg-gray-light border-dark/20 text-dark group-hover:border-dark group-hover:bg-purple-light/60'
            "
          >
            <ChevronDown
              :size="15"
              :stroke-width="2.5"
              class="transition-transform duration-150"
              :class="open && 'rotate-180'"
              aria-hidden="true"
            />
          </span>
        </span>
      </button>
    </div>

    <!-- การ์ด Calendar20 กางลงมาใต้ช่องโดยตรง (โทนม่วง-ดำ ไม่ใช้สีส้ม) -->
    <Transition name="picker-drop">
      <div
        v-if="open"
        ref="panelRef"
        role="dialog"
        aria-label="เลือกวันและเวลา"
        class="mt-2.5 w-full flex flex-col overflow-hidden bg-white border-2 border-dark rounded-2xl shadow-offset font-mitr select-none outline-none"
      >
        <!-- แถบบน: สรุปวันที่เลือก + ปุ่ม "ล้าง" / "วันนี้" / "ตกลง" -->
        <div class="flex items-center justify-between gap-2 flex-wrap px-3.5 py-2.5 bg-purple-light/45 border-b-2 border-dark/15">
          <p class="text-[12.5px] text-dark min-w-0">
            <template v-if="date">
              <span class="font-bold">{{ summaryDateText }}</span>
              <span class="font-mono font-bold tabular-nums text-purple-dark ml-1.5">{{ formattedTime }}</span>
            </template>
            <span v-else class="text-dark/70 font-medium">เลือกวันและเวลา</span>
          </p>
          <div class="picker-actions flex flex-wrap items-center gap-1.5 ml-auto">
            <button
              v-if="date"
              type="button"
              @click="clearAll"
              class="inline-flex items-center px-3 min-h-[40px] rounded-lg border-2 border-dark bg-white text-[12.5px] font-bold text-danger-text shadow-[2px_2px_0_#1a1a1a] hover:bg-danger hover:text-white active:translate-y-0.5 active:shadow-none transition"
            >
              ล้าง
            </button>
            <button
              type="button"
              @click="selectToday"
              class="inline-flex items-center px-3.5 min-h-[40px] rounded-lg border-2 border-dark bg-white text-[12.5px] font-bold text-dark shadow-[2px_2px_0_#1a1a1a] hover:bg-purple-light active:translate-y-0.5 active:shadow-none transition"
            >
              วันนี้
            </button>
            <button
              type="button"
              @click="open = false"
              class="inline-flex items-center px-4 min-h-[40px] rounded-lg border-2 border-dark bg-dark text-white text-[12.5px] font-bold shadow-[2px_2px_0_#1a1a1a] hover:bg-purple-dark active:translate-y-0.5 active:shadow-none transition"
            >
              ตกลง
            </button>
          </div>
        </div>

        <!-- เนื้อหาหลัก: ปฏิทินซ้าย (ช่องวันใหญ่กดง่าย h-10) + แถบเลือกเวลา 24 ชม. ขวา -->
        <div class="picker-layout flex flex-col">
          <!-- ฝั่งซ้าย: ปฏิทินภาษาไทย -->
          <div class="p-2 sm:p-3.5 grow min-w-0">
            <header class="flex items-center justify-between gap-1.5 pb-2.5 mb-1.5">
              <button
                type="button"
                :aria-label="pickingMonth ? 'ปีก่อนหน้า' : 'เดือนก่อนหน้า'"
                @click="prevStep"
                class="flex size-9 shrink-0 items-center justify-center rounded-lg border-2 border-dark bg-white text-dark hover:bg-purple-light/70 shadow-[2px_2px_0_#1a1a1a] active:translate-y-0.5 active:shadow-none transition"
              >
                <ChevronLeft :size="16" :stroke-width="2.75" />
              </button>

              <button
                type="button"
                @click="pickingMonth = !pickingMonth"
                class="inline-flex items-center gap-1.5 px-1.5 min-h-[40px] rounded-lg border-2 text-[13.5px] font-bold text-dark transition"
                :class="
                  pickingMonth
                    ? 'bg-dark text-white border-dark'
                    : 'bg-gray-light/80 border-transparent hover:border-dark hover:bg-purple-light/50'
                "
              >
                <span>{{ pickingMonth ? `พ.ศ. ${viewYear + 543}` : `${THAI_MONTHS_FULL[viewMonth - 1]} ${viewYear + 543}` }}</span>
                <ChevronDown
                  :size="14"
                  :stroke-width="2.75"
                  class="transition-transform duration-150"
                  :class="pickingMonth && 'rotate-180'"
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                :aria-label="pickingMonth ? 'ปีถัดไป' : 'เดือนถัดไป'"
                @click="nextStep"
                class="flex size-9 shrink-0 items-center justify-center rounded-lg border-2 border-dark bg-white text-dark hover:bg-purple-light/70 shadow-[2px_2px_0_#1a1a1a] active:translate-y-0.5 active:shadow-none transition"
              >
                <ChevronRight :size="16" :stroke-width="2.75" />
              </button>
            </header>

            <!-- โหมดเลือกเดือน (3x4 การ์ดใหญ่กดง่าย) -->
            <div v-if="pickingMonth" class="grid grid-cols-3 gap-2 py-1">
              <button
                v-for="(mLabel, idx) in THAI_MONTHS_SHORT"
                :key="mLabel"
                type="button"
                @click="chooseMonth(idx + 1)"
                class="h-11 rounded-xl border-2 text-[13.5px] font-semibold transition"
                :class="
                  viewMonth === idx + 1
                    ? 'bg-dark border-dark text-white font-bold'
                    : 'bg-white border-dark/15 text-dark hover:border-dark hover:bg-purple-light/45'
                "
              >
                {{ mLabel }}
              </button>
            </div>

            <!-- โหมดเลือกวัน (ปุ่มใหญ่ h-10 กดง่ายเต็มช่อง) -->
            <template v-else>
              <div class="grid grid-cols-7 gap-1 text-center mb-1">
                <span
                  v-for="(wd, idx) in THAI_WEEKDAYS_SHORT"
                  :key="wd"
                  class="flex h-7 items-center justify-center text-[12px] font-bold"
                  :class="idx === 0 ? 'text-danger-text' : 'text-gray'"
                >
                  {{ wd }}
                </span>
              </div>

              <div class="grid grid-cols-7 gap-1">
                <template v-for="cell in visibleCells" :key="cell.iso">
                  <span v-if="!cell.inMonth" class="h-10" aria-hidden="true" />
                  <button
                    v-else
                    type="button"
                    @click="selectDate(cell.iso)"
                    class="relative flex h-10 w-full items-center justify-center rounded-xl text-[14px] font-mono tabular-nums transition focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-dark"
                    :class="[
                      cell.iso === date
                        ? 'bg-dark text-white font-bold border-2 border-dark shadow-[2px_2px_0_var(--purple)]'
                        : cell.isToday
                          ? 'bg-purple-light text-dark font-bold border-2 border-purple-dark'
                          : 'text-dark font-medium border-2 border-transparent hover:bg-purple-light/45 hover:border-dark/20',
                    ]"
                  >
                    {{ cell.day }}
                  </button>
                </template>
              </div>
            </template>
          </div>

          <!-- ฝั่งขวา: แถบเลื่อนเลือกเวลา 24 ชั่วโมง -->
          <div
            ref="timeListRef"
            class="time-scroll relative border-t-2 border-dark/15 bg-gray-light/40 p-2.5 shrink-0 max-h-44 overflow-y-auto"
          >
            <p class="text-[11.5px] font-bold text-gray mb-2 text-center">เวลา (24 ชม.)</p>
            <div class="grid grid-cols-3 gap-1.5">
              <button
                v-for="slot in timeSlots"
                :key="slot"
                type="button"
                :data-active="formattedTime === slot"
                @click="selectTime(slot)"
                class="w-full h-10 rounded-xl border-2 text-[13px] font-mono tabular-nums transition"
                :class="
                  formattedTime === slot
                    ? 'bg-dark text-white border-dark font-bold'
                    : 'bg-white text-dark border-dark/15 hover:border-dark hover:bg-purple-light/45 font-medium'
                "
              >
                {{ slot }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.date-picker {
  container-type: inline-size;
}

@container (max-width: 320px) {
  .picker-actions button {
    padding-inline: 0.5rem;
  }
}

/* A picker may occupy only one column of a wide dialog. */
@container (min-width: 460px) {
  .picker-layout {
    flex-direction: row;
  }

  .time-scroll {
    width: 136px;
    max-height: 308px;
    border-top-width: 0;
    border-left-width: 2px;
  }

  .time-scroll > .grid {
    grid-template-columns: 1fr;
  }
}

.picker-drop-enter-active,
.picker-drop-leave-active {
  transition:
    opacity 160ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 160ms cubic-bezier(0.16, 1, 0.3, 1);
}

.picker-drop-enter-from,
.picker-drop-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.time-scroll {
  scrollbar-width: thin;
}

@media (prefers-reduced-motion: reduce) {
  .picker-drop-enter-active,
  .picker-drop-leave-active {
    transition-duration: 0ms;
  }
}
</style>
