import { createRouter, createWebHistory } from 'vue-router'
import { watch } from 'vue'
import { useAuth } from '../composables/useAuth'
import { isSafeInternalPath } from '../lib/security'

const APP_BRAND_TITLE = 'ห้องเรียนของฉัน'

function getNavbarOffset() {
    if (typeof window === 'undefined') return 96
    const raw = getComputedStyle(document.documentElement)
        .getPropertyValue('--navbar-height')
        .trim()
    const parsed = parseInt(raw, 10)
    return Number.isFinite(parsed) && parsed > 0 ? parsed + 12 : 96
}

function prefersReducedMotion() {
    return (
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
}

function announceRouteChange(titleText) {
    if (typeof document === 'undefined') return
    let region = document.getElementById('route-announcer')
    if (!region) {
        region = document.createElement('div')
        region.id = 'route-announcer'
        region.setAttribute('role', 'status')
        region.setAttribute('aria-live', 'polite')
        region.setAttribute('aria-atomic', 'true')
        region.className = 'sr-only'
        document.body.appendChild(region)
    }
    region.textContent = ''
    requestAnimationFrame(() => {
        region.textContent = `เปิดหน้า ${titleText}`
    })
}

const router = createRouter({
    history: createWebHistory(),
    scrollBehavior(to, from, savedPosition) {
        if (savedPosition) {
            return savedPosition
        }
        if (to.hash) {
            return {
                el: to.hash,
                top: getNavbarOffset(),
                behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            }
        }
        if (from.matched.length === 0) {
            return { top: 0, behavior: 'auto' }
        }
        return { top: 0, behavior: 'auto' }
    },
    routes: [
        {
            path: '/',
            name: 'landing',
            component: () => import('../views/LandingView.vue'),
        },
        {
            path: '/login',
            name: 'login',
            component: () => import('../views/LoginView.vue'),
            meta: { guestOnly: true, title: 'เข้าสู่ระบบ' },
        },
        {
            path: '/register',
            name: 'register',
            component: () => import('../views/RegisterView.vue'),
            meta: { guestOnly: true, title: 'สมัครสมาชิก' },
        },
        {
            path: '/student',
            name: 'student-home',
            component: () => import('../views/DashboardView.vue'),
            meta: { requiresAuth: true, role: 'student', title: 'หน้ารวมห้องเรียน' },
        },
        {
            path: '/teacher',
            name: 'teacher-home',
            component: () => import('../views/DashboardView.vue'),
            meta: { requiresAuth: true, role: 'teacher', title: 'หน้ารวมห้องเรียน' },
        },
        {
            path: '/classroom/:id',
            name: 'classroom-detail',
            component: () => import('../views/ClassroomDetailView.vue'),
            meta: { requiresAuth: true, roles: ['student', 'teacher'], title: 'รายละเอียดห้องเรียน' },
        },
        {
            path: '/classroom/:id/tutor',
            name: 'student-tutor-chat',
            component: () => import('../views/student/TutorChatView.vue'),
            meta: { requiresAuth: true, role: 'student', title: 'AI ติวเตอร์' },
        },
        {
            path: '/classroom/:id/assignment/:assignmentId',
            name: 'student-assignment-detail',
            component: () => import('../views/student/AssignmentDetailView.vue'),
            meta: { requiresAuth: true, role: 'student', title: 'รายละเอียดการบ้าน' },
        },
        {
            path: '/classroom/:id/assignment/:assignmentId/submissions',
            name: 'teacher-assignment-detail',
            component: () => import('../views/teacher/AssignmentDetailView.vue'),
            meta: { requiresAuth: true, role: 'teacher', title: 'ตรวจงานนักเรียน' },
        },
        {
            path: '/settings',
            name: 'settings',
            component: () => import('../views/SettingsView.vue'),
            meta: { requiresAuth: true, title: 'ตั้งค่า' },
        },
        {
            path: '/profile',
            name: 'profile',
            component: () => import('../views/ProfileView.vue'),
            meta: { requiresAuth: true, title: 'โปรไฟล์' },
        },
        {
            path: '/classroom/:id/quiz/:quizId',
            name: 'student-quiz-detail',
            component: () => import('../views/student/QuizDetailView.vue'),
            meta: { requiresAuth: true, role: 'student', title: 'แบบทดสอบ' },
        },
        {
            path: '/classroom/:id/quiz/:quizId/submissions',
            name: 'teacher-quiz-detail',
            component: () => import('../views/teacher/QuizDetailView.vue'),
            meta: { requiresAuth: true, role: 'teacher', title: 'ผลการทำแบบทดสอบ' },
        },
        {
            path: '/forgot-password',
            name: 'forgot-password',
            component: () => import('../views/ForgotPassword.vue'),
            meta: { title: 'ลืมรหัสผ่าน' },
        },
        {
            path: '/reset-password',
            name: 'reset-password',
            component: () => import('../views/ResetPassword.vue'),
            meta: { title: 'ตั้งรหัสผ่านใหม่' },
        },
        {
            path: '/admin',
            name: 'admin-home',
            component: () => import('../views/admin/AdminDashboardView.vue'),
            meta: { requiresAuth: true, role: 'admin', title: 'ผู้ดูแลระบบ' },
        },
        {
            path: '/teacher/pending',
            name: 'teacher-pending',
            component: () => import('../views/TeacherPendingView.vue'),
            meta: { requiresAuth: true, pendingPage: true, title: 'สถานะคำขอเป็นครู' },
        },
        {
            path: '/classroom/:id/student/:studentId',
            name: 'teacher-student-overview',
            component: () => import('../views/teacher/StudentOverviewView.vue'),
            meta: { requiresAuth: true, role: 'teacher', title: 'ภาพรวมนักเรียน' },
        },
        {
            path: '/:pathMatch(.*)*',
            name: 'not-found',
            component: () => import('../views/NotFoundView.vue'),
            meta: { title: 'ไม่พบหน้านี้' },
        },
    ],
})

// รอให้ initAuth() เช็ค session เสร็จก่อนตัดสินใจ redirect
// ใช้ watch แทนการ poll ด้วย setTimeout: รู้ทันทีที่ loading เปลี่ยนค่า (ไม่ต้องรอรอบถัดไป)
// และมี timeout กันเคสที่ loading ไม่มีวันเป็น false (เช่น initAuth() error แบบเงียบๆ)
// ไม่งั้นผู้ใช้จะติดอยู่หน้าเปล่าตลอดไปโดยไม่รู้สาเหตุ
function waitUntilAuthReady(loadingRef, timeoutMs = 8000) {
    if (!loadingRef.value) return Promise.resolve()

    return new Promise((resolve) => {
        let settled = false
        const stop = watch(loadingRef, (val) => {
            if (!val && !settled) {
                settled = true
                stop()
                clearTimeout(timer)
                resolve()
            }
        })

        const timer = setTimeout(() => {
            if (!settled) {
                settled = true
                stop()
                console.error('waitUntilAuthReady: timeout รอ auth เกิน', timeoutMs, 'ms — ดำเนินการต่อโดยถือว่ายังไม่ล็อกอิน')
                resolve()
            }
        }, timeoutMs)
    })
}

async function fetchProfileWithRetry(fetchProfile, userId) {
    const first = await fetchProfile(userId)
    if (first) return first
    await new Promise((resolve) => setTimeout(resolve, 400))
    return fetchProfile(userId)
}

// ผู้ขอเป็นครูคือ role = 'student' + teacher_status = 'pending' (หรือ 'rejected')
// ครูจริงคือ role = 'teacher' เท่านั้น (admin_approve_teacher เป็นคนเปลี่ยน role ให้)
const TEACHER_REQUEST_OPEN = ['pending', 'rejected']

router.beforeEach(async (to, from) => {
    const { user, profile, loading, passwordRecovery, fetchProfile } = useAuth()

    await waitUntilAuthReady(loading)

    // หากผู้ใช้เพิ่งคลิกลิงก์รีเซ็ตรหัสผ่านแล้ว Supabase ส่งมาที่หน้าแรก (/) ให้พาไปหน้าตั้งรหัสผ่านใหม่ทันที
    if (passwordRecovery.value && to.name === 'landing') {
        return { name: 'reset-password' }
    }

    const isLoggedIn = !!user.value

    if (to.meta.requiresAuth && !isLoggedIn) {
        const redirect = isSafeInternalPath(to.fullPath) && to.fullPath !== '/'
            ? to.fullPath
            : undefined
        return redirect ? { name: 'login', query: { redirect } } : { name: 'login' }
    }

    if (to.meta.guestOnly && isLoggedIn) {
        const target = typeof to.query.redirect === 'string' ? to.query.redirect : ''
        if (isSafeInternalPath(target) && target !== '/login' && target !== '/register') {
            return target
        }
        return { name: 'landing' }
    }

    // โหลดโปรไฟล์เสมอสำหรับทุกหน้าที่ต้องล็อกอิน (รวม /classroom/:id, /profile, /settings) และหน้า landing
    // เพื่อกันผู้ขอเป็นครูที่ยังไม่อนุมัติหลุดข้ามหน้า pending เข้าไปใช้งานหน้าอื่นได้
    const needsProfile = isLoggedIn && (to.name === 'landing' || to.meta.requiresAuth || to.meta.role || to.meta.roles || to.meta.pendingPage)
    if (!needsProfile) return

    let currentProfile = profile.value
    if (!currentProfile || currentProfile.id !== user.value.id) {
        currentProfile = await fetchProfileWithRetry(fetchProfile, user.value.id)
    }

    if (!currentProfile) {
        console.warn('router guard: ไม่สามารถโหลดโปรไฟล์ผู้ใช้ได้ชั่วคราว')
        if (to.name === 'landing') return
        if (from.matched.length > 0 && from.name !== 'login' && from.name !== 'register') {
            return false
        }
        return { name: 'landing' }
    }

    const role = currentProfile.role
    const requestOpen = role === 'student' && TEACHER_REQUEST_OPEN.includes(currentProfile.teacher_status)

    if (to.name === 'landing') {
        if (role === 'admin') return { name: 'admin-home' }
        if (role === 'teacher') return { name: 'teacher-home' }
        return { name: requestOpen ? 'teacher-pending' : 'student-home' }
    }

    if (to.meta.pendingPage) {
        if (role === 'teacher') return { name: 'teacher-home' }
        if (!requestOpen) return { name: 'landing' }
        return
    }

    // ผู้ขอเป็นครูที่ยังไม่อนุมัติหรือถูกปฏิเสธ ถูกล็อกไว้ที่หน้ารออนุมัติสำหรับทุกหน้าที่ต้องล็อกอิน
    if (requestOpen) {
        return { name: 'teacher-pending' }
    }

    if (to.meta.role && role !== to.meta.role) {
        return { name: 'landing' }
    }

    if (Array.isArray(to.meta.roles) && !to.meta.roles.includes(role)) {
        return { name: 'landing' }
    }
})

router.afterEach((to) => {
    const pageTitle = typeof to.meta?.title === 'string' && to.meta.title.trim()
        ? to.meta.title.trim()
        : ''
    const fullTitle = pageTitle ? `${pageTitle} · ${APP_BRAND_TITLE}` : APP_BRAND_TITLE
    document.title = fullTitle
    announceRouteChange(pageTitle || APP_BRAND_TITLE)
})

export default router
