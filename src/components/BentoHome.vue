<script setup>
import { ref, computed } from 'vue'
import { store } from '../store'

const emit = defineEmits(['open-project', 'set-view', 'open-quick-capture'])

const selectedFilter = ref('all') // 'all' | 'active' | `cat:${id}`
const searchQuery = ref('')
const showQuietProjects = ref(false)

// Inline quick capture state
const inlineText = ref('')
const inlineProjectId = ref(null)
const isSavingInline = ref(false)

// New project preset modal state
const isCreateModalOpen = ref(false)
const newProjName = ref('')
const newProjDesc = ref('')
const newProjCategoryId = ref(null)
const newProjPreset = ref('website')
const newProjAccent = ref('violet')
const newProjIcon = ref('🚀')
const isCreatingProject = ref(false)

const PROJECT_PRESETS = [
  {
    id: 'website',
    label: 'موقع / سيستم',
    icon: '💻',
    accent: 'indigo',
    desc: 'مهام + سياق AI + ملفات + روابط الهوست والكود',
    modules: ['ai_context', 'tasks', 'knowledge', 'resources']
  },
  {
    id: 'social',
    label: 'سوشيال ميديا',
    icon: '📱',
    accent: 'rose',
    desc: 'مهام + سياق AI + ملفات + إدارة السوشيال + روابط',
    modules: ['ai_context', 'tasks', 'knowledge', 'social', 'resources']
  },
  {
    id: 'partner',
    label: 'شريك نجاح',
    icon: '🤝',
    accent: 'emerald',
    desc: 'مهام + سياق AI + ملاحظات واجتماعات + ملفات',
    modules: ['ai_context', 'tasks', 'knowledge', 'notes', 'resources']
  },
  {
    id: 'custom',
    label: 'مشروع خفيف',
    icon: '✨',
    accent: 'amber',
    desc: 'مهام + سياق AI + ملفات (وتضيف الباقي براحتك)',
    modules: ['ai_context', 'tasks', 'knowledge']
  }
]

const ACCENT_STYLES = {
  violet: {
    ring: 'border-violet-200/80 dark:border-violet-800/50',
    badge: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
    dot: 'bg-violet-500',
    heroBg: 'from-violet-50/90 via-white to-indigo-50/60 dark:from-violet-950/40 dark:via-slate-900 dark:to-indigo-950/30',
    bar: 'bg-violet-500'
  },
  indigo: {
    ring: 'border-indigo-200/80 dark:border-indigo-800/50',
    badge: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
    dot: 'bg-indigo-500',
    heroBg: 'from-indigo-50/90 via-white to-sky-50/60 dark:from-indigo-950/40 dark:via-slate-900 dark:to-sky-950/30',
    bar: 'bg-indigo-500'
  },
  emerald: {
    ring: 'border-emerald-200/80 dark:border-emerald-800/50',
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    heroBg: 'from-emerald-50/90 via-white to-teal-50/60 dark:from-emerald-950/40 dark:via-slate-900 dark:to-teal-950/30',
    bar: 'bg-emerald-500'
  },
  rose: {
    ring: 'border-rose-200/80 dark:border-rose-800/50',
    badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    dot: 'bg-rose-500',
    heroBg: 'from-rose-50/90 via-white to-orange-50/60 dark:from-rose-950/40 dark:via-slate-900 dark:to-orange-950/30',
    bar: 'bg-rose-500'
  },
  amber: {
    ring: 'border-amber-200/80 dark:border-amber-800/50',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    dot: 'bg-amber-500',
    heroBg: 'from-amber-50/90 via-white to-yellow-50/60 dark:from-amber-950/40 dark:via-slate-900 dark:to-yellow-950/30',
    bar: 'bg-amber-500'
  },
  sky: {
    ring: 'border-sky-200/80 dark:border-sky-800/50',
    badge: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
    dot: 'bg-sky-500',
    heroBg: 'from-sky-50/90 via-white to-cyan-50/60 dark:from-sky-950/40 dark:via-slate-900 dark:to-cyan-950/30',
    bar: 'bg-sky-500'
  }
}

