<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import {
    User,
    Bell,
    MessageCircle,
    LogOut,
    Check,
    Camera,
    Pencil,
    ShieldCheck,
    Eye,
    EyeOff,
    AlertTriangle,
    ChevronDown,
    Palette,
    RotateCcw,
    SlidersHorizontal,
    Sun,
    Moon,
    X,
    Save,
    Type,
    Sparkles,
    Volume2,
    VolumeX,
    Laptop,
    Clock,
    MailCheck,
} from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { MIN_PASSWORD_LENGTH } from '../lib/security'
import {
    CUSTOM_THEME_ID,
    DEFAULT_CUSTOM_THEME,
    CUSTOM_THEME_STARTERS,
    isValidHexColor,
} from '../lib/themes'
import {
    FONT_SCALE_OPTIONS,
    getNotificationCategoriesForRole,
    isNotificationCategoryEnabled,
    playNotificationChime,
} from '../lib/userPreferences'
import {
    NAME_PREFIXES,
    splitNamePrefix,
    composeFirstName,
    formatFirstName,
    stripNamePrefix,
    getNameInitials,
} from '../lib/formatName'
import { useAuth } from '../composables/useAuth'
import { useTheme } from '../composables/useTheme'
import { toast } from '../composables/useToast'
import AppNavbar from '../components/AppNavbar.vue'
import LogoutModal from '../components/LogoutModal.vue'
import AvatarModal from '../components/AvatarModal.vue'
import BaseModal from '../components/BaseModal.vue'
import PasswordStrength from '../components/PasswordStrength.vue'

const route = useRoute()
const router = useRouter()
const { user, profile, updateProfile, signOut } = useAuth()
const {
    themes,
    themeId,
    customTheme,
    customThemeMeta,
    hasSavedCustom,
    displayPrefs,
    notifPrefs,
    syncingTheme,
    currentTheme,
    isDefaultTheme,
    saveThemeSelection,
    previewCustomTheme,
    cancelCustomPreview,
    saveCustomTheme,
    saveDisplayPrefs,
    saveNotifPrefs,
    resetThemeAndSync,
} = useTheme()

const showCustomEditor = ref(false)
const customDraft = ref({ ...DEFAULT_CUSTOM_THEME })
const hexInputs = ref({
    nav: DEFAULT_CUSTOM_THEME.nav,
    bg: DEFAULT_CUSTOM_THEME.bg,
    primary: DEFAULT_CUSTOM_THEME.primary,
    accent: DEFAULT_CUSTOM_THEME.accent,
})

const CUSTOM_COLOR_FIELDS = [
    { key: 'nav', label: 'แถบนำทาง (Navbar)', hint: 'สีแถบเมนูด้านบนและแถบแท็บ' },
    { key: 'bg', label: 'สีพื้นหลัง', hint: 'พื้นหลังหน้าเว็บและโทนการ์ด' },
    { key: 'primary', label: 'สีหลัก (Primary)', hint: 'แบนเนอร์ แท็บที่เลือก และไฮไลต์' },
    { key: 'accent', label: 'สีปุ่มหลัก (Accent)', hint: 'ปุ่มกดสำคัญและจุดเด่น' },
]

function syncHexInputsFromDraft(draft) {
    hexInputs.value = {
        nav: draft.nav,
        bg: draft.bg,
        primary: draft.primary,
        accent: draft.accent,
    }
}

function openCustomEditor() {
    customDraft.value = { ...customTheme.value }
    syncHexInputsFromDraft(customDraft.value)
    showCustomEditor.value = true
    previewCustomTheme(customDraft.value)
}

function closeCustomEditor() {
    showCustomEditor.value = false
    cancelCustomPreview()
}

function updateDraftColor(key, hex) {
    customDraft.value = { ...customDraft.value, [key]: hex }
    hexInputs.value = { ...hexInputs.value, [key]: hex }
    previewCustomTheme(customDraft.value)
}

function onHexInput(key, rawValue) {
    const cleaned = String(rawValue || '').trim()
    hexInputs.value = { ...hexInputs.value, [key]: cleaned }
    const withHash = cleaned.startsWith('#') ? cleaned : `#${cleaned}`
    if (isValidHexColor(withHash)) {
        customDraft.value = { ...customDraft.value, [key]: withHash.toLowerCase() }
        previewCustomTheme(customDraft.value)
    }
}

function setCustomMode(mode) {
    if (customDraft.value.mode === mode) return
    const next = {
        ...customDraft.value,
        mode,
        ...(mode === 'dark'
            ? { nav: '#0b1120', bg: '#111827' }
            : { nav: '#2d1b4e', bg: '#f4eefc' }),
    }
    customDraft.value = next
    syncHexInputsFromDraft(next)
    previewCustomTheme(next)
}

function applyCustomStarter(starter) {
    const next = {
        mode: starter.mode,
        nav: starter.nav,
        bg: starter.bg,
        primary: starter.primary,
        accent: starter.accent,
    }
    customDraft.value = next
    syncHexInputsFromDraft(next)
    previewCustomTheme(next)
}

function resetCustomDraft() {
    customDraft.value = { ...DEFAULT_CUSTOM_THEME }
    syncHexInputsFromDraft(customDraft.value)
    previewCustomTheme(customDraft.value)
}

async function handleSaveCustomTheme() {
    if (syncingTheme.value) return
    const res = await saveCustomTheme(customDraft.value, user.value?.id)
    showCustomEditor.value = false
    if (res.synced) {
        toast.success('บันทึก "ธีมของฉัน" ลงบัญชีเรียบร้อยแล้ว (ซิงก์ทุกอุปกรณ์)')
    } else if (res.missingColumn) {
        toast.success('บันทึก "ธีมของฉัน" บนเครื่องนี้แล้ว (รัน SQL user_theme_config.sql เพื่อซิงก์ข้ามเครื่อง)')
    } else {
        toast.success('บันทึก "ธีมของฉัน" เรียบร้อยแล้ว')
    }
}

async function handleClickCustomCard() {
    if (!hasSavedCustom.value) {
        openCustomEditor()
        return
    }
    if (showCustomEditor.value) {
        closeCustomEditor()
    }
    if (themeId.value === CUSTOM_THEME_ID) return
    const res = await saveThemeSelection(CUSTOM_THEME_ID, user.value?.id)
    toast.success(`เปลี่ยนเป็นธีม "${res.meta.shortName}" แล้ว`)
}

async function handleSelectTheme(id) {
    if (showCustomEditor.value) {
        closeCustomEditor()
    }
    if (id === themeId.value) return
    const res = await saveThemeSelection(id, user.value?.id)
    toast.success(`เปลี่ยนเป็นธีม "${res.meta.shortName}" แล้ว`)
}

async function handleResetTheme() {
    if (showCustomEditor.value) {
        closeCustomEditor()
    }
    if (isDefaultTheme.value) return
    const res = await resetThemeAndSync(user.value?.id)
    toast.success(`คืนค่าเป็นธีมเริ่มต้น (${res.meta.shortName}) แล้ว`)
}

// ============ การแสดงผลเพื่อการอ่าน (ขนาดตัวอักษร + ลดแอนิเมชัน) ============
async function handleSelectFontScale(scaleId) {
    if (displayPrefs.value.fontScale === scaleId) return
    await saveDisplayPrefs({ fontScale: scaleId }, user.value?.id)
    const found = FONT_SCALE_OPTIONS.find((o) => o.id === scaleId)
    toast.success(`ปรับขนาดตัวอักษรเป็น "${found?.label || scaleId}" แล้ว`)
}

async function handleToggleReduceMotion() {
    const next = !displayPrefs.value.reduceMotion
    await saveDisplayPrefs({ reduceMotion: next }, user.value?.id)
    toast.success(next ? 'เปิดโหมดลดแอนิเมชันแล้ว' : 'ปิดโหมดลดแอนิเมชันแล้ว')
}

// ============ ความปลอดภัยเพิ่มเติม (สถานะบัญชี + ออกจากระบบทุกอุปกรณ์) ============
const showGlobalLogoutModal = ref(false)
const loggingOutAll = ref(false)

function formatThaiDateTime(iso) {
    if (!iso) return '-'
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '-'
    return d.toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    })
}

const lastSignInText = computed(() => formatThaiDateTime(user.value?.last_sign_in_at))
const accountCreatedText = computed(() => {
    const iso = user.value?.created_at
    if (!iso) return '-'
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '-'
    return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
})
const emailVerified = computed(() => Boolean(user.value?.email_confirmed_at))

async function confirmGlobalSignOut() {
    if (loggingOutAll.value) return
    loggingOutAll.value = true
    try {
        const { error } = await signOut('global')
        if (error) {
            toast.error(user.value
                ? 'ออกจากระบบทุกอุปกรณ์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
                : 'ออกจากระบบบนเครื่องนี้แล้ว แต่ยังยืนยันการออกจากระบบทุกอุปกรณ์ไม่ได้')
            if (user.value) return
        } else {
            toast.success('ออกจากระบบทุกอุปกรณ์เรียบร้อยแล้ว')
        }
        showGlobalLogoutModal.value = false
        router.replace('/login')
    } finally {
        loggingOutAll.value = false
    }
}

// ============ การแจ้งเตือน: เสียง + แยกประเภทตามบทบาท ============
const roleNotifCategories = computed(() => getNotificationCategoriesForRole(profile.value?.role || 'student'))

function isCategoryOn(key) {
    return isNotificationCategoryEnabled(key, notifPrefs.value)
}

async function handleToggleNotifSound() {
    const next = !notifPrefs.value.sound
    await saveNotifPrefs({ sound: next }, user.value?.id)
    if (next) playNotificationChime()
    toast.success(next ? 'เปิดเสียงแจ้งเตือนแล้ว' : 'ปิดเสียงแจ้งเตือนแล้ว')
}

function handleTestSound() {
    const ok = playNotificationChime()
    if (!ok) {
        toast.error('เบราว์เซอร์นี้ไม่รองรับการเล่นเสียงแจ้งเตือน')
    }
}

