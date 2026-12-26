<script setup>
import { store } from './store'
import { computed, defineAsyncComponent, onMounted, onUnmounted, watch, ref } from 'vue'

// Core eagerly loaded shell components
import ProjectPanel from './components/ProjectPanel.vue'
import BentoHome from './components/BentoHome.vue'
import ProjectWall from './components/ProjectWall.vue'
import QuickCaptureModal from './components/QuickCaptureModal.vue'
import NotificationCenter from './components/NotificationCenter.vue'
import TaskModal from './components/TaskModal.vue'
import TaskBoard from './components/TaskBoard.vue'
import TaskList from './components/TaskList.vue'
import Login from './components/Login.vue'
import MobileBottomNav from './components/MobileBottomNav.vue'
import QuickInspector from './components/QuickInspector.vue'
import ToastHost from './components/ToastHost.vue'
import ConfirmModal from './components/ConfirmModal.vue'
import ShortcutsModal from './components/ShortcutsModal.vue'

// Code-split heavy views for faster initial load
const TaskCalendar = defineAsyncComponent(() => import('./components/TaskCalendar.vue'))
const ProjectDocuments = defineAsyncComponent(() => import('./components/ProjectDocuments.vue'))
const Settings = defineAsyncComponent(() => import('./components/Settings.vue'))
const DailyRoutines = defineAsyncComponent(() => import('./components/DailyRoutines.vue'))
const HabitDetail = defineAsyncComponent(() => import('./components/HabitDetail.vue'))
const SocialMediaBoard = defineAsyncComponent(() => import('./components/SocialMediaBoard.vue'))
const AccessCredentialsVault = defineAsyncComponent(() => import('./components/AccessCredentialsVault.vue'))

const activeHabitId = ref(null)
const showMobileProjectsSheet = ref(false)
const showMobileMoreSheet = ref(false)
const isShortcutsModalOpen = ref(false)
const isRefreshingApp = ref(false)

const handleMobileRefresh = () => {
  if (isRefreshingApp.value) return
  isRefreshingApp.value = true
  window.location.reload()
}

// Quick Search Modal state (Ctrl+K)
const isQuickSearchOpen = ref(false)
const quickSearchQuery = ref('')

// User Command Menu Popover state
const isUserMenuOpen = ref(false)
const userMenuRef = ref(null)

const userInitials = computed(() => {
  const name = store.currentUser?.name?.trim() || ''
  if (!name) return '👤'
  const parts = name.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
})

const userFirstName = computed(() => {
  const name = store.currentUser?.name?.trim() || ''
  if (!name) return 'حسابي'
  return name.split(/\s+/)[0]
})

const handleDocumentClick = (e) => {
  if (userMenuRef.value && !userMenuRef.value.contains(e.target)) {
    isUserMenuOpen.value = false
  }
}

const handleOpenSettings = () => {
  isUserMenuOpen.value = false
  goToSettings()
}

const toggleZenFromMenu = () => {
  store.isFocusMode = true
  isUserMenuOpen.value = false
}

const handleUserMenuLogout = () => {
  isUserMenuOpen.value = false
  handleLogout()
}

const handleGlobalKeyDown = (e) => {
  const tag = e.target?.tagName?.toLowerCase()
  const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    isQuickSearchOpen.value = !isQuickSearchOpen.value
  } else if (e.key === 'Escape') {
    if (store.isQuickCaptureOpen) store.closeQuickCapture()
    if (isQuickSearchOpen.value) isQuickSearchOpen.value = false
    if (isUserMenuOpen.value) isUserMenuOpen.value = false
    if (isShortcutsModalOpen.value) isShortcutsModalOpen.value = false
    if (store.isFocusMode) store.isFocusMode = false
  } else if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.key === '?') {
      e.preventDefault()
      isShortcutsModalOpen.value = !isShortcutsModalOpen.value
    } else if (e.key.toLowerCase() === 'n') {
      e.preventDefault()
      store.openQuickCapture(store.activeView === 'project' ? store.activeProjectId : null)
    } else if (e.key === '1') {
      setView('home')
    } else if (e.key === '2') {
      setView('routines')
    } else if (e.key === '3') {
      setView('calendar')
    } else if (e.key === '4') {
      setView('social')
    } else if (e.key === '5') {
      setView('access')
    }
  }
}

const quickSearchResults = computed(() => {
  const q = quickSearchQuery.value.trim().toLowerCase()
  if (!q) return { tasks: [], projects: [], credentials: [] }

  const matchedProjects = store.projects.filter(p => !p.isDeleted && p.name.toLowerCase().includes(q))
  const matchedTasks = store.tasks.filter(t => t.title.toLowerCase().includes(q) || (t.description && t.description.toLowerCase().includes(q)))
  const matchedCredentials = (store.accessCredentials || []).filter(c =>
    (c.title && c.title.toLowerCase().includes(q)) ||
    (c.url && c.url.toLowerCase().includes(q)) ||
    (c.username && c.username.toLowerCase().includes(q)) ||
    (c.email && c.email.toLowerCase().includes(q))
  )

  return { projects: matchedProjects.slice(0, 5), tasks: matchedTasks.slice(0, 8), credentials: matchedCredentials.slice(0, 5) }
})

const selectSearchResult = (item, type) => {
  isQuickSearchOpen.value = false
  quickSearchQuery.value = ''
  if (type === 'project') {
    store.openProjectWall(item.id)
  } else if (type === 'task') {
    if (item.projectId) {
      store.openProjectWall(item.projectId, 'tasks')
    }
    store.openTaskInspector(item.id)
  } else if (type === 'credential') {
    if (item.project_id) {
      store.openProjectWall(item.project_id, 'access')
    } else {
      setView('access')
    }
  }
}

const triggerQuickCreate = () => {
  if (store.activeView === 'social') {
    window.dispatchEvent(new CustomEvent('open-social-composer'))
    return
  }
  if (store.activeView === 'access') {
    window.dispatchEvent(new CustomEvent('open-access-creator'))
    return
  }
  store.openQuickCapture(store.activeView === 'project' ? store.activeProjectId : null)
}

