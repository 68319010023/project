<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { supabase } from '../lib/supabase'
import {
    ArrowUp,
    ChevronDown,
    Bot,
    KeyRound,
    ClipboardList,
    CircleCheck,
    BarChart3,
    TrendingDown,
    Hourglass,
    Menu,
    X,
    Pause,
    Play,
    Sparkles,
} from 'lucide-vue-next'

const mobileMenuOpen = ref(false)
const showScrollTop = ref(false)
const studentCount = ref(null)
const teacherCount = ref(null)
const totalCount = ref(null)
const statsLoaded = ref(false)
const statsError = ref(false)

const activeRole = ref('teacher')
const marqueePaused = ref(false)
const marqueeHovered = ref(false)
const isMarqueePaused = computed(() => marqueePaused.value || marqueeHovered.value)

const featureCards = [
    {
        icon: Bot,
        band: 'bg-orange',
        who: 'ครู · นักเรียน',
        title: 'AI ติวเตอร์ประจำห้อง',
        desc: 'นักเรียนถามได้ทุกเวลา ส่วนครูได้รายงานจุดอ่อนรายคนที่ AI วิเคราะห์ให้',
        ai: true,
    },
    {
        icon: KeyRound,
        band: 'bg-purple-light',
        who: 'นักเรียน',
        title: 'เข้าห้องด้วย Class Code',
        desc: 'กรอกรหัสห้องเรียน 6 หลักที่ครูแจกให้ ก็เข้าห้องได้ทันที',
    },
    {
        icon: ClipboardList,
        band: 'bg-orange',
        who: 'ครู · นักเรียน',
        title: 'การบ้านและคะแนน',
        desc: 'โพสต์งาน กำหนดส่ง ตรวจ และส่งคำแนะนำกลับในที่เดียว',
    },
    {
        icon: CircleCheck,
        band: 'bg-purple-light',
        who: 'ครู · นักเรียน',
        title: 'ควิซออนไลน์',
        desc: 'ตรวจอัตโนมัติ เห็นคะแนนและเฉลยทันทีหลังส่ง',
    },
    {
        icon: BarChart3,
        band: 'bg-orange',
        who: 'ครู',
        title: 'ภาพรวมนักเรียนรายคน',
        desc: 'ติดตามงานค้าง คะแนนเฉลี่ย และสรุปจุดที่ควรช่วยเสริมของแต่ละคน',
    },
]

const faqOpen = ref(0)
const faqs = [
    {
        q: 'นักเรียนเข้าห้องเรียนได้อย่างไร',
        a: 'สมัครสมาชิกในบทบาทนักเรียน แล้วกรอกรหัสห้องเรียน (Class Code) 6 หลักที่ครูผู้สอนแจกให้ เพื่อเข้าร่วมห้องเรียนได้ทันที',
    },
    {
        q: 'ครูสมัครใช้งานแล้วเริ่มสร้างห้องได้เลยไหม',
        a: 'เพื่อความปลอดภัยของระบบ บัญชีครูจะถูกส่งให้ผู้ดูแลระบบตรวจสอบก่อน เมื่อได้รับการอนุมัติแล้วระบบจะพาเข้าสู่หน้าสร้างห้องเรียนโดยอัตโนมัติ',
    },
    {
        q: 'AI ติวเตอร์ทำงานอย่างไร',
        a: 'คำถามถูกส่งผ่านเซิร์ฟเวอร์ของระบบไปยัง Google Gemini โดยกุญแจเชื่อมต่อไม่ถูกเก็บไว้ในฝั่งเบราว์เซอร์ ครูยังเห็นรายงานจุดอ่อนรายคนที่ AI สรุปให้ด้วย',
    },
    {
        q: 'ข้อมูลของฉันปลอดภัยไหม',
        a: 'ทุกตารางเปิดการควบคุมสิทธิ์ระดับแถว (RLS) ผู้ใช้จึงเห็นเฉพาะข้อมูลของตนเอง และระบบตรวจบทบาททุกครั้งก่อนเข้าหน้าจอทำงาน',
    },
    {
        q: 'ใช้บนมือถือได้ไหม',
        a: 'ได้ เว็บออกแบบให้แสดงผลได้ทั้งคอมพิวเตอร์ แท็บเล็ต และสมาร์ตโฟน',
    },
]

const showStatsSection = computed(
    () => statsLoaded.value && !statsError.value && (totalCount.value ?? 0) > 0
)

const stats = computed(() => [
    { value: studentCount.value ?? 0, label: 'นักเรียน' },
    { value: teacherCount.value ?? 0, label: 'ครู' },
    { value: totalCount.value ?? 0, label: 'ผู้ใช้ทั้งหมด' },
])

const timeline = [
    { date: 'ส.ค. 2568', title: 'เริ่มต้นโครงงาน', desc: 'วิเคราะห์ปัญหาการเรียนออนไลน์และตั้งโจทย์วิจัย' },
    { date: 'ก.ย. 2568', title: 'ออกแบบระบบ', desc: 'ออกแบบฐานข้อมูลและ UI/UX ของระบบ' },
    { date: 'ต.ค. 2568', title: 'พัฒนาระบบ', desc: 'พัฒนา Frontend และ Backend เชื่อมต่อ Supabase' },
    { date: 'พ.ย. 2568', title: 'ทดสอบและส่งมอบ', desc: 'ทดสอบระบบกับผู้ใช้จริงและนำเสนอโครงงาน' },
]

