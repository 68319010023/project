<script setup>
import { BookOpen, GraduationCap, Sparkles, Star, Check, Pencil } from 'lucide-vue-next'
</script>

<template>
  <!-- ของตกแต่งพื้นหลังสมุดกราฟ (aria-hidden + ไม่รับคลิก + ไม่ทับการ์ดทุกขนาดจอ) -->
  <div aria-hidden="true" class="pointer-events-none select-none absolute inset-0 overflow-hidden z-0">

    <!-- เส้นกั้นขอบหน้าสมุดฝั่งซ้าย (เฉพาะจอใหญ่) -->
    <div class="hidden lg:block absolute inset-y-0 left-12 xl:left-16 w-[2px] bg-red-400/25" />

    <!-- รูเจาะสันห่วงสมุดด้านซ้าย (เฉพาะจอใหญ่) -->
    <div class="hidden xl:flex flex-col justify-evenly items-center absolute inset-y-12 left-4 w-5">
      <span v-for="n in 6" :key="n"
        class="w-4 h-4 rounded-full bg-white border-2 border-dark/25 shadow-[inset_1px_1px_0_rgba(26,26,26,0.12)]" />
    </div>

    <!-- มุมซ้ายบน: กระดาษโน้ตแปะเทป -->
    <div class="hidden lg:block absolute top-12 left-[6%] xl:left-[9%] -rotate-6 auth-sticker-slow">
      <div class="relative w-[164px] bg-[#fff0d6] border-3 border-dark rounded-2xl shadow-[5px_5px_0_#1a1a1a] p-3.5">
        <span class="absolute -top-2.5 left-1/2 -translate-x-1/2 w-12 h-4 bg-purple-light border-2 border-dark rounded-sm rotate-2" />
        <div class="flex items-center gap-2 mb-1.5">
          <span class="w-7 h-7 rounded-lg border-2 border-dark bg-orange flex items-center justify-center shrink-0">
            <BookOpen :size="14" :stroke-width="2.5" class="text-dark" />
          </span>
          <span class="font-mali font-bold text-[12.5px] text-dark leading-tight">ห้องเรียนพร้อม!</span>
        </div>
        <div class="flex flex-col gap-1.5 mt-2">
          <span class="block h-1.5 w-4/5 rounded-full bg-dark/15" />
          <span class="block h-1.5 w-3/5 rounded-full bg-dark/15" />
        </div>
      </div>
    </div>

    <!-- มุมขวาบน: การ์ดติ๊กถูก + ป้ายการศึกษา -->
    <div class="hidden lg:block absolute top-14 right-[5%] xl:right-[9%] rotate-6 auth-sticker-alt">
      <div class="w-[158px] bg-purple-light border-3 border-dark rounded-2xl shadow-[5px_5px_0_#1a1a1a] p-3.5">
        <div class="flex items-center gap-2 mb-2">
          <span class="w-7 h-7 rounded-lg border-2 border-dark bg-white flex items-center justify-center shrink-0">
            <GraduationCap :size="15" :stroke-width="2.5" class="text-dark" />
          </span>
          <span class="font-mali font-bold text-[12.5px] text-dark">เรียนรู้ไปด้วยกัน</span>
        </div>
        <div class="flex items-center gap-1.5 text-[11px] font-bold text-dark">
          <span class="w-4 h-4 rounded-full border-2 border-dark bg-[#c8e6c9] flex items-center justify-center shrink-0">
            <Check :size="9" :stroke-width="3.5" />
          </span>
          <span>การบ้าน · Quiz · AI</span>
        </div>
      </div>
    </div>

    <!-- มุมซ้ายล่าง: ตราเขียวมิ้นต์ + ดินสอ -->
    <div class="hidden md:flex items-end gap-3 absolute bottom-10 left-[4%] lg:left-[8%] xl:left-[11%] -rotate-6">
      <div class="w-16 h-16 lg:w-[72px] lg:h-[72px] rounded-full bg-[#c8e6c9] border-3 border-dark shadow-[4px_4px_0_#1a1a1a] flex items-center justify-center">
        <Pencil :size="24" :stroke-width="2.5" class="text-dark -rotate-12" />
      </div>
      <span class="w-7 h-7 rounded-lg bg-orange border-2 border-dark shadow-[3px_3px_0_#1a1a1a] rotate-12 mb-1" />
    </div>

    <!-- มุมขวาล่าง: สติกเกอร์ดาวส้ม + ประกาย -->
    <div class="hidden md:flex items-start gap-2.5 absolute bottom-10 right-[4%] lg:right-[8%] xl:right-[11%] rotate-6">
      <span class="w-9 h-9 rounded-full bg-purple-light border-2 border-dark shadow-[3px_3px_0_#1a1a1a] flex items-center justify-center -rotate-12 mt-2">
        <Sparkles :size="15" :stroke-width="2.5" class="text-dark" />
      </span>
      <div class="w-16 h-16 lg:w-[72px] lg:h-[72px] rounded-2xl bg-orange border-3 border-dark shadow-[5px_5px_0_#1a1a1a] flex items-center justify-center">
        <Star :size="28" :stroke-width="2.5" class="text-dark fill-white" />
      </div>
    </div>

    <!-- จุดประดับเล็กๆ บนมือถือ (ไม่บังการ์ด) -->
    <span class="md:hidden absolute top-4 right-4 w-5 h-5 rounded-md bg-orange border-2 border-dark rotate-12 opacity-80" />
    <span class="md:hidden absolute bottom-5 left-5 w-4 h-4 rounded-full bg-purple border-2 border-dark opacity-80" />
  </div>
</template>