// Touch swipe gesture handlers for bottom sheets
const touchStartY = ref(0)
const touchCurrentY = ref(0)

const handleTouchStart = (e) => {
  touchStartY.value = e.touches[0].clientY
  touchCurrentY.value = e.touches[0].clientY
}

const handleTouchMove = (e) => {
  touchCurrentY.value = e.touches[0].clientY
}

const handleTouchEnd = (closeFn) => {
  const deltaY = touchCurrentY.value - touchStartY.value
  if (touchStartY.value > 0 && deltaY > 50) {
    closeFn()
  }
  touchStartY.value = 0
  touchCurrentY.value = 0
}

const activeProject = computed(() => store.projects.find(p => p.id === store.activeProjectId))
const unreadNotificationsCount = computed(() => store.notifications.filter(n => !n.isRead).length)

const handleLogout = () => {
  store.logout()
}

const goToSettings = () => {
  window.location.hash = '#settings-users'
  store.activeView = 'settings'
}

const ROUTINE_TAB_HASHES = [
  '#routines',
  '#habits',
  '#routines/habits',
  '#journal',
  '#daily-tasks',
  '#routines/journal',
  '#ideas',
  '#routines/ideas',
  '#challenges',
  '#routines/challenges'
]

const isRoutineHash = (hash) => ROUTINE_TAB_HASHES.includes(hash)

const setView = (view) => {
  store.activeView = view
  if (view === 'home') {
    store.activeProjectSection = null
    window.location.hash = '#home'
  } else if (view === 'routines') {
    activeHabitId.value = null
    if (!isRoutineHash(window.location.hash)) {
      window.location.hash = '#habits'
    }
  } else if (view === 'social') {
    window.location.hash = '#social'
  } else if (view === 'access') {
    window.location.hash = '#access'
  } else if (view === 'settings') {
    window.location.hash = '#settings-users'
  } else if (view === 'calendar') {
    window.location.hash = '#calendar'
  } else if (store.activeProjectId) {
    window.location.hash = `#project-${store.activeProjectId}`
  }
}

const openRoutineSection = (hash) => {
  showMobileMoreSheet.value = false
  activeHabitId.value = null
  store.activeView = 'routines'
  window.location.hash = hash
}

// Sync changes of activeProjectId to hash
watch(() => store.activeProjectId, (newId) => {
  if (newId && store.activeView === 'project') {
    window.location.hash = `#project-${newId}`
  }
})

// Apply dark class to document root for reliable Tailwind dark mode styling
watch(() => store.theme, (newTheme) => {
  if (newTheme === 'dark') {
    document.documentElement.classList.add('dark')
  } else {
    document.documentElement.classList.remove('dark')
  }
}, { immediate: true })

// Handle window hash change
const handleHashChange = () => {
  const hash = window.location.hash

  if (hash.startsWith('#routines/habit-')) {
    const hId = parseInt(hash.replace('#routines/habit-', ''))
    if (!isNaN(hId)) {
      activeHabitId.value = hId
      store.activeView = 'routines'
      return
    }
  } else if (hash.startsWith('#habit-')) {
    const hId = parseInt(hash.replace('#habit-', ''))
    if (!isNaN(hId)) {
      activeHabitId.value = hId
      store.activeView = 'routines'
      return
    }
  }

  activeHabitId.value = null

  if (isRoutineHash(hash)) {
    store.activeView = 'routines'
  } else if (hash === '#social' || hash === '#social-media') {
    store.activeView = 'social'
  } else if (hash === '#access' || hash === '#vault') {
    store.activeView = 'access'
  } else if (hash === '#calendar') {
    store.activeView = 'calendar'
  } else if (hash === '#home' || hash === '') {
    store.activeView = 'home'
    store.activeProjectSection = null
  } else if (hash.startsWith('#project-')) {
    const projId = parseInt(hash.replace('#project-', ''))
    if (!isNaN(projId)) {
      store.openProjectWall(projId)
    }
  } else if (hash.startsWith('#settings-')) {
    store.activeView = 'settings'
  }
}

onMounted(() => {
  window.addEventListener('hashchange', handleHashChange)
  window.addEventListener('keydown', handleGlobalKeyDown)
  document.addEventListener('click', handleDocumentClick)
  handleHashChange()
})

onUnmounted(() => {
  window.removeEventListener('hashchange', handleHashChange)
  window.removeEventListener('keydown', handleGlobalKeyDown)
  document.removeEventListener('click', handleDocumentClick)
})

// Watch when projects list finishes loading, to select the project based on hash
watch(() => store.projects.length, (newLen) => {
  if (newLen > 0) {
    const hash = window.location.hash
    if (hash.startsWith('#project-')) {
      const projId = parseInt(hash.replace('#project-', ''))
      if (!isNaN(projId) && store.projects.some(p => p.id === projId)) {
        if (store.activeProjectId !== projId) {
          store.activeProjectId = projId
        }
      }
    } else if (isRoutineHash(hash) || hash.startsWith('#routines') || hash.startsWith('#habit-')) {
      handleHashChange()
    }
  }
})

</script>