const ACCENT_KEYS = Object.keys(ACCENT_STYLES)

const getProjectAccent = (project) => {
  if (project.accentColor && ACCENT_STYLES[project.accentColor]) {
    return ACCENT_STYLES[project.accentColor]
  }
  const idx = Math.abs(Number(project.id) || 0) % ACCENT_KEYS.length
  return ACCENT_STYLES[ACCENT_KEYS[idx]]
}

const getProjectIcon = (project) => {
  if (project.icon) return project.icon
  const mods = project.modules || []
  if (mods.includes('social')) return '📱'
  if (mods.includes('notes')) return '🤝'
  return '📁'
}

const greetingText = computed(() => {
  const hour = new Date().getHours()
  if (hour < 12) return 'صباح الخير'
  if (hour < 18) return 'مساء النور'
  return 'مساء الخير'
})

const userFirstName = computed(() => {
  const name = store.currentUser?.name?.trim() || ''
  return name ? name.split(/\s+/)[0] : ''
})

const todayDateLabel = computed(() => {
  try {
    return new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
  } catch {
    return ''
  }
})

// Today Pulse stats from DailyRoutines
const todayKey = computed(() => store.getTodayDateKey ? store.getTodayDateKey() : new Date().toISOString().slice(0, 10))

const todayDailyTasks = computed(() => {
  const all = store.dailyTasks || []
  return all.filter(t => {
    const d = t.dueDate || t.due_date
    return !d || d === todayKey.value
  })
})

const todayDoneTasksCount = computed(() => todayDailyTasks.value.filter(t => t.completed).length)

const todayHabitsStats = computed(() => {
  const habits = store.habits || []
  const done = habits.filter(h => {
    const logs = h.logs || h.completedDates || {}
    if (Array.isArray(logs)) return logs.includes(todayKey.value)
    return Boolean(logs[todayKey.value])
  }).length
  return { done, total: habits.length }
})

const activeChallengesCount = computed(() =>
  (store.challenges || []).filter(c => c.status !== 'completed' && c.status !== 'cancelled').length
)

// Live projects ranked by Activity
const computeActivityScore = (p) => {
  const now = Date.now()
  const ts = p.lastActivityAt ? new Date(p.lastActivityAt).getTime() : 0
  const ageHours = ts ? Math.max(0, (now - ts) / 3600000) : 9999
  let recencyScore = 0
  if (ageHours < 6) recencyScore = 100
  else if (ageHours < 24) recencyScore = 80
  else if (ageHours < 72) recencyScore = 55
  else if (ageHours < 168) recencyScore = 30
  else if (ageHours < 336) recencyScore = 12

  const openTasks = Number(p.openTasksCount || 0)
  const taskScore = Math.min(openTasks * 8, 60)
  return recencyScore + taskScore
}

const formatRelativeTime = (iso) => {
  if (!iso) return 'هادئ'
  const diffMs = Date.now() - new Date(iso).getTime()
  if (isNaN(diffMs) || diffMs < 0) return 'الآن'
  const mins = Math.floor(diffMs / 60000)
  if (mins < 2) return 'الآن'
  if (mins < 60) return `منذ ${mins} د`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `منذ ${hrs} س`
  const days = Math.floor(hrs / 24)
  if (days === 1) return 'أمس'
  if (days < 7) return `منذ ${days} أيام`
  return `منذ ${Math.floor(days / 7)} أسبوع`
}

const getProgressPercent = (p) => {
  const total = Number(p.total_tasks_count || 0)
  if (total === 0) return 0
  const open = Number(p.openTasksCount || 0)
  return Math.round(((total - open) / total) * 100)
}

const liveProjects = computed(() => {
  return (store.projects || [])
    .filter(p => !p.isDeleted)
    .map(p => ({ ...p, _score: computeActivityScore(p) }))
    .sort((a, b) => b._score - a._score)
})

