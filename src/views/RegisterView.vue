<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '../lib/supabase'
import { MIN_PASSWORD_LENGTH } from '../lib/security'
import { NAME_PREFIXES, composeFirstName, stripNamePrefix } from '../lib/formatName'
import { useAuth } from '../composables/useAuth'
import {
    Upload,
    GraduationCap,
    Presentation,
    ArrowLeft,
    Eye,
    EyeOff,
    Info,
    Mail,
    Check,
    ChevronDown,
} from 'lucide-vue-next'
import AvatarPicker from '../components/AvatarPicker.vue'
import AuthDecor from '../components/AuthDecor.vue'
import PasswordStrength from '../components/PasswordStrength.vue'

const router = useRouter()
const { fetchProfile } = useAuth()

// 1 = ฟอร์มข้อมูล, 2 = เลือกอวตาร, 3 = ส่งอีเมลยืนยันแล้ว (เมื่อเปิด Email Confirmation)
const step = ref(1)
const form = ref({
    prefix: '',
    name: '',
    lastname: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'student',
})
const showPw = ref(false)
const showConfirmPw = ref(false)
const selectedAvatar = ref(null)
const customAvatarFile = ref(null)
const customAvatarPreview = ref(null)
const errorMsg = ref('')
const confirmedEmail = ref('')
const fieldErrors = ref({
    prefix: '',
    name: '',
    lastname: '',
    email: '',
    password: '',
    confirmPassword: '',
})
const loading = ref(false)
const profileImageBucket = 'profile-images'
const maxAvatarSize = 5 * 1024 * 1024

const confirmErrorMsg = computed(() => {
    if (fieldErrors.value.confirmPassword) return fieldErrors.value.confirmPassword
    if (form.value.confirmPassword && form.value.password !== form.value.confirmPassword) {
        return 'รหัสผ่านและการยืนยันไม่ตรงกัน'
    }
    return ''
})

const confirmMatches = computed(
    () =>
        form.value.confirmPassword.length > 0 &&
        form.value.password.length >= MIN_PASSWORD_LENGTH &&
        form.value.password === form.value.confirmPassword
)

function clearFieldError(field) {
    if (fieldErrors.value[field]) fieldErrors.value[field] = ''
    if (field === 'password' && fieldErrors.value.confirmPassword) {
        fieldErrors.value.confirmPassword = ''
    }
    if (errorMsg.value) errorMsg.value = ''
}

function goToAvatarStep() {
    errorMsg.value = ''
    fieldErrors.value = {
        prefix: '',
        name: '',
        lastname: '',
        email: '',
        password: '',
        confirmPassword: '',
    }

    if (!NAME_PREFIXES.includes(form.value.prefix)) {
        fieldErrors.value.prefix = 'กรุณาเลือกคำนำหน้าชื่อ'
    }
    const cleanFirstName = stripNamePrefix(form.value.name)
    if (!cleanFirstName) {
        fieldErrors.value.name = 'กรุณากรอกชื่อ'
    }
    if (!form.value.lastname.trim()) {
        fieldErrors.value.lastname = 'กรุณากรอกนามสกุล'
    }

    const trimmedEmail = form.value.email.trim()
    if (!trimmedEmail) {
        fieldErrors.value.email = 'กรุณากรอกอีเมล'
    } else if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
        fieldErrors.value.email = 'รูปแบบอีเมลไม่ถูกต้อง'
    }

    if (!form.value.password) {
        fieldErrors.value.password = 'กรุณากรอกรหัสผ่าน'
    } else if (form.value.password.length < MIN_PASSWORD_LENGTH) {
        fieldErrors.value.password = `รหัสผ่านต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`
    }

    if (!form.value.confirmPassword) {
        fieldErrors.value.confirmPassword = 'กรุณายืนยันรหัสผ่าน'
    } else if (form.value.password !== form.value.confirmPassword) {
        fieldErrors.value.confirmPassword = 'รหัสผ่านและการยืนยันไม่ตรงกัน'
    }

    if (
        fieldErrors.value.prefix ||
        fieldErrors.value.name ||
        fieldErrors.value.lastname ||
        fieldErrors.value.email ||
        fieldErrors.value.password ||
        fieldErrors.value.confirmPassword
    ) {
        return
    }

    form.value.email = trimmedEmail
    step.value = 2
}