<template>
  <!-- Authentication Gate -->
  <div v-if="!store.isAuthenticated">
    <Login />
  </div>

  <div 
    v-else 
    dir="rtl" 
    :class="[
      store.theme, 
      'min-h-screen overflow-x-hidden transition-colors duration-500 text-slate-800 dark:text-slate-100 font-sans antialiased selection:bg-violet-500/10 selection:text-violet-600 bg-slate-50/50 dark:bg-slate-950'
    ]"
  >
    
    <!-- Impersonation Active Banner -->
    <div 
      v-if="store.isImpersonating()" 
      class="bg-amber-500 text-slate-950 px-4 py-2 flex items-center justify-between shadow-md text-xs sm:text-sm sticky top-0 z-30 font-bold border-b border-amber-600"
    >
      <div class="flex items-center gap-2">
        <span class="text-base">🔑</span>
        <span>أنت تصفح النظام الآن بصفتك: <strong>{{ store.getImpersonatedUserName() }}</strong></span>
      </div>
      <button 
        @click="store.stopImpersonating()" 
        class="bg-slate-950 hover:bg-slate-900 text-white px-3 py-1.5 rounded-xl font-bold transition cursor-pointer text-xs flex items-center gap-1.5 shadow"
      >
        <span>↩️</span>
        <span>إنهاء المحاكاة والعودة لحساب الأدمن</span>
      </button>
    </div>

    <!-- Top Glassmorphic Navigation Header (Non-sticky, Hidden in Focus Mode) -->
    <header 
      v-if="!store.isFocusMode"
      class="glass-header shadow-md z-30 sticky top-0 md:relative"
    >
      <!-- Desktop Navigation Header (hidden on mobile) -->
      <div class="hidden md:flex max-w-full w-full px-4 lg:px-6 py-2.5 items-center justify-between gap-3 flex-nowrap">
        
        <!-- Zone 1 (Left): Brand Identity, Sidebar Toggle & Context Breadcrumb -->
        <div class="flex items-center gap-2.5 lg:gap-3 shrink-0 min-w-0">
          <!-- Sidebar Toggle Button (<< / >>) -->
          <button 
            @click="store.toggleSidebar()"
            class="p-2 rounded-xl border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 hover:text-violet-600 dark:hover:text-violet-400 transition cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center font-bold text-xs shadow-xs btn-touch-active shrink-0"
            :title="store.isSidebarCollapsed ? 'توسيع القائمة الجانبية (>>)' : 'طي القائمة الجانبية (<<)'"
            aria-label="تبديل القائمة الجانبية"
          >
            <svg v-if="store.isSidebarCollapsed" xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
            </svg>
          </button>

          <!-- Brand Mark (Unified SVG with Mobile) -->
          <button @click="setView('home')" class="flex items-center gap-2 shrink-0 select-none cursor-pointer">
            <div class="w-7 h-7 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shadow-violet-500/20">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            </div>
            <span class="font-black text-sm lg:text-base tracking-tight text-slate-900 dark:text-white">عقلي</span>
          </button>

          <!-- Subtle Divider -->
          <span class="text-slate-300 dark:text-slate-700 shrink-0 font-light text-sm">/</span>

          <!-- Spatial Context Pill -->
          <div class="min-w-0 flex items-center">
            <span v-if="store.activeView === 'settings'" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200/60 dark:border-violet-800/50 whitespace-nowrap">
              <span>⚙️</span>
              <span>إعدادات النظام</span>
            </span>
            <span v-else-if="store.activeView === 'routines'" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200/60 dark:border-violet-800/50 whitespace-nowrap">
              <span>⏰</span>
              <span>يومياتي والعادات</span>
            </span>
            <span v-else-if="store.activeView === 'social'" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200/60 dark:border-violet-800/50 whitespace-nowrap">
              <span>🚀</span>
              <span>السوشيال ميديا</span>
            </span>
            <span v-else-if="store.activeView === 'access'" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800/50 whitespace-nowrap">
              <span>🔐</span>
              <span>بيانات الوصول</span>
            </span>
            <div v-else-if="activeProject" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/60 max-w-[140px] sm:max-w-[180px] lg:max-w-[220px]">
              <span class="shrink-0 text-violet-500">📁</span>
              <span class="truncate">{{ activeProject.name }}</span>
            </div>
          </div>
        </div>

        <!-- Zone 2 (Center): Focused Primary Workflow Segmented Tabs (4 Views) -->
        <div class="flex items-center justify-center shrink min-w-0">
          <div class="bg-slate-100/70 dark:bg-slate-900/70 backdrop-blur-md border border-slate-200/60 dark:border-slate-800/70 p-1 rounded-2xl flex items-center gap-0.5 lg:gap-1 shadow-inner">
            <!-- Projects Bento Home Tab -->
            <button 
              @click="setView('home')" 
              :class="[
                'px-3 lg:px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 min-h-[36px] btn-touch-active whitespace-nowrap',
                (store.activeView === 'home' || store.activeView === 'project')
                  ? 'glass-tab-active text-violet-700 dark:text-violet-400 shadow-xs font-extrabold' 
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              ]"
              title="المشاريع (Bento Grid)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
              <span>المشاريع</span>
            </button>

            <!-- Routines Tab -->
            <button 
              @click="setView('routines')" 
              :class="[
                'px-3 lg:px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 min-h-[36px] btn-touch-active whitespace-nowrap',
                store.activeView === 'routines' 
                  ? 'glass-tab-active text-violet-600 dark:text-violet-400 font-extrabold shadow-xs' 
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              ]"
              title="يومياتي والعادات والأفكار"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>يومياتي</span>
            </button>

            <!-- Calendar Tab -->
            <button 
              @click="setView('calendar')" 
              :class="[
                'px-3 lg:px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 min-h-[36px] btn-touch-active whitespace-nowrap',
                store.activeView === 'calendar' 
                  ? 'glass-tab-active text-slate-900 dark:text-white shadow-xs font-extrabold' 
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              ]"
              title="التقويم الزمني"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span>التقويم</span>
            </button>

            <!-- Social Tab -->
            <button 
              @click="setView('social')" 
              :class="[
                'px-3 lg:px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 min-h-[36px] btn-touch-active whitespace-nowrap',
                store.activeView === 'social' 
                  ? 'glass-tab-active text-violet-600 dark:text-violet-400 font-extrabold shadow-xs' 
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              ]"
              title="إدارة السوشيال ميديا"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
              <span>السوشيال</span>
            </button>

            <!-- Access Credentials Vault Tab -->
            <button 
              @click="setView('access')" 
              :class="[
                'px-3 lg:px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 min-h-[36px] btn-touch-active whitespace-nowrap',
                store.activeView === 'access' 
                  ? 'glass-tab-active text-teal-600 dark:text-teal-400 font-extrabold shadow-xs' 
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              ]"
              title="خزنة بيانات الوصول والحسابات"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
              <span>بيانات الوصول</span>
            </button>
          </div>
        </div>

        <!-- Zone 3 (Right): Quick Actions & User Command Hub -->
        <div class="flex items-center gap-1.5 lg:gap-2 shrink-0">
          <!-- Quick Search button (Ctrl+K) -->
          <button 
            @click="isQuickSearchOpen = true"
            class="bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/70 dark:border-slate-700/60 rounded-xl px-2.5 lg:px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 transition cursor-pointer shadow-inner shrink-0 btn-touch-active min-h-[38px]"
            title="بحث سريع (Ctrl+K)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span class="hidden xl:inline whitespace-nowrap">بحث سريع...</span>
            <kbd class="hidden lg:inline-flex px-1.5 py-0.5 text-[9px] font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-500 shadow-xs shrink-0">Ctrl K</kbd>
          </button>

          <!-- Quick Create Button (+ إضافة مهمة) -->
          <button 
            @click="triggerQuickCreate"
            class="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-extrabold text-xs px-2.5 lg:px-3 py-1.5 rounded-xl shadow-xs shadow-violet-500/20 hover:-translate-y-0.5 hover:shadow-glass-glow transition-all duration-300 cursor-pointer flex items-center gap-1 min-h-[38px] btn-touch-active shrink-0 whitespace-nowrap"
            title="إضافة مهمة جديدة"
          >
            <span class="text-sm font-black leading-none">+</span>
            <span class="hidden lg:inline">إضافة مهمة</span>
          </button>

          <div class="h-5 w-px bg-slate-200 dark:bg-slate-800 mx-0.5 shrink-0"></div>

          <!-- Notification Bell -->
          <button 
            @click="store.toggleNotificationDrawer()"
            class="w-9 h-9 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 rounded-xl transition cursor-pointer hover:shadow-xs relative flex items-center justify-center btn-touch-active shrink-0"
            title="مركز الإشعارات" aria-label="مركز الإشعارات"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
            <span v-if="unreadNotificationsCount > 0" class="absolute -top-1 -left-1 bg-violet-600 text-white rounded-full text-[9px] font-extrabold w-4 h-4 flex items-center justify-center border border-white dark:border-slate-900 shadow-xs">
              {{ unreadNotificationsCount }}
            </span>
          </button>

          <!-- Theme Toggle -->
          <button 
            @click="store.toggleTheme()" 
            class="w-9 h-9 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 rounded-xl transition cursor-pointer hover:shadow-xs flex items-center justify-center btn-touch-active shrink-0"
            :title="store.theme === 'light' ? 'التبديل إلى الوضع الداكن' : 'التبديل إلى الوضع الفاتح'" 
            aria-label="تبديل مظهر النظام"
          >
            <svg v-if="store.theme === 'light'" xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m12.828 9.9l-.707-.707M6.343 6.343l-.707-.707M14.25 12a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
            </svg>
          </button>

          <!-- User Profile Command Hub (Popover Menu) -->
          <div ref="userMenuRef" class="relative shrink-0">
            <!-- Trigger Button -->
            <button 
              @click="isUserMenuOpen = !isUserMenuOpen"
              :class="[
                'flex items-center gap-2 p-1.5 pl-2.5 rounded-xl border transition cursor-pointer btn-touch-active min-h-[38px]',
                isUserMenuOpen 
                  ? 'bg-violet-50 dark:bg-violet-950/40 border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300' 
                  : 'bg-white/80 dark:bg-slate-900/80 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
              ]"
              title="قائمة المستخدم والإعدادات"
              aria-haspopup="true"
              :aria-expanded="isUserMenuOpen"
            >
              <!-- Avatar with initials -->
              <div class="w-6 h-6 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-600 text-white font-extrabold text-[10px] flex items-center justify-center shadow-xs shrink-0">
                {{ userInitials }}
              </div>
              <!-- User First Name -->
              <span class="text-xs font-bold truncate max-w-[80px] hidden xl:inline-block leading-none">
                {{ userFirstName }}
              </span>
              <!-- Chevron icon -->
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                :class="['h-3 w-3 text-slate-400 transition-transform duration-200 shrink-0', isUserMenuOpen ? 'rotate-180 text-violet-600' : '']" 
                fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"
              >
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            <!-- Popover Card -->
            <Transition name="fade">
              <div 
                v-if="isUserMenuOpen"
                class="absolute top-full mt-2 left-0 w-64 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200/90 dark:border-slate-800 p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150"
              >
                <!-- Header Info -->
                <div class="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 mb-2 border border-slate-100 dark:border-slate-800">
                  <div class="flex items-center gap-2.5">
                    <div class="w-8 h-8 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white font-black text-xs flex items-center justify-center shadow-xs shrink-0">
                      {{ userInitials }}
                    </div>
                    <div class="min-w-0 flex-1 text-right">
                      <div class="text-xs font-black text-slate-900 dark:text-white truncate">
                        {{ store.currentUser?.name || 'مستخدم' }}
                      </div>
                      <div class="text-[10px] font-bold text-violet-600 dark:text-violet-400 truncate">
                        {{ store.currentUser?.role?.name || 'عضو في مساحة العمل' }}
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Section 1: Productivity Toggles -->
                <div class="space-y-1 mb-2">
                  <!-- Zen Mode -->
                  <button 
                    @click="toggleZenFromMenu"
                    class="w-full px-3 py-2 rounded-xl text-right text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition cursor-pointer group"
                  >
                    <div class="flex items-center gap-2">
                      <span class="text-sm">🧘</span>
                      <span>وضع التركيز (Zen Mode)</span>
                    </div>
                    <span class="text-[10px] px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 group-hover:bg-violet-100 group-hover:text-violet-700 dark:group-hover:bg-violet-950/60 dark:group-hover:text-violet-300 transition">تفعيل</span>
                  </button>

                  <!-- Celebration Audio -->
                  <button 
                    @click="store.toggleCelebrations()"
                    class="w-full px-3 py-2 rounded-xl text-right text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition cursor-pointer"
                    :aria-pressed="store.celebrationsEnabled"
                  >
                    <div class="flex items-center gap-2">
                      <span class="text-sm">{{ store.celebrationsEnabled ? '🎉' : '🔇' }}</span>
                      <span>أصوات الاحتفال بالإنجاز</span>
                    </div>
                    <span :class="[
                      'text-[10px] px-2 py-0.5 rounded-md font-extrabold transition',
                      store.celebrationsEnabled 
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' 
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                    ]">
                      {{ store.celebrationsEnabled ? 'مفعّل' : 'صامت' }}
                    </span>
                  </button>
                </div>

                <div class="border-t border-slate-100 dark:border-slate-800/80 my-1"></div>

                <!-- Section 2: System Settings -->
                <div class="space-y-1 mb-2">
                  <button 
                    @click="isShortcutsModalOpen = true; isUserMenuOpen = false"
                    class="w-full px-3 py-2 rounded-xl text-right text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition cursor-pointer"
                  >
                    <div class="flex items-center gap-2">
                      <span class="text-sm">⌨️</span>
                      <span>اختصارات الكيبورد</span>
                    </div>
                    <kbd class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-mono">?</kbd>
                  </button>

                  <button 
                    @click="handleOpenSettings"
                    class="w-full px-3 py-2 rounded-xl text-right text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition cursor-pointer"
                  >
                    <div class="flex items-center gap-2">
                      <span class="text-sm">⚙️</span>
                      <span>الإعدادات والملف الشخصي</span>
                    </div>
                    <span class="text-slate-400 text-xs">←</span>
                  </button>
                </div>

                <div class="border-t border-slate-100 dark:border-slate-800/80 my-1"></div>

                <!-- Section 3: Logout -->
                <div>
                  <button 
                    @click="handleUserMenuLogout"
                    class="w-full px-3 py-2 rounded-xl text-right text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 transition cursor-pointer"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </div>
      </div>

      <!-- Mobile Native App Top Bar (md:hidden) -->
      <div class="md:hidden px-3 sm:px-4 py-2 flex items-center justify-between gap-1.5 sm:gap-2 min-h-[52px] border-b border-slate-200/50 dark:border-slate-800/50 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl">
        <!-- Right: Logo & System Branding -->
        <div class="flex items-center gap-1.5 shrink-0">
          <div class="w-8 h-8 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center shadow-md shadow-violet-500/20 shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 012 2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
          </div>
          <span class="text-sm sm:text-base font-black tracking-tight text-slate-900 dark:text-slate-50 leading-tight">عقلي</span>
        </div>

        <!-- Center: Active Context / Project Picker Button -->
        <button 
          @click="showMobileProjectsSheet = true"
          class="flex-1 min-w-0 max-w-[170px] sm:max-w-[220px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-violet-50/80 dark:bg-slate-800/80 hover:bg-violet-100 dark:hover:bg-slate-700 text-violet-700 dark:text-violet-300 text-xs font-bold border border-violet-200/70 dark:border-slate-700/80 transition-all min-h-[38px] shadow-sm cursor-pointer mx-1"
          title="تبديل المشروع النشط" aria-label="تبديل المشروع النشط"
        >
          <span v-if="store.activeView === 'social'" class="text-xs shrink-0">🚀</span>
          <span v-else-if="store.activeView === 'access'" class="text-xs shrink-0">🔐</span>
          <svg v-else xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 text-violet-500 dark:text-violet-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
          </svg>
          <span class="truncate min-w-0 text-center">
            {{
              store.activeView === 'social' ? 'السوشيال ميديا' :
              store.activeView === 'access' ? 'بيانات الوصول' :
              store.activeView === 'routines' ? 'يومياتي والعادات' :
              store.activeView === 'settings' ? 'الإعدادات' :
              (activeProject?.name || store.activeProject?.name || 'جميع المشاريع')
            }}
          </span>
          <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 text-violet-400 shrink-0 opacity-80" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        <!-- Left: Quick Actions (Refresh, Search, Create Task/Post, Notifications) -->
        <div class="flex items-center gap-0.5 shrink-0">
          <button 
            @click="handleMobileRefresh"
            :disabled="isRefreshingApp"
            class="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer shrink-0 active:scale-95"
            title="تحديث التطبيق" aria-label="تحديث التطبيق"
          >
            <svg xmlns="http://www.w3.org/2000/svg" :class="['h-4.5 w-4.5', isRefreshingApp ? 'animate-spin text-violet-600' : '']" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>

          <button 
            @click="isQuickSearchOpen = true"
            class="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer shrink-0"
            title="بحث سريع" aria-label="بحث سريع"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </button>

          <button 
            @click="triggerQuickCreate"
            class="min-h-[44px] min-w-[44px] px-2.5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-md shadow-violet-500/20 active:scale-95 transition cursor-pointer flex items-center justify-center gap-1 shrink-0"
            :title="store.activeView === 'social' ? 'إنشاء منشور جديد' : 'إضافة مهمة جديدة'"
            :aria-label="store.activeView === 'social' ? 'إنشاء منشور جديد' : 'إضافة مهمة جديدة'"
          >
            <span class="text-base font-black leading-none">+</span>
            <span class="text-[11px] font-bold hidden sm:inline">{{ store.activeView === 'social' ? 'منشور' : 'مهمة' }}</span>
          </button>

          <button 
            @click="store.toggleNotificationDrawer()"
            class="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer relative shrink-0"
            title="مركز الإشعارات" aria-label="مركز الإشعارات"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
            <span v-if="unreadNotificationsCount > 0" class="absolute top-1.5 left-1.5 bg-violet-600 text-white rounded-full text-[9px] font-black w-4 h-4 flex items-center justify-center border border-white dark:border-slate-900 shadow-sm">
              {{ unreadNotificationsCount }}
            </span>
          </button>
        </div>
      </div>
    </header>

    <!-- Main Workspace Area -->
    <main class="max-w-full w-full px-4 md:px-8 py-6 pb-28 md:pb-8 transition-all duration-500 relative">
      <!-- Floating Exit Focus Mode Panel at the top -->
      <div v-if="store.isFocusMode" class="flex justify-center mb-8 animate-fade-in">
        <button 
          @click="store.isFocusMode = false"
          class="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-extrabold px-6 py-3 rounded-full text-xs shadow-lg shadow-violet-500/25 cursor-pointer flex items-center space-x-2 transition hover:scale-[1.03]"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
          <span>الخروج من وضع التركيز (Zen Mode)</span>
        </button>
      </div>

      <!-- Dynamic 3-Column Responsive Desktop Grid (xl:grid-cols-12) -->
      <div :class="[
        store.isFocusMode ? 'max-w-full w-full space-y-8' : 'grid grid-cols-1 md:grid-cols-12 gap-6 items-start xl:grid-cols-12'
      ]">
        
        <!-- Left Sidebar: Project Settings (hidden on Bento Home, Project Wall, settings, routines, social, access) -->
        <div 
          v-if="!store.isFocusMode && !['home', 'project', 'settings', 'routines', 'social', 'access'].includes(store.activeView)" 
          :class="[
            'hidden md:block transition-all duration-300',
            store.isSidebarCollapsed ? 'xl:col-span-1 md:col-span-2' : 'xl:col-span-3 md:col-span-4'
          ]"
        >
          <ProjectPanel />
        </div>

        <!-- Main Workspace Canvas: Dynamic Columns -->
        <div :class="[
          store.isFocusMode 
            ? 'w-full space-y-8' 
            : ['home', 'project', 'settings', 'routines', 'social', 'access'].includes(store.activeView)
              ? 'md:col-span-12' 
              : (store.isSidebarCollapsed && !store.isInspectorOpen) 
                ? 'xl:col-span-11 md:col-span-10' 
                : (!store.isSidebarCollapsed && store.isInspectorOpen) 
                  ? 'xl:col-span-6 md:col-span-8' 
                  : (store.isSidebarCollapsed && store.isInspectorOpen) 
                    ? 'xl:col-span-8 md:col-span-10' 
                    : 'xl:col-span-9 md:col-span-8', 
          'space-y-8 transition-all duration-500'
        ]">
          
          <!-- Selected Workspace View -->
          <div v-if="store.activeView === 'home'">
            <BentoHome @set-view="setView" />
          </div>
          <div v-else-if="store.activeView === 'project'">
            <ProjectWall @back-home="setView('home')" />
          </div>
          <div v-else :class="[
            'glass-card rounded-3xl transition-all duration-500',
            (store.activeView === 'routines' || store.activeView === 'social' || store.activeView === 'access') ? 'p-1 sm:p-4 border-0 shadow-none bg-transparent dark:bg-transparent backdrop-blur-none' : 'p-2 sm:p-6',
            store.isFocusMode 
              ? 'shadow-2xl shadow-violet-500/[0.02] border-violet-500/20 dark:border-violet-900/35 ring-1 ring-violet-500/10' 
              : 'shadow-glass-md'
          ]">
            <div v-if="store.activeView === 'settings'">
              <Settings />
            </div>
            <div v-else-if="store.activeView === 'routines'">
              <HabitDetail v-if="activeHabitId" :habitId="activeHabitId" />
              <DailyRoutines v-else />
            </div>
            <div v-else-if="store.activeView === 'social'">
              <SocialMediaBoard />
            </div>
            <div v-else-if="store.activeView === 'access'">
              <AccessCredentialsVault />
            </div>

            <div v-else-if="!activeProject" class="text-center py-24 text-sm text-slate-500 italic font-medium">
              يرجى إنشاء مشروع جديد أو استعادته من سلة المهملات لبدء تخطيط المهام.
            </div>
            <div v-else>
              <KeepAlive>
                <component :is="store.activeView === 'kanban' ? TaskBoard : store.activeView === 'list' ? TaskList : TaskCalendar" />
              </KeepAlive>
            </div>
          </div>

          <!-- Project Documents and Notes Block - Legacy views only (now integrated inside ProjectWall) -->
          <div class="space-y-3.5" v-if="activeProject && !['home', 'project', 'settings', 'routines', 'social', 'access'].includes(store.activeView)">
            <ProjectDocuments :key="store.activeProjectId" />
          </div>

        </div>

        <!-- Quick Inspector Panel (<QuickInspector />): Docked Right Column (3 cols on xl) -->
        <!-- Task inspector.
             It used to be `hidden xl:block`, so on every phone, tablet and
             sub-1280px laptop a single tap on a task set the state and
             rendered nothing at all. Below xl it now opens as a bottom sheet;
             at xl and above it stays the docked third column. -->
        <template v-if="!store.isFocusMode && store.activeView !== 'settings' && store.activeView !== 'routines'">
          <Transition name="fade">
            <div
              v-if="store.isInspectorOpen"
              @click="store.closeTaskInspector()"
              class="xl:hidden fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-overlay"
              aria-hidden="true"
            ></div>
          </Transition>

          <Transition name="sheet">
            <div
              v-if="store.isInspectorOpen"
              class="fixed inset-x-0 bottom-0 z-sheet max-h-[88vh] overflow-y-auto
                     xl:static xl:inset-auto xl:max-h-none xl:overflow-visible xl:col-span-3"
              role="dialog"
              aria-modal="true"
              aria-label="تفاصيل المهمة"
            >
              <QuickInspector />
            </div>
          </Transition>
        </template>

      </div>
    </main>

    <!-- Quick Search Modal (Ctrl+K) -->
    <Transition name="fade">
      <div v-if="isQuickSearchOpen" class="fixed inset-0 z-[100] flex items-start justify-center pt-20 p-4" dir="rtl">
        <div @click="isQuickSearchOpen = false" class="absolute inset-0 bg-slate-900/60 backdrop-blur-sm z-[100]"></div>
        <div class="relative z-[101] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden p-4 space-y-4">
          <div class="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-violet-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input 
              v-model="quickSearchQuery"
              type="text" 
              placeholder="ابحث عن مشروع أو مهمة... (اضغط Esc للإغلاق)"
              class="w-full bg-transparent text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
              autofocus
            />
            <button @click="isQuickSearchOpen = false" class="text-xs text-slate-400 font-mono font-bold bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-lg">Esc</button>
          </div>

          <div class="max-h-80 overflow-y-auto space-y-3">
            <!-- Projects Search Results -->
            <div v-if="quickSearchResults.projects.length > 0">
              <span class="text-[10px] font-extrabold text-slate-400 block mb-1">المشاريع</span>
              <div 
                v-for="p in quickSearchResults.projects" 
                :key="p.id"
                @click="selectSearchResult(p, 'project')"
                class="p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer flex items-center justify-between transition text-xs"
              >
                <span class="font-bold text-slate-800 dark:text-slate-200">{{ p.name }}</span>
                <span class="text-[10px] text-violet-600 dark:text-violet-400 font-bold">الانتقال للمشروع ↗</span>
              </div>
            </div>

            <!-- Tasks Search Results -->
            <div v-if="quickSearchResults.tasks.length > 0">
              <span class="text-[10px] font-extrabold text-slate-400 block mb-1">المهام</span>
              <div 
                v-for="t in quickSearchResults.tasks" 
                :key="t.id"
                @click="selectSearchResult(t, 'task')"
                class="p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer flex items-center justify-between transition text-xs"
              >
                <div class="flex flex-col">
                  <span class="font-bold text-slate-800 dark:text-slate-200">{{ t.title }}</span>
                  <span class="text-[10px] text-slate-400">{{ t.status }}</span>
                </div>
                <span class="text-[10px] text-violet-600 dark:text-violet-400 font-bold">معاينة ↗</span>
              </div>
            </div>

            <!-- Access Credentials Search Results -->
            <div v-if="quickSearchResults.credentials.length > 0">
              <span class="text-[10px] font-extrabold text-slate-400 block mb-1">بيانات الوصول</span>
              <div 
                v-for="c in quickSearchResults.credentials" 
                :key="'cred-' + c.id"
                @click="selectSearchResult(c, 'credential')"
                class="p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer flex items-center justify-between transition text-xs"
              >
                <div class="flex flex-col">
                  <span class="font-bold text-slate-800 dark:text-slate-200">🔐 {{ c.title }}</span>
                  <span class="text-[10px] text-slate-400">{{ c.username || c.email || c.url || 'بيانات دخول' }}</span>
                </div>
                <span class="text-[10px] text-teal-600 dark:text-teal-400 font-bold">فتح ↗</span>
              </div>
            </div>

            <div v-if="quickSearchQuery && quickSearchResults.projects.length === 0 && quickSearchResults.tasks.length === 0 && quickSearchResults.credentials.length === 0" class="py-8 text-center text-xs text-slate-400 italic">
              لم يتم العثور على أي نتائج مطابقة لـ "{{ quickSearchQuery }}"
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Active Task Dialog & Universal Quick Capture -->
    <TaskModal />
    <QuickCaptureModal />

    <!-- Slide-out / Bottom Sheet Notifications Drawer -->
    <Transition name="sheet">
      <div v-if="store.isNotificationDrawerOpen" class="fixed inset-0 z-[100] flex items-end sm:items-stretch justify-center sm:justify-start" dir="rtl">
        <div 
          @click="store.isNotificationDrawerOpen = false" 
          class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] transition-opacity duration-300 cursor-pointer"
        ></div>
        
        <div 
          class="relative z-[101] bg-white dark:bg-slate-900 border-t sm:border-t-0 sm:border-r border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-none w-full sm:max-w-sm max-h-[85vh] sm:max-h-none sm:h-full shadow-2xl p-5 sm:p-6 overflow-y-auto scrollbar-hide text-right transform transition-all duration-300"
        >
          <!-- Drag handle. The dismiss gesture lives HERE, not on the
               scrollable panel: bound to the panel, any scroll past 50px
               closed the sheet and discarded the user's edits. -->
          <div
            @touchstart="handleTouchStart"
            @touchmove="handleTouchMove"
            @touchend="handleTouchEnd(() => store.isNotificationDrawerOpen = false)"
            class="shrink-0 sm:hidden flex justify-center py-2.5 cursor-grab touch-none"
            aria-hidden="true"
          >
            <div class="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full"></div>
          </div>
          <NotificationCenter />
        </div>
      </div>
    </Transition>

    <!-- ══════════════════════════════════════════════════════════ -->
    <!--  MOBILE APP FLOATING STICKY BOTTOM NAVIGATION BAR (md:hidden) -->
    <!-- ══════════════════════════════════════════════════════════ -->
    <!-- Mobile Bottom Nav (now includes center + Quick Capture button) -->
    <MobileBottomNav 
      v-if="!store.isFocusMode" 
      class="md:hidden"
      v-model:showProjectsSheet="showMobileProjectsSheet" 
      v-model:showMoreSheet="showMobileMoreSheet" 
      @set-view="setView" 
      @quick-create="triggerQuickCreate"
    />

    <!-- Mobile Projects Bottom Sheet Drawer -->
    <Transition name="sheet">
      <div v-if="showMobileProjectsSheet" class="md:hidden fixed inset-0 z-[100] flex items-end justify-center" dir="rtl">
        <div 
          @click="showMobileProjectsSheet = false" 
          class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] transition-opacity"
        ></div>
        <div 
          class="relative z-[101] w-full bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl p-5 shadow-2xl max-h-[85vh] overflow-y-auto"
        >
          <!-- Drag handle. The dismiss gesture lives HERE, not on the
               scrollable panel: bound to the panel, any scroll past 50px
               closed the sheet and discarded the user's edits. -->
          <div
            @touchstart="handleTouchStart"
            @touchmove="handleTouchMove"
            @touchend="handleTouchEnd(() => showMobileProjectsSheet = false)"
            class="shrink-0 flex justify-center py-2.5 cursor-grab touch-none"
            aria-hidden="true"
          >
            <div class="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full"></div>
          </div>
          <div class="flex items-center justify-between mb-4">
            <h3 class="text-sm font-black text-slate-900 dark:text-white">إدارة المشاريع والتصنيفات</h3>
            <button @click="showMobileProjectsSheet = false" class="text-xs font-bold text-slate-400 p-1 cursor-pointer">إغلاق ✕</button>
          </div>
          <ProjectPanel />
        </div>
      </div>
    </Transition>

    <!-- Mobile More / Quick Settings Bottom Sheet Drawer -->
    <Transition name="sheet">
      <div v-if="showMobileMoreSheet" class="md:hidden fixed inset-0 z-[100] flex items-end justify-center" dir="rtl">
        <div 
          @click="showMobileMoreSheet = false" 
          class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] transition-opacity"
        ></div>
        <div 
          class="relative z-[101] w-full bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl p-5 shadow-2xl max-h-[85vh] overflow-y-auto"
        >
          <!-- Drag handle. The dismiss gesture lives HERE, not on the
               scrollable panel: bound to the panel, any scroll past 50px
               closed the sheet and discarded the user's edits. -->
          <div
            @touchstart="handleTouchStart"
            @touchmove="handleTouchMove"
            @touchend="handleTouchEnd(() => showMobileMoreSheet = false)"
            class="shrink-0 flex justify-center py-2.5 cursor-grab touch-none"
            aria-hidden="true"
          >
            <div class="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full"></div>
          </div>
          
          <!-- User Profile Header -->
          <div class="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 mb-4">
            <div class="text-right">
              <span class="text-sm font-black text-slate-900 dark:text-white block">{{ store.currentUser?.name }}</span>
              <span class="text-xs text-slate-400 font-bold block">{{ store.currentUser?.role?.name || 'زائر' }}</span>
            </div>
            <button @click="handleLogout" class="px-3.5 py-1.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-extrabold cursor-pointer">
              تسجيل الخروج
            </button>
          </div>

          <!-- Quick Actions Grid -->
          <div class="grid grid-cols-2 gap-3 mb-2">
            <button 
              @click="store.toggleNotificationDrawer(); showMobileMoreSheet = false" 
              class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800 text-right flex items-center justify-between cursor-pointer"
            >
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200">الإشعارات</span>
              <span class="px-2 py-0.5 rounded-md bg-violet-600 text-white text-[10px] font-black">{{ unreadNotificationsCount }}</span>
            </button>

            <button 
              @click="store.toggleTheme()" 
              class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800 text-right flex items-center justify-between cursor-pointer"
            >
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200">المظهر</span>
              <span class="text-xs font-bold">{{ store.theme === 'light' ? '🌙 داكن' : '☀️ فاتح' }}</span>
            </button>

            <button 
              @click="store.toggleCelebrations()" 
              class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800 text-right flex items-center justify-between cursor-pointer"
              :aria-pressed="store.celebrationsEnabled"
            >
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200">الاحتفال بالإنجاز</span>
              <span class="text-xs font-bold">{{ store.celebrationsEnabled ? '🎉 مفعّل' : '🔇 صامت' }}</span>
            </button>

            <button 
              @click="openRoutineSection('#ideas')" 
              class="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/40 text-right flex items-center justify-between cursor-pointer"
            >
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200">💡 أفكاري</span>
              <span class="text-[11px] font-bold text-amber-700 dark:text-amber-400">←</span>
            </button>

            <button 
              @click="openRoutineSection('#challenges')" 
              class="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/40 text-right flex items-center justify-between cursor-pointer"
            >
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200">🏆 التحديات</span>
              <span class="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">←</span>
            </button>

            <button 
              @click="setView('social'); showMobileMoreSheet = false" 
              class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800 text-right flex items-center justify-between col-span-2 cursor-pointer"
            >
              <div class="flex items-center gap-2">
                <span class="text-base">🚀</span>
                <span class="text-xs font-bold text-slate-800 dark:text-slate-200">إدارة السوشيال ميديا</span>
              </div>
              <span class="text-[11px] font-bold text-violet-600 dark:text-violet-400">جدولة ونشر</span>
            </button>

            <button 
              @click="setView('access'); showMobileMoreSheet = false" 
              class="p-3.5 rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800/40 text-right flex items-center justify-between col-span-2 cursor-pointer"
            >
              <div class="flex items-center gap-2">
                <span class="text-base">🔐</span>
                <span class="text-xs font-bold text-slate-800 dark:text-slate-200">خزنة بيانات الوصول</span>
              </div>
              <span class="text-[11px] font-bold text-teal-600 dark:text-teal-400">الحسابات والمشاريع</span>
            </button>

            <button 
              @click="handleMobileRefresh" 
              class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800 text-right flex items-center justify-between col-span-2 cursor-pointer"
            >
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200">تحديث التطبيق والبيانات (Refresh)</span>
              <span class="text-xs font-bold text-violet-600 dark:text-violet-400">🔄 تحديث</span>
            </button>

            <button 
              @click="goToSettings(); showMobileMoreSheet = false" 
              class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800 text-right flex items-center justify-between col-span-2 cursor-pointer"
            >
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200">الإعدادات وإدارة النظام</span>
              <span class="text-xs">⚙️</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <ToastHost />
    <ConfirmModal />
    <ShortcutsModal :isOpen="isShortcutsModalOpen" @close="isShortcutsModalOpen = false" />

  </div>
</template>