async function handleToggleNotifCategory(key) {
    const current = Array.isArray(notifPrefs.value.mutedCategories) ? notifPrefs.value.mutedCategories : []
    const isMuted = current.includes(key)
    const nextMuted = isMuted ? current.filter((k) => k !== key) : [...current, key]
    await saveNotifPrefs({ mutedCategories: nextMuted }, user.value?.id)
    const cat = roleNotifCategories.value.find((c) => c.key === key)
    if (cat) {
        toast.success(isMuted ? `เปิดแจ้งเตือน "${cat.label}" แล้ว` : `ปิดแจ้งเตือน "${cat.label}" แล้ว`)
    }
}

const isAdmin = computed(() => profile.value?.role === 'admin')
const homePath = computed(() => {
    const role = profile.value?.role
    if (role === 'admin') return '/admin'
    if (role === 'teacher') return '/teacher'
    return '/student'
})
const homeLabel = computed(() => (isAdmin.value ? 'ผู้ดูแลระบบ' : 'หน้ารวมห้องเรียน'))
const notificationsOn = computed(() => !!profile.value?.notifications_enabled)

const breadcrumb = computed(() =>
    route.query.from === 'profile'
        ? [
            { label: homeLabel.value, to: homePath.value },
            { label: 'โปรไฟล์ของฉัน', to: '/profile' },
            { label: 'ตั้งค่า' },
        ]
        : [
            { label: homeLabel.value, to: homePath.value },
            { label: 'ตั้งค่า' },
        ]
)

// ============ หมวดใน sidebar (เก็บหมวดที่เปิดอยู่ใน URL: /settings?tab=...) ============
const tabs = [
    { key: 'account', label: 'บัญชี', icon: User, desc: 'แก้ไขรูปโปรไฟล์ ชื่อ และอีเมลของบัญชี' },
    { key: 'theme', label: 'ธีมและการแสดงผล', icon: Palette, desc: 'เลือกโทนสี ปรับขนาดตัวอักษร และการเคลื่อนไหวให้เหมาะกับสายตาของคุณ' },
    { key: 'security', label: 'ความปลอดภัย', icon: ShieldCheck, desc: 'ดูสถานะการเข้าสู่ระบบ เปลี่ยนรหัสผ่าน และจัดการเซสชันอุปกรณ์' },
    { key: 'notifications', label: 'การแจ้งเตือน', icon: Bell, desc: 'ตั้งค่าเสียงและเลือกประเภทการแจ้งเตือนที่ต้องการรับ' },
    { key: 'help', label: 'ความช่วยเหลือ', icon: MessageCircle, desc: 'พบปัญหาการใช้งาน แจ้งทีมงานได้' },
]

const activeTab = computed(() =>
    tabs.some((t) => t.key === route.query.tab) ? route.query.tab : 'account'
)
const activeMeta = computed(() => tabs.find((t) => t.key === activeTab.value))

function selectTab(key) {
    if (key === activeTab.value) return
    router.replace({ query: { ...route.query, tab: key } })
}

// ============ บัญชี (ชื่อ / นามสกุล / อีเมล) ============
const editName = ref('')
const editLastname = ref('')
const editEmail = ref('')

const saving = ref(false)
const saveError = ref('')
const saveSuccess = ref('')
const pendingEmail = ref('')

const editPrefix = ref('')
const currentName = computed(() => profile.value?.name ?? '')
const currentPrefix = computed(() => splitNamePrefix(currentName.value).prefix)
const currentFirstName = computed(() => splitNamePrefix(currentName.value).firstName)
const currentLastname = computed(() => profile.value?.lastname ?? '')
const currentEmail = computed(() => profile.value?.email ?? '')

const composedEditName = computed(() => composeFirstName(editPrefix.value, editName.value))

const isEditing = ref(false)

const nameChanged = computed(
    () =>
        formatFirstName(composedEditName.value) !== formatFirstName(currentName.value) ||
        editLastname.value.trim() !== currentLastname.value
)
const emailChanged = computed(() => editEmail.value.trim() !== currentEmail.value)
const isDirty = computed(() => isEditing.value && (nameChanged.value || emailChanged.value))

const emailValid = computed(() => /^\S+@\S+\.\S+$/.test(editEmail.value.trim()))

const nameError = computed(() => {
    if (!isEditing.value) return ''
    return !stripNamePrefix(editName.value) ? 'กรุณากรอกชื่อ' : ''
})
const lastnameError = computed(() => {
    if (!isEditing.value) return ''
    return !editLastname.value.trim() ? 'กรุณากรอกนามสกุล' : ''
})
const emailError = computed(() => {
    if (!isEditing.value) return ''
    if (!editEmail.value.trim()) return 'กรุณากรอกอีเมล'
    if (emailChanged.value && !emailValid.value) return 'รูปแบบอีเมลไม่ถูกต้อง'
    return ''
})

const canSave = computed(
    () =>
        !!profile.value &&
        isDirty.value &&
        !nameError.value &&
        !lastnameError.value &&
        !emailError.value &&
        !saving.value
)

function resetForm() {
    const { prefix, firstName } = splitNamePrefix(currentName.value)
    editPrefix.value = prefix
    editName.value = firstName
    editLastname.value = currentLastname.value
    editEmail.value = currentEmail.value
}

function startEdit() {
    if (!profile.value) return
    resetForm()
    saveError.value = ''
    saveSuccess.value = ''
    pendingEmail.value = ''
    isEditing.value = true
}

function cancelEdit() {
    isEditing.value = false
    resetForm()
    saveError.value = ''
    saveSuccess.value = ''
}

function onEditEsc() {
    if (!isDirty.value) {
        cancelEdit()
    } else {
        openDiscardModal(() => cancelEdit())
    }
}

// เติมฟอร์มเมื่อโปรไฟล์โหลดเสร็จ ตราบใดที่ยังไม่ได้อยู่ในโหมดแก้ไข
watch(
    profile,
    (p) => {
        if (p && !isEditing.value) resetForm()
    },
    { immediate: true, deep: true }
)

async function saveProfile() {
    if (!canSave.value) return

    saving.value = true
    saveError.value = ''
    saveSuccess.value = ''
    pendingEmail.value = ''

    const didNameChange = nameChanged.value
    const didEmailChange = emailChanged.value
    const newEmail = editEmail.value.trim()
    let nameSaved = false

    try {
        if (didNameChange) {
            const res = await updateProfile({
                name: composedEditName.value,
                lastname: editLastname.value.trim(),
            })
            if (res?.error) throw res.error
            nameSaved = true
            saveSuccess.value = 'บันทึกชื่อเรียบร้อยแล้ว'
        }

        if (didEmailChange) {
            const { error } = await supabase.auth.updateUser({ email: newEmail })
            if (error) throw error
            pendingEmail.value = newEmail
            editEmail.value = currentEmail.value
        }
        isEditing.value = false
        toast.success(
            didEmailChange
                ? 'ส่งลิงก์ยืนยันไปยังอีเมลใหม่แล้ว'
                : 'บันทึกข้อมูลบัญชีเรียบร้อยแล้ว'
        )
    } catch (err) {
        console.error('saveProfile error:', err)
        const rawMsg = err?.message || ''
        if (nameSaved) {
            saveError.value =
                err?.status === 429
                    ? 'บันทึกชื่อแล้ว แต่ส่งคำขอเปลี่ยนอีเมลบ่อยเกินไป กรุณารอสักครู่'
                    : /already|exists|registered/i.test(rawMsg)
                        ? 'บันทึกชื่อแล้ว แต่อีเมลใหม่นี้ถูกใช้งานแล้ว'
                        : 'บันทึกชื่อแล้ว แต่เปลี่ยนอีเมลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
        } else {
            saveSuccess.value = ''
            saveError.value =
                err?.status === 429
                    ? 'ส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่'
                    : /already|exists|registered/i.test(rawMsg)
                        ? 'อีเมลนี้ถูกใช้งานแล้ว กรุณาใช้อีเมลอื่น'
                        : 'บันทึกไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองใหม่อีกครั้ง'
        }
        toast.error(saveError.value)
    } finally {
        saving.value = false
    }
}

// ============ รูปโปรไฟล์ (จัดการผ่าน AvatarModal ด้วย v-model) ============
const showAvatarModal = ref(false)

const avatarInitials = computed(() => getNameInitials(profile.value?.name, profile.value?.lastname))

// ============ ความปลอดภัย (เปลี่ยนรหัสผ่าน) ============
const pwCurrent = ref('')
const pwNew = ref('')
const pwConfirm = ref('')
const showCurrentPw = ref(false)
const showNewPw = ref(false)
const showConfirmPw = ref(false)
const pwSaving = ref(false)
const pwError = ref('')
const pwSuccess = ref('')

const pwDirty = computed(() => !!(pwCurrent.value || pwNew.value || pwConfirm.value))

const pwNewError = computed(() => {
    if (!pwNew.value) return ''
    if (pwNew.value.length < MIN_PASSWORD_LENGTH) {
        return `รหัสผ่านใหม่ต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`
    }
    if (pwCurrent.value && pwNew.value === pwCurrent.value) {
        return 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน'
    }
    return ''
})

const pwConfirmError = computed(() => {
    if (!pwConfirm.value) return ''
    if (pwNew.value !== pwConfirm.value) return 'รหัสผ่านใหม่และการยืนยันไม่ตรงกัน'
    return ''
})

const canChangePw = computed(
    () =>
        !!pwCurrent.value &&
        pwNew.value.length >= MIN_PASSWORD_LENGTH &&
        pwNew.value === pwConfirm.value &&
        pwNew.value !== pwCurrent.value &&
        !pwSaving.value
)

function resetPwForm() {
    pwCurrent.value = ''
    pwNew.value = ''
    pwConfirm.value = ''
    showCurrentPw.value = false
    showNewPw.value = false
    showConfirmPw.value = false
}

// ออกจากหมวดนี้แล้วล้างรหัสผ่านที่พิมพ์ค้างไว้ทิ้ง
watch(activeTab, (t) => {
    if (t !== 'security') {
        resetPwForm()
        pwError.value = ''
        pwSuccess.value = ''
    }
})