const roleSteps = {
    teacher: [
        'สมัครบัญชีครูและรอผู้ดูแลระบบอนุมัติ จากนั้นสร้างห้องเรียนและแชร์ Class Code 6 หลักให้นักเรียน',
        'โพสต์การบ้านพร้อมวันกำหนดส่ง และสร้างควิซออนไลน์',
        'ตรวจงาน ให้คะแนน และส่งคำแนะนำกลับรายบุคคล',
        'เปิดรายงาน AI ดูว่าใครอ่อนเรื่องไหนเพื่อช่วยเสริมได้ตรงจุด',
    ],
    student: [
        'สมัครสมาชิก แล้วกรอก Class Code 6 หลักเข้าห้องเรียน',
        'ดูการบ้านและวันกำหนดส่งทั้งหมดในหน้าเดียว',
        'ทำควิซออนไลน์และเห็นคะแนนทันทีหลังส่ง',
        'ถาม AI ติวเตอร์ได้ทุกเวลาที่ไม่เข้าใจบทเรียน',
    ],
}

function onRoleTabKeydown(e) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        activeRole.value = activeRole.value === 'teacher' ? 'student' : 'teacher'
    }
}

// ---- แอนิเมชันรายงาน AI ในการ์ด Hero ----
const reportBars = [
    { label: 'สมการเชิงเส้น', target: 85, bar: 'bg-purple', text: 'text-dark' },
    { label: 'เศษส่วน', target: 62, bar: 'bg-orange', text: 'text-dark' },
    { label: 'โจทย์ปัญหา', target: 38, bar: 'bg-danger', text: 'text-danger-text' },
]
const shown = ref(reportBars.map(() => 0))
const showTip = ref(false)
let raf = 0