function goBackToForm() {
    if (loading.value) return
    errorMsg.value = ''
    step.value = 1
}

function selectPresetAvatar(path) {
    customAvatarFile.value = null
    clearCustomAvatarPreview()
    errorMsg.value = ''
    selectedAvatar.value = path
}

function handleCustomAvatarChange(event) {
    const file = event.target.files?.[0]
    if (!file) return

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        errorMsg.value = 'กรุณาเลือกรูป JPG, PNG หรือ WebP'
        event.target.value = ''
        return
    }

    if (file.size > maxAvatarSize) {
        errorMsg.value = 'รูปโปรไฟล์ต้องมีขนาดไม่เกิน 5 MB'
        event.target.value = ''
        return
    }

    errorMsg.value = ''
    customAvatarFile.value = file
    clearCustomAvatarPreview()
    customAvatarPreview.value = URL.createObjectURL(file)
    selectedAvatar.value = customAvatarPreview.value
    event.target.value = ''
}

function clearCustomAvatarPreview() {
    if (customAvatarPreview.value) {
        URL.revokeObjectURL(customAvatarPreview.value)
        customAvatarPreview.value = null
    }
}

const AVATAR_MIME_EXT = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
}

async function uploadCustomAvatar(userId) {
    if (!customAvatarFile.value) return selectedAvatar.value

    const extension = AVATAR_MIME_EXT[customAvatarFile.value.type] || 'jpg'
    const filePath = `${userId}/${crypto.randomUUID()}.${extension}`
    const { error: uploadError } = await supabase.storage
        .from(profileImageBucket)
        .upload(filePath, customAvatarFile.value, {
            cacheControl: '3600',
            contentType: customAvatarFile.value.type,
            upsert: false,
        })

    if (uploadError) {
        throw { code: 'AVATAR_UPLOAD_FAILED' }
    }

    const { data } = supabase.storage.from(profileImageBucket).getPublicUrl(filePath)
    return data.publicUrl
}

function mapRegisterError(err) {
    if (err?.code === 'AVATAR_UPLOAD_FAILED') {
        return 'อัปโหลดรูปโปรไฟล์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return 'ไม่สามารถเชื่อมต่ออินเทอร์เน็ตได้ กรุณาตรวจสอบสัญญาณแล้วลองใหม่'
    }
    const msg = err?.message || ''
    if (err?.status === 429 || /rate limit|too many/i.test(msg)) {
        return 'ส่งคำขอสมัครสมาชิกบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่'
    }
    if (/already registered|already exists|duplicate/i.test(msg)) {
        return 'อีเมลนี้มีบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบ'
    }
    if (/password/i.test(msg)) {
        return `รหัสผ่านไม่ผ่านเงื่อนไข กรุณาตั้งรหัสผ่านอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`
    }
    if (/invalid.*email/i.test(msg)) {
        return 'รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง'
    }
    if (/failed to fetch|network|load failed/i.test(msg)) {
        return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'
    }
    return 'สมัครสมาชิกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
}

onBeforeUnmount(clearCustomAvatarPreview)

