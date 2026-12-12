<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Eye, EyeOff } from 'lucide-vue-next'
import AuthDecor from '../components/AuthDecor.vue'
import { supabase } from '../lib/supabase'
import { isSafeInternalPath } from '../lib/security'
import { useAuth } from '../composables/useAuth'

const route = useRoute()
const router = useRouter()
const { fetchProfile } = useAuth()

const email = ref('')
const password = ref('')
const showPw = ref(false)
const errorMsg = ref('')
const fieldErrors = ref({ email: '', password: '' })
const loading = ref(false)

function clearFieldError(field) {
    if (fieldErrors.value[field]) fieldErrors.value[field] = ''
    if (errorMsg.value) errorMsg.value = ''
}

function mapLoginError(err) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return 'ไม่สามารถเชื่อมต่ออินเทอร์เน็ตได้ กรุณาตรวจสอบสัญญาณแล้วลองใหม่'
    }
    const msg = err?.message || ''
    if (/failed to fetch|network|load failed/i.test(msg) || (err?.status && err.status >= 500)) {
        return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'
    }
    if (err?.status === 429) {
        return 'พยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่'
    }
    if (/confirm/i.test(msg)) {
        return 'กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ'
    }
    return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
}

async function handleLogin() {
    if (loading.value) return

    errorMsg.value = ''
    fieldErrors.value = { email: '', password: '' }

    const trimmedEmail = email.value.trim()
    if (!trimmedEmail) {
        fieldErrors.value.email = 'กรุณากรอกอีเมล'
    } else if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
        fieldErrors.value.email = 'รูปแบบอีเมลไม่ถูกต้อง'
    }

    if (!password.value) {
        fieldErrors.value.password = 'กรุณากรอกรหัสผ่าน'
    }

    if (fieldErrors.value.email || fieldErrors.value.password) {
        return
    }

    loading.value = true

    try {
        const { data, error } = await supabase.auth.signInWithPassword({
            email: trimmedEmail,
            password: password.value,
        })

        if (error) throw error

        await fetchProfile(data.user.id)

        const redirectParam = typeof route.query.redirect === 'string' ? route.query.redirect : ''
        if (
            isSafeInternalPath(redirectParam) &&
            !['/login', '/register', '/forgot-password', '/reset-password'].includes(redirectParam)
        ) {
            router.replace(redirectParam)
        } else {
            router.push({ name: 'landing' })
        }
    } catch (err) {
        console.error('LOGIN CATCH:', err)
        errorMsg.value = mapLoginError(err)
    } finally {
        loading.value = false
    }
}
</script>

