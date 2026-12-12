<script setup>
// แท็บ "การใช้ AI": โครงสร้าง token / ฟีเจอร์ / ช่วงเวลา / โมเดล / ผู้ใช้ / รายห้อง
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { RefreshCw, Search, X, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { supabase } from '../../lib/supabase.js'
import {
  fmt, rawPct, pctText, pctLabel, barWidth, barColor, roleLabel, roleBadge, card, th, thRight,
} from '../../lib/adminFormat.js'

const ROOM_PAGE_SIZE = 15

const error = ref('')
const loading = ref(true)
const usage = ref([])

const breakdown = ref(null)
const breakdownFailed = ref(false)

const roomSearch = ref('')
const roomPage = ref(1)

async function loadAll() {
  loading.value = true
  error.value = ''
  breakdownFailed.value = false
  const [u, b] = await Promise.all([
    supabase.rpc('admin_ai_usage_by_classroom'),
    supabase.rpc('admin_ai_usage_breakdown'),
  ])
  loading.value = false

  if (u.error) {
    console.error('loadUsage error:', u.error)
    error.value = 'โหลดข้อมูลการใช้ AI ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } else {
    usage.value = u.data ?? []
  }

  breakdownFailed.value = !!b.error
  if (b.error) {
    console.error('loadBreakdown error:', b.error)
    return
  }
  breakdown.value = b.data
}

onMounted(loadAll)

const topUsage = computed(() =>
  [...usage.value].sort((a, b) => Number(b.total_tokens) - Number(a.total_tokens))
)

const filteredRooms = computed(() => {
  const q = roomSearch.value.trim().toLowerCase()
  if (!q) return topUsage.value
  return topUsage.value.filter((r) =>
    [r.classroom_name ?? 'ห้องที่ถูกลบ', r.teacher_name].some((v) =>
      String(v ?? '').toLowerCase().includes(q)
    )
  )
})

const roomTotalPages = computed(() => Math.max(1, Math.ceil(filteredRooms.value.length / ROOM_PAGE_SIZE)))
const pagedRooms = computed(() => {
  const start = (roomPage.value - 1) * ROOM_PAGE_SIZE
  return filteredRooms.value.slice(start, start + ROOM_PAGE_SIZE)
})

watch(roomSearch, () => {
  roomPage.value = 1
})

// ชื่อฟีเจอร์ภาษาไทย: ปรับ key ให้ตรงกับค่า feature ที่บันทึกจริงใน ai_usage_log
const FEATURE_LABEL = {
  classroom_summary: 'สรุปภาพรวมห้อง',
  student_weakness: 'วิเคราะห์รายบุคคล',
  weakness: 'วิเคราะห์รายบุคคล',
  tutor_chat: 'แชทติวเตอร์',
  quiz_import: 'นำเข้าข้อสอบจากไฟล์',
}
const featureLabel = (f) => FEATURE_LABEL[f] ?? f ?? 'ไม่ระบุ'

const featureRows = computed(() => {
  const rows = breakdown.value?.by_feature ?? []
  const total = rows.reduce((s, r) => s + Number(r.total_tokens), 0)
  return rows.map((r) => ({
    ...r,
    label: featureLabel(r.feature),
    pct: total ? (Number(r.total_tokens) / total) * 100 : 0,
    perCall: r.calls ? Math.round(Number(r.total_tokens) / r.calls) : 0,
  }))
})

const modelRows = computed(() => {
  const rows = breakdown.value?.by_model ?? []
  const total = rows.reduce((s, r) => s + Number(r.total_tokens), 0)
  return rows.map((r) => ({
    ...r,
    pct: total ? (Number(r.total_tokens) / total) * 100 : 0,
  }))
})

const tokenSplit = computed(() => {
  const rows = breakdown.value?.by_feature ?? []
  const prompt = rows.reduce((s, r) => s + Number(r.prompt_tokens), 0)
  const output = rows.reduce((s, r) => s + Number(r.output_tokens), 0)
  const total = prompt + output
  return {
    prompt,
    output,
    total,
    promptPct: total ? (prompt / total) * 100 : 0,
    outputPct: total ? (output / total) * 100 : 0,
  }
})

// ชั่วโมงในวัน (0-23 ตามเวลาไทย) เติมชั่วโมงที่ไม่มีข้อมูลให้เป็น 0
const hourRows = computed(() => {
  const map = new Map((breakdown.value?.by_hour ?? []).map((h) => [Number(h.hour), h]))
  const rows = Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    calls: Number(map.get(h)?.calls ?? 0),
    tokens: Number(map.get(h)?.total_tokens ?? 0),
  }))
  const max = Math.max(1, ...rows.map((r) => r.calls))
  return rows.map((r) => ({
    ...r,
    height: r.calls > 0 ? Math.max(8, (r.calls / max) * 100) : 0,
  }))
})

