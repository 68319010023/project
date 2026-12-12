<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import {
    X,
    LogOut,
    School,
    Mail,
    Settings,
    LayoutGrid,
    Layers,
    ChevronRight,
    ChevronLeft,
    Presentation,
    GraduationCap,
    ShieldCheck,
    Search,
    RefreshCw,
    Pencil,
    AlertTriangle,
} from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { formatFullName, stripNamePrefix, getNameInitials } from '../lib/formatName'
import { useAuth } from '../composables/useAuth'
import AppNavbar from '../components/AppNavbar.vue'
import LogoutModal from '../components/LogoutModal.vue'

const { profile } = useAuth()

const isAdmin = computed(() => profile.value?.role === 'admin')
const isTeacher = computed(() => profile.value?.role === 'teacher')
const homePath = computed(() =>
    isAdmin.value ? '/admin' : isTeacher.value ? '/teacher' : '/student'
)
const homeLabel = computed(() => (isAdmin.value ? 'ผู้ดูแลระบบ' : 'หน้ารวมห้องเรียน'))
const roleLabel = computed(() =>
    isAdmin.value ? 'ผู้ดูแลระบบ' : isTeacher.value ? 'ครู' : 'นักเรียน'
)

const avatarInitials = computed(() =>
    getNameInitials(profile.value?.name, profile.value?.lastname)
)

const greeting = computed(() => {
    const hour = new Date().getHours()
    if (hour < 12) return 'สวัสดีตอนเช้า'
    if (hour < 18) return 'สวัสดีตอนบ่าย'
    return 'สวัสดีตอนเย็น'
})

const todayLabel = computed(() =>
    new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })
)

const classroomsTitle = computed(() => (isTeacher.value ? 'ห้องเรียนที่สอนอยู่' : 'ห้องเรียนที่เข้าร่วม'))

// --- ห้องเรียนที่เข้าร่วม/สอนอยู่ (ข้ามสำหรับ Admin) ---
const classrooms = ref([])
const loadingClassrooms = ref(true)
const loadError = ref('')

async function loadClassrooms() {
    if (!profile.value) return
    if (isAdmin.value) {
        classrooms.value = []
        loadError.value = ''
        loadingClassrooms.value = false
        return
    }

    loadingClassrooms.value = true
    loadError.value = ''
    try {
        const rpcName = isTeacher.value ? 'get_teacher_classrooms' : 'get_student_classrooms'
        const { data, error } = await supabase.rpc(rpcName)

        if (error) {
            console.error('loadClassrooms error:', error)
            loadError.value = 'โหลดรายชื่อห้องเรียนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
        } else {
            classrooms.value = data ?? []
        }
    } catch (err) {
        console.error('loadClassrooms unexpected error:', err)
        loadError.value = 'เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง'
    } finally {
        loadingClassrooms.value = false
    }
}

const uniqueGradeLevels = computed(() => {
    const set = new Set(classrooms.value.map((c) => c.grade_level).filter(Boolean))
    return set.size
})

// --- ค้นหาห้องเรียน ---
const searchQuery = ref('')

const filteredClassrooms = computed(() => {
    const q = searchQuery.value.trim().toLowerCase()
    if (!q) return classrooms.value
    return classrooms.value.filter(
        (c) =>
            c.name?.toLowerCase().includes(q) ||
            c.grade_level?.toLowerCase().includes(q)
    )
})

// --- แบ่งหน้า (หน้าละ 3 ห้อง) ---
const pageSize = 3
const currentPage = ref(1)

const totalPages = computed(() =>
    Math.max(1, Math.ceil(filteredClassrooms.value.length / pageSize))
)

const pagedClassrooms = computed(() => {
    const start = (currentPage.value - 1) * pageSize
    return filteredClassrooms.value.slice(start, start + pageSize)
})

watch(searchQuery, () => { currentPage.value = 1 })
watch(totalPages, (n) => { if (currentPage.value > n) currentPage.value = n })

// --- ออกจากระบบ ---
const showLogoutModal = ref(false)

let stopProfileWatch = null

onMounted(() => {
    if (profile.value) {
        loadClassrooms()
    } else {
        stopProfileWatch = watch(profile, (val) => {
            if (val) {
                loadClassrooms()
                stopProfileWatch?.()
                stopProfileWatch = null
            }
        })
    }
})

