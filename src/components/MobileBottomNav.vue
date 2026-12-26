<script setup>
import { computed } from 'vue'
import { store } from '../store'

const props = defineProps({
  showProjectsSheet: {
    type: Boolean,
    default: false
  },
  showMoreSheet: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits([
  'set-view',
  'update:showProjectsSheet',
  'update:showMoreSheet',
  'quick-create'
])

const unreadNotificationsCount = computed(() =>
  store.notifications?.filter(n => !n.isRead).length || 0
)

const isProjectsActive = computed(() =>
  (store.activeView === 'home' || store.activeView === 'project' || store.activeView === 'kanban' || store.activeView === 'list') &&
  !props.showProjectsSheet &&
  !props.showMoreSheet
)

const handleSetView = (view) => {
  if (view === 'home') {
    store.activeProjectSection = null
  }
  emit('set-view', view)
  emit('update:showProjectsSheet', false)
  emit('update:showMoreSheet', false)
}

const handleQuickCapture = () => {
  emit('update:showProjectsSheet', false)
  emit('update:showMoreSheet', false)
  store.openQuickCapture(store.activeView === 'project' ? store.activeProjectId : null)
  emit('quick-create')
}

const toggleMore = () => {
  const nextState = !props.showMoreSheet
  emit('update:showMoreSheet', nextState)
  if (nextState) {
    emit('update:showProjectsSheet', false)
  }
}
</script>

<template>
  <nav
    class="fixed bottom-safe left-3 right-3 z-nav bg-white/90 dark:bg-slate-900/90 backdrop-blur-2xl border border-slate-200/70 dark:border-slate-800/80 shadow-2xl rounded-2xl px-1.5 py-1.5 flex items-center justify-around max-w-lg mx-auto transition-all duration-300"
    aria-label="التنقل الرئيسي للهاتف"
  >
    <!-- 1. المشاريع (Home Bento Grid) -->
    <button
      @click="handleSetView('home')"
      :class="[
        'flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer active-scale relative select-none',
        isProjectsActive
          ? 'text-violet-700 dark:text-violet-400 font-extrabold bg-violet-50/80 dark:bg-violet-950/50'
          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
      ]"
      title="المشاريع"
      aria-label="المشاريع"
    >
      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
      </svg>
      <span class="text-[10px] tracking-tight whitespace-nowrap">المشاريع</span>
    </button>

    <!-- 2. يومياتي (Routines & Habits) -->
    <button
      @click="handleSetView('routines')"
      :class="[
        'flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer active-scale relative select-none',
        store.activeView === 'routines' && !showProjectsSheet && !showMoreSheet
          ? 'text-violet-700 dark:text-violet-400 font-extrabold bg-violet-50/80 dark:bg-violet-950/50'
          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
      ]"
      title="يومياتي والعادات"
      aria-label="يومياتي والعادات"
    >
      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      <span class="text-[10px] tracking-tight whitespace-nowrap">يومياتي</span>
    </button>

    <!-- 3. Center Quick Capture (+) -->
    <button
      @click="handleQuickCapture"
      class="mx-1 w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-500/35 flex items-center justify-center hover:opacity-95 active:scale-95 transition cursor-pointer shrink-0"
      title="إضافة سريعة لمهمة"
      aria-label="إضافة سريعة لمهمة"
    >
      <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
      </svg>
    </button>

    <!-- 4. التقويم (Calendar) -->
    <button
      @click="handleSetView('calendar')"
      :class="[
        'flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer active-scale relative select-none',
        store.activeView === 'calendar' && !showProjectsSheet && !showMoreSheet
          ? 'text-violet-700 dark:text-violet-400 font-extrabold bg-violet-50/80 dark:bg-violet-950/50'
          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
      ]"
      title="التقويم"
      aria-label="التقويم"
    >
      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
      <span class="text-[10px] tracking-tight whitespace-nowrap">التقويم</span>
    </button>

    <!-- 5. المزيد (Ideas, Challenges, Social, Settings, Notifications) -->
    <button
      @click="toggleMore"
      :class="[
        'flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer active-scale relative select-none',
        showMoreSheet || ['settings', 'ideas', 'challenges', 'social', 'access'].includes(store.activeView)
          ? 'text-violet-700 dark:text-violet-400 font-extrabold bg-violet-50/80 dark:bg-violet-950/50'
          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
      ]"
      title="المزيد (الأفكار، التحديات، السوشيال، الإعدادات)"
      aria-label="المزيد"
    >
      <span
        v-if="unreadNotificationsCount > 0"
        class="absolute top-1.5 left-1/4 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"
      ></span>
      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
      </svg>
      <span class="text-[10px] tracking-tight whitespace-nowrap">المزيد</span>
    </button>
  </nav>
</template>