const filteredProjects = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return liveProjects.value.filter(p => {
    if (q && !p.name.toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) {
      return false
    }
    if (selectedFilter.value === 'active') {
      return p._score >= 25 || (p.openTasksCount || 0) > 0
    }
    if (selectedFilter.value.startsWith('cat:')) {
      const catId = Number(selectedFilter.value.slice(4))
      return Number(p.categoryId) === catId
    }
    return true
  })
})

const activeProjects = computed(() => {
  if (selectedFilter.value !== 'all' || searchQuery.value.trim()) {
    return filteredProjects.value
  }
  const active = filteredProjects.value.filter(p => p._score >= 15 || (p.openTasksCount || 0) > 0)
  return active.length > 0 ? active : filteredProjects.value
})

const quietProjects = computed(() => {
  if (selectedFilter.value !== 'all' || searchQuery.value.trim()) return []
  const activeIds = new Set(activeProjects.value.map(p => p.id))
  return filteredProjects.value.filter(p => !activeIds.has(p.id))
})

const heroProjects = computed(() => activeProjects.value.slice(0, 2))
const gridProjects = computed(() => activeProjects.value.slice(2))

// Inline `#project` hashtag suggestion
const hashtagMatch = computed(() => {
  const m = inlineText.value.match(/#([^\s#]*)$/)
  return m ? m[1].toLowerCase() : null
})

const hashtagSuggestions = computed(() => {
  if (hashtagMatch.value === null) return []
  return liveProjects.value
    .filter(p => p.name.toLowerCase().includes(hashtagMatch.value))
    .slice(0, 5)
})

const pickHashtagProject = (proj) => {
  inlineProjectId.value = proj.id
  inlineText.value = inlineText.value.replace(/#([^\s#]*)$/, '').trim()
}

const selectedInlineProject = computed(() =>
  liveProjects.value.find(p => p.id === inlineProjectId.value) || null
)

const submitInlineCapture = async () => {
  const text = inlineText.value.trim()
  if (!text || isSavingInline.value) return
  isSavingInline.value = true
  try {
    let targetProjectId = inlineProjectId.value
    let cleanTitle = text
    // Auto-match #ProjectName if typed directly
    if (!targetProjectId) {
      const tag = text.match(/#([^\s#]+)/)
      if (tag) {
        const found = liveProjects.value.find(p => p.name.toLowerCase().includes(tag[1].toLowerCase()))
        if (found) {
          targetProjectId = found.id
          cleanTitle = text.replace(tag[0], '').trim() || text
        }
      }
    }
    const ok = await store.quickCaptureItem({
      title: cleanTitle,
      projectId: targetProjectId,
      dueDate: store.getTodayDateKey ? store.getTodayDateKey() : null
    })
    if (ok) {
      inlineText.value = ''
      inlineProjectId.value = null
    }
  } finally {
    isSavingInline.value = false
  }
}

const openProject = (project) => {
  store.openProjectWall(project.id)
  emit('open-project', project.id)
}

const selectPreset = (preset) => {
  newProjPreset.value = preset.id
  newProjAccent.value = preset.accent
  newProjIcon.value = preset.icon
}

const openCreateProjectModal = () => {
  newProjName.value = ''
  newProjDesc.value = ''
  newProjCategoryId.value = null
  selectPreset(PROJECT_PRESETS[0])
  isCreateModalOpen.value = true
}

const handleCreateProject = async () => {
  const name = newProjName.value.trim()
  if (!name || isCreatingProject.value) return
  isCreatingProject.value = true
  try {
    const preset = PROJECT_PRESETS.find(p => p.id === newProjPreset.value) || PROJECT_PRESETS[0]
    const created = await store.createProjectWithPreset({
      name,
      description: newProjDesc.value.trim(),
      categoryId: newProjCategoryId.value,
      modules: preset.modules,
      accentColor: newProjAccent.value,
      icon: newProjIcon.value
    })
    if (created?.id) {
      isCreateModalOpen.value = false
      store.openProjectWall(created.id)
    }
  } finally {
    isCreatingProject.value = false
  }
}
</script>

<template>
  <div class="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-28 md:pb-12 space-y-5" dir="rtl">
    <!-- 1. Header & Greeting -->
    <header class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="text-xs font-semibold text-slate-500 dark:text-slate-400">{{ todayDateLabel }}</p>
        <h1 class="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white truncate">
          {{ greetingText }}<span v-if="userFirstName">، {{ userFirstName }}</span>
        </h1>
      </div>
      <button
        @click="openCreateProjectModal"
        class="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-bold shadow-sm hover:opacity-90 active:scale-95 transition flex items-center gap-1.5 shrink-0 cursor-pointer"
        aria-label="إنشاء مشروع جديد"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        <span>مشروع جديد</span>
      </button>
    </header>

    <!-- 2. Top Command Row: Quick Capture + Today Pulse Bento -->
    <section class="grid grid-cols-1 lg:grid-cols-12 gap-3">
      <!-- Quick Capture Box -->
      <div class="lg:col-span-8 relative bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 shadow-sm">
        <form @submit.prevent="submitInlineCapture" class="flex items-center gap-2">
          <div class="flex-1 min-w-0">
            <input
              v-model="inlineText"
              type="text"
              placeholder="إيه في دماغك دلوقتي؟ اكتب مهمة واستخدم # لربطها بمشروع..."
              class="w-full bg-transparent text-sm sm:text-base text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none py-1.5"
              aria-label="التقاط سريع للمهام"
            />
          </div>
          <button
            type="submit"
            :disabled="!inlineText.trim() || isSavingInline"
            class="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 disabled:opacity-40 active:scale-95 transition cursor-pointer shrink-0"
          >
            {{ isSavingInline ? '...' : 'حفظ' }}
          </button>
        </form>

        <!-- Linked Project Chip or Quick Picker Trigger -->
        <div class="mt-2 flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              v-if="selectedInlineProject"
              class="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300"
            >
              <span>{{ getProjectIcon(selectedInlineProject) }} {{ selectedInlineProject.name }}</span>
              <button @click="inlineProjectId = null" type="button" class="hover:text-rose-500 cursor-pointer" aria-label="إزالة الربط">×</button>
            </span>
            <span v-else class="text-[11px] text-slate-400 dark:text-slate-500">
              تُحفظ في <strong>يومياتي</strong> أو اكتب <code class="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-violet-600 dark:text-violet-400">#</code> لربطها بمشروع
            </span>
          </div>
          <button
            type="button"
            @click="store.openQuickCapture(inlineProjectId)"
            class="text-[11px] font-bold text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
          >
            خيارات متقدمة ←
          </button>
        </div>

        <!-- Hashtag Autocomplete Dropdown -->
        <div
          v-if="hashtagSuggestions.length > 0"
          class="absolute left-3 right-3 top-full mt-1.5 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 space-y-0.5"
        >
          <button
            v-for="proj in hashtagSuggestions"
            :key="proj.id"
            type="button"
            @click="pickHashtagProject(proj)"
            class="w-full min-h-[40px] px-3 py-2 rounded-lg text-right text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-violet-50 dark:hover:bg-violet-950/50 flex items-center justify-between cursor-pointer"
          >
            <span class="flex items-center gap-2">
              <span>{{ getProjectIcon(proj) }}</span>
              <span>{{ proj.name }}</span>
            </span>
            <span class="text-[11px] text-slate-400">{{ proj.openTasksCount || 0 }} مهام</span>
          </button>
        </div>
      </div>

      <!-- Today Pulse Tile -->
      <button
        type="button"
        @click="emit('set-view', 'routines')"
        class="lg:col-span-4 text-right bg-gradient-to-br from-slate-900 to-slate-800 dark:from-violet-950/70 dark:to-slate-900 text-white rounded-2xl p-3.5 border border-slate-800 dark:border-violet-800/40 shadow-sm hover:shadow-md active:scale-[0.99] transition flex items-center justify-between gap-3 cursor-pointer"
      >
        <div class="space-y-1">
          <div class="flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span class="text-xs font-bold text-slate-300">نبض اليوم (يومياتي)</span>
          </div>
          <div class="flex items-baseline gap-3">
            <div>
              <span class="text-lg font-black">{{ todayDoneTasksCount }}/{{ todayDailyTasks.length }}</span>
              <span class="text-[11px] text-slate-300 mr-1">مهام</span>
            </div>
            <div v-if="todayHabitsStats.total > 0" class="border-r border-white/15 pr-3">
              <span class="text-lg font-black text-emerald-300">{{ todayHabitsStats.done }}/{{ todayHabitsStats.total }}</span>
              <span class="text-[11px] text-slate-300 mr-1">عادات</span>
            </div>
            <div v-if="activeChallengesCount > 0" class="border-r border-white/15 pr-3">
              <span class="text-lg font-black text-amber-300">{{ activeChallengesCount }}</span>
              <span class="text-[11px] text-slate-300 mr-1">تحديات</span>
            </div>
          </div>
        </div>
        <div class="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </div>
      </button>
    </section>

    <!-- 3. Filter Pills & Quick Search -->
    <section class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          @click="selectedFilter = 'all'"
          :class="[
            'min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer',
            selectedFilter === 'all'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
          ]"
        >
          الكل ({{ liveProjects.length }})
        </button>
        <button
          @click="selectedFilter = 'active'"
          :class="[
            'min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer',
            selectedFilter === 'active'
              ? 'bg-violet-600 text-white shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
          ]"
        >
          🔥 النشطة الآن
        </button>
        <button
          v-for="cat in store.projectCategories"
          :key="cat.id"
          @click="selectedFilter = `cat:${cat.id}`"
          :class="[
            'min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer',
            selectedFilter === `cat:${cat.id}`
              ? 'bg-violet-600 text-white shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
          ]"
        >
          {{ cat.name }}
        </button>
      </div>

      <div class="relative w-full sm:w-56 shrink-0">
        <input
          v-model="searchQuery"
          type="search"
          placeholder="ابحث عن مشروع..."
          class="w-full min-h-[38px] pr-9 pl-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/40"
        />
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
    </section>

    <!-- 4. Empty State -->
    <section
      v-if="filteredProjects.length === 0"
      class="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-3xl p-8 text-center space-y-3"
    >
      <div class="text-4xl">🧩</div>
      <h2 class="text-lg font-extrabold text-slate-800 dark:text-white">مفيش مشاريع مطابقة دلوقتي</h2>
      <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
        ابدأ بإنشاء أول مساحة مشروع لعميلك وهتتجهزلك تلقائيًا بالمهام والملفات وسياق الذكاء الاصطناعي.
      </p>
      <button
        @click="openCreateProjectModal"
        class="min-h-[44px] px-5 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-bold hover:bg-violet-700 transition cursor-pointer"
      >
        + إنشاء أول مشروع
      </button>
    </section>

    <!-- 5. Activity Bento Grid -->
    <template v-else>
      <!-- Hero Active Projects (Top 1–2 Hottest) -->
      <section class="grid grid-cols-1 md:grid-cols-2 gap-3.5" aria-label="المشاريع الأكثر نشاطاً">
        <article
          v-for="project in heroProjects"
          :key="project.id"
          @click="openProject(project)"
          :class="[
            'group relative rounded-3xl p-4 sm:p-5 border bg-gradient-to-br transition-all duration-200 hover:shadow-lg active:scale-[0.99] cursor-pointer flex flex-col justify-between gap-4',
            getProjectAccent(project).heroBg,
            getProjectAccent(project).ring
          ]"
        >
          <div class="space-y-3">
            <!-- Top Meta Row -->
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-11 h-11 rounded-2xl bg-white dark:bg-slate-800 shadow-sm border border-slate-200/60 dark:border-slate-700 flex items-center justify-center text-xl shrink-0">
                  {{ getProjectIcon(project) }}
                </div>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <h2 class="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                      {{ project.name }}
                    </h2>
                    <span
                      v-if="project.categoryName"
                      :class="['text-[10px] font-bold px-2 py-0.5 rounded-full', getProjectAccent(project).badge]"
                    >
                      {{ project.categoryName }}
                    </span>
                  </div>
                  <p class="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <span :class="['w-1.5 h-1.5 rounded-full', getProjectAccent(project).dot]"></span>
                    <span>نشط {{ formatRelativeTime(project.lastActivityAt) }}</span>
                    <span>•</span>
                    <span>{{ project.openTasksCount || 0 }} مهام مفتوحة</span>
                  </p>
                </div>
              </div>

              <!-- 1-tap AI Copy -->
              <button
                type="button"
                @click.stop="store.copyProjectAiContext(project.id)"
                class="min-h-[36px] px-2.5 py-1 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-violet-600 hover:text-white hover:border-violet-600 transition shrink-0 cursor-pointer"
                title="نسخ سياق المشروع للذكاء الاصطناعي"
              >
                AI ✨
              </button>
            </div>

            <!-- Progress Bar -->
            <div v-if="(project.total_tasks_count || 0) > 0" class="space-y-1">
              <div class="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <div
                  :class="['h-full rounded-full transition-all duration-500', getProjectAccent(project).bar]"
                  :style="{ width: `${getProgressPercent(project)}%` }"
                ></div>
              </div>
            </div>

            <!-- Live Recent Tasks Preview -->
            <div v-if="project.recentTasks && project.recentTasks.length > 0" class="space-y-1.5">
              <div
                v-for="task in project.recentTasks.slice(0, 2)"
                :key="task.id"
                class="flex items-center justify-between gap-2 text-xs bg-white/75 dark:bg-slate-900/60 border border-slate-200/50 dark:border-slate-800 rounded-xl px-3 py-2"
              >
                <span class="font-semibold text-slate-700 dark:text-slate-200 truncate">{{ task.title }}</span>
                <span class="text-[10px] font-bold text-slate-400 shrink-0">{{ task.status }}</span>
              </div>
            </div>
            <p v-else-if="project.description" class="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
              {{ project.description }}
            </p>
          </div>

          <!-- Hero Footer Actions -->
          <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-800/70">
            <div class="flex items-center gap-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>📄 {{ (project.filesCount || 0) + (project.notesCount || 0) }} معرفة</span>
              <span v-if="(project.resources || []).length > 0">🔗 {{ project.resources.length }} روابط</span>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                @click.stop="store.openQuickCapture(project.id)"
                class="min-h-[36px] px-3 py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-violet-400 transition cursor-pointer"
              >
                + مهمة
              </button>
              <span class="min-h-[36px] px-3 py-1 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center">
                البورد ←
              </span>
            </div>
          </div>
        </article>
      </section>

      <!-- Compact Bento Grid for Remaining Active Projects -->
      <section v-if="gridProjects.length > 0" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3" aria-label="باقي المشاريع">
        <article
          v-for="project in gridProjects"
          :key="project.id"
          @click="openProject(project)"
          :class="[
            'group bg-white dark:bg-slate-900 rounded-2xl p-3.5 border transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer flex flex-col justify-between gap-3 min-h-[136px]',
            getProjectAccent(project).ring
          ]"
        >
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-1.5">
              <span class="text-xl leading-none">{{ getProjectIcon(project) }}</span>
              <span
                :class="['text-[10px] font-bold px-2 py-0.5 rounded-full', getProjectAccent(project).badge]"
              >
                {{ project.openTasksCount || 0 }} مهام
              </span>
            </div>
            <h3 class="text-sm font-extrabold text-slate-900 dark:text-white line-clamp-2 leading-snug">
              {{ project.name }}
            </h3>
          </div>

          <div class="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
            <span class="truncate">{{ formatRelativeTime(project.lastActivityAt) }}</span>
            <button
              type="button"
              @click.stop="store.openQuickCapture(project.id)"
              class="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-violet-600 hover:text-white flex items-center justify-center font-bold transition cursor-pointer shrink-0"
              title="إضافة مهمة سريعة"
              aria-label="إضافة مهمة سريعة"
            >
              +
            </button>
          </div>
        </article>
      </section>

      <!-- Quiet Projects Collapsible Section -->
      <section v-if="quietProjects.length > 0" class="pt-2">
        <button
          type="button"
          @click="showQuietProjects = !showQuietProjects"
          class="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-2 cursor-pointer"
        >
          <span>مشاريع هادية ({{ quietProjects.length }})</span>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            :class="['h-4 w-4 transition-transform', showQuietProjects ? 'rotate-180' : '']"
            fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
          >
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        <div v-if="showQuietProjects" class="mt-2.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          <article
            v-for="project in quietProjects"
            :key="project.id"
            @click="openProject(project)"
            class="bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 rounded-2xl p-3 hover:bg-white dark:hover:bg-slate-900 transition cursor-pointer flex items-center gap-2.5"
          >
            <span class="text-lg shrink-0">{{ getProjectIcon(project) }}</span>
            <div class="min-w-0">
              <h4 class="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{{ project.name }}</h4>
              <p class="text-[10px] text-slate-400">{{ formatRelativeTime(project.lastActivityAt) }}</p>
            </div>
          </article>
        </div>
      </section>
    </template>

    <!-- Create Project Modal with Presets -->
    <div
      v-if="isCreateModalOpen"
      @click.self="isCreateModalOpen = false"
      class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div class="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-black text-slate-900 dark:text-white">مشروع جديد</h2>
          <button @click="isCreateModalOpen = false" class="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 text-lg cursor-pointer">×</button>
        </div>

        <!-- Preset Selector -->
        <div class="space-y-2">
          <label class="text-xs font-bold text-slate-500 dark:text-slate-400">طبيعة المشروع (يجهزلك أقسام البورد تلقائيًا)</label>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="preset in PROJECT_PRESETS"
              :key="preset.id"
              type="button"
              @click="selectPreset(preset)"
              :class="[
                'text-right p-3 rounded-2xl border transition cursor-pointer space-y-1',
                newProjPreset === preset.id
                  ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/40 ring-2 ring-violet-500/20'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
              ]"
            >
              <div class="flex items-center gap-1.5 font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white">
                <span>{{ preset.icon }}</span>
                <span>{{ preset.label }}</span>
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{{ preset.desc }}</p>
            </button>
          </div>
        </div>

        <form @submit.prevent="handleCreateProject" class="space-y-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">اسم المشروع / العميل</label>
            <input
              v-model="newProjName"
              type="text"
              required
              placeholder="مثال: موقع شركة النور، قناة يوتيوب..."
              class="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">وصف مختصر (اختياري)</label>
            <input
              v-model="newProjDesc"
              type="text"
              placeholder="نبذة سريعة عن المشروع..."
              class="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <div v-if="store.projectCategories.length > 0">
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">التصنيف</label>
            <select
              v-model="newProjCategoryId"
              class="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
            >
              <option :value="null">بدون تصنيف</option>
              <option v-for="cat in store.projectCategories" :key="cat.id" :value="cat.id">{{ cat.name }}</option>
            </select>
          </div>

          <div class="pt-2 flex items-center gap-2">
            <button
              type="submit"
              :disabled="!newProjName.trim() || isCreatingProject"
              class="flex-1 min-h-[46px] rounded-xl bg-violet-600 text-white text-sm font-bold hover:bg-violet-700 disabled:opacity-50 transition cursor-pointer"
            >
              {{ isCreatingProject ? 'جاري الإنشاء...' : 'إنشاء وفتح البورد' }}
            </button>
            <button
              type="button"
              @click="isCreateModalOpen = false"
              class="min-h-[46px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-bold cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