<template>
    <div class="font-mitr min-h-screen supports-[height:100dvh]:min-h-dvh flex flex-col">

        <!-- ========== NAVBAR ========== -->
        <header class="sticky top-0 z-30 bg-dark border-b-4 border-purple h-[var(--navbar-height)] box-border">
            <div class="h-full flex items-center gap-2 sm:gap-4 px-3 sm:px-4 md:px-6">
                <router-link to="/" class="flex items-center gap-2 md:gap-2.5 min-w-0 shrink-0">
                    <img src="/img/logo.png"
                        class="w-9 h-9 md:w-11 md:h-11 hover:scale-105 transition-transform duration-200 object-cover rounded-lg shrink-0"
                        alt="" />
                    <span class="font-mali font-bold text-sm sm:text-base md:text-lg text-white whitespace-nowrap">
                        ห้องเรียนของฉัน
                    </span>
                </router-link>

                <div class="flex-1"></div>

                <router-link to="/" aria-label="กลับหน้าแรก"
                    class="inline-flex items-center justify-center gap-1.5 min-w-11 min-h-11 px-2 min-[360px]:px-3 sm:px-3.5 rounded-xl text-[13px] sm:text-[14px] text-gray-200 font-semibold border-2 border-gray-500 hover:bg-white/10 hover:border-white hover:text-white transition-colors whitespace-nowrap shrink-0">
                    <ArrowLeft :size="16" :stroke-width="2.5" aria-hidden="true" />
                    <span class="hidden min-[360px]:inline">กลับหน้าแรก</span>
                </router-link>
            </div>
        </header>

        <!-- ========== เนื้อหา ========== -->
        <main
            class="auth-page flex-auto flex items-start sm:items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
            <AuthDecor />
            <div
                class="relative z-10 bg-white border-3 border-dark rounded-2xl shadow-offset max-w-[380px] w-full p-5 sm:p-8">
                <h1 class="font-mali font-bold text-2xl text-center mb-6 text-dark">เข้าสู่ระบบ</h1>

                <form @submit.prevent="handleLogin" novalidate class="flex flex-col gap-4">
                    <div>
                        <label for="login-email" class="block text-[13px] font-semibold text-dark">อีเมล</label>
                        <input id="login-email" v-model="email" type="email" autocomplete="email"
                            placeholder="name@example.com"
                            :aria-invalid="!!fieldErrors.email"
                            :aria-describedby="fieldErrors.email ? 'login-email-err' : undefined"
                            @input="clearFieldError('email')"
                            class="w-full mt-1 px-3.5 py-2.5 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                            :class="fieldErrors.email ? 'border-danger' : 'border-dark'" />
                        <p v-if="fieldErrors.email" id="login-email-err" role="alert"
                            class="mt-1 text-[12px] text-danger-text font-medium">
                            {{ fieldErrors.email }}
                        </p>
                    </div>

                    <div>
                        <label for="login-password" class="block text-[13px] font-semibold text-dark">รหัสผ่าน</label>
                        <div class="relative mt-1">
                            <input id="login-password" v-model="password"
                                :type="showPw ? 'text' : 'password'"
                                autocomplete="current-password"
                                :aria-invalid="!!fieldErrors.password"
                                :aria-describedby="fieldErrors.password ? 'login-password-err' : undefined"
                                @input="clearFieldError('password')"
                                class="w-full px-3.5 pr-11 py-2.5 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                                :class="fieldErrors.password ? 'border-danger' : 'border-dark'" />
                            <button type="button" @click="showPw = !showPw"
                                :aria-label="showPw ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'"
                                :aria-pressed="showPw"
                                class="absolute right-0 top-0 w-11 h-full rounded-xl flex items-center justify-center text-gray hover:text-dark hover:bg-gray-light transition">
                                <EyeOff v-if="showPw" :size="16" :stroke-width="2.5" aria-hidden="true" />
                                <Eye v-else :size="16" :stroke-width="2.5" aria-hidden="true" />
                            </button>
                        </div>
                        <p v-if="fieldErrors.password" id="login-password-err" role="alert"
                            class="mt-1 text-[12px] text-danger-text font-medium">
                            {{ fieldErrors.password }}
                        </p>
                        <div class="flex justify-end mt-1.5">
                            <router-link to="/forgot-password"
                                class="text-purple-dark font-semibold text-[12.5px] hover:underline">
                                ลืมรหัสผ่าน?
                            </router-link>
                        </div>
                    </div>

                    <p v-if="errorMsg" role="alert"
                        class="error-pop text-danger-text text-[13px] text-center bg-red-50 border-2 border-danger rounded-xl py-2.5 px-3">
                        {{ errorMsg }}
                    </p>

                    <button type="submit" :disabled="loading"
                        class="mt-1 px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition disabled:opacity-40 disabled:hover:translate-y-0">
                        {{ loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ' }}
                    </button>
                </form>

                <p class="text-center text-[13px] text-gray mt-6">
                    ยังไม่มีบัญชี?
                    <router-link to="/register" class="text-purple-dark font-semibold hover:underline">
                        สมัครสมาชิก
                    </router-link>
                </p>
            </div>
        </main>
    </div>
</template>
