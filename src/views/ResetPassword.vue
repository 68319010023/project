<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { KeyRound, Check, Eye, EyeOff, ArrowLeft, Loader2 } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { MIN_PASSWORD_LENGTH } from '../lib/security'
import { useAuth } from '../composables/useAuth'
import AuthDecor from '../components/AuthDecor.vue'
import PasswordStrength from '../components/PasswordStrength.vue'

const { user, passwordRecovery, initialAuthError, clearPasswordRecovery } = useAuth()

// สถานะหน้า:
// checking = กำลังตรวจลิงก์
// ready = ตั้งรหัสผ่านได้ (มาจาก recovery flow จริง)
// invalid = ลิงก์ใช้ไม่ได้หรือหมดอายุ
// signed-in = ผู้ใช้ล็อกอินอยู่แล้วและเปิดหน้านี้โดยไม่มีลิงก์กู้คืน
// done = สำเร็จ
const state = ref('checking')

const password = ref('')
const confirm = ref('')
const showNewPw = ref(false)
const showConfirmPw = ref(false)
const saving = ref(false)
const errorMsg = ref('')

const passwordError = computed(() => {
    if (!password.value) return ''
    if (password.value.length < MIN_PASSWORD_LENGTH) {
        return `รหัสผ่านต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`
    }
    return ''
})

const confirmError = computed(() => {
    if (!confirm.value) return ''
    if (password.value !== confirm.value) return 'รหัสผ่านและการยืนยันไม่ตรงกัน'
    return ''
})

const canSave = computed(
    () =>
        password.value.length >= MIN_PASSWORD_LENGTH &&
        password.value === confirm.value &&
        !saving.value
)

let subscription = null
let timeoutId = null

function hasRecoveryParams() {
    const combined = `${window.location.hash}${window.location.search}`
    return /(type=recovery|access_token=|code=|token_hash=)/i.test(combined)
}

onMounted(async () => {
    const combined = `${window.location.hash}${window.location.search}`

    // ลิงก์ที่หมดอายุ/ใช้แล้ว Supabase จะแนบ error มาใน URL (รวมถึงกรณีที่ supabase-js ล้าง URL ไปก่อนหน้านี้แล้ว)
    if (initialAuthError.value || /error(_code|_description)?=/i.test(combined)) {
        clearPasswordRecovery()
        state.value = 'invalid'
        return
    }

    const fromRecoveryUrl = passwordRecovery.value || hasRecoveryParams()

    // เหตุการณ์ PASSWORD_RECOVERY ยิงตอน supabase-js อ่านลิงก์เสร็จ
    const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') {
            clearTimeout(timeoutId)
            passwordRecovery.value = true
            state.value = 'ready'
        }
    })
    subscription = data.subscription

    // ตรวจสอบ session ปัจจุบัน: ยอมให้เข้าสู่โหมดตั้งรหัสใหม่เมื่อมาจาก recovery flow จริง
    // (ตรวจทั้งธง passwordRecovery ที่จับไว้ก่อน initAuth ล้าง URL และ params ใน URL ปัจจุบัน)
    const { data: sessionData } = await supabase.auth.getSession()
    if (sessionData?.session) {
        if ((fromRecoveryUrl || passwordRecovery.value) && state.value === 'checking') {
            state.value = 'ready'
            return
        }
        if (!fromRecoveryUrl && !passwordRecovery.value && state.value === 'checking') {
            state.value = 'signed-in'
            return
        }
    }

    // ถ้าไม่มีทั้ง recovery params และ session ให้แจ้งว่าลิงก์ไม่ถูกต้องเร็วขึ้น
    const waitMs = fromRecoveryUrl ? 6000 : 2500
    timeoutId = setTimeout(() => {
        if (state.value === 'checking') {
            state.value = user.value && !passwordRecovery.value ? 'signed-in' : 'invalid'
        }
    }, waitMs)
})

onBeforeUnmount(() => {
    subscription?.unsubscribe()
    clearTimeout(timeoutId)
})

