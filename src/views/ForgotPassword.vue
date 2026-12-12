<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { Mail, Check, ArrowLeft } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import AuthDecor from '../components/AuthDecor.vue'

const email = ref('')
const loading = ref(false)
const errorMsg = ref('')
const sent = ref(false)
const sentTo = ref('')

const emailValid = computed(() => /^\S+@\S+\.\S+$/.test(email.value.trim()))

// กันกดส่งซ้ำรัว ๆ สำหรับอีเมลเดิม (Supabase จำกัดจำนวนอีเมลต่อชั่วโมง)
const cooldown = ref(0)
const cooldownEmail = ref('')
let timer = null

function clearCooldown() {
    clearInterval(timer)
    timer = null
    cooldown.value = 0
    cooldownEmail.value = ''
}

function startCooldown(targetEmail) {
    cooldownEmail.value = targetEmail
    cooldown.value = 60
    clearInterval(timer)
    timer = setInterval(() => {
        cooldown.value--
        if (cooldown.value <= 0) {
            clearCooldown()
        }
    }, 1000)
}

onBeforeUnmount(() => clearInterval(timer))

const isCoolingDownForCurrent = computed(
    () => cooldown.value > 0 && email.value.trim().toLowerCase() === cooldownEmail.value.toLowerCase()
)

function onEmailInput() {
    if (errorMsg.value) errorMsg.value = ''
}

async function sendLink() {
    if (loading.value) return

    const target = (sent.value ? sentTo.value : email.value).trim()
    if (!/^\S+@\S+\.\S+$/.test(target)) {
        errorMsg.value = 'กรุณากรอกอีเมลให้ถูกต้อง'
        return
    }

    if (cooldown.value > 0 && target.toLowerCase() === cooldownEmail.value.toLowerCase()) {
        return
    }

    errorMsg.value = ''
    loading.value = true

    try {
        const { error } = await supabase.auth.resetPasswordForEmail(target, {
            redirectTo: `${window.location.origin}/reset-password`,
        })
        if (error) throw error

        sentTo.value = target
        email.value = target
        sent.value = true
        startCooldown(target)
    } catch (err) {
        console.error('resetPasswordForEmail error:', err)
        errorMsg.value =
            err?.status === 429
                ? 'ส่งอีเมลบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง'
                : 'ส่งลิงก์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    } finally {
        loading.value = false
    }
}

function useAnotherEmail() {
    sent.value = false
    errorMsg.value = ''
    // ล้างอีเมลเดิมเพื่อให้พิมพ์อีเมลใหม่และกดส่งได้ทันทีโดยไม่ติด cooldown ค้าง
    email.value = ''
    clearCooldown()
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
                    <Mail :size="26" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                </div>
                <h1 class="font-mali font-bold text-2xl text-center text-dark mt-4 mb-1">ลืมรหัสผ่าน</h1>

                <!-- ฟอร์มกรอกอีเมล -->
                <template v-if="!sent">
                    <p class="text-center text-gray text-[13px] mb-6">
                        กรอกอีเมลที่ใช้สมัคร ระบบจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ให้
                    </p>

                    <form @submit.prevent="sendLink" novalidate class="flex flex-col gap-4">
                        <div>
                            <label for="forgot-email" class="block text-[13px] font-semibold text-dark">อีเมล</label>
                            <input id="forgot-email" v-model="email" type="email" autocomplete="email"
                                placeholder="name@example.com"
                                :aria-invalid="!!errorMsg"
                                :aria-describedby="errorMsg ? 'forgot-email-err' : undefined"
                                @input="onEmailInput"
                                class="w-full mt-1 px-3.5 py-2.5 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                                :class="errorMsg ? 'border-danger' : 'border-dark'" />
                        </div>

                        <p v-if="errorMsg" id="forgot-email-err" role="alert"
                            class="error-pop text-danger-text text-[13px] text-center bg-red-50 border-2 border-danger rounded-xl py-2.5 px-3">
                            {{ errorMsg }}
                        </p>

                        <button type="submit" :disabled="loading || !email.trim() || isCoolingDownForCurrent"
                            class="px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition disabled:opacity-55 disabled:shadow-none disabled:hover:translate-y-0">
                            {{
                                loading
                                    ? 'กำลังส่ง...'
                                    : isCoolingDownForCurrent
                                        ? `ส่งอีกครั้งได้ใน ${cooldown} วินาที`
                                        : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'
                            }}
                        </button>
                    </form>
                </template>

                <!-- ส่งแล้ว -->
                <div v-else class="flex flex-col gap-4 mt-4">
                    <div role="status"
                        class="text-[13px] text-dark border-2 border-dark rounded-xl bg-purple-light px-4 py-3 flex gap-2.5 leading-relaxed">
                        <Check :size="16" :stroke-width="3" class="shrink-0 mt-0.5" aria-hidden="true" />
                        <p>
                            หากอีเมล <span class="font-semibold break-all">{{ sentTo }}</span>
                            มีบัญชีอยู่ ระบบได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว กรุณาตรวจสอบกล่องจดหมาย
                            (รวมถึงอีเมลขยะ) ลิงก์มีอายุจำกัด
                        </p>
                    </div>

                    <p v-if="errorMsg" role="alert"
                        class="error-pop text-danger-text text-[13px] text-center bg-red-50 border-2 border-danger rounded-xl py-2.5 px-3">
                        {{ errorMsg }}
                    </p>

                    <button type="button" @click="sendLink" :disabled="loading || cooldown > 0"
                        class="px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-white text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-55 disabled:shadow-none disabled:hover:translate-y-0 tabular-nums">
                        {{ loading ? 'กำลังส่ง...' : cooldown > 0 ? `ส่งอีกครั้งได้ใน ${cooldown} วินาที` : 'ส่งลิงก์อีกครั้ง' }}
                    </button>

                    <button type="button" @click="useAnotherEmail"
                        class="text-[13px] text-purple-dark font-semibold hover:underline py-1">
                        ใช้อีเมลอื่น
                    </button>
                </div>

                <p class="text-center text-[13px] text-gray mt-6">
                    จำรหัสผ่านได้แล้วใช่หรือไม่?
                    <router-link to="/login" class="text-purple-dark font-semibold hover:underline">
                        เข้าสู่ระบบ
                    </router-link>
                </p>
            </div>
        </main>
    </div>
</template>