async function changePassword() {
    if (!canChangePw.value) return

    pwSaving.value = true
    pwError.value = ''
    pwSuccess.value = ''

    try {
        // ใช้อีเมลจาก auth โดยตรง (ไม่พึ่ง profiles.email ที่อาจว่าง)
        const { data: userData, error: userError } = await supabase.auth.getUser()
        const authEmail = userData?.user?.email
        if (userError || !authEmail) throw userError || new Error('ไม่พบข้อมูลผู้ใช้')

        // ยืนยันรหัสผ่านปัจจุบันก่อน
        const { error: verifyError } = await supabase.auth.signInWithPassword({
            email: authEmail,
            password: pwCurrent.value,
        })
        if (verifyError) {
            if (verifyError.status === 400) {
                pwError.value = 'รหัสผ่านปัจจุบันไม่ถูกต้อง'
                return
            }
            throw verifyError
        }

        const { error } = await supabase.auth.updateUser({ password: pwNew.value })
        if (error) throw error

        resetPwForm()
        pwSuccess.value = 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว'
        toast.success('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว')
    } catch (err) {
        console.error('changePassword error:', err)
        pwError.value =
            err?.status === 429
                ? 'พยายามเปลี่ยนรหัสผ่านบ่อยเกินไป กรุณารอสักครู่'
                : 'เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
        toast.error(pwError.value)
    } finally {
        pwSaving.value = false
    }
}

// ============ การแจ้งเตือน (บันทึกทันที) ============
const savingNotif = ref(false)
const notifError = ref('')

async function toggleNotifications() {
    if (!profile.value || savingNotif.value) return

    const nextValue = !notificationsOn.value
    notifError.value = ''
    savingNotif.value = true
    try {
        const res = await updateProfile({ notifications_enabled: nextValue })
        if (res?.error) {
            console.error('toggleNotifications error:', res.error)
            notifError.value = 'บันทึกการตั้งค่าไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
            toast.error(notifError.value)
        } else {
            toast.success(nextValue ? 'เปิดการแจ้งเตือนแล้ว' : 'ปิดการแจ้งเตือนแล้ว')
        }
    } catch (err) {
        console.error('toggleNotifications unexpected error:', err)
        notifError.value = 'บันทึกการตั้งค่าไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
        toast.error(notifError.value)
    } finally {
        savingNotif.value = false
    }
}

// ============ ติดต่อเจ้าหน้าที่ ============
const SUPPORT_EMAIL = 'support@example.com' // TODO: เปลี่ยนเป็นอีเมลจริง