const peakHour = computed(() => {
  const best = hourRows.value.reduce((b, r) => (r.calls > (b?.calls ?? 0) ? r : b), null)
  return best && best.calls > 0 ? best : null
})

const pickedHour = ref(null)
const hourBtnRefs = ref([])

const activeHour = computed(() => {
  if (pickedHour.value !== null) {
    return hourRows.value[pickedHour.value] ?? null
  }
  return peakHour.value ?? hourRows.value[0] ?? null
})

const hourText = (h) => `${String(h).padStart(2, '0')}:00`
const hourRangeText = (h) => `${hourText(h)}–${hourText((h + 1) % 24)}`

async function moveHourFocus(nextHour) {
  const clamped = Math.max(0, Math.min(23, nextHour))
  pickedHour.value = clamped
  await nextTick()
  hourBtnRefs.value[clamped]?.focus()
}

function onHourKeydown(event, h) {
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    moveHourFocus(h + 1)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    moveHourFocus(h - 1)
  } else if (event.key === 'Home') {
    event.preventDefault()
    moveHourFocus(0)
  } else if (event.key === 'End') {
    event.preventDefault()
    moveHourFocus(23)
  }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <div
      v-if="error"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-danger bg-red-50 px-4 py-3 text-[13px] text-danger-text"
    >
      <span>{{ error }}</span>
      <button
        type="button"
        @click="loadAll"
        class="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-dark font-bold text-[12.5px] shadow-offset-xs hover:bg-gray-light transition"
      >
        <RefreshCw :size="14" :stroke-width="2.5" aria-hidden="true" />
        ลองใหม่
      </button>
    </div>

    <div
      v-if="breakdownFailed"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-danger bg-red-50 px-4 py-3 text-[13px] text-danger-text"
    >
      <span>โหลดรายละเอียดการใช้ AI เชิงลึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง</span>
      <button
        type="button"
        @click="loadAll"
        class="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-dark font-bold text-[12.5px] shadow-offset-xs hover:bg-gray-light transition"
      >
        <RefreshCw :size="14" :stroke-width="2.5" aria-hidden="true" />
        ลองใหม่
      </button>
    </div>

    <!-- Skeleton loading สำหรับส่วน breakdown -->
    <template v-if="loading && !breakdown">
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-5 animate-pulse">
        <div v-for="n in 4" :key="n" :class="card" class="h-[220px] flex flex-col justify-between">
          <div class="flex flex-col gap-2">
            <div class="h-5 w-36 bg-dark/10 rounded"></div>
            <div class="h-3.5 w-56 bg-dark/10 rounded"></div>
          </div>
          <div class="h-24 w-full bg-dark/10 rounded-xl"></div>
        </div>
      </div>
    </template>

    <template v-else-if="breakdown && tokenSplit.total > 0">
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-5">

        <!-- โครงสร้าง token -->
        <section :class="card" class="flex flex-col gap-4">
          <div>
            <h2 class="font-mali font-bold text-[16px] text-dark">โครงสร้าง token</h2>
            <p class="text-[12.5px] text-gray mt-0.5">
              ข้อมูลที่ส่งให้ AI (prompt) เทียบกับคำตอบที่ได้ (output)
            </p>
          </div>

          <div
            role="progressbar"
            :aria-valuenow="Math.round(tokenSplit.promptPct)"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="`สัดส่วน prompt ${pctLabel(tokenSplit.promptPct)} และ output ${pctLabel(tokenSplit.outputPct)}`"
            class="h-5 border-3 border-dark rounded-full overflow-hidden flex bg-white"
          >
            <div
              v-if="tokenSplit.promptPct > 0"
              class="h-full bg-purple"
              :style="{ width: tokenSplit.promptPct + '%' }"
            ></div>
            <div
              v-if="tokenSplit.outputPct > 0"
              class="h-full bg-orange"
              :class="tokenSplit.promptPct > 0 ? 'border-l-2 border-dark' : ''"
              :style="{ width: tokenSplit.outputPct + '%' }"
            ></div>
          </div>

          <dl class="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3 [overflow-wrap:anywhere]">
            <div class="rounded-xl border-2 border-dark px-3 py-2.5">
              <dt class="flex items-center gap-2 text-[12px] text-gray">
                <span class="w-3 h-3 rounded-md border-2 border-dark bg-purple" aria-hidden="true"></span>
                prompt
              </dt>
              <dd class="font-mali font-bold text-[18px] text-dark leading-tight tabular-nums mt-0.5">
                {{ fmt(tokenSplit.prompt) }}
                <span class="text-[12px] font-mitr font-normal text-gray">({{ pctLabel(tokenSplit.promptPct) }})</span>
              </dd>
            </div>
            <div class="rounded-xl border-2 border-dark px-3 py-2.5">
              <dt class="flex items-center gap-2 text-[12px] text-gray">
                <span class="w-3 h-3 rounded-md border-2 border-dark bg-orange" aria-hidden="true"></span>
                output
              </dt>
              <dd class="font-mali font-bold text-[18px] text-dark leading-tight tabular-nums mt-0.5">
                {{ fmt(tokenSplit.output) }}
                <span class="text-[12px] font-mitr font-normal text-gray">({{ pctLabel(tokenSplit.outputPct) }})</span>
              </dd>
            </div>
          </dl>
        </section>

        <!-- แยกตามฟีเจอร์ -->
        <section :class="card" class="flex flex-col gap-4">
          <div>
            <h2 class="font-mali font-bold text-[16px] text-dark">แยกตามฟีเจอร์</h2>
            <p class="text-[12.5px] text-gray mt-0.5">เดือนนี้ใช้ AI กับงานอะไรมากที่สุด</p>
          </div>

          <ul class="flex flex-col gap-3.5">
            <li v-for="f in featureRows" :key="f.feature">
              <div class="flex items-center justify-between gap-3 text-[13.5px]">
                <span class="font-semibold text-dark truncate">{{ f.label }}</span>
                <span class="font-mono text-[12.5px] font-bold text-dark shrink-0 tabular-nums">{{ pctLabel(f.pct) }}</span>
              </div>
              <div
                role="progressbar"
                :aria-valuenow="Math.round(f.pct)"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="`${f.label} คิดเป็น ${pctLabel(f.pct)}`"
                class="h-2.5 border-2 border-dark rounded-full bg-white overflow-hidden mt-1.5"
              >
                <div class="h-full bg-purple" :style="{ width: Math.max(2, f.pct) + '%' }"></div>
              </div>
              <p class="text-[12px] text-gray mt-1 tabular-nums">
                {{ fmt(f.calls) }} ครั้ง · {{ fmt(f.total_tokens) }} token · เฉลี่ย {{ fmt(f.perCall) }} token/ครั้ง
              </p>
            </li>
          </ul>
        </section>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-2 gap-5">

        <!-- ช่วงเวลาที่ใช้ (interactive 24-column grid + keyboard & touch readout) -->
        <section :class="card" class="flex flex-col gap-3">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 class="font-mali font-bold text-[16px] text-dark">ช่วงเวลาที่ใช้งาน</h2>
              <p class="text-[12.5px] text-gray mt-0.5 tabular-nums">
                จำนวนครั้งต่อชั่วโมง (เวลาไทย)
                <template v-if="peakHour">
                  · ช่วงที่ใช้มากสุด {{ hourText(peakHour.hour) }} ({{ fmt(peakHour.calls) }} ครั้ง)
                </template>
              </p>
            </div>
            <span v-if="peakHour" class="text-[11.5px] font-mono text-gray tabular-nums">
              สูงสุด {{ fmt(peakHour.calls) }} ครั้ง/ชม.
            </span>
          </div>

          <div
            role="group"
            aria-label="กราฟจำนวนการเรียกใช้ AI แยกตามชั่วโมง 00:00 ถึง 23:00"
            class="grid gap-px sm:gap-[3px] h-[156px] border-b-2 border-dark pt-2"
            style="grid-template-columns: repeat(24, minmax(0, 1fr));"
          >
            <button
              v-for="r in hourRows"
              :key="r.hour"
              :ref="(el) => { if (el) hourBtnRefs[r.hour] = el }"
              type="button"
              :tabindex="activeHour?.hour === r.hour ? 0 : -1"
              :aria-pressed="activeHour?.hour === r.hour"
              :aria-label="`ช่วงเวลา ${hourRangeText(r.hour)}: ${fmt(r.calls)} ครั้ง, ${fmt(r.tokens)} token`"
              @mouseenter="pickedHour = r.hour"
              @focus="pickedHour = r.hour"
              @click="pickedHour = r.hour"
              @keydown="onHourKeydown($event, r.hour)"
              class="h-full flex items-end rounded-t-md transition-colors"
              :class="activeHour?.hour === r.hour ? 'bg-purple-light/55' : 'hover:bg-gray-light'"
            >
              <span
                v-if="r.calls > 0"
                class="w-full border-2 border-b-0 border-dark rounded-t-md transition-all"
                :class="
                  activeHour?.hour === r.hour
                    ? 'bg-orange'
                    : peakHour && r.hour === peakHour.hour
                      ? 'bg-orange/75'
                      : 'bg-purple'
                "
                :style="{ height: r.height + '%' }"
                aria-hidden="true"
              ></span>
              <span
                v-else
                class="w-full h-[3px] rounded-t"
                :class="activeHour?.hour === r.hour ? 'bg-dark/40' : 'bg-transparent'"
                aria-hidden="true"
              ></span>
            </button>
          </div>

          <!-- เว้นป้ายทุก 6 ชั่วโมงบนมือถือ และทุก 3 ชั่วโมงเมื่อมีพื้นที่พอ -->
          <div
            class="grid text-[11px] font-mono text-gray tabular-nums"
            style="grid-template-columns: repeat(24, minmax(0, 1fr));"
            aria-hidden="true"
          >
            <span
              v-for="h in [0, 3, 6, 9, 12, 15, 18, 21]"
              :key="h"
              class="sm:col-span-3"
              :class="h % 6 === 0 ? 'col-span-6' : 'hidden sm:block'"
            >
              {{ hourText(h) }}
            </span>
          </div>

          <div
            v-if="activeHour"
            aria-live="polite"
            class="px-2 sm:px-3.5 py-2.5 rounded-xl border-2 border-dark bg-gray-light text-[13px] text-dark flex flex-wrap items-center justify-between gap-2 tabular-nums"
          >
            <span class="w-full sm:w-auto flex items-center justify-between gap-1 font-semibold text-center">
              <button
                type="button"
                class="sm:hidden w-11 h-11 shrink-0 flex items-center justify-center rounded-lg border-2 border-dark bg-white disabled:opacity-40"
                :disabled="activeHour.hour === 0"
                aria-label="ชั่วโมงก่อนหน้า"
                @click="pickedHour = activeHour.hour - 1"
              >
                <ChevronLeft :size="16" aria-hidden="true" />
              </button>
              ช่วง {{ hourRangeText(activeHour.hour) }} น.
              <button
                type="button"
                class="sm:hidden w-11 h-11 shrink-0 flex items-center justify-center rounded-lg border-2 border-dark bg-white disabled:opacity-40"
                :disabled="activeHour.hour === 23"
                aria-label="ชั่วโมงถัดไป"
                @click="pickedHour = activeHour.hour + 1"
              >
                <ChevronRight :size="16" aria-hidden="true" />
              </button>
            </span>
            <span class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span><strong class="font-mono">{{ fmt(activeHour.calls) }}</strong> ครั้ง</span>
              <span><strong class="font-mono">{{ fmt(activeHour.tokens) }}</strong> token</span>
            </span>
          </div>
          <p class="text-[11.5px] text-gray">แตะหรือใช้ลูกศรซ้าย/ขวาบนกราฟเพื่อดูรายละเอียดแต่ละชั่วโมง</p>
        </section>

        <!-- แยกตามโมเดล -->
        <section :class="card" class="flex flex-col gap-4">
          <div>
            <h2 class="font-mali font-bold text-[16px] text-dark">แยกตามโมเดล</h2>
            <p class="text-[12.5px] text-gray mt-0.5">
              ถ้ารุ่นสำรองถูกใช้บ่อย แสดงว่ารุ่นหลักมีปัญหาตอบช้าหรือไม่ว่าง
            </p>
          </div>

          <ul class="flex flex-col gap-3.5">
            <li v-for="m in modelRows" :key="m.model">
              <div class="flex items-center justify-between gap-3">
                <span class="font-code text-[13px] font-bold text-dark truncate">{{ m.model }}</span>
                <span class="font-mono text-[12.5px] font-bold text-dark shrink-0 tabular-nums">{{ pctLabel(m.pct) }}</span>
              </div>
              <div
                role="progressbar"
                :aria-valuenow="Math.round(m.pct)"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="`โมเดล ${m.model} คิดเป็น ${pctLabel(m.pct)}`"
                class="h-2.5 border-2 border-dark rounded-full bg-white overflow-hidden mt-1.5"
              >
                <div class="h-full bg-orange" :style="{ width: Math.max(2, m.pct) + '%' }"></div>
              </div>
              <p class="text-[12px] text-gray mt-1 tabular-nums">
                {{ fmt(m.calls) }} ครั้ง · {{ fmt(m.total_tokens) }} token
              </p>
            </li>
          </ul>
        </section>
      </div>

      <!-- ผู้ใช้ที่ใช้มากสุด -->
      <section :class="card" class="flex flex-col gap-3">
        <h2 class="font-mali font-bold text-[16px] text-dark">ผู้ใช้ที่ใช้ AI มากที่สุด</h2>
        <p v-if="(breakdown.by_user ?? []).length > 0" class="sm:hidden text-[11.5px] text-gray">
          เลื่อนซ้าย-ขวาเพื่อดูคอลัมน์ทั้งหมด
        </p>
        <div class="overflow-x-auto -mx-1 px-1">
          <table class="w-full min-w-[520px] text-[13px] [overflow-wrap:anywhere]">
            <thead>
              <tr>
                <th scope="col" :class="th">ผู้ใช้</th>
                <th scope="col" :class="th">บทบาท</th>
                <th scope="col" :class="thRight">ครั้ง</th>
                <th scope="col" :class="thRight">token</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="u in breakdown.by_user"
                :key="u.user_id ?? 'none'"
                class="border-t-2 border-dark/10 hover:bg-gray-light/60 transition-colors"
              >
                <td class="py-2.5 pr-3 font-semibold text-dark">{{ u.user_name ?? 'ผู้ใช้ที่ถูกลบ' }}</td>
                <td class="py-2.5 pr-3">
                  <span
                    v-if="u.role"
                    class="inline-block border-2 border-dark rounded-lg px-2 py-0.5 text-[11.5px] font-bold whitespace-nowrap"
                    :class="roleBadge(u.role)"
                  >
                    {{ roleLabel(u.role) }}
                  </span>
                  <span v-else class="text-gray">-</span>
                </td>
                <td class="py-2.5 pr-3 text-right font-mono tabular-nums">{{ fmt(u.calls) }}</td>
                <td class="py-2.5 text-right font-mono tabular-nums">{{ fmt(u.total_tokens) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <!-- ตารางรายห้อง -->
    <section :class="card" class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="font-mali font-bold text-[16px] text-dark">แยกตามห้องเรียน</h2>

        <div v-if="topUsage.length > 0" class="relative w-full sm:w-[250px]">
          <Search
            :size="15"
            :stroke-width="2.5"
            class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none"
            aria-hidden="true"
          />
          <input
            v-model="roomSearch"
            type="text"
            placeholder="ค้นหาห้องเรียน / ครู..."
            aria-label="ค้นหาการใช้ AI ตามห้องเรียน"
            class="w-full min-h-[44px] pl-9 pr-11 py-2 rounded-lg border-2 border-dark bg-white text-[13.5px] text-dark placeholder:text-gray focus:bg-gray-light transition"
          />
          <button
            v-if="roomSearch"
            type="button"
            @click="roomSearch = ''"
            aria-label="ล้างคำค้นหา"
            class="absolute right-0 top-0 w-11 h-full rounded-lg flex items-center justify-center text-dark hover:bg-orange transition"
          >
            <X :size="14" :stroke-width="3" aria-hidden="true" />
          </button>
        </div>
      </div>

      <!-- Skeleton table rows -->
      <div v-if="loading && usage.length === 0" class="flex flex-col gap-3 animate-pulse">
        <div v-for="n in 4" :key="n" class="h-10 w-full bg-dark/10 rounded-lg"></div>
      </div>

      <p
        v-else-if="topUsage.length === 0"
        class="border-2 border-dashed border-dark/30 rounded-xl p-6 text-center text-gray text-[13.5px]"
      >
        เดือนนี้ยังไม่มีการเรียกใช้ AI
      </p>

      <p
        v-else-if="filteredRooms.length === 0"
        class="border-2 border-dashed border-dark/30 rounded-xl p-6 text-center text-gray text-[13.5px]"
      >
        ไม่พบห้องเรียนที่ตรงกับคำค้นหา
      </p>

      <template v-else>
        <p class="md:hidden text-[11.5px] text-gray">
          เลื่อนซ้าย-ขวาเพื่อดูคอลัมน์ทั้งหมด
        </p>

        <div class="overflow-x-auto -mx-1 px-1">
          <table class="w-full min-w-[640px] text-[13px] [overflow-wrap:anywhere]">
            <thead>
              <tr>
                <th scope="col" :class="th">ห้องเรียน</th>
                <th scope="col" :class="th">ครู</th>
                <th scope="col" :class="thRight">ครั้ง</th>
                <th scope="col" :class="thRight">token</th>
                <th scope="col" :class="[th, 'w-[200px]']">% ของงบ</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="r in pagedRooms"
                :key="r.classroom_id ?? 'deleted'"
                class="border-t-2 border-dark/10 hover:bg-gray-light/60 transition-colors"
              >
                <td class="py-2.5 pr-3 font-semibold text-dark">{{ r.classroom_name ?? 'ห้องที่ถูกลบ' }}</td>
                <td class="py-2.5 pr-3 text-gray">{{ r.teacher_name ?? '-' }}</td>
                <td class="py-2.5 pr-3 text-right font-mono tabular-nums">{{ fmt(r.calls) }}</td>
                <td class="py-2.5 pr-3 text-right font-mono tabular-nums">{{ fmt(r.total_tokens) }}</td>
                <td class="py-2.5">
                  <div class="flex items-center gap-2">
                    <div
                      role="progressbar"
                      :aria-valuenow="Math.min(100, Math.round(rawPct(r.total_tokens)))"
                      aria-valuemin="0"
                      aria-valuemax="100"
                      :aria-label="`${r.classroom_name ?? 'ห้องที่ถูกลบ'} ใช้งบไปแล้ว ${pctText(r.total_tokens)} เปอร์เซ็นต์`"
                      class="flex-1 h-2.5 border-2 border-dark rounded-full bg-white overflow-hidden"
                    >
                      <div
                        class="h-full"
                        :class="barColor(r.total_tokens)"
                        :style="{ width: barWidth(r.total_tokens) }"
                      ></div>
                    </div>
                    <span class="font-mono text-[11.5px] w-[54px] text-right tabular-nums">
                      {{ pctText(r.total_tokens) }}%
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div
          v-if="filteredRooms.length > 0"
          class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t-2 border-dark/10"
        >
          <p class="text-[12.5px] text-gray tabular-nums">
            แสดง {{ fmt((roomPage - 1) * ROOM_PAGE_SIZE + 1) }}–{{ fmt(Math.min(roomPage * ROOM_PAGE_SIZE, filteredRooms.length)) }}
            จาก {{ fmt(filteredRooms.length) }} ห้องเรียน
          </p>

          <div v-if="roomTotalPages > 1" class="flex items-center gap-2">
            <button
              type="button"
              :disabled="roomPage <= 1"
              @click="roomPage--"
              aria-label="หน้าก่อนหน้า"
              class="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 px-3 rounded-xl border-2 border-dark bg-white text-dark text-[12.5px] font-bold shadow-offset-xs hover:bg-gray-light disabled:opacity-40 disabled:pointer-events-none transition"
            >
              <ChevronLeft :size="16" :stroke-width="2.5" aria-hidden="true" />
              <span class="hidden sm:inline">ก่อนหน้า</span>
            </button>
            <span class="px-2 text-[12.5px] font-mono font-bold text-dark tabular-nums">
              หน้า {{ fmt(roomPage) }} / {{ fmt(roomTotalPages) }}
            </span>
            <button
              type="button"
              :disabled="roomPage >= roomTotalPages"
              @click="roomPage++"
              aria-label="หน้าถัดไป"
              class="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 px-3 rounded-xl border-2 border-dark bg-white text-dark text-[12.5px] font-bold shadow-offset-xs hover:bg-gray-light disabled:opacity-40 disabled:pointer-events-none transition"
            >
              <span class="hidden sm:inline">ถัดไป</span>
              <ChevronRight :size="16" :stroke-width="2.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>