function prefersReducedMotion() {
    return (
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
}

function playReport() {
    cancelAnimationFrame(raf)
    if (prefersReducedMotion()) {
        shown.value = reportBars.map((b) => b.target)
        showTip.value = true
        return
    }
    shown.value = reportBars.map(() => 0)
    showTip.value = false
    const dur = 1100
    const stagger = 300
    const total = dur + stagger * (reportBars.length - 1)
    const start = performance.now()
    const tick = (now) => {
        const t = now - start
        shown.value = reportBars.map((b, i) => {
            const p = Math.min(Math.max((t - i * stagger) / dur, 0), 1)
            return Math.round(b.target * (1 - Math.pow(1 - p, 3)))
        })
        if (t < total) raf = requestAnimationFrame(tick)
        else showTip.value = true
    }
    raf = requestAnimationFrame(tick)
}

// ---- ลูกเล่นมาสคอตใต้หัวข้อ FAQ ----
const mascotQuotes = [
    'มีอะไรสงสัยถามได้เลย!',
    'ลองกดคำถามด้านขวาดูสิ',
    'ครูไม่ต้องตรวจเองทุกข้อแล้วนะ',
    'AI ช่วยดูแลทุกคนเลย',
    'ขอบคุณที่แวะมานะ!',
]
const mascotQuote = ref('')
const mascotBounce = ref(false)
const mascotTilt = ref({ x: 0, y: 0 })
let quoteTimer = 0
let quoteIndex = -1

function onMascotMove(e) {
    if (prefersReducedMotion()) return
    const r = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width - 0.5
    const py = (e.clientY - r.top) / r.height - 0.5
    mascotTilt.value = { x: -py * 18, y: px * 18 }
}
function onMascotLeave() {
    mascotTilt.value = { x: 0, y: 0 }
}
function onMascotClick() {
    if (!prefersReducedMotion()) {
        mascotBounce.value = false
        requestAnimationFrame(() => (mascotBounce.value = true))
    }
    let i
    do {
        i = Math.floor(Math.random() * mascotQuotes.length)
    } while (i === quoteIndex)
    quoteIndex = i
    mascotQuote.value = mascotQuotes[i]
    clearTimeout(quoteTimer)
    quoteTimer = setTimeout(() => (mascotQuote.value = ''), 2800)
}

function handleScroll() {
    showScrollTop.value = window.scrollY > 500
}
function handleKeydown(e) {
    if (e.key === 'Escape' && mobileMenuOpen.value) {
        mobileMenuOpen.value = false
    }
}
function scrollToTop() {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

onMounted(async () => {
    window.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('keydown', handleKeydown)
    playReport()

    try {
        const { data, error } = await supabase.rpc('get_user_stats')
        if (error) {
            console.error('get_user_stats error:', error)
            statsError.value = true
            return
        }
        const row = data?.[0]
        studentCount.value = row?.student_count ?? 0
        teacherCount.value = row?.teacher_count ?? 0
        totalCount.value = row?.total_count ?? 0
        statsLoaded.value = true
    } catch (err) {
        console.error('get_user_stats unexpected error:', err)
        statsError.value = true
    }
})

onUnmounted(() => {
    cancelAnimationFrame(raf)
    clearTimeout(quoteTimer)
    window.removeEventListener('scroll', handleScroll)
    window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
    <div id="top" class="bg-white text-dark font-mitr overflow-x-hidden">

        <!-- ========== 1. NAVBAR ========== -->
        <header class="sticky top-0 z-30" style="overflow-anchor: none;">
            <div
                class="bg-dark border-b-4 border-purple h-[var(--navbar-height)] box-border flex items-center gap-2 md:gap-4 px-3 sm:px-4 md:px-6 relative">
                <a href="#top" @click.prevent="scrollToTop"
                    class="flex items-center gap-2 md:gap-2.5 min-w-0 shrink-0 rounded-lg py-1">
                    <img src="/img/logo.png"
                        class="w-9 h-9 md:w-11 md:h-11 hover:scale-105 transition-transform duration-200 object-cover rounded-lg shrink-0"
                        alt="" />
                    <span class="font-mali font-bold text-sm sm:text-base md:text-lg text-white whitespace-nowrap">
                        ห้องเรียนของฉัน
                    </span>
                </a>

                <nav aria-label="เมนูหลัก" class="hidden md:flex gap-1 absolute left-1/2 -translate-x-1/2">
                    <a href="#features"
                        class="nav-link-bounce px-3.5 py-2 rounded-lg text-[15px] text-gray-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap">ฟีเจอร์</a>
                    <a href="#problem"
                        class="nav-link-bounce px-3.5 py-2 rounded-lg text-[15px] text-gray-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap">ปัญหา</a>
                    <a href="#history"
                        class="nav-link-bounce px-3.5 py-2 rounded-lg text-[15px] text-gray-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap">ความเป็นมา</a>
                    <a href="#faq"
                        class="nav-link-bounce px-3.5 py-2 rounded-lg text-[15px] text-gray-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap">คำถามที่พบบ่อย</a>
                </nav>

                <div class="flex-1"></div>

                <div class="hidden md:flex items-center gap-2 shrink-0">
                    <router-link to="/login"
                        class="px-[18px] py-2 rounded-xl border-2 border-gray-400 text-white text-[13.5px] font-semibold whitespace-nowrap hover:border-white hover:bg-white/10 transition">
                        เข้าสู่ระบบ
                    </router-link>
                    <router-link to="/register"
                        class="px-[18px] py-2 rounded-xl border-2 border-dark bg-orange text-dark text-[13.5px] font-bold whitespace-nowrap hover:bg-white transition">
                        สมัครสมาชิก
                    </router-link>
                </div>

                <button type="button" @click="mobileMenuOpen = !mobileMenuOpen"
                    :aria-expanded="mobileMenuOpen"
                    aria-controls="landing-mobile-menu"
                    :aria-label="mobileMenuOpen ? 'ปิดเมนูนำทาง' : 'เปิดเมนูนำทาง'"
                    class="md:hidden ml-1 w-11 h-11 flex items-center justify-center rounded-xl border-2 border-gray-400 text-white hover:bg-white/10 shrink-0 transition">
                    <X v-if="mobileMenuOpen" :size="20" :stroke-width="2.5" aria-hidden="true" />
                    <Menu v-else :size="20" :stroke-width="2.5" aria-hidden="true" />
                </button>
            </div>

            <Transition name="slide-down">
                <nav v-if="mobileMenuOpen" id="landing-mobile-menu" aria-label="เมนูนำทางมือถือ"
                    class="absolute top-[var(--navbar-height)] left-0 right-0 md:hidden bg-dark border-b-4 border-purple px-4 py-3 flex flex-col gap-1 z-40 shadow-navbar">
                    <a href="#features" @click="mobileMenuOpen = false"
                        class="px-3.5 py-2.5 min-h-[44px] flex items-center rounded-lg text-base text-gray-200 hover:bg-white/10 hover:text-white">ฟีเจอร์</a>
                    <a href="#problem" @click="mobileMenuOpen = false"
                        class="px-3.5 py-2.5 min-h-[44px] flex items-center rounded-lg text-base text-gray-200 hover:bg-white/10 hover:text-white">ปัญหา</a>
                    <a href="#history" @click="mobileMenuOpen = false"
                        class="px-3.5 py-2.5 min-h-[44px] flex items-center rounded-lg text-base text-gray-200 hover:bg-white/10 hover:text-white">ความเป็นมา</a>
                    <a href="#faq" @click="mobileMenuOpen = false"
                        class="px-3.5 py-2.5 min-h-[44px] flex items-center rounded-lg text-base text-gray-200 hover:bg-white/10 hover:text-white">คำถามที่พบบ่อย</a>

                    <!-- แสดงตลอดทุกหน้าจอ < md (รวมช่วงแท็บเล็ต 640-767px) -->
                    <div class="flex gap-2 mt-2 pt-3 border-t border-gray-700">
                        <router-link to="/login" @click="mobileMenuOpen = false"
                            class="flex-1 text-center px-3 py-2.5 min-h-[44px] flex items-center justify-center rounded-xl border-2 border-gray-400 text-white text-[13.5px] font-semibold hover:border-white transition">
                            เข้าสู่ระบบ
                        </router-link>
                        <router-link to="/register" @click="mobileMenuOpen = false"
                            class="flex-1 text-center px-3 py-2.5 min-h-[44px] flex items-center justify-center rounded-xl border-2 border-dark bg-orange text-dark text-[13.5px] font-bold hover:bg-white transition">
                            สมัครสมาชิก
                        </router-link>
                    </div>
                </nav>
            </Transition>
        </header>

        <main>
            <!-- ========== 2. HERO: ซ้ายข้อความ / ขวาตัวอย่างรายงาน AI ========== -->
            <section class="relative bg-[url('/img/bg.png')] bg-cover bg-center bg-no-repeat overflow-hidden border-b-3 border-dark">
                <!-- Scrim เพื่อความคมชัดของข้อความบนภาพพื้นหลัง -->
                <div aria-hidden="true"
                    class="absolute inset-0 bg-gradient-to-b from-white/85 via-white/75 to-purple-light/80 pointer-events-none"></div>

                <div
                    class="relative z-10 max-w-[1100px] mx-auto px-4 sm:px-6 py-12 sm:py-20 grid md:grid-cols-[1.1fr_0.9fr] gap-12 md:gap-10 items-center">

                    <div class="text-center md:text-left">
                        <h1 class="font-mali font-bold text-dark text-[clamp(30px,5vw,48px)] leading-tight tracking-[-0.02em]">
                            ห้องเรียนที่ไม่ทิ้งใครไว้ข้างหลัง แม้เรียนออนไลน์
                        </h1>
                        <p class="text-dark/80 text-[14.5px] sm:text-[16px] max-w-[500px] mx-auto md:mx-0 mt-4 leading-loose">
                            ครูจัดห้อง สั่งงาน และสร้างควิซในที่เดียว ส่วน AI คอยบอกว่านักเรียนคนไหนติดตรงไหน
                            ไม่ใช่แค่รับการบ้านแล้วจบ
                        </p>
                        <div class="flex flex-col sm:flex-row gap-3 mt-7 justify-center md:justify-start">
                            <router-link to="/register"
                                class="text-center px-[26px] py-3 min-h-[48px] inline-flex items-center justify-center rounded-xl border-2 border-dark bg-orange text-dark text-[15px] font-bold shadow-offset-sm hover:-translate-y-0.5 hover:shadow-offset transition">
                                เริ่มใช้งานฟรี
                            </router-link>
                            <a href="#features"
                                class="text-center px-[26px] py-3 min-h-[48px] inline-flex items-center justify-center rounded-xl border-2 border-dark bg-white text-dark text-[15px] font-bold shadow-offset-sm hover:-translate-y-0.5 hover:shadow-offset transition">
                                ดูว่าทำอะไรได้บ้าง
                            </a>
                        </div>
                    </div>

                    <!-- การ์ดตัวอย่างรายงานจุดอ่อน (ปุ่มที่เข้าถึงได้ด้วยคีย์บอร์ด) -->
                    <div class="relative max-w-[400px] w-full mx-auto md:mx-0 md:ml-auto">
                        <button type="button" @click="playReport"
                            aria-label="เล่นตัวอย่างกราฟรายงาน AI รายบุคคลอีกครั้ง"
                            class="w-full bg-white border-3 border-dark rounded-2xl shadow-offset p-5 text-left cursor-pointer select-none hover:-translate-y-0.5 transition">
                            <div class="flex items-center justify-between gap-2">
                                <span class="font-mali font-bold text-[15px] text-dark">รายงาน AI รายบุคคล</span>
                                <span
                                    class="text-[11px] font-bold bg-purple-light border-2 border-dark rounded-full px-2.5 py-0.5 text-dark">
                                    ตัวอย่าง
                                </span>
                            </div>
                            <div class="text-[12.5px] text-gray mt-0.5">นักเรียน: สมชาย · ควิซบทที่ 3</div>

                            <div class="mt-4 space-y-3">
                                <div v-for="(b, i) in reportBars" :key="b.label">
                                    <div class="flex justify-between text-[12.5px]">
                                        <span class="text-dark">{{ b.label }}</span>
                                        <span class="font-semibold tabular-nums" :class="b.text">{{ shown[i] }}%</span>
                                    </div>
                                    <div class="h-3 mt-1 rounded-full border-2 border-dark bg-white overflow-hidden">
                                        <div class="h-full" :class="b.bar" :style="{ width: shown[i] + '%' }"></div>
                                    </div>
                                </div>
                            </div>

                            <div class="mt-4 bg-purple-light border-2 border-dark rounded-xl p-3 text-[12.5px] text-dark leading-relaxed transition-all duration-500"
                                :class="showTip ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'">
                                <span class="font-semibold">AI แนะนำ:</span>
                                ควรทบทวนโจทย์ปัญหา ลองเริ่มจากการแปลงโจทย์เป็นสมการทีละขั้น
                            </div>

                            <div class="mt-3 text-center text-[11.5px] text-gray">แตะการ์ดเพื่อเล่นตัวอย่างอีกครั้ง</div>
                        </button>

                        <!-- การ์ดเล็กใต้การ์ดหลัก -->
                        <div class="hidden md:flex flex-wrap justify-center gap-4 mt-7" aria-hidden="true">
                            <div
                                class="flex items-center gap-2.5 -rotate-3 bg-white border-3 border-dark rounded-xl shadow-offset-sm px-3 py-2.5">
                                <span
                                    class="w-9 h-9 rounded-lg bg-purple-light border-2 border-dark flex items-center justify-center">
                                    <KeyRound :size="18" :stroke-width="2.25" />
                                </span>
                                <div class="text-left leading-tight">
                                    <div class="text-[11px] text-gray">Class Code</div>
                                    <div class="font-code font-bold text-[14px] tracking-wider text-dark">A3F9K2</div>
                                </div>
                            </div>
                            <div
                                class="flex items-center gap-2.5 rotate-3 bg-white border-3 border-dark rounded-xl shadow-offset-sm px-3 py-2.5">
                                <span
                                    class="w-9 h-9 rounded-lg bg-orange border-2 border-dark flex items-center justify-center">
                                    <CircleCheck :size="18" :stroke-width="2.25" />
                                </span>
                                <div class="text-left leading-tight">
                                    <div class="text-[11px] text-gray">ควิซบทที่ 3</div>
                                    <div class="font-mali font-bold text-[14px] text-dark">ส่งแล้ว 28/32 คน</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <!-- ========== สถิติ (หน้าสมุดโน้ต — แสดงเมื่อโหลดสำเร็จและมีข้อมูลจริง) ========== -->
            <section v-if="showStatsSection" v-reveal class="max-w-[1000px] mx-auto px-4 sm:px-6 pt-14 sm:pt-16 pb-4">
                <div class="relative bg-white border-3 border-dark rounded-2xl shadow-offset -rotate-[0.6deg] pt-10 pb-6 overflow-visible"
                    style="background-image: repeating-linear-gradient(transparent 0, transparent 35px, rgba(0,0,0,0.09) 35px, rgba(0,0,0,0.09) 36px);">

                    <!-- ห่วงสมุดสันกระดาษ -->
                    <div class="absolute -top-4 left-0 right-0 flex justify-around px-6 sm:px-10" aria-hidden="true">
                        <span v-for="n in 9" :key="n"
                            class="w-3.5 h-7 rounded-full border-3 border-dark bg-white"
                            :class="n > 5 ? 'hidden sm:block' : ''"></span>
                    </div>

                    <!-- เส้นกั้นขอบสมุด -->
                    <div class="hidden sm:block absolute top-0 bottom-0 left-9 w-[2px] bg-danger/60" aria-hidden="true"></div>

                    <div class="sm:pl-14 px-5 sm:pr-8">
                        <h2 class="font-mali font-bold text-[18px] sm:text-[22px]">
                            <span class="bg-purple-light px-2.5 py-0.5 border-2 border-dark rounded-md">
                                สถิติการใช้งานตอนนี้
                            </span>
                        </h2>

                        <div class="grid grid-cols-3 mt-6">
                            <div v-for="(stat, i) in stats" :key="stat.label"
                                class="py-4 px-1 sm:px-2 text-center border-dark border-dashed border-l-2 first:border-l-0"
                                :class="i % 2 ? 'rotate-1' : '-rotate-1'">
                                <div class="font-mali font-bold text-3xl sm:text-5xl leading-none tabular-nums"
                                    :class="i === 2 ? 'text-orange-dark' : 'text-purple-dark'">
                                    {{ stat.value.toLocaleString('th-TH') }}
                                </div>
                                <div
                                    class="inline-block mt-3 text-[12px] sm:text-[13px] font-semibold text-dark px-2 py-0.5 bg-white border-2 border-dark rounded-md">
                                    {{ stat.label }}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <!-- ========== 3. ปัญหา: ซ้ายเลขใหญ่ / ขวารายการ ========== -->
            <section id="problem" v-reveal
                class="scroll-mt-[calc(var(--navbar-height)+16px)] max-w-[1100px] mx-auto px-4 sm:px-6 py-14 sm:py-20">
                <div class="grid md:grid-cols-[0.9fr_1.1fr] gap-8 md:gap-12 items-start">
                    <div class="bg-dark border-3 border-dark rounded-2xl shadow-offset p-6 sm:p-8 text-white">
                        <div class="font-mali font-bold text-6xl sm:text-7xl text-orange leading-none tabular-nums">72%</div>
                        <p class="mt-3 text-[14px] sm:text-[15px] leading-relaxed text-gray-200">
                            ของนักศึกษาบอกว่าการมีส่วนร่วมในชั้นเรียนที่ต่ำ ทำให้ประสบการณ์เรียนออนไลน์แย่ลง
                        </p>
                    </div>

                    <div class="text-left">
                        <h2 class="text-[clamp(24px,3vw,32px)] leading-snug text-dark">ทำไมถึงต้องมีระบบนี้</h2>
                        <p class="text-gray text-[14px] sm:text-[15px] leading-loose mt-3">
                            แพลตฟอร์มส่วนใหญ่เน้นส่งเนื้อหากับสั่งงาน ผู้เรียนจึงเหงา ไม่มีส่วนร่วม
                            และไม่มีใครช่วยเฉพาะตัว ขณะที่ครูก็มีงานตรวจและงานเอกสารจนดูแลทุกคนไม่ไหว
                        </p>
                        <ul class="mt-5 space-y-3">
                            <li class="flex gap-3 items-start bg-white border-3 border-dark rounded-xl p-4 shadow-offset-sm">
                                <span
                                    class="w-10 h-10 shrink-0 rounded-lg bg-purple-light border-2 border-dark flex items-center justify-center"
                                    aria-hidden="true">
                                    <TrendingDown :size="20" :stroke-width="2.25" />
                                </span>
                                <div>
                                    <div class="font-semibold text-[14.5px] text-dark">ครู 1 คน ดูแลนักเรียนราว 40 คน</div>
                                    <div class="text-[12.5px] text-gray mt-0.5">จึงไม่มีเวลาดูแลเป็นรายบุคคล</div>
                                </div>
                            </li>
                            <li class="flex gap-3 items-start bg-white border-3 border-dark rounded-xl p-4 shadow-offset-sm">
                                <span
                                    class="w-10 h-10 shrink-0 rounded-lg bg-purple-light border-2 border-dark flex items-center justify-center"
                                    aria-hidden="true">
                                    <Hourglass :size="20" :stroke-width="2.25" />
                                </span>
                                <div>
                                    <div class="font-semibold text-[14.5px] text-dark">นักเรียนออนไลน์ 45% ส่งงานช้าหรือไม่ส่ง</div>
                                    <div class="text-[12.5px] text-gray mt-0.5">เพราะไม่มีใครตามต่อเนื่อง</div>
                                </div>
                            </li>
                        </ul>
                        <p class="text-[11.5px] text-gray mt-4">
                            * อ้างอิง Frontiers in Education, "Engagement in Online Learning: Student Attitudes and Behavior During COVID-19" (2022)
                        </p>
                    </div>
                </div>
            </section>

            <!-- ========== 4. ฟีเจอร์: แถบการ์ดเลื่อนพร้อมปุ่มหยุด/เล่น (WCAG 2.2.2) ========== -->
            <div class="bg-purple-light/40 border-y-3 border-dark">
                <section id="features" v-reveal class="scroll-mt-[calc(var(--navbar-height)+16px)] py-14 sm:py-20">
                    <div
                        class="max-w-[1100px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-left">
                        <div>
                            <h2 class="text-[clamp(24px,3vw,32px)] leading-snug text-dark">
                                ทุกอย่างที่ห้องเรียนต้องใช้ อยู่ในที่เดียว
                            </h2>
                            <p class="text-gray text-[14px] sm:text-[15px] mt-2">
                                ครูจัดการห้องได้ครบ ส่วนนักเรียนมี AI คอยช่วยตลอด
                            </p>
                        </div>

                        <button type="button" @click="marqueePaused = !marqueePaused"
                            :aria-pressed="marqueePaused"
                            class="self-start sm:self-auto shrink-0 inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl border-2 border-dark bg-white text-dark text-[13px] font-bold shadow-offset-xs hover:bg-gray-light transition">
                            <Play v-if="marqueePaused" :size="15" :stroke-width="2.5" aria-hidden="true" />
                            <Pause v-else :size="15" :stroke-width="2.5" aria-hidden="true" />
                            <span>{{ marqueePaused ? 'เล่นแถบฟีเจอร์ต่อ' : 'หยุดแถบฟีเจอร์' }}</span>
                        </button>
                    </div>

                    <div class="marquee mt-4 overflow-hidden py-10"
                        aria-label="ฟีเจอร์ของระบบ"
                        @mouseenter="marqueeHovered = true"
                        @mouseleave="marqueeHovered = false"
                        @focusin="marqueeHovered = true"
                        @focusout="marqueeHovered = false">
                        <div class="marquee-track flex w-max"
                            :style="{ animationPlayState: isMarqueePaused ? 'paused' : 'running' }">
                            <div v-for="n in 2" :key="n"
                                class="flex items-center gap-12 sm:gap-16 pr-12 sm:pr-16"
                                :aria-hidden="n === 2 ? 'true' : null">
                                <template v-for="(f, i) in featureCards" :key="n + f.title">
                                    <div class="float-wrap shrink-0"
                                        :style="{
                                            animationDelay: (-i * 1.1) + 's',
                                            animationDuration: (5 + (i % 3)) + 's',
                                            animationPlayState: isMarqueePaused ? 'paused' : 'running',
                                        }">
                                        <div class="flex items-center gap-4">
                                            <span
                                                class="w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-full border-3 border-dark shadow-offset-sm flex items-center justify-center"
                                                :class="f.band" aria-hidden="true">
                                                <component :is="f.icon" :size="26" :stroke-width="2.25" />
                                            </span>
                                            <div class="text-left">
                                                <div class="flex flex-wrap items-center gap-1.5 mb-1.5">
                                                    <span
                                                        class="text-[11px] font-bold px-2 py-0.5 rounded-full border-2 border-dark bg-white text-dark">
                                                        {{ f.who }}
                                                    </span>
                                                    <span v-if="f.ai"
                                                        class="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border-2 border-dark bg-orange text-dark">
                                                        <Sparkles :size="11" :stroke-width="2.5" aria-hidden="true" />
                                                        AI
                                                    </span>
                                                </div>
                                                <div class="font-mali font-bold text-[22px] sm:text-[28px] leading-tight whitespace-nowrap text-dark">
                                                    {{ f.title }}
                                                </div>
                                                <p class="mt-1 text-[12.5px] sm:text-[13.5px] text-gray leading-snug max-w-[260px]">
                                                    {{ f.desc }}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                    <span class="w-3 h-3 rotate-45 bg-purple border-2 border-dark shrink-0" aria-hidden="true"></span>
                                </template>
                            </div>
                        </div>
                    </div>
                </section>
            </div>

            <!-- ========== 5. วิธีใช้ แยกตามบทบาท (WAI-ARIA Tablist) ========== -->
            <section v-reveal class="max-w-[1100px] mx-auto px-4 sm:px-6 py-14 sm:py-20">
                <div class="grid md:grid-cols-[0.8fr_1.2fr] gap-8 md:gap-12 items-start">
                    <div class="text-left">
                        <h2 class="text-[clamp(24px,3vw,32px)] leading-snug text-dark">เริ่มใช้งานตามบทบาทของคุณ</h2>
                        <p class="text-gray text-[14px] sm:text-[15px] leading-loose mt-3">เลือกบทบาทเพื่อดูขั้นตอนการใช้งาน</p>
                        <div role="tablist" aria-label="เลือกบทบาทผู้ใช้" class="flex gap-2.5 mt-4"
                            @keydown="onRoleTabKeydown">
                            <button id="role-tab-teacher" type="button" role="tab"
                                :aria-selected="activeRole === 'teacher'"
                                aria-controls="role-panel"
                                :tabindex="activeRole === 'teacher' ? 0 : -1"
                                @click="activeRole = 'teacher'"
                                :class="activeRole === 'teacher' ? 'bg-orange shadow-offset-sm' : 'bg-white hover:bg-gray-light'"
                                class="px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark text-[14px] font-bold text-dark transition">
                                ครู
                            </button>
                            <button id="role-tab-student" type="button" role="tab"
                                :aria-selected="activeRole === 'student'"
                                aria-controls="role-panel"
                                :tabindex="activeRole === 'student' ? 0 : -1"
                                @click="activeRole = 'student'"
                                :class="activeRole === 'student' ? 'bg-orange shadow-offset-sm' : 'bg-white hover:bg-gray-light'"
                                class="px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark text-[14px] font-bold text-dark transition">
                                นักเรียน
                            </button>
                        </div>
                    </div>

                    <div id="role-panel" role="tabpanel"
                        :aria-labelledby="activeRole === 'teacher' ? 'role-tab-teacher' : 'role-tab-student'">
                        <ol class="space-y-3">
                            <li v-for="(step, i) in roleSteps[activeRole]" :key="activeRole + i"
                                class="flex items-center gap-4 bg-white border-3 border-dark rounded-xl p-4 shadow-offset-sm text-left">
                                <span
                                    class="w-9 h-9 shrink-0 rounded-full bg-purple-light border-2 border-dark flex items-center justify-center font-mali font-bold text-dark">
                                    {{ i + 1 }}
                                </span>
                                <span class="text-[14px] sm:text-[15px] text-dark leading-relaxed">{{ step }}</span>
                            </li>
                        </ol>
                    </div>
                </div>
            </section>

            <!-- ========== 6. ไทม์ไลน์ ========== -->
            <div class="bg-gray-800">
                <section id="history" v-reveal
                    class="scroll-mt-[calc(var(--navbar-height)+16px)] max-w-[1100px] mx-auto px-4 sm:px-6 py-14 sm:py-20">
                    <h2 class="text-[clamp(24px,3vw,32px)] text-white text-left">ประวัติความเป็นมาของโครงงาน</h2>

                    <div class="mt-10 grid grid-cols-1 md:grid-cols-4 gap-6 md:gap-0 relative">
                        <!-- เส้นเชื่อมแนวนอน (Desktop) -->
                        <div class="hidden md:block absolute top-[9px] left-0 right-0 h-[3px] bg-purple-light" aria-hidden="true"></div>
                        <!-- เส้นเชื่อมแนวตั้ง (Mobile) -->
                        <div class="md:hidden absolute left-[8.5px] top-2 bottom-2 w-[3px] bg-purple-light/70" aria-hidden="true"></div>

                        <div v-for="item in timeline" :key="item.title" class="relative md:pr-6 pl-8 md:pl-0 text-left">
                            <div class="absolute left-0 top-1 md:top-0 w-5 h-5 rounded-full bg-purple border-3 border-dark"
                                aria-hidden="true"></div>
                            <div class="md:pt-8 text-[12px] text-purple-light font-semibold">{{ item.date }}</div>
                            <h3 class="text-[16px] text-white mt-1">{{ item.title }}</h3>
                            <p class="text-sm mt-1.5 text-gray-300 leading-relaxed">{{ item.desc }}</p>
                        </div>
                    </div>
                </section>
            </div>

            <!-- ========== 7. คำถามที่พบบ่อย ========== -->
            <section id="faq" v-reveal
                class="scroll-mt-[calc(var(--navbar-height)+16px)] max-w-[1100px] mx-auto px-4 sm:px-6 py-14 sm:py-20">
                <div class="grid md:grid-cols-[0.8fr_1.2fr] gap-8 md:gap-12 items-start">
                    <div class="text-left">
                        <h2 class="text-[clamp(24px,3vw,32px)] leading-snug text-dark">คำถามที่พบบ่อย</h2>
                        <p class="text-gray text-[14px] sm:text-[15px] leading-loose mt-3">
                            เรื่องที่ครูและนักเรียนมักสงสัยก่อนเริ่มใช้งาน
                        </p>

                        <!-- มาสคอต (เข้าถึงได้ด้วยคีย์บอร์ด + ไม่ทับคอลัมน์คำถามช่วง 768–950px) -->
                        <div class="hidden md:flex flex-col items-center relative mt-14 w-full max-w-[230px]">
                            <!-- กรอบคำพูดวางด้านบน ไม่ชนคอลัมน์ขวา -->
                            <div aria-live="polite" class="min-h-[48px] flex items-end justify-center mb-2">
                                <Transition name="fade-scale">
                                    <div v-if="mascotQuote"
                                        class="relative z-10 max-w-[210px] bg-white border-3 border-dark rounded-xl shadow-offset-sm px-3.5 py-2 text-[12.5px] font-medium text-dark text-center leading-snug">
                                        {{ mascotQuote }}
                                        <span aria-hidden="true"
                                            class="absolute left-1/2 -translate-x-1/2 -bottom-[7px] w-3 h-3 rotate-45 bg-white border-r-3 border-b-3 border-dark"></span>
                                    </div>
                                </Transition>
                            </div>

                            <button type="button"
                                aria-label="แตะมาสคอตห้องเรียนของฉันเพื่อดูข้อความแนะนำ"
                                class="mascot-stage !w-[200px] lg:!w-[220px] bg-transparent border-0 p-0 cursor-pointer rounded-2xl"
                                @mousemove="onMascotMove"
                                @mouseleave="onMascotLeave"
                                @click="onMascotClick">
                                <div class="mascot-float">
                                    <img src="/img/logo.png" alt="มาสคอตห้องเรียนของฉัน" draggable="false"
                                        class="mascot-img w-[200px] h-[200px] lg:w-[220px] lg:h-[220px] object-cover select-none"
                                        :class="mascotBounce ? 'mascot-bounce' : ''"
                                        :style="{ transform: `rotateX(${mascotTilt.x}deg) rotateY(${mascotTilt.y}deg)` }"
                                        @animationend="mascotBounce = false" />
                                </div>
                                <div class="mascot-shadow" aria-hidden="true"></div>
                            </button>
                        </div>
                    </div>

                    <div class="space-y-3">
                        <div v-for="(f, i) in faqs" :key="f.q"
                            class="bg-white border-3 border-dark rounded-xl shadow-offset-sm text-left overflow-hidden">
                            <button type="button" @click="faqOpen = faqOpen === i ? -1 : i"
                                class="w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-4 text-left"
                                :aria-expanded="faqOpen === i">
                                <span class="font-semibold text-[14.5px] sm:text-[15.5px] text-dark">{{ f.q }}</span>
                                <span
                                    class="w-8 h-8 shrink-0 rounded-full border-2 border-dark flex items-center justify-center transition-colors"
                                    :class="faqOpen === i ? 'bg-orange' : 'bg-purple-light'" aria-hidden="true">
                                    <ChevronDown :size="18" :stroke-width="2.5" class="transition-transform duration-300"
                                        :class="faqOpen === i ? 'rotate-180' : ''" />
                                </span>
                            </button>
                            <div class="grid transition-all duration-300"
                                :class="faqOpen === i ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'">
                                <div class="overflow-hidden">
                                    <p class="px-4 sm:px-5 pb-4 text-[13.5px] sm:text-[14px] text-gray leading-relaxed">
                                        {{ f.a }}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <!-- ========== 8. CTA ปิดท้าย ========== -->
            <section v-reveal class="max-w-[1100px] mx-auto px-4 sm:px-6 pb-14 sm:pb-20">
                <div
                    class="bg-dark border-3 border-dark rounded-2xl shadow-offset px-6 py-8 sm:px-10 sm:py-10 flex flex-col sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
                    <p class="text-white text-[16px] sm:text-[19px] leading-relaxed max-w-[520px]">
                        ให้ <span class="text-orange font-semibold">"ห้องเรียนของฉัน"</span> ช่วยดูแลนักเรียนทีละคน ไม่ปล่อยให้ใครหลุดจากการเรียนรู้
                    </p>
                    <router-link to="/register"
                        class="shrink-0 px-[26px] py-3 min-h-[48px] inline-flex items-center justify-center rounded-xl border-2 border-dark bg-orange text-dark text-[15px] font-bold hover:bg-white transition">
                        สมัครสมาชิก
                    </router-link>
                </div>
            </section>
        </main>

        <!-- ========== FOOTER ========== -->
        <footer class="bg-dark border-t-4 border-purple text-gray-200 px-4 sm:px-6 pt-10 pb-6">
            <div class="max-w-[1100px] mx-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr] gap-8 text-left">

                <div>
                    <div class="flex items-center gap-3">
                        <img src="/img/logo.png" class="w-11 h-11 object-cover rounded-lg" alt="" />
                        <span class="font-mali font-bold text-lg text-white">ห้องเรียนของฉัน</span>
                    </div>
                    <p class="text-[13px] text-gray-300 leading-relaxed mt-3 max-w-[320px]">
                        ระบบจัดการห้องเรียนที่มี AI ช่วยดูแลนักเรียนเป็นรายคน
                    </p>
                </div>

                <div>
                    <div class="font-mali font-bold text-white text-[15px]">เมนู</div>
                    <ul class="mt-3 space-y-2 text-[13.5px] text-gray-300">
                        <li><a href="#features" class="hover:text-white transition-colors">ฟีเจอร์</a></li>
                        <li><a href="#problem" class="hover:text-white transition-colors">ปัญหา</a></li>
                        <li><a href="#history" class="hover:text-white transition-colors">ความเป็นมา</a></li>
                        <li><a href="#faq" class="hover:text-white transition-colors">คำถามที่พบบ่อย</a></li>
                    </ul>
                </div>

                <div>
                    <div class="font-mali font-bold text-white text-[15px]">เริ่มใช้งาน</div>
                    <ul class="mt-3 space-y-2 text-[13.5px] text-gray-300">
                        <li><router-link to="/login" class="hover:text-white transition-colors">เข้าสู่ระบบ</router-link></li>
                        <li><router-link to="/register" class="hover:text-white transition-colors">สมัครสมาชิก</router-link></li>
                    </ul>
                    <div class="text-[12px] text-gray-300 mt-4 leading-relaxed">
                        สร้างด้วย Vue.js 3, Supabase และ Google Gemini
                    </div>
                </div>
            </div>

            <div class="max-w-[1100px] mx-auto mt-8 pt-5 border-t border-gray-700 text-center text-[12px] sm:text-[12.5px] text-gray-300">
                © 2569 ห้องเรียนของฉัน · โครงงานระดับ ปวส. พัฒนาโดย บารมี ปะวะลัง
            </div>
        </footer>

        <!-- ปุ่มเลื่อนขึ้นบนสุด -->
        <Transition name="fade-scale">
            <button v-if="showScrollTop" @click="scrollToTop" type="button" aria-label="เลื่อนขึ้นบนสุด"
                class="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-40 w-12 h-12 sm:w-14 sm:h-14 rounded-full border-3 border-dark bg-orange text-dark flex items-center justify-center shadow-offset-sm hover:-translate-y-1 hover:shadow-offset transition-all">
                <ArrowUp :size="24" :stroke-width="2.5" class="animate-arrow-float" aria-hidden="true" />
            </button>
        </Transition>

    </div>
</template>