onBeforeUnmount(() => {
    stopProfileWatch?.()
    stopProfileWatch = null
})
</script>

<template>
    <div class="bg-gray-light min-h-screen supports-[height:100dvh]:min-h-dvh font-mitr">
        <AppNavbar :show-search="false" :breadcrumb="[
            { label: homeLabel, to: homePath },
            { label: 'โปรไฟล์ของฉัน' },
        ]" />

        <div class="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col lg:flex-row gap-5 lg:gap-6 items-start">

            <!-- ============ Sidebar ซ้าย ============ -->
            <aside class="w-full lg:w-[280px] shrink-0 flex flex-col gap-4 lg:gap-5">

                <!-- การ์ดโปรไฟล์ (พื้นเข้ม) -->
                <div
                    class="relative overflow-hidden bg-dark text-white border-3 border-dark rounded-2xl shadow-offset p-5 sm:p-6">
                    <div class="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-white/10 pointer-events-none"
                        aria-hidden="true"></div>

                    <div class="relative flex items-center lg:block gap-4">
                        <div class="w-16 h-16 shrink-0 rounded-full border-3 border-white overflow-hidden bg-purple-light
                                    flex items-center justify-center font-mali font-bold text-lg text-dark">
                            <img v-if="profile?.img" :src="profile.img" class="w-full h-full object-cover"
                                :alt="profile?.name ? `รูปโปรไฟล์ ${profile.name}` : 'รูปโปรไฟล์'" />
                            <span v-else aria-hidden="true">{{ avatarInitials }}</span>
                        </div>

                        <div class="min-w-0 lg:mt-3">
                            <p class="font-mali font-bold text-[17px] [overflow-wrap:anywhere]">
                                {{ formatFullName(profile?.name, profile?.lastname) }}
                            </p>
                            <p class="mt-1.5 lg:mt-2.5 inline-flex items-center gap-1.5 text-[12px] text-gray-300 max-w-full">
                                <Mail :size="12" :stroke-width="2.5" aria-hidden="true" class="shrink-0" />
                                <span class="[overflow-wrap:anywhere]">{{ profile?.email }}</span>
                            </p>
                        </div>
                    </div>

                    <div class="relative mt-4 flex items-center gap-2">
                        <span
                            class="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border-2 border-dark text-[12px] font-bold"
                            :class="isAdmin ? 'bg-purple text-dark' : isTeacher ? 'bg-orange text-dark' : 'bg-purple-light text-dark'">
                            <ShieldCheck v-if="isAdmin" :size="14" :stroke-width="2.5" aria-hidden="true" />
                            <Presentation v-else-if="isTeacher" :size="14" :stroke-width="2.5" aria-hidden="true" />
                            <GraduationCap v-else :size="14" :stroke-width="2.5" aria-hidden="true" />
                            {{ roleLabel }}
                        </span>

                        <router-link :to="{ path: '/settings', query: { from: 'profile' } }"
                            aria-label="แก้ไขโปรไฟล์"
                            title="แก้ไขโปรไฟล์"
                            class="inline-flex items-center justify-center gap-1 px-3 py-1.5 min-h-11 lg:min-h-0 rounded-full border-2 border-white/40 bg-white/10 text-white text-[12px] font-semibold hover:bg-white/20 transition">
                            <Pencil :size="13" :stroke-width="2.5" aria-hidden="true" />
                            <span>แก้ไข</span>
                        </router-link>
                    </div>
                </div>

                <!-- เมนูนำทาง -->
                <nav aria-label="เมนูบัญชี"
                    class="bg-white border-3 border-dark rounded-2xl shadow-offset p-2 flex flex-row lg:flex-col gap-1">

                    <a v-if="!isAdmin" href="#my-classrooms"
                        class="hidden lg:flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-dark text-white font-semibold text-[13.5px] transition">
                        <LayoutGrid :size="16" :stroke-width="2.5" aria-hidden="true" />
                        <span class="flex-1">{{ classroomsTitle }}</span>
                        <span v-if="!loadingClassrooms && classrooms.length"
                            class="min-w-[22px] h-[22px] px-1.5 rounded-full border-2 border-white bg-orange text-dark text-[11px] font-bold tabular-nums flex items-center justify-center">
                            {{ classrooms.length }}
                        </span>
                    </a>
                    <div v-if="!isAdmin" class="hidden lg:block h-0.5 bg-dark/10 my-1 mx-2" aria-hidden="true"></div>
                    <router-link :to="{ path: '/settings', query: { from: 'profile' } }"
                        class="flex-1 lg:flex-none flex items-center justify-center lg:justify-start gap-1.5 sm:gap-2.5 px-2 sm:px-3.5 py-2.5 min-h-[44px] rounded-xl text-dark font-semibold text-[13.5px] hover:bg-dark/15 transition">
                        <Settings :size="16" :stroke-width="2.5" aria-hidden="true" />
                        ตั้งค่า
                    </router-link>
                    <button type="button" @click="showLogoutModal = true"
                        class="flex-1 lg:flex-none flex items-center justify-center lg:justify-start gap-1.5 sm:gap-2.5 px-2 sm:px-3.5 py-2.5 min-h-[44px] rounded-xl text-danger-text font-semibold text-[13.5px] hover:bg-red-100 transition text-left">
                        <LogOut :size="16" :stroke-width="2.5" aria-hidden="true" />
                        ออกจากระบบ
                    </button>
                </nav>
            </aside>

            <!-- ============ เนื้อหาหลักขวา ============ -->
            <main class="flex-1 min-w-0 w-full flex flex-col gap-5">

                <!-- คำทักทาย + ปุ่มหลัก -->
                <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div>
                        <h1 class="font-mali font-bold text-[22px] sm:text-2xl text-dark [overflow-wrap:anywhere]">
                            {{ greeting }}{{ profile?.name ? ` คุณ${stripNamePrefix(profile.name)}` : '' }}
                        </h1>
                        <p class="text-[12.5px] sm:text-[13px] text-gray mt-1">{{ todayLabel }} · นี่คือภาพรวมบัญชีของคุณ</p>
                    </div>
                    <router-link :to="homePath"
                        class="shrink-0 self-start inline-flex items-center px-4 sm:px-5 py-2.5 min-h-[44px] rounded-full border-3 border-dark bg-orange text-dark text-[13px] font-bold shadow-offset-sm hover:-translate-y-0.5 transition">
                        {{ isAdmin ? 'ไปแดชบอร์ดผู้ดูแลระบบ' : 'ไปหน้ารวมห้องเรียน' }}
                    </router-link>
                </div>

                <!-- สำหรับผู้ดูแลระบบ -->
                <section v-if="isAdmin"
                    class="bg-white border-3 border-dark rounded-2xl shadow-offset p-5 sm:p-6 flex flex-col gap-4">
                    <div class="flex items-start gap-3">
                        <div class="w-11 h-11 shrink-0 rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center">
                            <ShieldCheck :size="20" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                        </div>
                        <div>
                            <h2 class="font-mali font-bold text-[16px] text-dark">สิทธิ์ผู้ดูแลระบบ</h2>
                            <p class="text-[13px] text-gray mt-1 leading-relaxed">
                                คุณสามารถตรวจสอบคำขอครู จัดการผู้ใช้ ห้องเรียน และดูสถิติการใช้งาน AI ได้จากแดชบอร์ดผู้ดูแลระบบ
                            </p>
                        </div>
                    </div>
                    <div class="flex flex-wrap gap-3">
                        <router-link to="/admin"
                            class="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark text-[13px] font-bold shadow-offset-sm hover:-translate-y-0.5 transition">
                            เปิดแดชบอร์ดผู้ดูแลระบบ
                        </router-link>
                        <router-link :to="{ path: '/settings', query: { from: 'profile' } }"
                            class="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-white text-dark text-[13px] font-bold hover:bg-gray-light transition">
                            <Settings :size="15" :stroke-width="2.5" aria-hidden="true" />
                            ตั้งค่าบัญชี
                        </router-link>
                    </div>
                </section>

                <!-- สำหรับครูและนักเรียน -->
                <template v-else>
                    <!-- Stat cards -->
                    <div class="grid grid-cols-2 gap-3 sm:gap-4">
                        <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-5 flex flex-col items-start min-[480px]:flex-row min-[480px]:items-center gap-3">
                            <div
                                class="w-11 h-11 shrink-0 rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center">
                                <School :size="20" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                            </div>
                            <div class="min-w-0">
                                <div v-if="loadingClassrooms"
                                    class="h-6 w-12 rounded-md bg-dark/10 animate-pulse" aria-hidden="true"></div>
                                <p v-else class="font-mali font-bold text-[22px] sm:text-2xl text-dark leading-none tabular-nums">
                                    {{ loadError ? '—' : classrooms.length }}
                                </p>
                                <p class="text-[11.5px] sm:text-[12px] text-gray mt-1">
                                    {{ isTeacher ? 'ห้องที่สอน' : 'ห้องที่เข้าร่วม' }}
                                </p>
                            </div>
                        </div>

                        <div class="bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-5 flex flex-col items-start min-[480px]:flex-row min-[480px]:items-center gap-3">
                            <div
                                class="w-11 h-11 shrink-0 rounded-xl border-2 border-dark bg-orange flex items-center justify-center">
                                <Layers :size="20" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                            </div>
                            <div class="min-w-0">
                                <div v-if="loadingClassrooms"
                                    class="h-6 w-12 rounded-md bg-dark/10 animate-pulse" aria-hidden="true"></div>
                                <p v-else class="font-mali font-bold text-[22px] sm:text-2xl text-dark leading-none tabular-nums">
                                    {{ loadError ? '—' : uniqueGradeLevels }}
                                </p>
                                <p class="text-[11.5px] sm:text-[12px] text-gray mt-1">ระดับชั้นที่เกี่ยวข้อง</p>
                            </div>
                        </div>
                    </div>

                    <!-- รายชื่อห้องเรียน (แถวแบบรายการ) -->
                    <section id="my-classrooms"
                        class="bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-6 scroll-mt-[calc(var(--navbar-height)+16px)]">
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                            <h2 class="font-mali font-bold text-[16px] text-dark">
                                {{ classroomsTitle }}
                                <span v-if="!loadingClassrooms && !loadError"
                                    class="text-[12.5px] text-gray font-mitr font-normal tabular-nums">
                                    ({{ searchQuery.trim() ? `${filteredClassrooms.length} จาก ${classrooms.length}` :
                                        classrooms.length }} ห้อง)
                                </span>
                            </h2>

                            <!-- ช่องค้นหา -->
                            <div v-if="!loadingClassrooms && !loadError && classrooms.length > 0"
                                class="relative w-full sm:w-[230px]">
                                <Search :size="15" :stroke-width="2.5" aria-hidden="true"
                                    class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none" />
                                <input v-model="searchQuery" type="search" aria-label="ค้นหาห้องเรียน"
                                    placeholder="ค้นหาห้องเรียน..."
                                    class="w-full min-h-11 pl-9 pr-11 py-2 rounded-lg border-2 border-dark bg-white text-[13px] text-dark
                                           placeholder:text-gray outline-none focus:bg-gray-light transition" />
                                <button v-if="searchQuery" type="button" @click="searchQuery = ''" aria-label="ล้างคำค้นหา"
                                    class="absolute right-0 top-0 w-11 h-full rounded-lg flex items-center justify-center hover:bg-orange transition">
                                    <X :size="14" :stroke-width="3" aria-hidden="true" />
                                </button>
                            </div>
                        </div>

                        <!-- โครงกระดูกตอนโหลด -->
                        <div v-if="loadingClassrooms" class="flex flex-col gap-3" role="status" aria-label="กำลังโหลดรายชื่อห้องเรียน">
                            <div v-for="n in 3" :key="n"
                                class="flex items-center gap-3 px-3.5 py-3 rounded-xl border-2 border-dark/15 animate-pulse">
                                <div class="w-10 h-10 rounded-lg bg-dark/10 shrink-0"></div>
                                <div class="flex-1 space-y-2">
                                    <div class="h-3.5 w-2/5 rounded bg-dark/10"></div>
                                    <div class="h-2.5 w-1/4 rounded bg-dark/10"></div>
                                </div>
                                <div class="h-6 w-14 rounded-lg bg-dark/10"></div>
                            </div>
                        </div>

                        <!-- Error + Retry -->
                        <div v-else-if="loadError" role="alert"
                            class="border-2 border-danger bg-red-50 rounded-xl p-6 text-center flex flex-col items-center gap-3">
                            <AlertTriangle :size="24" :stroke-width="2.5" class="text-danger-text" aria-hidden="true" />
                            <p class="text-[13.5px] font-semibold text-danger-text">{{ loadError }}</p>
                            <button type="button" @click="loadClassrooms"
                                class="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl border-2 border-dark bg-white text-dark text-[13px] font-bold shadow-offset-xs hover:-translate-y-0.5 transition">
                                <RefreshCw :size="14" :stroke-width="2.5" aria-hidden="true" />
                                ลองใหม่
                            </button>
                        </div>

                        <!-- Empty State พร้อม CTA -->
                        <div v-else-if="classrooms.length === 0"
                            class="border-2 border-dashed border-dark/30 rounded-xl p-8 mt-3 text-center flex flex-col items-center gap-3">
                            <div class="w-12 h-12 rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center">
                                <School :size="22" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                            </div>
                            <div>
                                <p class="text-[14px] font-semibold text-dark">
                                    {{ isTeacher ? 'ยังไม่มีห้องเรียนที่คุณสร้าง' : 'ยังไม่ได้เข้าร่วมห้องเรียน' }}
                                </p>
                                <p class="text-[12.5px] text-gray mt-1">
                                    {{ isTeacher ? 'ไปที่หน้ารวมห้องเรียนเพื่อสร้างห้องเรียนแรกของคุณ' : 'ใช้ Class Code จากครูเพื่อเข้าร่วมห้องเรียน' }}
                                </p>
                            </div>
                            <router-link :to="homePath"
                                class="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark text-[13px] font-bold shadow-offset-xs hover:-translate-y-0.5 transition">
                                {{ isTeacher ? 'สร้างห้องเรียน' : 'ไปเข้าร่วมห้องเรียน' }}
                            </router-link>
                        </div>

                        <p v-else-if="filteredClassrooms.length === 0"
                            class="border-2 border-dashed border-dark/30 rounded-xl p-8 mt-3 text-center text-gray text-[13px] [overflow-wrap:anywhere]">
                            ไม่พบห้องเรียนที่ตรงกับ "{{ searchQuery }}"
                        </p>

                        <ul v-else class="flex flex-col gap-3">
                            <li v-for="c in pagedClassrooms" :key="c.id">
                                <router-link :to="{ name: 'classroom-detail', params: { id: c.id } }"
                                    class="group flex items-center gap-3 px-3 py-3 sm:px-3.5 rounded-xl border-2 border-dark
                                           hover:bg-gray-light hover:-translate-y-0.5 transition">
                                    <div
                                        class="w-10 h-10 shrink-0 rounded-lg border-2 border-dark bg-purple-light flex items-center justify-center">
                                        <School :size="16" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                                    </div>
                                    <div class="flex-1 min-w-0 flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3 [overflow-wrap:anywhere]">
                                        <p class="text-[13.5px] font-semibold text-dark sm:truncate">{{ c.name }}</p>
                                        <span v-if="c.grade_level"
                                            class="max-w-full sm:max-w-[45%] shrink-0 border-2 border-dark rounded-lg px-2 py-0.5 bg-white font-mono text-[11px] font-bold text-dark">
                                            {{ c.grade_level }}
                                        </span>
                                    </div>
                                    <ChevronRight :size="16" :stroke-width="2.5" aria-hidden="true"
                                        class="shrink-0 text-gray group-hover:translate-x-0.5 transition-transform" />
                                </router-link>
                            </li>
                        </ul>

                        <div v-if="filteredClassrooms.length > pageSize" class="flex items-center justify-center gap-3 mt-5">
                            <button type="button" @click="currentPage = Math.max(1, currentPage - 1)"
                                :disabled="currentPage === 1" aria-label="หน้าก่อนหน้า"
                                class="w-11 h-11 rounded-xl border-2 border-dark bg-white flex items-center justify-center hover:bg-gray-light disabled:opacity-40 transition">
                                <ChevronLeft :size="18" :stroke-width="2.5" aria-hidden="true" />
                            </button>
                            <span class="text-[12.5px] font-semibold text-dark tabular-nums">
                                หน้า {{ currentPage }}/{{ totalPages }}
                            </span>
                            <button type="button" @click="currentPage = Math.min(totalPages, currentPage + 1)"
                                :disabled="currentPage === totalPages" aria-label="หน้าถัดไป"
                                class="w-11 h-11 rounded-xl border-2 border-dark bg-white flex items-center justify-center hover:bg-gray-light disabled:opacity-40 transition">
                                <ChevronRight :size="18" :stroke-width="2.5" aria-hidden="true" />
                            </button>
                        </div>
                    </section>
                </template>
            </main>
        </div>

        <LogoutModal v-model="showLogoutModal" />
    </div>
</template>