function contactStaff() {
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('ติดต่อเจ้าหน้าที่')}`
}

// ============ กันออกเมื่อมีข้อมูลที่ยังไม่ได้บันทึก ============
const hasUnsavedChanges = computed(() => !!user.value && (isDirty.value || pwDirty.value))
const showDiscardModal = ref(false)
let pendingDiscardCallback = null
let pendingNavResolve = null

function openDiscardModal(onConfirm) {
    pendingDiscardCallback = onConfirm
    showDiscardModal.value = true
}

function confirmDiscard() {
    showDiscardModal.value = false
    if (pendingDiscardCallback) {
        const cb = pendingDiscardCallback
        pendingDiscardCallback = null
        cb()
    }
    if (pendingNavResolve) {
        const resolve = pendingNavResolve
        pendingNavResolve = null
        isEditing.value = false
        resetForm()
        resetPwForm()
        resolve(true)
    }
}

function cancelDiscard() {
    showDiscardModal.value = false
    pendingDiscardCallback = null
    if (pendingNavResolve) {
        const resolve = pendingNavResolve
        pendingNavResolve = null
        resolve(false)
    }
}

function onBeforeUnload(e) {
    if (!hasUnsavedChanges.value) return
    e.preventDefault()
    e.returnValue = ''
}

onBeforeRouteLeave(() => {
    if (!hasUnsavedChanges.value) return true
    return new Promise((resolve) => {
        pendingNavResolve = resolve
        showDiscardModal.value = true
    })
})

onMounted(() => {
    window.addEventListener('beforeunload', onBeforeUnload)
})

onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', onBeforeUnload)
    if (showCustomEditor.value) {
        cancelCustomPreview()
    }
})

watch(activeTab, (tab) => {
    if (tab !== 'theme' && showCustomEditor.value) {
        closeCustomEditor()
    }
})

// ============ ออกจากระบบ (ตัว modal จัดการเองใน LogoutModal.vue) ============
const showLogoutModal = ref(false)

const inputBaseClass = `w-full min-w-0 px-3.5 py-2.5 rounded-xl border-2 bg-white text-[13.5px] text-dark
    outline-none focus:bg-gray-light transition`
</script>

<template>
    <div class="bg-gray-light min-h-screen font-mitr">
        <AppNavbar :show-search="false" :breadcrumb="breadcrumb" />

        <div class="max-w-[960px] mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col lg:flex-row gap-5 lg:gap-6 items-start">

            <!-- ============ Sidebar หมวดตั้งค่า ============ -->
            <aside class="w-full lg:w-[240px] shrink-0">
                <div class="relative md:hidden">
                    <component :is="activeMeta.icon" :size="18" :stroke-width="2.5" aria-hidden="true"
                        class="absolute top-1/2 -translate-y-1/2 left-4 pointer-events-none" />
                    <select aria-label="หมวดการตั้งค่า" :value="activeTab" @change="selectTab($event.target.value)"
                        class="appearance-none w-full min-h-[48px] px-11 py-2.5 bg-white border-3 border-dark rounded-xl shadow-offset-sm text-dark text-base font-semibold">
                        <option v-for="t in tabs" :key="t.key" :value="t.key">
                            {{ t.label }}{{ t.key === 'account' && isDirty ? ' *' : '' }}
                        </option>
                    </select>
                    <ChevronDown :size="18" :stroke-width="2.5" aria-hidden="true"
                        class="absolute top-1/2 -translate-y-1/2 right-4 pointer-events-none" />
                </div>
                <nav aria-label="หมวดการตั้งค่า"
                    class="hidden md:flex lg:flex-col gap-1 bg-white border-3 border-dark rounded-2xl shadow-offset p-2">

                    <button v-for="t in tabs" :key="t.key" type="button" @click="selectTab(t.key)"
                        :aria-current="activeTab === t.key ? 'page' : undefined"
                        class="flex flex-1 flex-col lg:flex-row items-center gap-1 lg:gap-2.5 px-2 lg:px-3.5 py-2.5
                               min-h-[44px] rounded-xl font-semibold text-[13.5px] text-center lg:text-left transition"
                        :class="activeTab === t.key
                            ? 'bg-dark text-white'
                            : 'text-dark hover:bg-dark/15'">
                        <component :is="t.icon" :size="16" :stroke-width="2.5" aria-hidden="true" class="shrink-0" />
                        <span class="flex-1">{{ t.label }}</span>

                        <!-- จุดบอกว่ามีข้อมูลที่ยังไม่ได้บันทึกในหมวดบัญชี -->
                        <span v-if="t.key === 'account' && isDirty && activeTab !== 'account'"
                            class="w-2.5 h-2.5 rounded-full bg-orange border-2 border-dark"
                            aria-label="มีการแก้ไขที่ยังไม่ได้บันทึก"></span>
                    </button>

                    <div class="hidden lg:block h-0.5 bg-dark/10 my-1 mx-2" aria-hidden="true"></div>

                    <!-- Desktop Logout -->
                    <button type="button" @click="showLogoutModal = true"
                        class="hidden lg:flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] rounded-xl text-danger-text font-semibold text-[13.5px]
                               whitespace-nowrap text-left hover:bg-red-100 transition">
                        <LogOut :size="16" :stroke-width="2.5" aria-hidden="true" class="shrink-0" />
                        ออกจากระบบ
                    </button>
                </nav>
            </aside>

            <!-- ============ เนื้อหาของหมวดที่เลือก ============ -->
            <main class="flex-1 min-w-0 w-full flex flex-col gap-4">
                <section class="w-full bg-white border-3 border-dark rounded-2xl shadow-offset p-4 sm:p-6">

                    <header class="pb-4 mb-5 border-b-2 border-dark/10">
                        <h1 class="font-mali font-bold text-[18px] sm:text-[20px] text-dark">{{ activeMeta.label }}</h1>
                        <p class="text-[12.5px] sm:text-[13px] text-gray mt-1">{{ activeMeta.desc }}</p>
                    </header>

                    <!-- ---------- บัญชี ---------- -->
                    <div v-if="activeTab === 'account'" class="flex flex-col gap-4 max-w-[520px]">

                        <!-- รูปโปรไฟล์ -->
                        <div class="flex items-center gap-4 pb-2">
                            <div class="w-16 h-16 shrink-0 rounded-full border-3 border-dark overflow-hidden bg-purple-light
                                        flex items-center justify-center font-mali font-bold text-lg text-dark">
                                <img v-if="profile?.img" :src="profile.img" class="w-full h-full object-cover"
                                    :alt="profile?.name ? `รูปโปรไฟล์ ${profile.name}` : 'รูปโปรไฟล์'" />
                                <span v-else aria-hidden="true">{{ avatarInitials }}</span>
                            </div>

                            <div class="flex flex-col gap-1.5 min-w-0">
                                <button type="button" :disabled="!profile" @click="showAvatarModal = true"
                                    class="inline-flex items-center gap-1.5 self-start px-4 py-2 min-h-[40px] rounded-xl border-2 border-dark bg-white
                                           text-dark text-[13px] font-bold shadow-offset-xs hover:bg-gray-light hover:-translate-y-0.5
                                           disabled:opacity-50 disabled:pointer-events-none transition">
                                    <Camera :size="15" :stroke-width="2.5" aria-hidden="true" />
                                    เปลี่ยนรูปโปรไฟล์
                                </button>
                                <p class="text-[11.5px] text-gray">เลือกอวตาร หรืออัปโหลดรูปของคุณเอง</p>
                            </div>
                        </div>

                        <!-- ===== โหมดดูข้อมูล ===== -->
                        <template v-if="!isEditing">
                            <dl class="flex flex-col border-2 border-dark rounded-xl divide-y-2 divide-dark/10 [overflow-wrap:anywhere]">
                                <div class="px-4 py-3">
                                    <dt class="text-[12px] text-gray">คำนำหน้า</dt>
                                    <dd class="text-[14.5px] font-semibold text-dark">{{ currentPrefix || '-' }}</dd>
                                </div>
                                <div class="px-4 py-3">
                                    <dt class="text-[12px] text-gray">ชื่อ</dt>
                                    <dd class="text-[14.5px] font-semibold text-dark">{{ currentFirstName || '-' }}</dd>
                                </div>
                                <div class="px-4 py-3">
                                    <dt class="text-[12px] text-gray">นามสกุล</dt>
                                    <dd class="text-[14.5px] font-semibold text-dark">{{ currentLastname || '-' }}</dd>
                                </div>
                                <div class="px-4 py-3">
                                    <dt class="text-[12px] text-gray">อีเมล</dt>
                                    <dd class="text-[14.5px] font-semibold text-dark break-all">{{ currentEmail || '-' }}</dd>
                                </div>
                            </dl>

                            <div role="status" class="flex flex-col gap-2 empty:hidden">
                                <p v-if="saveSuccess"
                                    class="text-[12.5px] font-semibold text-green-dark inline-flex items-center gap-1.5">
                                    <Check :size="14" :stroke-width="3" aria-hidden="true" />
                                    {{ saveSuccess }}
                                </p>
                                <p v-if="pendingEmail"
                                    class="text-[12.5px] text-dark border-2 border-dark rounded-xl bg-purple-light px-3.5 py-2.5">
                                    ส่งลิงก์ยืนยันไปที่ <span class="font-semibold break-all">{{ pendingEmail }}</span> แล้ว
                                    กรุณาเปิดอีเมลเพื่อยืนยันการเปลี่ยน
                                </p>
                            </div>

                            <div>
                                <button type="button" @click="startEdit" :disabled="!profile"
                                    class="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark text-[13px] font-bold
                                           shadow-offset-sm hover:-translate-y-0.5
                                           active:translate-y-0.5 active:shadow-none
                                           disabled:opacity-40 disabled:shadow-none disabled:pointer-events-none transition">
                                    <Pencil :size="14" :stroke-width="2.5" aria-hidden="true" />
                                    แก้ไขข้อมูล
                                </button>
                            </div>
                        </template>

                        <!-- ===== โหมดแก้ไข ===== -->
                        <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="saveProfile" @keydown.esc="onEditEsc">

                            <div class="grid grid-cols-1 min-[420px]:grid-cols-[116px_minmax(0,1fr)] sm:grid-cols-[120px_minmax(0,1fr)_minmax(0,1fr)] gap-3 items-start">
                                <div class="flex flex-col gap-1.5">
                                    <label for="settings-prefix" class="text-[12.5px] font-semibold text-dark whitespace-nowrap">คำนำหน้า</label>
                                    <div class="relative">
                                        <select id="settings-prefix" v-model="editPrefix"
                                            class="w-full h-[44px] pl-3 pr-8 rounded-xl border-2 border-dark bg-white text-[13.5px] outline-none focus:bg-gray-light transition appearance-none cursor-pointer"
                                            :class="editPrefix ? 'text-dark' : 'text-gray'">
                                            <option value="">ไม่ระบุ</option>
                                            <option v-for="p in NAME_PREFIXES" :key="p" :value="p" class="text-dark">
                                                {{ p }}
                                            </option>
                                        </select>
                                        <ChevronDown :size="16" :stroke-width="2.5" aria-hidden="true"
                                            class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-dark" />
                                    </div>
                                </div>

                                <div class="flex flex-col gap-1.5">
                                    <label for="settings-name" class="text-[12.5px] font-semibold text-dark">ชื่อ</label>
                                    <input id="settings-name" v-model="editName" type="text" placeholder="ชื่อ"
                                        autocomplete="given-name"
                                        :aria-invalid="!!nameError"
                                        :aria-describedby="nameError ? 'settings-name-err' : undefined"
                                        :class="[inputBaseClass, 'h-[44px]', nameError ? 'border-danger' : 'border-dark']" />
                                    <p v-if="nameError" id="settings-name-err" role="alert"
                                        class="text-[12px] text-danger-text font-medium">{{ nameError }}</p>
                                </div>

                                <div class="min-[420px]:col-span-2 sm:col-span-1 flex flex-col gap-1.5">
                                    <label for="settings-lastname" class="text-[12.5px] font-semibold text-dark">นามสกุล</label>
                                    <input id="settings-lastname" v-model="editLastname" type="text" placeholder="นามสกุล"
                                        autocomplete="family-name"
                                        :aria-invalid="!!lastnameError"
                                        :aria-describedby="lastnameError ? 'settings-lastname-err' : undefined"
                                        :class="[inputBaseClass, 'h-[44px]', lastnameError ? 'border-danger' : 'border-dark']" />
                                    <p v-if="lastnameError" id="settings-lastname-err" role="alert"
                                        class="text-[12px] text-danger-text font-medium">{{ lastnameError }}</p>
                                </div>
                            </div>

                            <div class="flex flex-col gap-1.5">
                                <label for="settings-email" class="text-[12.5px] font-semibold text-dark">อีเมล</label>
                                <input id="settings-email" v-model="editEmail" type="email" placeholder="you@example.com"
                                    autocomplete="email"
                                    :aria-invalid="!!emailError"
                                    :aria-describedby="emailError ? 'settings-email-err' : 'settings-email-hint'"
                                    :class="[inputBaseClass, emailError ? 'border-danger' : 'border-dark']" />
                                <p v-if="emailError" id="settings-email-err" role="alert"
                                    class="text-[12px] text-danger-text font-medium">{{ emailError }}</p>
                                <p v-else id="settings-email-hint" class="text-[11.5px] text-gray">
                                    หากเปลี่ยนอีเมล ระบบจะส่งลิงก์ยืนยันไปยังอีเมลใหม่ก่อนมีผล
                                </p>
                            </div>

                            <div role="alert" v-if="saveError"
                                class="text-[12.5px] text-danger-text bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2.5">
                                {{ saveError }}
                            </div>

                            <div class="flex flex-col sm:flex-row gap-3">
                                <button type="button" @click="cancelEdit" :disabled="saving"
                                    class="flex-1 px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-white text-dark text-[13px] font-bold hover:bg-gray-light disabled:opacity-50 transition">
                                    ยกเลิก
                                </button>
                                <button type="submit" :disabled="!canSave"
                                    class="flex-1 px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark text-[13px] font-bold
                                           shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none
                                           transition disabled:opacity-40 disabled:shadow-none disabled:hover:translate-y-0">
                                    {{ saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูล' }}
                                </button>
                            </div>
                        </form>
                    </div>

                    <!-- ---------- ธีมสี ---------- -->
                    <div v-else-if="activeTab === 'theme'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between gap-3 flex-wrap bg-gray-light border-2 border-dark rounded-xl px-4 py-3">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <span
                                    class="w-7 h-7 shrink-0 rounded-lg border-2 border-dark flex items-center justify-center"
                                    :style="{ backgroundColor: currentTheme.preview.primaryLight }"
                                    aria-hidden="true">
                                    <span class="w-3 h-3 rounded-full border border-dark"
                                        :style="{ backgroundColor: currentTheme.preview.accent }"></span>
                                </span>
                                <div class="min-w-0">
                                    <p class="text-[11.5px] text-gray leading-tight">ธีมที่กำลังใช้งาน</p>
                                    <p class="text-[14px] font-bold text-dark truncate">{{ currentTheme.name }}</p>
                                </div>
                            </div>

                            <button v-if="!isDefaultTheme" type="button" @click="handleResetTheme"
                                class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl border-2 border-dark bg-white text-dark text-[12px] font-bold shadow-offset-xs hover:bg-purple-light/40 hover:-translate-y-0.5 transition">
                                <RotateCcw :size="13" :stroke-width="2.5" aria-hidden="true" />
                                คืนค่าเริ่มต้น
                            </button>
                        </div>

                        <div role="radiogroup" aria-label="เลือกธีมสีของเว็บไซต์"
                            class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <button v-for="t in themes" :key="t.id" type="button"
                                role="radio" :aria-checked="themeId === t.id && !showCustomEditor"
                                @click="handleSelectTheme(t.id)"
                                class="group text-left rounded-2xl border-3 bg-white p-3.5 flex flex-col gap-3 transition"
                                :class="themeId === t.id && !showCustomEditor
                                    ? 'border-dark shadow-offset -translate-y-0.5 ring-2 ring-purple-dark ring-offset-2'
                                    : 'border-dark/35 hover:border-dark hover:shadow-offset-sm hover:-translate-y-0.5'">

                                <!-- พรีวิวหน้าตาจิ๋วของแต่ละธีม -->
                                <div class="w-full rounded-xl border-2 overflow-hidden flex flex-col"
                                    :style="{ borderColor: t.preview.border, backgroundColor: t.preview.bg }"
                                    aria-hidden="true">
                                    <!-- Mini Navbar -->
                                    <div class="h-5 px-2.5 flex items-center justify-between"
                                        :style="{ backgroundColor: t.preview.nav }">
                                        <span class="flex items-center gap-1">
                                            <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: t.preview.accent }"></span>
                                            <span class="w-8 h-1.5 rounded-full bg-white/85"></span>
                                        </span>
                                        <span class="flex items-center gap-1">
                                            <span class="w-4 h-1.5 rounded-full bg-white/40"></span>
                                            <span class="w-2.5 h-2.5 rounded-full border border-white/60" :style="{ backgroundColor: t.preview.primaryLight }"></span>
                                        </span>
                                    </div>

                                    <!-- Mini Hero Banner -->
                                    <div class="h-6 px-2.5 flex items-center justify-between border-b"
                                        :style="{
                                            background: `linear-gradient(135deg, ${t.preview.primaryLight} 0%, ${t.preview.primary} 100%)`,
                                            borderColor: t.preview.border,
                                        }">
                                        <span class="w-16 h-2 rounded-full" :style="{ backgroundColor: t.preview.ink, opacity: 0.78 }"></span>
                                        <span class="w-8 h-3 rounded-full border"
                                            :style="{ backgroundColor: t.preview.surface, borderColor: t.preview.border }"></span>
                                    </div>

                                    <!-- Mini Content Area -->
                                    <div class="p-2.5 grid grid-cols-3 gap-2">
                                        <div class="col-span-2 rounded-lg border p-2 flex flex-col gap-1.5"
                                            :style="{
                                                backgroundColor: t.preview.surface,
                                                borderColor: t.preview.border,
                                                boxShadow: `2px 2px 0 ${t.preview.border}`,
                                            }">
                                            <span class="w-3/4 h-1.5 rounded-full" :style="{ backgroundColor: t.preview.ink, opacity: 0.78 }"></span>
                                            <span class="w-1/2 h-1.5 rounded-full" :style="{ backgroundColor: t.preview.primaryDark, opacity: 0.65 }"></span>
                                            <span class="mt-0.5 inline-flex items-center gap-1">
                                                <span class="w-10 h-3 rounded-md border"
                                                    :style="{ backgroundColor: t.preview.accent, borderColor: t.preview.border }"></span>
                                                <span class="w-7 h-3 rounded-md border"
                                                    :style="{ backgroundColor: t.preview.primaryLight, borderColor: t.preview.border }"></span>
                                            </span>
                                        </div>
                                        <div class="rounded-lg border p-2 flex flex-col justify-between"
                                            :style="{
                                                backgroundColor: t.preview.primaryLight,
                                                borderColor: t.preview.border,
                                                boxShadow: `2px 2px 0 ${t.preview.border}`,
                                            }">
                                            <span class="w-full h-1.5 rounded-full" :style="{ backgroundColor: t.preview.ink, opacity: 0.65 }"></span>
                                            <span class="w-4 h-4 rounded-full border self-end"
                                                :style="{ backgroundColor: t.preview.accent, borderColor: t.preview.border }"></span>
                                        </div>
                                    </div>
                                </div>

                                <!-- ชื่อธีม + ป้ายสถานะ + แถบสี -->
                                <div class="flex flex-col gap-1.5 flex-1">
                                    <div class="flex items-start justify-between gap-2">
                                        <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                            <span class="font-mali font-bold text-[14.5px] text-dark leading-snug">
                                                {{ t.name }}
                                            </span>
                                            <span v-if="t.isDefault"
                                                class="px-2 py-0.5 rounded-full border border-dark/30 bg-gray-light text-[10.5px] font-bold text-gray">
                                                ค่าเริ่มต้น
                                            </span>
                                            <span v-else-if="t.isDark"
                                                class="px-2 py-0.5 rounded-full border border-dark/30 bg-purple-light text-[10.5px] font-bold text-dark">
                                                โหมดมืด
                                            </span>
                                        </div>

                                        <span v-if="themeId === t.id && !showCustomEditor"
                                            class="w-6 h-6 shrink-0 rounded-full border-2 border-dark bg-orange text-dark flex items-center justify-center"
                                            aria-label="ธีมที่เลือกอยู่">
                                            <Check :size="13" :stroke-width="3.5" aria-hidden="true" />
                                        </span>
                                        <span v-else
                                            class="w-6 h-6 shrink-0 rounded-full border-2 border-dark/30 bg-white group-hover:border-dark transition"
                                            aria-hidden="true"></span>
                                    </div>

                                    <p class="text-[12px] text-gray leading-relaxed">{{ t.desc }}</p>

                                    <div class="flex items-center justify-between gap-2 mt-auto pt-1.5">
                                        <div class="flex items-center gap-1.5" aria-hidden="true">
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: t.preview.nav }" title="แถบนำทาง"></span>
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: t.preview.bg }" title="พื้นหลัง"></span>
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: t.preview.surface }" title="พื้นการ์ด"></span>
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: t.preview.primary }" title="สีหลัก"></span>
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: t.preview.accent }" title="สีเน้นหลัก"></span>
                                        </div>
                                        <span v-if="themeId === t.id && !showCustomEditor" class="text-[11px] font-bold text-purple-dark">
                                            กำลังใช้งาน
                                        </span>
                                    </div>
                                </div>
                            </button>

                            <!-- การ์ดที่ 6: ธีมกำหนดสีเอง (1 ธีมส่วนตัว เก็บในบัญชี Supabase) -->
                            <div
                                role="radio" :aria-checked="themeId === CUSTOM_THEME_ID || showCustomEditor"
                                tabindex="0"
                                @click="handleClickCustomCard"
                                @keydown.enter.prevent="handleClickCustomCard"
                                @keydown.space.prevent="handleClickCustomCard"
                                class="group cursor-pointer text-left rounded-2xl border-3 bg-white p-3.5 flex flex-col gap-3 transition"
                                :class="(themeId === CUSTOM_THEME_ID || showCustomEditor)
                                    ? 'border-dark shadow-offset -translate-y-0.5 ring-2 ring-purple-dark ring-offset-2'
                                    : 'border-dark/35 hover:border-dark hover:shadow-offset-sm hover:-translate-y-0.5'">

                                <!-- พรีวิวหน้าตาจิ๋วของธีมกำหนดเอง (อัปเดตสดขณะแต่งสี) -->
                                <div class="w-full rounded-xl border-2 overflow-hidden flex flex-col"
                                    :style="{ borderColor: customThemeMeta.preview.border, backgroundColor: customThemeMeta.preview.bg }"
                                    aria-hidden="true">
                                    <div class="h-5 px-2.5 flex items-center justify-between"
                                        :style="{ backgroundColor: customThemeMeta.preview.nav }">
                                        <span class="flex items-center gap-1">
                                            <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: customThemeMeta.preview.accent }"></span>
                                            <span class="w-8 h-1.5 rounded-full bg-white/85"></span>
                                        </span>
                                        <span class="flex items-center gap-1">
                                            <span class="w-4 h-1.5 rounded-full bg-white/40"></span>
                                            <span class="w-2.5 h-2.5 rounded-full border border-white/60" :style="{ backgroundColor: customThemeMeta.preview.primaryLight }"></span>
                                        </span>
                                    </div>

                                    <div class="h-6 px-2.5 flex items-center justify-between border-b"
                                        :style="{
                                            background: `linear-gradient(135deg, ${customThemeMeta.preview.primaryLight} 0%, ${customThemeMeta.preview.primary} 100%)`,
                                            borderColor: customThemeMeta.preview.border,
                                        }">
                                        <span class="w-16 h-2 rounded-full" :style="{ backgroundColor: customThemeMeta.preview.ink, opacity: 0.78 }"></span>
                                        <span class="w-8 h-3 rounded-full border"
                                            :style="{ backgroundColor: customThemeMeta.preview.surface, borderColor: customThemeMeta.preview.border }"></span>
                                    </div>

                                    <div class="p-2.5 grid grid-cols-3 gap-2">
                                        <div class="col-span-2 rounded-lg border p-2 flex flex-col gap-1.5"
                                            :style="{
                                                backgroundColor: customThemeMeta.preview.surface,
                                                borderColor: customThemeMeta.preview.border,
                                                boxShadow: `2px 2px 0 ${customThemeMeta.preview.border}`,
                                            }">
                                            <span class="w-3/4 h-1.5 rounded-full" :style="{ backgroundColor: customThemeMeta.preview.ink, opacity: 0.78 }"></span>
                                            <span class="w-1/2 h-1.5 rounded-full" :style="{ backgroundColor: customThemeMeta.preview.primaryDark, opacity: 0.65 }"></span>
                                            <span class="mt-0.5 inline-flex items-center gap-1">
                                                <span class="w-10 h-3 rounded-md border"
                                                    :style="{ backgroundColor: customThemeMeta.preview.accent, borderColor: customThemeMeta.preview.border }"></span>
                                                <span class="w-7 h-3 rounded-md border"
                                                    :style="{ backgroundColor: customThemeMeta.preview.primaryLight, borderColor: customThemeMeta.preview.border }"></span>
                                            </span>
                                        </div>
                                        <div class="rounded-lg border p-2 flex flex-col justify-between"
                                            :style="{
                                                backgroundColor: customThemeMeta.preview.primaryLight,
                                                borderColor: customThemeMeta.preview.border,
                                                boxShadow: `2px 2px 0 ${customThemeMeta.preview.border}`,
                                            }">
                                            <span class="w-full h-1.5 rounded-full" :style="{ backgroundColor: customThemeMeta.preview.ink, opacity: 0.65 }"></span>
                                            <span class="w-4 h-4 rounded-full border self-end"
                                                :style="{ backgroundColor: customThemeMeta.preview.accent, borderColor: customThemeMeta.preview.border }"></span>
                                        </div>
                                    </div>
                                </div>

                                <div class="flex flex-col gap-1.5 flex-1">
                                    <div class="flex items-start justify-between gap-2">
                                        <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                            <span class="font-mali font-bold text-[14.5px] text-dark leading-snug">
                                                ธีมของฉัน (กำหนดสีเอง)
                                            </span>
                                            <span class="px-2 py-0.5 rounded-full border border-dark/30 bg-purple-light text-[10.5px] font-bold text-dark">
                                                {{ customThemeMeta.isDark ? 'กำหนดเอง · มืด' : 'กำหนดเอง' }}
                                            </span>
                                        </div>

                                        <span v-if="themeId === CUSTOM_THEME_ID && !showCustomEditor"
                                            class="w-6 h-6 shrink-0 rounded-full border-2 border-dark bg-orange text-dark flex items-center justify-center"
                                            aria-label="ธีมที่เลือกอยู่">
                                            <Check :size="13" :stroke-width="3.5" aria-hidden="true" />
                                        </span>
                                        <span v-else
                                            class="w-6 h-6 shrink-0 rounded-full border-2 border-dark/30 bg-white group-hover:border-dark transition"
                                            aria-hidden="true"></span>
                                    </div>

                                    <p class="text-[12px] text-gray leading-relaxed">
                                        เลือกโหมดสว่าง/มืดและแต่งสีหลักได้เอง 4 จุด เซฟเก็บไว้ในบัญชีใช้ได้ทุกเครื่อง
                                    </p>

                                    <div class="flex items-center justify-between gap-2 mt-auto pt-1.5 flex-wrap">
                                        <div class="flex items-center gap-1.5" aria-hidden="true">
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: customThemeMeta.preview.nav }" title="แถบนำทาง"></span>
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: customThemeMeta.preview.bg }" title="พื้นหลัง"></span>
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: customThemeMeta.preview.primary }" title="สีหลัก"></span>
                                            <span class="w-4 h-4 rounded-full border border-dark/60" :style="{ backgroundColor: customThemeMeta.preview.accent }" title="สีปุ่มหลัก"></span>
                                        </div>

                                        <button type="button"
                                            @click.stop="showCustomEditor ? closeCustomEditor() : openCustomEditor()"
                                            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border-2 border-dark bg-white text-[11.5px] font-bold text-dark
                                                   shadow-offset-xs hover:bg-purple-light/40 transition">
                                            <SlidersHorizontal :size="12" :stroke-width="2.5" aria-hidden="true" />
                                            {{ showCustomEditor ? 'ปิดตัวปรับแต่ง' : (hasSavedCustom ? 'ปรับแต่งสี' : 'สร้างธีมของฉัน') }}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- ========== แผงปรับแต่งธีมของฉัน (พรีวิวสดทันที) ========== -->
                        <div v-if="showCustomEditor"
                            class="rounded-2xl border-3 border-dark bg-gray-light p-4 sm:p-5 flex flex-col gap-4">
                            <div class="flex items-start justify-between gap-3">
                                <div class="min-w-0">
                                    <h3 class="font-mali font-bold text-[15.5px] text-dark flex items-center gap-2 flex-wrap">
                                        ปรับแต่งธีมของฉัน
                                        <span class="px-2 py-0.5 rounded-full border border-dark/30 bg-accent-soft text-[11px] font-bold text-dark">
                                            พรีวิวสด
                                        </span>
                                    </h3>
                                    <p class="text-[12px] text-gray mt-0.5">
                                        ระบบจะปรับสีตัวอักษรและเฉดอ่อนให้อ่านชัดอัตโนมัติ กด "บันทึกธีมของฉัน" เพื่อเซฟลงบัญชี
                                    </p>
                                </div>
                                <button type="button" @click="closeCustomEditor" aria-label="ปิดและยกเลิกพรีวิว"
                                    class="w-8 h-8 shrink-0 rounded-xl border-2 border-dark bg-white text-dark flex items-center justify-center hover:bg-purple-light/40 transition">
                                    <X :size="14" :stroke-width="3" />
                                </button>
                            </div>

                            <!-- เลือกโหมดสว่าง / โหมดมืด -->
                            <div class="flex flex-col gap-1.5">
                                <span class="text-[12.5px] font-bold text-dark">โหมดความสว่าง</span>
                                <div class="grid grid-cols-2 gap-2.5 max-w-sm">
                                    <button type="button" @click="setCustomMode('light')"
                                        class="min-h-[42px] px-3.5 py-2 rounded-xl border-2 font-bold text-[13px] inline-flex items-center justify-center gap-2 transition"
                                        :class="customDraft.mode === 'light'
                                            ? 'border-dark bg-orange text-dark shadow-offset-xs'
                                            : 'border-dark/30 bg-white text-dark hover:border-dark'">
                                        <Sun :size="15" :stroke-width="2.5" aria-hidden="true" />
                                        โหมดสว่าง
                                    </button>
                                    <button type="button" @click="setCustomMode('dark')"
                                        class="min-h-[42px] px-3.5 py-2 rounded-xl border-2 font-bold text-[13px] inline-flex items-center justify-center gap-2 transition"
                                        :class="customDraft.mode === 'dark'
                                            ? 'border-dark bg-orange text-dark shadow-offset-xs'
                                            : 'border-dark/30 bg-white text-dark hover:border-dark'">
                                        <Moon :size="15" :stroke-width="2.5" aria-hidden="true" />
                                        โหมดมืด
                                    </button>
                                </div>
                            </div>

                            <!-- ตัวเลือก 4 สีหลัก -->
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div v-for="field in CUSTOM_COLOR_FIELDS" :key="field.key"
                                    class="rounded-xl border-2 border-dark/30 bg-white p-3 flex items-center gap-3">
                                    <label :for="`custom-color-${field.key}`"
                                        class="relative w-11 h-11 shrink-0 rounded-xl border-2 border-dark overflow-hidden cursor-pointer shadow-offset-xs"
                                        :style="{ backgroundColor: customDraft[field.key] }">
                                        <input :id="`custom-color-${field.key}`" type="color"
                                            :value="customDraft[field.key]"
                                            @input="updateDraftColor(field.key, $event.target.value)"
                                            :aria-label="`เลือก${field.label}`"
                                            class="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                                    </label>
                                    <div class="min-w-0 flex-1 flex flex-col gap-1">
                                        <span class="text-[12.5px] font-bold text-dark leading-tight">{{ field.label }}</span>
                                        <span class="text-[11px] text-gray truncate">{{ field.hint }}</span>
                                        <input type="text"
                                            :value="hexInputs[field.key]"
                                            @input="onHexInput(field.key, $event.target.value)"
                                            maxlength="7"
                                            spellcheck="false"
                                            :aria-label="`โค้ดสี HEX ของ${field.label}`"
                                            class="w-24 px-2 py-0.5 rounded-md border border-dark/30 bg-gray-light font-mono text-[11.5px] font-semibold uppercase text-dark outline-none focus:border-dark" />
                                    </div>
                                </div>
                            </div>

                            <!-- โทนสีตั้งต้นด่วน -->
                            <div class="flex flex-col gap-1.5">
                                <span class="text-[12px] font-bold text-gray">ลองเริ่มจากโทนสีแนะนำแล้วปรับต่อได้:</span>
                                <div class="flex flex-wrap gap-2">
                                    <button v-for="s in CUSTOM_THEME_STARTERS" :key="s.label" type="button"
                                        @click="applyCustomStarter(s)"
                                        class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 border-dark/30 bg-white text-[12px] font-semibold text-dark hover:border-dark hover:bg-purple-light/40 transition">
                                        <span class="flex items-center -space-x-1" aria-hidden="true">
                                            <span class="w-3.5 h-3.5 rounded-full border border-dark" :style="{ backgroundColor: s.nav }"></span>
                                            <span class="w-3.5 h-3.5 rounded-full border border-dark" :style="{ backgroundColor: s.primary }"></span>
                                            <span class="w-3.5 h-3.5 rounded-full border border-dark" :style="{ backgroundColor: s.accent }"></span>
                                        </span>
                                        {{ s.label }}
                                    </button>
                                </div>
                            </div>

                            <!-- ปุ่มบันทึก / ยกเลิก -->
                            <div class="flex items-center justify-between gap-2.5 pt-2 border-t-2 border-dark/15 flex-wrap">
                                <button type="button" @click="resetCustomDraft" :disabled="syncingTheme"
                                    class="text-[12px] font-semibold text-gray hover:text-dark hover:underline transition">
                                    คืนค่าสีตั้งต้น
                                </button>

                                <div class="flex items-center gap-2 ml-auto">
                                    <button type="button" @click="closeCustomEditor" :disabled="syncingTheme"
                                        class="px-4 py-2 min-h-[40px] rounded-xl border-2 border-dark bg-white text-dark text-[13px] font-semibold hover:bg-gray-light transition disabled:opacity-50">
                                        ยกเลิก
                                    </button>
                                    <button type="button" @click="handleSaveCustomTheme" :disabled="syncingTheme"
                                        class="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl border-2 border-dark bg-orange text-dark text-[13px] font-bold
                                               shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-50">
                                        <Save :size="14" :stroke-width="2.5" aria-hidden="true" />
                                        {{ syncingTheme ? 'กำลังบันทึก...' : 'บันทึกธีมของฉัน' }}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <!-- ========== การแสดงผลและการอ่าน (Accessibility) ========== -->
                        <div class="pt-5 mt-1 border-t-2 border-dark/15 flex flex-col gap-4">
                            <div>
                                <h3 class="font-mali font-bold text-[15.5px] text-dark flex items-center gap-2">
                                    <Type :size="16" :stroke-width="2.5" aria-hidden="true" />
                                    การแสดงผลและการอ่าน
                                </h3>
                                <p class="text-[12px] text-gray mt-0.5">
                                    ปรับขนาดตัวอักษรและการเคลื่อนไหวของหน้าเว็บให้สบายตาในทุกอุปกรณ์
                                </p>
                            </div>

                            <!-- ขนาดตัวอักษรทั้งเว็บ -->
                            <div class="flex flex-col gap-2">
                                <span class="text-[12.5px] font-bold text-dark">ขนาดตัวอักษรทั้งเว็บ</span>
                                <div role="radiogroup" aria-label="เลือกขนาดตัวอักษรทั้งเว็บ"
                                    class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <button v-for="opt in FONT_SCALE_OPTIONS" :key="opt.id" type="button"
                                        role="radio" :aria-checked="displayPrefs.fontScale === opt.id"
                                        @click="handleSelectFontScale(opt.id)"
                                        class="text-left rounded-xl border-2 p-3 flex flex-col gap-1 transition"
                                        :class="displayPrefs.fontScale === opt.id
                                            ? 'border-dark bg-accent-soft shadow-offset-xs'
                                            : 'border-dark/30 bg-white hover:border-dark hover:bg-gray-light'">
                                        <div class="flex items-center justify-between gap-2">
                                            <span class="font-bold text-dark" :style="{ fontSize: opt.sampleSize }">
                                                กขค · {{ opt.label }}
                                            </span>
                                            <span class="font-mono text-[11px] font-bold text-gray tabular-nums">
                                                {{ opt.pct }}
                                            </span>
                                        </div>
                                        <p class="text-[11.5px] text-gray leading-snug">{{ opt.desc }}</p>
                                    </button>
                                </div>
                            </div>

                            <!-- โหมดลดแอนิเมชัน -->
                            <div class="bg-white border-2 border-dark/30 rounded-xl p-4 flex items-center justify-between gap-4">
                                <div class="min-w-0">
                                    <p id="reduce-motion-label" class="font-semibold text-[14px] text-dark flex items-center gap-1.5">
                                        <Sparkles :size="15" :stroke-width="2.5" aria-hidden="true" />
                                        โหมดลดแอนิเมชัน (Reduce Motion)
                                    </p>
                                    <p id="reduce-motion-desc" class="text-[12px] text-gray mt-0.5 leading-relaxed">
                                        ปิดเอฟเฟกต์ขยับและเด้งทั่วทั้งเว็บ ช่วยให้ใช้งานลื่นขึ้นและลดอาการตาลาย
                                    </p>
                                </div>
                                <button type="button" role="switch"
                                    :aria-checked="displayPrefs.reduceMotion"
                                    aria-labelledby="reduce-motion-label"
                                    aria-describedby="reduce-motion-desc"
                                    @click="handleToggleReduceMotion"
                                    class="relative shrink-0 inline-flex h-8 w-14 items-center rounded-full border-2 border-dark transition-colors"
                                    :class="displayPrefs.reduceMotion ? 'bg-orange' : 'bg-gray-200'">
                                    <span aria-hidden="true"
                                        class="inline-block h-6 w-6 rounded-full bg-white border-2 border-dark transition-transform"
                                        :class="displayPrefs.reduceMotion ? 'translate-x-6' : 'translate-x-0.5'"></span>
                                </button>
                            </div>
                        </div>

                        <p class="text-[12px] text-gray">
                            ระบบจะบันทึกธีมสีและการตั้งค่าการแสดงผลไว้ในบัญชีของคุณโดยอัตโนมัติ เปิดจากเครื่องอื่นก็จะได้ค่าเดิมทันที
                        </p>
                    </div>

                    <!-- ---------- ความปลอดภัย ---------- -->
                    <div v-else-if="activeTab === 'security'" class="max-w-[540px] flex flex-col gap-6">
                        <!-- การ์ดสถานะบัญชีและการเข้าสู่ระบบ -->
                        <div class="bg-gray-light border-2 border-dark rounded-2xl p-4 flex flex-col gap-3">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <h3 class="font-mali font-bold text-[14.5px] text-dark">สถานะความปลอดภัยของบัญชี</h3>
                                <span v-if="emailVerified"
                                    class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border-2 border-dark bg-green-100 text-green-dark text-[11px] font-bold">
                                    <MailCheck :size="12" :stroke-width="2.5" aria-hidden="true" />
                                    ยืนยันอีเมลแล้ว
                                </span>
                                <span v-else
                                    class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border-2 border-dark bg-orange/30 text-dark text-[11px] font-bold">
                                    รอยืนยันอีเมล
                                </span>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div class="rounded-xl border-2 border-dark/20 bg-white px-3.5 py-2.5">
                                    <p class="text-[11px] font-semibold text-gray flex items-center gap-1">
                                        <Clock :size="11.5" :stroke-width="2.5" aria-hidden="true" />
                                        เข้าสู่ระบบล่าสุด
                                    </p>
                                    <p class="text-[13px] font-bold text-dark mt-0.5 tabular-nums">{{ lastSignInText }}</p>
                                </div>
                                <div class="rounded-xl border-2 border-dark/20 bg-white px-3.5 py-2.5">
                                    <p class="text-[11px] font-semibold text-gray">สมัครใช้งานเมื่อ</p>
                                    <p class="text-[13px] font-bold text-dark mt-0.5 tabular-nums">{{ accountCreatedText }}</p>
                                </div>
                            </div>
                        </div>

                        <!-- ฟอร์มเปลี่ยนรหัสผ่าน -->
                        <form @submit.prevent="changePassword" novalidate class="flex flex-col gap-4">
                            <h3 class="font-mali font-bold text-[15px] text-dark">เปลี่ยนรหัสผ่าน</h3>
                        <div class="flex flex-col gap-1.5">
                            <div class="flex items-center justify-between gap-2">
                                <label for="pw-current" class="text-[12.5px] font-semibold text-dark">รหัสผ่านปัจจุบัน</label>
                                <router-link to="/forgot-password"
                                    class="text-[12px] font-semibold text-purple-dark hover:underline">
                                    ลืมรหัสผ่านปัจจุบัน?
                                </router-link>
                            </div>
                            <div class="relative">
                                <input id="pw-current" v-model="pwCurrent"
                                    :type="showCurrentPw ? 'text' : 'password'"
                                    autocomplete="current-password"
                                    :aria-invalid="!!pwError && pwError.includes('ปัจจุบัน')"
                                    :class="[inputBaseClass, 'pr-11', pwError && pwError.includes('ปัจจุบัน') ? 'border-danger' : 'border-dark']" />
                                <button type="button" @click="showCurrentPw = !showCurrentPw"
                                    :aria-label="showCurrentPw ? 'ซ่อนรหัสผ่านปัจจุบัน' : 'แสดงรหัสผ่านปัจจุบัน'"
                                    :aria-pressed="showCurrentPw"
                                    class="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-gray hover:text-dark hover:bg-gray-light transition">
                                    <EyeOff v-if="showCurrentPw" :size="16" :stroke-width="2.5" aria-hidden="true" />
                                    <Eye v-else :size="16" :stroke-width="2.5" aria-hidden="true" />
                                </button>
                            </div>
                        </div>

                        <div class="flex flex-col gap-1.5">
                            <label for="pw-new" class="text-[12.5px] font-semibold text-dark">
                                รหัสผ่านใหม่ (อย่างน้อย {{ MIN_PASSWORD_LENGTH }} ตัวอักษร)
                            </label>
                            <div class="relative">
                                <input id="pw-new" v-model="pwNew"
                                    :type="showNewPw ? 'text' : 'password'"
                                    autocomplete="new-password"
                                    spellcheck="false"
                                    :aria-invalid="!!pwNewError"
                                    :aria-describedby="pwNewError ? 'pw-new-err' : undefined"
                                    :class="[inputBaseClass, 'pr-11', pwNewError ? 'border-danger' : 'border-dark']" />
                                <button type="button" @click="showNewPw = !showNewPw"
                                    :aria-label="showNewPw ? 'ซ่อนรหัสผ่านใหม่' : 'แสดงรหัสผ่านใหม่'"
                                    :aria-pressed="showNewPw"
                                    class="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-gray hover:text-dark hover:bg-gray-light transition">
                                    <EyeOff v-if="showNewPw" :size="16" :stroke-width="2.5" aria-hidden="true" />
                                    <Eye v-else :size="16" :stroke-width="2.5" aria-hidden="true" />
                                </button>
                            </div>
                            <p v-if="pwNewError" id="pw-new-err" role="alert"
                                class="text-[12px] text-danger-text font-medium">{{ pwNewError }}</p>
                            <PasswordStrength :value="pwNew" />
                        </div>

                        <div class="flex flex-col gap-1.5">
                            <label for="pw-confirm" class="text-[12.5px] font-semibold text-dark">ยืนยันรหัสผ่านใหม่</label>
                            <div class="relative">
                                <input id="pw-confirm" v-model="pwConfirm"
                                    :type="showConfirmPw ? 'text' : 'password'"
                                    autocomplete="new-password"
                                    spellcheck="false"
                                    :aria-invalid="!!pwConfirmError"
                                    :aria-describedby="pwConfirmError ? 'pw-confirm-err' : undefined"
                                    :class="[inputBaseClass, 'pr-11', pwConfirmError ? 'border-danger' : 'border-dark']" />
                                <button type="button" @click="showConfirmPw = !showConfirmPw"
                                    :aria-label="showConfirmPw ? 'ซ่อนการยืนยันรหัสผ่านใหม่' : 'แสดงการยืนยันรหัสผ่านใหม่'"
                                    :aria-pressed="showConfirmPw"
                                    class="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-gray hover:text-dark hover:bg-gray-light transition">
                                    <EyeOff v-if="showConfirmPw" :size="16" :stroke-width="2.5" aria-hidden="true" />
                                    <Eye v-else :size="16" :stroke-width="2.5" aria-hidden="true" />
                                </button>
                            </div>
                            <p v-if="pwConfirmError" id="pw-confirm-err" role="alert"
                                class="text-[12px] text-danger-text font-medium">{{ pwConfirmError }}</p>
                            <p v-else-if="pwConfirm && pwNew && pwNew === pwConfirm"
                                class="inline-flex items-center gap-1 text-[12px] text-green-dark font-medium">
                                <Check :size="13" :stroke-width="3" aria-hidden="true" />
                                รหัสผ่านตรงกัน
                            </p>
                        </div>

                        <div role="alert" v-if="pwError"
                            class="text-[12.5px] text-danger-text bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2.5">
                            {{ pwError }}
                        </div>
                        <div role="status" v-if="pwSuccess"
                            class="text-[12.5px] text-green-dark bg-green-50 border-2 border-green-dark rounded-xl px-3.5 py-2.5 font-semibold inline-flex items-center gap-2">
                            <Check :size="15" :stroke-width="3" aria-hidden="true" />
                            {{ pwSuccess }}
                        </div>

                            <button type="submit" :disabled="!canChangePw"
                                class="self-start px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-orange text-dark text-[13px] font-bold
                                       shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none
                                       disabled:opacity-55 disabled:shadow-none disabled:pointer-events-none transition">
                                {{ pwSaving ? 'กำลังเปลี่ยน...' : 'เปลี่ยนรหัสผ่าน' }}
                            </button>
                        </form>

                        <!-- จัดการเซสชันทุกอุปกรณ์ -->
                        <div class="pt-5 border-t-2 border-dark/15 flex flex-col gap-3">
                            <div class="rounded-2xl border-2 border-danger/60 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div class="min-w-0">
                                    <p class="font-mali font-bold text-[14.5px] text-dark flex items-center gap-2">
                                        <Laptop :size="16" :stroke-width="2.5" aria-hidden="true" />
                                        ออกจากระบบทุกอุปกรณ์
                                    </p>
                                    <p class="text-[12px] text-dark/80 mt-0.5 leading-relaxed">
                                        ใช้กรณีลืมออกจากระบบบนคอมพิวเตอร์ห้องแล็บหรือเครื่องสาธารณะ ระบบจะเตะออกทุกอุปกรณ์ทันที
                                    </p>
                                </div>
                                <button type="button" @click="showGlobalLogoutModal = true"
                                    class="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl border-2 border-dark bg-white text-danger-text text-[12.5px] font-bold
                                           shadow-offset-xs hover:bg-danger hover:text-white transition">
                                    <LogOut :size="14" :stroke-width="2.5" aria-hidden="true" />
                                    ออกจากทุกเครื่อง
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- ---------- การแจ้งเตือน ---------- -->
                    <div v-else-if="activeTab === 'notifications'" class="max-w-[540px] flex flex-col gap-4">
                        <!-- สวิตช์หลัก -->
                        <div class="bg-white border-2 border-dark rounded-xl p-4 flex items-center justify-between gap-4">
                            <div>
                                <p id="notif-toggle-label" class="font-semibold text-[14px] text-dark">รับการแจ้งเตือน</p>
                                <p id="notif-toggle-desc" class="text-[12px] text-gray mt-0.5">
                                    เปิดหรือปิดการแจ้งเตือนทั้งหมดในระบบ
                                </p>
                            </div>
                            <button type="button" role="switch"
                                :aria-checked="notificationsOn"
                                aria-labelledby="notif-toggle-label"
                                aria-describedby="notif-toggle-desc"
                                @click="toggleNotifications"
                                :disabled="savingNotif || !profile"
                                class="relative shrink-0 inline-flex h-8 w-14 items-center rounded-full border-2 border-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                :class="notificationsOn ? 'bg-orange' : 'bg-gray-200'">
                                <span aria-hidden="true"
                                    class="inline-block h-6 w-6 rounded-full bg-white border-2 border-dark transition-transform"
                                    :class="notificationsOn ? 'translate-x-6' : 'translate-x-0.5'"></span>
                            </button>
                        </div>

                        <div v-if="notifError" role="alert"
                            class="text-[12.5px] text-danger-text bg-red-50 border-2 border-danger rounded-xl px-3.5 py-2.5">
                            {{ notifError }}
                        </div>

                        <!-- เสียงแจ้งเตือน -->
                        <div class="bg-white border-2 border-dark/30 rounded-xl p-4 flex items-center justify-between gap-4 transition"
                            :class="!notificationsOn ? 'opacity-50 pointer-events-none' : ''">
                            <div class="min-w-0">
                                <p id="notif-sound-label" class="font-semibold text-[14px] text-dark flex items-center gap-1.5">
                                    <Volume2 v-if="notifPrefs.sound" :size="15" :stroke-width="2.5" aria-hidden="true" />
                                    <VolumeX v-else :size="15" :stroke-width="2.5" aria-hidden="true" />
                                    เสียงแจ้งเตือน
                                </p>
                                <p id="notif-sound-desc" class="text-[12px] text-gray mt-0.5">
                                    เล่นเสียงกระดิ่งเบาๆ เมื่อมีการแจ้งเตือนใหม่เข้ามาแบบเรียลไทม์
                                </p>
                                <button type="button" @click="handleTestSound"
                                    class="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-dark/30 bg-gray-light text-[11.5px] font-bold text-dark hover:border-dark hover:bg-purple-light/40 transition">
                                    <Volume2 :size="12" :stroke-width="2.5" aria-hidden="true" />
                                    ทดสอบเสียง
                                </button>
                            </div>
                            <button type="button" role="switch"
                                :aria-checked="notifPrefs.sound"
                                aria-labelledby="notif-sound-label"
                                aria-describedby="notif-sound-desc"
                                @click="handleToggleNotifSound"
                                :disabled="!notificationsOn"
                                class="relative shrink-0 inline-flex h-8 w-14 items-center rounded-full border-2 border-dark transition-colors"
                                :class="notifPrefs.sound ? 'bg-orange' : 'bg-gray-200'">
                                <span aria-hidden="true"
                                    class="inline-block h-6 w-6 rounded-full bg-white border-2 border-dark transition-transform"
                                    :class="notifPrefs.sound ? 'translate-x-6' : 'translate-x-0.5'"></span>
                            </button>
                        </div>

                        <!-- แยกประเภทการแจ้งเตือนตามบทบาท -->
                        <div class="flex flex-col gap-2.5 pt-2 transition"
                            :class="!notificationsOn ? 'opacity-50 pointer-events-none' : ''">
                            <div>
                                <h3 class="font-mali font-bold text-[14.5px] text-dark">เลือกประเภทการแจ้งเตือน</h3>
                                <p class="text-[12px] text-gray mt-0.5">
                                    ปิดเฉพาะหมวดที่ไม่ต้องการให้ขึ้นเตือนบนกระดิ่งได้
                                </p>
                            </div>

                            <div class="bg-white border-2 border-dark/30 rounded-xl divide-y-2 divide-dark/10 overflow-hidden">
                                <div v-for="cat in roleNotifCategories" :key="cat.key"
                                    class="p-3.5 sm:p-4 flex items-center justify-between gap-4">
                                    <div class="min-w-0">
                                        <p :id="`notif-cat-${cat.key}-label`" class="font-semibold text-[13.5px] text-dark">
                                            {{ cat.label }}
                                        </p>
                                        <p :id="`notif-cat-${cat.key}-desc`" class="text-[12px] text-gray mt-0.5 leading-snug">
                                            {{ cat.desc }}
                                        </p>
                                    </div>
                                    <button type="button" role="switch"
                                        :aria-checked="isCategoryOn(cat.key)"
                                        :aria-labelledby="`notif-cat-${cat.key}-label`"
                                        :aria-describedby="`notif-cat-${cat.key}-desc`"
                                        @click="handleToggleNotifCategory(cat.key)"
                                        :disabled="!notificationsOn"
                                        class="relative shrink-0 inline-flex h-7 w-12 items-center rounded-full border-2 border-dark transition-colors"
                                        :class="isCategoryOn(cat.key) ? 'bg-orange' : 'bg-gray-200'">
                                        <span aria-hidden="true"
                                            class="inline-block h-5 w-5 rounded-full bg-white border-2 border-dark transition-transform"
                                            :class="isCategoryOn(cat.key) ? 'translate-x-5' : 'translate-x-0.5'"></span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- ---------- ความช่วยเหลือ ---------- -->
                    <div v-else-if="activeTab === 'help'" class="max-w-[520px] flex flex-col gap-4">
                        <div class="bg-purple-light border-2 border-dark rounded-xl p-4">
                            <p class="text-[14px] font-semibold text-dark">พบปัญหาการใช้งาน</p>
                            <p class="text-[12.5px] text-dark/80 mt-1">กรุณาติดต่อเจ้าหน้าที่เพื่อช่วยเหลือ</p>
                        </div>
                        <button type="button" @click="contactStaff"
                            class="self-start inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-white text-dark text-[13px] font-bold shadow-offset-xs hover:bg-gray-light hover:-translate-y-0.5 transition">
                            <MessageCircle :size="15" :stroke-width="2.5" aria-hidden="true" />
                            ติดต่อเจ้าหน้าที่
                        </button>
                    </div>
                </section>

                <!-- Mobile Logout Card (แยกจากแถบแท็บแนวนอนเพื่อความปลอดภัย) -->
                <div class="lg:hidden bg-white border-3 border-dark rounded-2xl shadow-offset p-3">
                    <button type="button" @click="showLogoutModal = true"
                        class="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-danger bg-red-50 text-danger-text font-bold text-[13.5px] hover:bg-red-100 transition">
                        <LogOut :size="16" :stroke-width="2.5" aria-hidden="true" />
                        ออกจากระบบ
                    </button>
                </div>
            </main>
        </div>

        <AvatarModal v-model="showAvatarModal" />
        <LogoutModal v-model="showLogoutModal" />

        <!-- Modal ยืนยันออกจากระบบทุกอุปกรณ์ -->
        <BaseModal v-model="showGlobalLogoutModal" title="ออกจากระบบทุกอุปกรณ์?" :busy="loggingOutAll"
            header-bg="bg-red-50" max-width="max-w-[400px]">
            <template #icon>
                <div class="w-9 h-9 rounded-xl border-2 border-dark bg-danger/15 flex items-center justify-center">
                    <Laptop :size="18" :stroke-width="2.5" class="text-danger-text" aria-hidden="true" />
                </div>
            </template>
            <p class="text-[13.5px] text-dark leading-relaxed">
                ทุกเครื่องที่ล็อกอินด้วยบัญชีนี้ (รวมถึงเครื่องนี้ด้วย) จะถูกออกจากระบบทันที และต้องเข้าสู่ระบบใหม่อีกครั้ง
            </p>
            <template #footer>
                <div class="flex gap-3">
                    <button type="button" @click="showGlobalLogoutModal = false" :disabled="loggingOutAll"
                        class="flex-1 px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-white text-dark text-[13px] font-bold hover:bg-gray-light transition disabled:opacity-50">
                        ยกเลิก
                    </button>
                    <button type="button" @click="confirmGlobalSignOut" :disabled="loggingOutAll"
                        class="flex-1 px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-danger text-white text-[13px] font-bold shadow-offset-xs hover:opacity-95 transition disabled:opacity-50">
                        {{ loggingOutAll ? 'กำลังออก...' : 'ออกจากทุกเครื่อง' }}
                    </button>
                </div>
            </template>
        </BaseModal>

        <!-- Modal ยืนยันเมื่อมีการแก้ไขค้างไว้ -->
        <BaseModal :model-value="showDiscardModal" @update:model-value="(v) => !v && cancelDiscard()"
            title="มีการแก้ไขที่ยังไม่ได้บันทึก" header-bg="bg-orange/25" max-width="max-w-[400px]">
            <template #icon>
                <div class="w-9 h-9 rounded-xl border-2 border-dark bg-orange flex items-center justify-center">
                    <AlertTriangle :size="18" :stroke-width="2.5" class="text-dark" aria-hidden="true" />
                </div>
            </template>
            <p class="text-[13.5px] text-dark leading-relaxed">
                คุณมีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก หากออกจากหน้านี้ข้อมูลที่กรอกไว้จะหายไป
            </p>
            <template #footer>
                <div class="flex gap-3">
                    <button type="button" @click="cancelDiscard"
                        class="flex-1 px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-white text-dark text-[13px] font-bold hover:bg-gray-light transition">
                        อยู่หน้านี้ต่อ
                    </button>
                    <button type="button" @click="confirmDiscard"
                        class="flex-1 px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-dark bg-danger text-white text-[13px] font-bold shadow-offset-xs hover:opacity-95 transition">
                        ออกโดยไม่บันทึก
                    </button>
                </div>
            </template>
        </BaseModal>
    </div>
</template>
