<script setup>
import { ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { stripNamePrefix } from '../lib/formatName'
import AppNavbar from '../components/AppNavbar.vue'
import ClassroomCardGrid from '../components/ClassroomCardGrid.vue'
import { useClassroomModals } from '../composables/useModals'

const { profile } = useAuth()
const { showCreate, showJoin, refreshTrigger } = useClassroomModals()
const searchQuery = ref('')
</script>

<template>
    <div class="bg-gray-light min-h-screen font-mitr">
        <AppNavbar :search-query="searchQuery" @update:search-query="searchQuery = $event"
            @open-create="showCreate = true" @open-join="showJoin = true" />

        <main class="max-w-[1200px] mx-auto px-4 sm:px-6 pt-6 pb-24 sm:pt-10 sm:pb-28">
            <section class="bg-gradient-to-br from-purple-light to-purple border-3 border-dark rounded-xl p-5 sm:p-8 mb-6 sm:mb-10 shadow-offset">
                <p class="font-mali font-semibold [overflow-wrap:anywhere] text-[18px] sm:text-[20px] text-dark">
                    {{ profile?.name ? `สวัสดีคุณ ${stripNamePrefix(profile.name)}` : 'สวัสดี' }}
                </p>
                <h1 class="font-mali font-bold text-[22px] sm:text-[28px] mt-2 sm:mt-3 leading-tight text-dark">
                    {{ profile?.role === 'teacher' ? 'วันนี้มีห้องไหนต้องตรวจงานบ้าง?' : 'วันนี้เปิดสมุดหน้าไหนดี?' }}
                </h1>
            </section>

            <ClassroomCardGrid :key="refreshTrigger" :search-query="searchQuery"
                @open-create="showCreate = true" @open-join="showJoin = true" />
        </main>
    </div>
</template>