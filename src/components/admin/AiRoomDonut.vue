<script setup>
// โดนัท: สัดส่วน token แยกตามห้อง (ซิงค์ hover/focus/click ระหว่างกราฟกับรายการ)
import { ref, computed } from 'vue'
import { fmt, pctLabel, card } from '../../lib/adminFormat.js'

const props = defineProps({
  usage: { type: Array, default: () => [] },
})

const emit = defineEmits(['see-all'])

const topUsage = computed(() =>
  [...props.usage].sort((a, b) => Number(b.total_tokens) - Number(a.total_tokens))
)

// สีแต่ละส่วนต่างจากเส้นคั่นสีเข้ม (#1a1a1a) ชัดเจนทุกชิ้น
const DONUT_COLORS = [
  { stroke: 'stroke-purple', bg: 'bg-purple' },
  { stroke: 'stroke-orange', bg: 'bg-orange' },
  { stroke: 'stroke-sky-600', bg: 'bg-sky-600' },
  { stroke: 'stroke-purple-light', bg: 'bg-purple-light' },
  { stroke: 'stroke-emerald-700', bg: 'bg-emerald-700' },
]

const donut = computed(() => {
  const rows = topUsage.value.filter((r) => Number(r.total_tokens) > 0)
  const total = rows.reduce((s, r) => s + Number(r.total_tokens), 0)
  if (!total) return { total: 0, segs: [] }

  const items = rows.slice(0, 4).map((r) => ({
    key: r.classroom_id ?? 'deleted',
    label: r.classroom_name ?? 'ห้องที่ถูกลบ',
    tokens: Number(r.total_tokens),
  }))
  const rest = rows.slice(4).reduce((s, r) => s + Number(r.total_tokens), 0)
  if (rest > 0) items.push({ key: 'others', label: `อื่นๆ (${rows.length - 4} ห้อง)`, tokens: rest })

  let acc = 0
  const segs = items.map((s, i) => {
    const pct = (s.tokens / total) * 100
    const seg = {
      ...s,
      pct,
      // เว้นช่องว่างเล็กๆ ระหว่างส่วน (ช่องว่างเป็นสีเข้มจากวงแหวนด้านล่าง)
      len: items.length > 1 ? Math.max(pct - 1, 0.4) : pct,
      offset: 25 - acc, // เริ่มที่ 12 นาฬิกา
      ...DONUT_COLORS[i % DONUT_COLORS.length],
    }
    acc += pct
    return seg
  })
  return { total, segs }
})

const activeKey = ref(null)

const activeSeg = computed(() =>
  activeKey.value ? donut.value.segs.find((s) => s.key === activeKey.value) ?? null : null
)

const centerValueText = computed(() => fmt(activeSeg.value ? activeSeg.value.tokens : donut.value.total))

// ปรับขนาดตัวเลขตรงกลางอัตโนมัติ ไม่ให้เลข 6–8 หลักชนวงแหวนด้านใน
const centerFontClass = computed(() => {
  const len = centerValueText.value.length
  if (len >= 10) return 'text-[14px]'
  if (len >= 7) return 'text-[17px]'
  return 'text-[21px]'
})

function toggleSlice(key) {
  activeKey.value = activeKey.value === key ? null : key
}
</script>

<template>
  <section :class="card" class="flex flex-col">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="font-mali font-bold text-[16px] text-dark">สัดส่วนการใช้ AI รายห้อง</h2>
        <p class="text-[12.5px] text-gray mt-0.5">เทียบ token ทั้งเดือน</p>
      </div>
      <button
        type="button"
        @click="emit('see-all')"
        class="shrink-0 min-h-[44px] px-2.5 -mr-2.5 rounded-lg text-[12.5px] font-semibold text-purple-dark underline underline-offset-2 hover:bg-purple-light/40 transition"
      >
        ดูทั้งหมด
      </button>
    </div>

    <p
      v-if="donut.segs.length === 0"
      class="border-2 border-dashed border-dark/30 rounded-xl p-10 mt-4 text-center text-gray text-[13px]"
    >
      เดือนนี้ยังไม่มีการใช้ AI
    </p>

    <template v-else>
      <div class="relative w-full max-w-[216px] aspect-square mx-auto mt-5" @mouseleave="activeKey = null">
        <svg
          viewBox="0 0 42 42"
          class="w-full h-full"
          role="img"
          :aria-label="`สัดส่วน token รายห้อง: ${donut.segs.map((s) => `${s.label} ${pctLabel(s.pct)}`).join(', ')}`"
        >
          <!-- วงแหวนพื้น (สีเข้ม) ทำให้เกิดช่องว่างคั่นระหว่างส่วน -->
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke-width="7" class="stroke-dark" />
          <circle
            v-for="s in donut.segs"
            :key="s.key"
            cx="21"
            cy="21"
            r="15.9155"
            fill="none"
            :stroke-width="activeKey === s.key ? 8.2 : 7"
            :class="[
              s.stroke,
              'cursor-pointer transition-all duration-200',
              activeKey && activeKey !== s.key ? 'opacity-35' : 'opacity-100',
            ]"
            :stroke-dasharray="`${s.len} ${100 - s.len}`"
            :stroke-dashoffset="s.offset"
            @mouseenter="activeKey = s.key"
            @click="toggleSlice(s.key)"
          />
          <!-- เส้นขอบนอก/ใน -->
          <circle cx="21" cy="21" r="19.4155" fill="none" stroke-width="0.7" class="stroke-dark pointer-events-none" />
          <circle cx="21" cy="21" r="12.4155" fill="none" stroke-width="0.7" class="stroke-dark pointer-events-none" />
        </svg>

        <div
          class="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-9 text-center"
          aria-live="polite"
        >
          <span
            class="font-mali font-bold leading-none text-dark tabular-nums max-w-full truncate"
            :class="centerFontClass"
          >
            {{ centerValueText }}
          </span>
          <span class="text-[11.5px] text-gray mt-1 max-w-full truncate">
            {{ activeSeg ? `${activeSeg.label} (${pctLabel(activeSeg.pct)})` : 'token รวม' }}
          </span>
        </div>
      </div>

      <ul class="mt-5 flex flex-col gap-1.5" @mouseleave="activeKey = null">
        <li v-for="s in donut.segs" :key="s.key">
          <button
            type="button"
            @mouseenter="activeKey = s.key"
            @focus="activeKey = s.key"
            @blur="activeKey = activeKey === s.key ? null : activeKey"
            @click="toggleSlice(s.key)"
            :aria-pressed="activeKey === s.key"
            :aria-label="`${s.label}: ${fmt(s.tokens)} token (${pctLabel(s.pct)})`"
            class="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl border-2 grid grid-cols-[auto_minmax(0,1fr)_auto] min-[480px]:flex items-center gap-x-2.5 text-left transition"
            :class="
              activeKey === s.key
                ? 'border-dark bg-gray-light'
                : 'border-transparent hover:bg-gray-light/70'
            "
          >
            <span class="w-3.5 h-3.5 shrink-0 rounded-md border-2 border-dark" :class="s.bg" aria-hidden="true"></span>
            <span class="flex-1 min-w-0 text-[13.5px] font-semibold text-dark col-span-2 truncate">{{ s.label }}</span>
            <span class="col-start-2 font-mono text-[12.5px] text-gray shrink-0 tabular-nums">{{ fmt(s.tokens) }}</span>
            <span class="font-mono text-[12.5px] font-bold text-dark w-[44px] text-right shrink-0 tabular-nums">
              {{ pctLabel(s.pct) }}
            </span>
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>
