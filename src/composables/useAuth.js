// src/composables/useAuth.js
import { ref } from 'vue'
import { supabase } from '../lib/supabase'
import { syncThemeFromProfile } from './useTheme'

const RECOVERY_HASH_OR_QUERY_RE = /(?:^|[#&?])(?:type=recovery|access_token=|code=|token_hash=)/i
const RECOVERY_TYPE_RE = /(?:^|[#&?])type=recovery(?:&|$)/i
const AUTH_ERROR_RE = /(?:^|[#&?])error(?:_code|_description)?=/i

// เก็บสัญญาณลิงก์กู้คืนรหัสผ่านตั้งแต่ตอนโหลดโมดูล ก่อน supabase-js จะล้าง hash/query ออกจาก URL
const initialLocationStr =
    typeof window !== 'undefined' ? `${window.location.hash}${window.location.search}` : ''
const initialPath =
    typeof window !== 'undefined' ? window.location.pathname : ''

const initialAuthError = ref(initialPath === '/reset-password' && AUTH_ERROR_RE.test(initialLocationStr))
const passwordRecovery = ref(
    !initialAuthError.value &&
    (RECOVERY_TYPE_RE.test(initialLocationStr) ||
        (initialPath === '/reset-password' && RECOVERY_HASH_OR_QUERY_RE.test(initialLocationStr)))
)

const user = ref(null)      // auth.users session
const profile = ref(null)   // profiles row (name, lastname, role, img, ...)
const loading = ref(true)
let initialized = false
let profileRequestId = 0

function clearPasswordRecovery() {
    passwordRecovery.value = false
    initialAuthError.value = false
}

async function fetchProfile(userId) {
    const requestId = ++profileRequestId

    const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle()

    // มีคำขอใหม่กว่าเริ่มไปแล้ว ทิ้งผลของคำขอเก่านี้
    if (requestId !== profileRequestId) return data ?? null

    if (error) {
        console.error('fetchProfile error:', error)
        // error ชั่วคราว: เก็บโปรไฟล์เดิมไว้ (ถ้าเป็นของคนเดียวกัน) แทนการล้างทิ้ง
        if (profile.value?.id !== userId) profile.value = null
        return profile.value
    }

    profile.value = data
    if (data?.theme_config) {
        syncThemeFromProfile(data.theme_config)
    }
    return data
}

async function initAuth() {
    if (initialized) return
    initialized = true

    // ผูก listener ก่อน getSession() เพื่อให้จับอีเวนต์ PASSWORD_RECOVERY ทันเสมอ
    // ห้าม async/await เรียก Supabase ตรงๆ ใน callback นี้ (เสี่ยง deadlock)
    supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
            passwordRecovery.value = true
        } else if (event === 'SIGNED_OUT') {
            passwordRecovery.value = false
        }

        user.value = session?.user ?? null

        if (!session?.user) {
            profile.value = null
            return
        }

        // ระหว่าง initAuth กำลังโหลด session/profile รอบแรก หรือ token แค่ต่ออายุ ไม่ต้องดึงซ้ำ
        if (loading.value || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return

        // กลับมาที่แท็บแล้ว SIGNED_IN ยิงซ้ำ ทั้งที่เป็นคนเดิมและโหลดแล้ว
        if (event === 'SIGNED_IN' && profile.value?.id === session.user.id) return

        const userId = session.user.id
        setTimeout(() => fetchProfile(userId), 0)
    })

    try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()

        if (sessionError) {
            console.error('initAuth getSession error:', sessionError)
        }

        user.value = session?.user ?? null
        if (user.value) {
            await fetchProfile(user.value.id)
        }
    } catch (err) {
        console.error('initAuth unexpected error:', err)
        user.value = null
        profile.value = null
    } finally {
        loading.value = false
    }
}

async function signOut(scope = 'local') {
    try {
        const { error } = await supabase.auth.signOut(scope === 'global' ? { scope: 'global' } : undefined)
        if (error) {
            console.error('signOut error:', error)
            return { error }
        }
        return { error: null }
    } catch (err) {
        console.error('signOut unexpected error:', err)
        return { error: err }
    } finally {
        passwordRecovery.value = false
        user.value = null
        profile.value = null
        loading.value = false
    }
}

const ALLOWED_PROFILE_UPDATE_FIELDS = new Set(['name', 'lastname', 'img', 'notifications_enabled', 'theme_config'])

async function updateProfile(updates) {
    if (!user.value) return { error: 'not logged in' }

    // กรองเฉพาะฟิลด์ที่อนุญาตให้ผู้ใช้แก้ไขเองได้ (กันการส่ง role หรือ teacher_status ปนเข้ามา)
    const safeUpdates = {}
    for (const [key, val] of Object.entries(updates || {})) {
        if (ALLOWED_PROFILE_UPDATE_FIELDS.has(key)) {
            safeUpdates[key] = val
        }
    }
    if (Object.keys(safeUpdates).length === 0) {
        return { error: new Error('ไม่มีข้อมูลที่อนุญาตให้แก้ไข') }
    }

    const { data, error } = await supabase
        .from('profiles')
        .update(safeUpdates)
        .eq('id', user.value.id)
        .select()
        .maybeSingle()

    if (error) {
        console.error('updateProfile error:', error)
        return { error }
    }

    // RLS บล็อก = ไม่มี error แต่ไม่มีแถวถูกแก้ ห้ามเอา null ไปทับ profile
    if (!data) {
        const blocked = new Error('อัปเดตโปรไฟล์ไม่สำเร็จ (ไม่มีแถวถูกแก้ไข)')
        console.error('updateProfile blocked:', blocked)
        return { error: blocked }
    }

    profile.value = data
    return { data }
}

export function useAuth() {
    return {
        user,
        profile,
        loading,
        passwordRecovery,
        initialAuthError,
        clearPasswordRecovery,
        initAuth,
        fetchProfile,
        signOut,
        updateProfile,
    }
}