async function save() {
    if (!canSave.value) return

    errorMsg.value = ''
    saving.value = true

    try {
        const { error } = await supabase.auth.updateUser({ password: password.value })
        if (error) throw error

        // ออกจากเซสชันกู้คืนรหัสผ่าน แล้วให้เข้าสู่ระบบด้วยรหัสใหม่
        clearPasswordRecovery()
        await supabase.auth.signOut()
        state.value = 'done'
    } catch (err) {
        console.error('reset password error:', err)
        errorMsg.value = /different|same/i.test(err?.message || '')
            ? 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม'
            : 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    } finally {
        saving.value = false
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

                <router-link to="/login" aria-label="กลับหน้าเข้าสู่ระบบ"
                    class="inline-flex items-center justify-center gap-1.5 min-w-11 min-h-11 px-2 min-[360px]:px-3 sm:px-3.5 rounded-xl text-[13px] sm:text-[14px] text-gray-200 font-semibold border-2 border-gray-500 hover:bg-white/10 hover:border-white hover:text-white transition-colors whitespace-nowrap shrink-0">
                    <ArrowLeft :size="16" :stroke-width="2.5" aria-hidden="true" />
                    <span class="hidden min-[360px]:inline">กลับหน้าเข้าสู่ระบบ</span>
                </router-link>
            </div>
        </header>

        <!-- ========== เนื้อหา ========== -->
        <main
            class="auth-page flex-auto flex items-start sm:items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
            <AuthDecor />
            <div
                class="relative z-10 bg-white border-3 border-dark rounded-2xl shadow-offset max-w-[460px] w-full p-5 sm:p-8">

                <div class="w-14 h-14 mx-auto rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center">
                    <KeyRound :size="26" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                </div>
                <h1 class="font-mali font-bold text-2xl text-center text-dark mt-4 mb-1">ตั้งรหัสผ่านใหม่</h1>

                <!-- กำลังตรวจลิงก์ -->
                <div v-if="state === 'checking'" role="status"
                    class="flex flex-col items-center gap-3 text-center text-gray text-[13.5px] mt-5">
                    <Loader2 :size="24" :stroke-width="2.5" class="animate-spin text-purple-dark" aria-hidden="true" />
                    <p>กำลังตรวจสอบลิงก์กู้คืนรหัสผ่าน...</p>
                </div>

                <!-- ผู้ใช้ล็อกอินอยู่แล้วและเปิดหน้านี้โดยตรงโดยไม่มีลิงก์ -->
                <div v-else-if="state === 'signed-in'" class="flex flex-col gap-4 mt-4">
                    <p role="status"
                        class="text-dark text-[13px] text-center bg-purple-light/60 border-2 border-dark rounded-xl py-3 px-4 leading-relaxed">
                        คุณเข้าสู่ระบบอยู่แล้ว หากต้องการเปลี่ยนรหัสผ่าน กรุณาเปลี่ยนได้จากหน้าตั้งค่าความปลอดภัย
                    </p>
                    <router-link to="/settings?tab=security"
                        class="text-center px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 transition">
                        ไปที่ตั้งค่าความปลอดภัย
                    </router-link>
                </div>

                <!-- ลิงก์ใช้ไม่ได้ -->
                <div v-else-if="state === 'invalid'" class="flex flex-col gap-4 mt-4">
                    <p role="alert"
                        class="text-danger-text text-[13px] text-center bg-red-50 border-2 border-danger rounded-xl py-2.5 px-3">
                        ลิงก์ไม่ถูกต้องหรือหมดอายุแล้ว กรุณาขอลิงก์ใหม่อีกครั้ง
                    </p>
                    <router-link to="/forgot-password"
                        class="text-center px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 transition">
                        ขอลิงก์ใหม่
                    </router-link>
                </div>

                <!-- ตั้งรหัสผ่าน -->
                <template v-else-if="state === 'ready'">
                    <p class="text-center text-gray text-[13px] mb-6">กรอกรหัสผ่านใหม่ของคุณ</p>

                    <form @submit.prevent="save" novalidate class="flex flex-col gap-4">
                        <div>
                            <label for="new-password" class="block text-[13px] font-semibold text-dark">
                                รหัสผ่านใหม่ (อย่างน้อย {{ MIN_PASSWORD_LENGTH }} ตัวอักษร)
                            </label>
                            <div class="relative mt-1">
                                <input id="new-password" v-model="password"
                                    :type="showNewPw ? 'text' : 'password'"
                                    autocomplete="new-password"
                                    spellcheck="false"
                                    :aria-invalid="!!passwordError"
                                    :aria-describedby="passwordError ? 'new-password-err' : undefined"
                                    class="w-full px-3.5 pr-11 py-2.5 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                                    :class="passwordError ? 'border-danger' : 'border-dark'" />
                                <button type="button" @click="showNewPw = !showNewPw"
                                    :aria-label="showNewPw ? 'ซ่อนรหัสผ่านใหม่' : 'แสดงรหัสผ่านใหม่'"
                                    :aria-pressed="showNewPw"
                                    class="absolute right-0 top-0 w-11 h-full rounded-xl flex items-center justify-center text-gray hover:text-dark hover:bg-gray-light transition">
                                    <EyeOff v-if="showNewPw" :size="16" :stroke-width="2.5" aria-hidden="true" />
                                    <Eye v-else :size="16" :stroke-width="2.5" aria-hidden="true" />
                                </button>
                            </div>
                            <p v-if="passwordError" id="new-password-err" role="alert" aria-live="polite"
                                class="mt-1 text-[12px] text-danger-text font-medium">
                                {{ passwordError }}
                            </p>
                            <PasswordStrength :value="password" />
                        </div>

                        <div>
                            <label for="confirm-password" class="block text-[13px] font-semibold text-dark">
                                ยืนยันรหัสผ่านใหม่
                            </label>
                            <div class="relative mt-1">
                                <input id="confirm-password" v-model="confirm"
                                    :type="showConfirmPw ? 'text' : 'password'"
                                    autocomplete="new-password"
                                    :aria-invalid="!!confirmError"
                                    :aria-describedby="confirmError ? 'confirm-password-err' : undefined"
                                    class="w-full px-3.5 pr-11 py-2.5 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                                    :class="confirmError ? 'border-danger' : 'border-dark'" />
                                <button type="button" @click="showConfirmPw = !showConfirmPw"
                                    :aria-label="showConfirmPw ? 'ซ่อนการยืนยันรหัสผ่านใหม่' : 'แสดงการยืนยันรหัสผ่านใหม่'"
                                    :aria-pressed="showConfirmPw"
                                    class="absolute right-0 top-0 w-11 h-full rounded-xl flex items-center justify-center text-gray hover:text-dark hover:bg-gray-light transition">
                                    <EyeOff v-if="showConfirmPw" :size="16" :stroke-width="2.5" aria-hidden="true" />
                                    <Eye v-else :size="16" :stroke-width="2.5" aria-hidden="true" />
                                </button>
                            </div>
                            <p v-if="confirmError" id="confirm-password-err" role="alert" aria-live="polite"
                                class="mt-1 text-[12px] text-danger-text font-medium">
                                {{ confirmError }}
                            </p>
                        </div>

                        <p v-if="errorMsg" role="alert"
                            class="error-pop text-danger-text text-[13px] text-center bg-red-50 border-2 border-danger rounded-xl py-2.5 px-3">
                            {{ errorMsg }}
                        </p>

                        <button type="submit" :disabled="!canSave"
                            class="mt-1 px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition disabled:opacity-55 disabled:shadow-none disabled:hover:translate-y-0">
                            {{ saving ? 'กำลังบันทึก...' : 'บันทึกรหัสผ่านใหม่' }}
                        </button>
                    </form>
                </template>

                <!-- สำเร็จ -->
                <div v-else class="flex flex-col gap-4 mt-4">
                    <p role="status"
                        class="text-[13px] text-dark border-2 border-dark rounded-xl bg-purple-light px-4 py-3 flex items-center gap-2.5 leading-relaxed">
                        <Check :size="16" :stroke-width="3" class="shrink-0" aria-hidden="true" />
                        ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่
                    </p>
                    <router-link to="/login"
                        class="text-center px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 transition">
                        ไปหน้าเข้าสู่ระบบ
                    </router-link>
                </div>
            </div>
        </main>
    </div>
</template>