async function handleRegister() {
    if (loading.value) return
    if (!selectedAvatar.value) {
        errorMsg.value = 'กรุณาเลือกอวตาร 1 แบบ หรืออัปโหลดรูปโปรไฟล์'
        return
    }

    errorMsg.value = ''
    loading.value = true

    const trimmedName = composeFirstName(form.value.prefix, form.value.name)
    const trimmedLastname = form.value.lastname.trim()
    const trimmedEmail = form.value.email.trim()
    const requestedRole = form.value.role === 'teacher' ? 'teacher' : 'student'

    try {
        // 1. สมัคร auth.users (แนบ metadata เผื่อกรณีต้องยืนยันอีเมลก่อนมี session)
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
            email: trimmedEmail,
            password: form.value.password,
            options: {
                data: {
                    name: trimmedName,
                    lastname: trimmedLastname,
                    role: requestedRole,
                    img: customAvatarFile.value ? null : selectedAvatar.value,
                },
            },
        })
        if (signUpError) throw signUpError

        // When email confirmation is enabled, Supabase can return a user-shaped
        // response with empty identities for an existing email.
        if (signUpData.user?.identities?.length === 0) {
            errorMsg.value = 'อีเมลนี้มีบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบ'
            return
        }

        const userId = signUpData.user?.id

        // 2. ถ้ายังไม่มี session (โปรเจกต์เปิดยืนยันอีเมลไว้) ห้ามเรียก Storage upload / profiles.upsert แบบไม่มี session
        if (!userId || !signUpData.session) {
            confirmedEmail.value = trimmedEmail
            step.value = 3
            return
        }

        // 3. มี session แล้ว -> อัปโหลดอวตาร (ถ้ามี) และบันทึก profiles
        const avatarUrl = await uploadCustomAvatar(userId)
        const { error: profileError } = await supabase
            .from('profiles')
            .upsert(
                {
                    id: userId,
                    name: trimmedName,
                    lastname: trimmedLastname,
                    email: trimmedEmail,
                    role: requestedRole,
                    img: avatarUrl,
                },
                { onConflict: 'id' }
            )
        if (profileError) throw profileError

        await fetchProfile(userId)
        router.replace({ name: 'landing' })
    } catch (err) {
        console.error('REGISTER CATCH:', err)
        errorMsg.value = mapRegisterError(err)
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
                class="relative z-10 bg-white border-3 border-dark rounded-2xl shadow-offset max-w-[480px] w-full p-5 sm:p-8">

                <!-- STEP 3: ยืนยันอีเมล (เมื่อยังไม่มี session) -->
                <div v-if="step === 3" class="flex flex-col items-center text-center gap-4">
                    <div class="w-14 h-14 rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center">
                        <Mail :size="26" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                    </div>
                    <div>
                        <h1 class="font-mali font-bold text-2xl text-dark">ยืนยันอีเมลของคุณ</h1>
                        <p class="text-[13.5px] text-gray mt-2 leading-relaxed">
                            สมัครสมาชิกเรียบร้อยแล้ว เราได้ส่งลิงก์ยืนยันไปที่
                            <span class="font-semibold text-dark break-all">{{ confirmedEmail }}</span>
                            กรุณาเปิดกล่องจดหมาย (รวมถึงอีเมลขยะ) และคลิกลิงก์เพื่อเปิดใช้งานบัญชี
                        </p>
                    </div>
                    <div v-if="form.role === 'teacher'"
                        class="w-full text-left text-[12.5px] text-dark bg-purple-light/60 border-2 border-dark rounded-xl px-3.5 py-2.5 flex items-start gap-2">
                        <Info :size="16" :stroke-width="2.5" class="shrink-0 mt-0.5" aria-hidden="true" />
                        <span>หลังยืนยันอีเมลและเข้าสู่ระบบ บัญชีครูจะต้องรอผู้ดูแลระบบตรวจสอบและอนุมัติก่อนใช้งาน</span>
                    </div>
                    <router-link to="/login"
                        class="w-full text-center px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 transition">
                        ไปหน้าเข้าสู่ระบบ
                    </router-link>
                </div>

                <!-- STEP 1 & 2 -->
                <template v-else>
                    <h1 class="font-mali font-bold text-2xl text-center text-dark mb-1">สมัครสมาชิก</h1>
                    <p class="text-center text-gray text-[13px] mb-4">
                        ขั้นตอน {{ step }} / 2 — {{ step === 1 ? 'กรอกข้อมูล' : 'เลือกอวตาร' }}
                    </p>

                    <!-- แถบความคืบหน้า 2 ขั้น -->
                    <div class="flex items-center gap-2 mb-6" aria-hidden="true">
                        <div class="flex-1 h-2 rounded-full border-2 border-dark bg-orange"></div>
                        <div class="flex-1 h-2 rounded-full border-2 border-dark transition-colors"
                            :class="step >= 2 ? 'bg-orange' : 'bg-gray-light'"></div>
                    </div>

                    <!-- STEP 1: ฟอร์ม -->
                    <form v-if="step === 1" @submit.prevent="goToAvatarStep" novalidate class="flex flex-col gap-4">
                        <div class="grid grid-cols-1 min-[360px]:grid-cols-[112px_minmax(0,1fr)] sm:grid-cols-[112px_minmax(0,1fr)_minmax(0,1fr)] gap-2.5 sm:gap-3 items-start">
                            <div>
                                <label for="reg-prefix" class="block text-[13px] font-semibold text-dark whitespace-nowrap">คำนำหน้า</label>
                                <div class="relative mt-1">
                                    <select id="reg-prefix" v-model="form.prefix"
                                        :aria-invalid="!!fieldErrors.prefix"
                                        :aria-describedby="fieldErrors.prefix ? 'reg-prefix-err' : undefined"
                                        @change="clearFieldError('prefix')"
                                        class="w-full h-[46px] pl-3 pr-8 rounded-xl border-2 text-[14px] bg-white outline-none focus:bg-gray-light transition appearance-none cursor-pointer"
                                        :class="[
                                            fieldErrors.prefix ? 'border-danger' : 'border-dark',
                                            form.prefix ? 'text-dark' : 'text-gray',
                                        ]">
                                        <option value="" disabled>เลือก</option>
                                        <option v-for="p in NAME_PREFIXES" :key="p" :value="p" class="text-dark">
                                            {{ p }}
                                        </option>
                                    </select>
                                    <ChevronDown :size="16" :stroke-width="2.5" aria-hidden="true"
                                        class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-dark" />
                                </div>
                                <p v-if="fieldErrors.prefix" id="reg-prefix-err" role="alert"
                                    class="mt-1 text-[11.5px] leading-snug text-danger-text font-medium">{{ fieldErrors.prefix }}</p>
                            </div>

                            <div>
                                <label for="reg-name" class="block text-[13px] font-semibold text-dark">ชื่อ</label>
                                <input id="reg-name" v-model="form.name" type="text" autocomplete="given-name"
                                    :aria-invalid="!!fieldErrors.name"
                                    :aria-describedby="fieldErrors.name ? 'reg-name-err' : undefined"
                                    @input="clearFieldError('name')"
                                    class="w-full h-[46px] mt-1 px-3 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                                    :class="fieldErrors.name ? 'border-danger' : 'border-dark'" />
                                <p v-if="fieldErrors.name" id="reg-name-err" role="alert"
                                    class="mt-1 text-[11.5px] leading-snug text-danger-text font-medium">{{ fieldErrors.name }}</p>
                            </div>

                            <div class="min-[360px]:col-span-2 sm:col-span-1">
                                <label for="reg-lastname" class="block text-[13px] font-semibold text-dark">นามสกุล</label>
                                <input id="reg-lastname" v-model="form.lastname" type="text" autocomplete="family-name"
                                    :aria-invalid="!!fieldErrors.lastname"
                                    :aria-describedby="fieldErrors.lastname ? 'reg-lastname-err' : undefined"
                                    @input="clearFieldError('lastname')"
                                    class="w-full h-[46px] mt-1 px-3 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                                    :class="fieldErrors.lastname ? 'border-danger' : 'border-dark'" />
                                <p v-if="fieldErrors.lastname" id="reg-lastname-err" role="alert"
                                    class="mt-1 text-[11.5px] leading-snug text-danger-text font-medium">{{ fieldErrors.lastname }}</p>
                            </div>
                        </div>

                        <div>
                            <label for="reg-email" class="block text-[13px] font-semibold text-dark">อีเมล</label>
                            <input id="reg-email" v-model="form.email" type="email" autocomplete="email"
                                placeholder="name@example.com"
                                :aria-invalid="!!fieldErrors.email"
                                :aria-describedby="fieldErrors.email ? 'reg-email-err' : undefined"
                                @input="clearFieldError('email')"
                                class="w-full mt-1 px-3.5 py-2.5 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                                :class="fieldErrors.email ? 'border-danger' : 'border-dark'" />
                            <p v-if="fieldErrors.email" id="reg-email-err" role="alert"
                                class="mt-1 text-[12px] text-danger-text font-medium">{{ fieldErrors.email }}</p>
                        </div>

                        <div>
                            <label for="reg-password" class="block text-[13px] font-semibold text-dark">
                                รหัสผ่าน (อย่างน้อย {{ MIN_PASSWORD_LENGTH }} ตัวอักษร)
                            </label>
                            <div class="relative mt-1">
                                <input id="reg-password" v-model="form.password"
                                    :type="showPw ? 'text' : 'password'"
                                    autocomplete="new-password"
                                    spellcheck="false"
                                    :aria-invalid="!!fieldErrors.password"
                                    :aria-describedby="fieldErrors.password ? 'reg-password-err' : undefined"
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
                            <p v-if="fieldErrors.password" id="reg-password-err" role="alert"
                                class="mt-1 text-[12px] text-danger-text font-medium">{{ fieldErrors.password }}</p>

                            <PasswordStrength :value="form.password" />
                        </div>

                        <div>
                            <label for="reg-confirm-password" class="block text-[13px] font-semibold text-dark">
                                ยืนยันรหัสผ่าน
                            </label>
                            <div class="relative mt-1">
                                <input id="reg-confirm-password" v-model="form.confirmPassword"
                                    :type="showConfirmPw ? 'text' : 'password'"
                                    autocomplete="new-password"
                                    spellcheck="false"
                                    :aria-invalid="!!confirmErrorMsg"
                                    :aria-describedby="confirmErrorMsg ? 'reg-confirm-password-err' : undefined"
                                    @input="clearFieldError('confirmPassword')"
                                    class="w-full px-3.5 pr-11 py-2.5 rounded-xl border-2 text-[14px] bg-white text-dark outline-none focus:bg-gray-light transition"
                                    :class="confirmErrorMsg ? 'border-danger' : 'border-dark'" />
                                <button type="button" @click="showConfirmPw = !showConfirmPw"
                                    :aria-label="showConfirmPw ? 'ซ่อนการยืนยันรหัสผ่าน' : 'แสดงการยืนยันรหัสผ่าน'"
                                    :aria-pressed="showConfirmPw"
                                    class="absolute right-0 top-0 w-11 h-full rounded-xl flex items-center justify-center text-gray hover:text-dark hover:bg-gray-light transition">
                                    <EyeOff v-if="showConfirmPw" :size="16" :stroke-width="2.5" aria-hidden="true" />
                                    <Eye v-else :size="16" :stroke-width="2.5" aria-hidden="true" />
                                </button>
                            </div>
                            <p v-if="confirmErrorMsg" id="reg-confirm-password-err" role="alert"
                                class="mt-1 text-[12px] text-danger-text font-medium">{{ confirmErrorMsg }}</p>
                            <p v-else-if="confirmMatches"
                                class="mt-1 inline-flex items-center gap-1 text-[12px] text-green-dark font-medium">
                                <Check :size="13" :stroke-width="3" aria-hidden="true" />
                                รหัสผ่านตรงกัน
                            </p>
                        </div>

                        <fieldset>
                            <legend class="text-[13px] font-semibold text-dark">บทบาท</legend>
                            <div class="flex gap-3 mt-1.5">
                                <label
                                    class="flex-1 flex items-center justify-center gap-2 border-2 border-dark rounded-xl py-2.5 min-h-[44px] cursor-pointer font-semibold text-[14px] transition focus-within:ring-2 focus-within:ring-purple-dark"
                                    :class="form.role === 'student' ? 'bg-purple-light shadow-offset-xs' : 'bg-white hover:bg-gray-light'">
                                    <input type="radio" name="role" value="student" v-model="form.role" class="sr-only" />
                                    <GraduationCap :size="18" :stroke-width="2.5" aria-hidden="true" />
                                    นักเรียน
                                    <Check v-if="form.role === 'student'" :size="14" :stroke-width="3" aria-hidden="true" />
                                </label>
                                <label
                                    class="flex-1 flex items-center justify-center gap-2 border-2 border-dark rounded-xl py-2.5 min-h-[44px] cursor-pointer font-semibold text-[14px] transition focus-within:ring-2 focus-within:ring-purple-dark"
                                    :class="form.role === 'teacher' ? 'bg-purple-light shadow-offset-xs' : 'bg-white hover:bg-gray-light'">
                                    <input type="radio" name="role" value="teacher" v-model="form.role" class="sr-only" />
                                    <Presentation :size="18" :stroke-width="2.5" aria-hidden="true" />
                                    ครู
                                    <Check v-if="form.role === 'teacher'" :size="14" :stroke-width="3" aria-hidden="true" />
                                </label>
                            </div>
                            <p v-if="form.role === 'teacher'"
                                class="mt-2.5 text-[12px] text-dark bg-purple-light/60 border-2 border-dark rounded-xl px-3 py-2 flex items-start gap-2 leading-relaxed">
                                <Info :size="15" :stroke-width="2.5" class="shrink-0 mt-0.5" aria-hidden="true" />
                                <span>บัญชีครูต้องรอผู้ดูแลระบบตรวจสอบและอนุมัติก่อนจึงจะสร้างห้องเรียนได้</span>
                            </p>
                        </fieldset>

                        <button type="submit"
                            class="mt-1 px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition">
                            ถัดไป: เลือกอวตาร
                        </button>
                    </form>

                    <!-- STEP 2: เลือกอวตาร -->
                    <div v-else class="flex flex-col gap-5">
                        <div class="flex flex-col gap-2.5">
                            <p class="text-[12.5px] font-semibold text-dark">เลือกอวตาร</p>
                            <AvatarPicker :model-value="selectedAvatar" @update:model-value="selectPresetAvatar" />
                        </div>

                        <div class="flex items-center gap-3" aria-hidden="true">
                            <span class="flex-1 h-0.5 bg-dark/10"></span>
                            <span class="text-[11.5px] text-gray">หรือ</span>
                            <span class="flex-1 h-0.5 bg-dark/10"></span>
                        </div>

                        <label
                            class="flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-dashed border-dark cursor-pointer hover:bg-gray-light transition focus-within:ring-2 focus-within:ring-purple-dark"
                            :class="loading && 'opacity-50 pointer-events-none'">
                            <img v-if="customAvatarPreview" :src="customAvatarPreview"
                                class="w-11 h-11 shrink-0 rounded-lg border-2 border-dark object-cover"
                                alt="ตัวอย่างรูปที่อัปโหลด" />
                            <div v-else
                                class="w-11 h-11 shrink-0 rounded-lg border-2 border-dark bg-orange flex items-center justify-center">
                                <Upload :size="18" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                            </div>
                            <div class="min-w-0 flex-1">
                                <p class="text-[13.5px] font-semibold text-dark">
                                    {{ customAvatarPreview ? 'เลือกไฟล์อื่น' : 'อัปโหลดรูปของฉัน' }}
                                </p>
                            </div>
                            <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only"
                                :disabled="loading" @change="handleCustomAvatarChange" />
                        </label>

                        <p v-if="!selectedAvatar" class="text-[12px] text-gray text-center -mt-2">
                            กรุณาเลือกอวตารหรืออัปโหลดรูปด้านบนเพื่อดำเนินการต่อ
                        </p>

                        <div class="flex flex-col min-[400px]:flex-row gap-3">
                            <button type="button" @click="goBackToForm" :disabled="loading"
                                class="flex-1 px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-white text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 transition">
                                ย้อนกลับ
                            </button>
                            <button type="button" @click="handleRegister" :disabled="!selectedAvatar || loading"
                                class="flex-1 px-6 py-3 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark font-bold shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition disabled:opacity-40 disabled:shadow-none disabled:hover:translate-y-0">
                                {{ loading ? 'กำลังสมัคร...' : 'ยืนยันสมัครสมาชิก' }}
                            </button>
                        </div>
                    </div>

                    <p v-if="errorMsg" role="alert"
                        class="error-pop text-danger-text text-[13px] text-center mt-4 bg-red-50 border-2 border-danger rounded-xl py-2.5 px-3">
                        {{ errorMsg }}
                    </p>

                    <p class="text-center text-[13px] text-gray mt-6">
                        มีบัญชีอยู่แล้ว?
                        <router-link to="/login" class="text-purple-dark font-semibold hover:underline">
                            เข้าสู่ระบบ
                        </router-link>
                    </p>
                </template>
            </div>
        </main>
    </div>
</template>
