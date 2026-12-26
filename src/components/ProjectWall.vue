<script setup>
import { ref, computed, watch, defineAsyncComponent } from 'vue'
import { store } from '../store'
import TaskList from './TaskList.vue'
import TaskBoard from './TaskBoard.vue'
import SubtasksList from './SubtasksList.vue'
import SocialMediaBoard from './SocialMediaBoard.vue'

const ProjectDocuments = defineAsyncComponent(() => import('./ProjectDocuments.vue'))
const AccessCredentialsVault = defineAsyncComponent(() => import('./AccessCredentialsVault.vue'))

const emit = defineEmits(['back-home'])

const ALL_MODULES = [
  {
    id: 'ai_context',
    title: 'عقل المشروع (AI Brief)',
    subtitle: 'سياق وتعليمات لـ Claude و Gemini و GPT',
    icon: '🧠',
    accent: 'violet'
  },
  {
    id: 'tasks',
    title: 'المهام',
    subtitle: 'متابعة خطوات التنفيذ والمواعيد',
    icon: '✅',
    accent: 'indigo'
  },
  {
    id: 'knowledge',
    title: 'الملفات والمعرفة',
    subtitle: 'مستندات المشروع والمجلدات والملفات',
    icon: '📚',
    accent: 'sky'
  },
  {
    id: 'resources',
    title: 'الروابط والموارد',
    subtitle: 'الهوست، GitHub، Figma، Drive، بيانات سريعة',
    icon: '🔗',
    accent: 'emerald'
  },
  {
    id: 'access',
    title: 'بيانات الوصول',
    subtitle: 'حسابات الدخول، السيرفرات، لوحات التحكم، والمفاتيح',
    icon: '🔐',
    accent: 'teal'
  },
  {
    id: 'social',
    title: 'السوشيال ميديا',
    subtitle: 'إدارة المنشورات والحسابات للمشروع',
    icon: '📱',
    accent: 'rose'
  },
  {
    id: 'notes',
    title: 'ملاحظات واجتماعات',
    subtitle: 'تدوين سريع لأفكار ومكالمات العميل',
    icon: '📝',
    accent: 'amber'
  }
]

const RESOURCE_TYPES = [
  { id: 'host', label: 'هوست / موقع', icon: '🌐' },
  { id: 'repo', label: 'كود / GitHub', icon: '💻' },
  { id: 'design', label: 'تصميم / Figma', icon: '🎨' },
  { id: 'drive', label: 'ملفات / Drive', icon: '📁' },
  { id: 'access', label: 'بيانات دخول', icon: '🔑' },
  { id: 'link', label: 'رابط عام', icon: '🔗' }
]

const isModulesSheetOpen = ref(false)
const isMembersModalOpen = ref(false)
const memberSearchQuery = ref('')
const tasksSubView = ref('list') // 'list' | 'kanban'

const projectMemberIds = computed(() =>
  Array.isArray(project.value?.memberIds) ? project.value.memberIds : []
)

const filteredUsersForProject = computed(() => {
  const users = store.users || []
  const q = memberSearchQuery.value.trim().toLowerCase()
  if (!q) return users
  return users.filter(u =>
    (u.name && u.name.toLowerCase().includes(q)) ||
    (u.email && u.email.toLowerCase().includes(q)) ||
    (u.roleName && u.roleName.toLowerCase().includes(q)) ||
    (u.role?.name && u.role.name.toLowerCase().includes(q))
  )
})

const openMembersModal = () => {
  memberSearchQuery.value = ''
  isMembersModalOpen.value = true
  if ((store.users || []).length === 0 && typeof store.loadUsers === 'function') {
    store.loadUsers()
  }
}

const toggleProjectMember = async (userId) => {
  if (!project.value) return
  const currentMembers = [...projectMemberIds.value]
  const idx = currentMembers.indexOf(userId)
  if (idx > -1) {
    currentMembers.splice(idx, 1)
  } else {
    currentMembers.push(userId)
  }

  project.value.memberIds = currentMembers
  const storeProj = (store.projects || []).find(p => p.id === project.value.id)
  if (storeProj) {
    storeProj.memberIds = currentMembers
  }

  await store.updateProject(
    project.value.id,
    project.value.name,
    project.value.description,
    currentMembers,
    project.value.categoryId ?? null
  )
}

// AI Brief editing state
const briefDraft = ref('')
const isSavingBrief = ref(false)
const showAiPreview = ref(false)
const aiPreviewMarkdown = ref('')

// Resource form state
const newResTitle = ref('')
const newResUrl = ref('')
const newResType = ref('host')
const newResNote = ref('')
const newResPinned = ref(true)

// Quick note state (for Notes section)
const newNoteTitle = ref('')
const newNoteContent = ref('')
const isSavingNote = ref(false)

const project = computed(() =>
  (store.projects || []).find(p => p.id === store.activeProjectId) || null
)

const activeSection = computed({
  get: () => store.activeProjectSection,
  set: (val) => { store.activeProjectSection = val }
})

const enabledModules = computed(() => {
  const mods = project.value?.modules
  if (Array.isArray(mods) && mods.length > 0) return mods
  return ['ai_context', 'tasks', 'knowledge', 'resources', 'access']
})

const isModuleEnabled = (id) => enabledModules.value.includes(id)

watch(() => project.value?.id, () => {
  briefDraft.value = project.value?.aiBrief || ''
  showAiPreview.value = false
}, { immediate: true })

watch(() => project.value?.aiBrief, (val) => {
  if (!isSavingBrief.value) {
    briefDraft.value = val || ''
  }
})

// Project-scoped live data
const completedStatus = computed(() => project.value?.completedStatus || 'مكتمل')

const projectTasks = computed(() =>
  (store.tasks || []).filter(t => (t.projectId ?? t.project_id) === project.value?.id)
)

const openTasks = computed(() =>
  projectTasks.value.filter(t => t.status !== completedStatus.value)
)

const completedTasksCount = computed(() =>
  projectTasks.value.length - openTasks.value.length
)

const projectNotes = computed(() =>
  (store.notes || []).filter(n => (n.project_id ?? n.projectId) === project.value?.id)
)

const projectFiles = computed(() =>
  (store.projectFiles || []).filter(f => (f.project_id ?? f.projectId) === project.value?.id)
)

const projectResources = computed(() =>
  Array.isArray(project.value?.resources) ? project.value.resources : []
)

const pinnedResources = computed(() =>
  projectResources.value.filter(r => r.pinned !== false).slice(0, 4)
)

const projectAccessCredentials = computed(() => {
  if (!project.value) return []
  if (typeof store.getProjectAccessCredentials === 'function') {
    return store.getProjectAccessCredentials(project.value.id)
  }
  return (store.accessCredentials || []).filter(c => Number(c.project_id) === Number(project.value.id))
})

const previewAccessCredentials = computed(() =>
  projectAccessCredentials.value.slice(0, 3)
)

const currentSectionMeta = computed(() =>
  ALL_MODULES.find(m => m.id === activeSection.value) || null
)

const openSection = (sectionId) => {
  activeSection.value = sectionId
  if (sectionId === 'ai_context') {
    briefDraft.value = project.value?.aiBrief || ''
  }
}

const backToWall = () => {
  activeSection.value = null
}

const toggleModule = async (modId) => {
  if (!project.value) return
  const current = [...enabledModules.value]
  const idx = current.indexOf(modId)
  if (idx > -1) {
    if (current.length <= 1) {
      store.toastInfo('لازم يكون فيه قسم واحد على الأقل على البورد.')
      return
    }
    current.splice(idx, 1)
  } else {
    current.push(modId)
  }
  await store.updateProjectMeta(project.value.id, { modules: current })
}

const saveBrief = async () => {
  if (!project.value || isSavingBrief.value) return
  isSavingBrief.value = true
  try {
    await store.updateProjectMeta(project.value.id, { aiBrief: briefDraft.value })
    store.toastSuccess('تم حفظ سياق المشروع للذكاء الاصطناعي')
  } finally {
    isSavingBrief.value = false
  }
}

const handleCopyAiContext = async () => {
  if (!project.value) return
  const md = await store.copyProjectAiContext(project.value.id)
  aiPreviewMarkdown.value = md || ''
}

const toggleAiPreview = () => {
  if (!project.value) return
  aiPreviewMarkdown.value = store.buildProjectAiMarkdown(project.value.id)
  showAiPreview.value = !showAiPreview.value
}

const toggleTaskDone = async (task) => {
  if (!project.value) return
  const isDone = task.status === completedStatus.value
  const nextStatus = isDone ? (project.value.statuses?.[0] || 'بانتظار البدء') : completedStatus.value
  await store.updateTaskStatus(task.id, nextStatus)
}

const addResource = async () => {
  if (!project.value || !newResTitle.value.trim()) return
  const item = {
    id: `res_${Date.now()}`,
    title: newResTitle.value.trim(),
    url: newResUrl.value.trim(),
    type: newResType.value,
    note: newResNote.value.trim(),
    pinned: newResPinned.value
  }
  const updated = [item, ...projectResources.value]
  await store.updateProjectMeta(project.value.id, { resources: updated })
  newResTitle.value = ''
  newResUrl.value = ''
  newResNote.value = ''
  store.toastSuccess('تمت إضافة المورد للبورد')
}

const togglePinResource = async (resId) => {
  if (!project.value) return
  const updated = projectResources.value.map(r =>
    r.id === resId ? { ...r, pinned: r.pinned === false ? true : false } : r
  )
  await store.updateProjectMeta(project.value.id, { resources: updated })
}

const removeResource = async (resId) => {
  if (!project.value) return
  const updated = projectResources.value.filter(r => r.id !== resId)
  await store.updateProjectMeta(project.value.id, { resources: updated })
}

const getResourceIcon = (type) => {
  return RESOURCE_TYPES.find(t => t.id === type)?.icon || '🔗'
}

const handleAddProjectNote = async () => {
  if (!project.value || !newNoteContent.value.trim() || isSavingNote.value) return
  isSavingNote.value = true
  try {
    await store.createNote(newNoteTitle.value.trim() || 'ملاحظة سريعة', newNoteContent.value.trim(), null)
    newNoteTitle.value = ''
    newNoteContent.value = ''
  } finally {
    isSavingNote.value = false
  }
}

const formatSafeUrl = (url) => {
  if (!url) return ''
  if (/^https?:\/\//i.test(url)) return url
  return `https://${url}`
}

// Project-scoped social channel linking (persisted via DB project_id & store)
const linkingAccountId = ref(null)

const projectSocialStats = computed(() => {
  if (!project.value) {
    return { channelsCount: 0, totalFollowers: 0, totalPosts: 0, scheduledPosts: 0, publishedPosts: 0, draftPosts: 0, totalInteractions: 0 }
  }
  if (typeof store.getProjectSocialStats === 'function') {
    return store.getProjectSocialStats(project.value.id)
  }
  const accounts = (store.socialAccounts || []).filter(a => Number(a.project_id) === Number(project.value.id))
  const accIds = new Set(accounts.map(a => String(a.account_id)))
  const posts = (store.socialPosts || []).filter(p =>
    Array.isArray(p.account_ids) && p.account_ids.some(id => accIds.has(String(id)))
  )
  return {
    channelsCount: accounts.length,
    totalFollowers: accounts.reduce((sum, a) => sum + Number(a.followers_count || 0), 0),
    totalPosts: posts.length,
    scheduledPosts: posts.filter(p => p.status === 'scheduled').length,
    publishedPosts: posts.filter(p => p.status === 'published').length,
    draftPosts: posts.filter(p => p.status === 'draft').length,
    totalInteractions: 0,
  }
})

const linkedProjectAccounts = computed(() => {
  if (!project.value) return []
  if (typeof store.getProjectSocialAccounts === 'function') {
    return store.getProjectSocialAccounts(project.value.id)
  }
  return (store.socialAccounts || []).filter(a => Number(a.project_id) === Number(project.value.id))
})

const unassignedSocialAccounts = computed(() => {
  return (store.socialAccounts || []).filter(a => a.project_id === null || a.project_id === undefined || a.project_id === '')
})

const otherProjectSocialAccounts = computed(() => {
  if (!project.value) return []
  return (store.socialAccounts || []).filter(
    a => a.project_id !== null && a.project_id !== undefined && a.project_id !== '' && Number(a.project_id) !== Number(project.value.id)
  )
})

const getSocialAccountProjectName = (acc) => {
  if (acc?.project?.name) return acc.project.name
  const found = (store.projects || []).find(p => Number(p.id) === Number(acc?.project_id))
  return found?.name || 'مشروع آخر'
}

const getSocialPlatformBadge = (platform) => {
  switch (platform) {
    case 'facebook': return { label: 'فيسبوك', icon: 'f', color: 'bg-blue-600' }
    case 'instagram': return { label: 'انستجرام', icon: '📸', color: 'bg-rose-600' }
    case 'youtube': return { label: 'يوتيوب', icon: '▶', color: 'bg-red-600' }
    case 'linkedin': return { label: 'لينكد إن', icon: 'in', color: 'bg-sky-700' }
    default: return { label: platform || 'قناة', icon: '🌐', color: 'bg-slate-600' }
  }
}

const assignProjectSocialAccount = async (acc, targetProjectId) => {
  if (!acc || linkingAccountId.value) return
  linkingAccountId.value = acc.id
  try {
    if (typeof store.assignSocialAccountToProject === 'function') {
      await store.assignSocialAccountToProject(acc.id, targetProjectId)
    }
  } finally {
    linkingAccountId.value = null
  }
}

watch(activeSection, (sec) => {
  if (sec === 'social' && typeof store.migrateLegacyProjectSocialMeta === 'function') {
    store.migrateLegacyProjectSocialMeta()
  }
})
</script>

<template>
  <div v-if="project" class="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-2 sm:pt-4 pb-28 md:pb-12 space-y-4" dir="rtl">
    <!-- Top Sticky Bar -->
    <header class="sticky top-0 z-20 -mx-3 sm:-mx-6 px-3 sm:px-6 py-2.5 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0">
        <button
          type="button"
          @click="activeSection ? backToWall() : emit('back-home')"
          class="min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
          </svg>
          <span>{{ activeSection ? 'البورد' : 'المشاريع' }}</span>
        </button>

        <div class="min-w-0">
          <h1 class="text-sm sm:text-lg font-black text-slate-900 dark:text-white truncate flex items-center gap-1.5">
            <span v-if="activeSection && currentSectionMeta">{{ currentSectionMeta.icon }} {{ currentSectionMeta.title }}</span>
            <span v-else>{{ project.icon || '📁' }} {{ project.name }}</span>
          </h1>
          <p v-if="activeSection" class="text-[11px] font-semibold text-slate-400 truncate">{{ project.name }}</p>
        </div>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          @click="openMembersModal"
          data-test="project-members-btn"
          class="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-violet-400 active:scale-95 transition flex items-center gap-1.5 cursor-pointer"
          title="إدارة أعضاء المشروع"
        >
          <span>👥</span>
          <span class="hidden sm:inline">الأعضاء</span>
          <span class="px-1.5 py-0.5 rounded-md bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 text-[10px] font-black">
            {{ projectMemberIds.length }}
          </span>
        </button>

        <button
          type="button"
          @click="handleCopyAiContext"
          class="min-h-[40px] px-3 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 active:scale-95 transition flex items-center gap-1 cursor-pointer shadow-sm"
          title="نسخ سياق المشروع للذكاء الاصطناعي"
        >
          <span>نسخ للـ AI</span>
          <span>✨</span>
        </button>

        <button
          v-if="!activeSection"
          type="button"
          @click="isModulesSheetOpen = true"
          class="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-violet-400 active:scale-95 transition cursor-pointer"
        >
          + الإضافات
        </button>
      </div>
    </header>

    <!-- ========================================================= -->
    <!-- MODE A: THE PROJECT WALL ("بورد على حيطة قدامي")           -->
    <!-- ========================================================= -->
    <section v-if="!activeSection" class="space-y-4">
      <p v-if="project.description" class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 px-1">
        {{ project.description }}
      </p>

      <!-- Wall Pinboard Grid -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <!-- 1. AI Context / Project Brain Wall Card -->
        <article
          v-if="isModuleEnabled('ai_context')"
          @click="openSection('ai_context')"
          class="bg-gradient-to-br from-violet-50/90 via-white to-indigo-50/50 dark:from-violet-950/35 dark:via-slate-900 dark:to-slate-900 border border-violet-200/80 dark:border-violet-800/50 rounded-3xl p-4 sm:p-5 hover:shadow-md active:scale-[0.99] transition cursor-pointer flex flex-col justify-between gap-3"
        >
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-9 h-9 rounded-2xl bg-violet-100 dark:bg-violet-900/60 flex items-center justify-center text-lg">🧠</span>
                <div>
                  <h2 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">عقل المشروع (AI Brief)</h2>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">سياق جاهز لـ Claude / Gemini / GPT و MCP</p>
                </div>
              </div>
              <span class="text-xs font-bold text-violet-600 dark:text-violet-400">تعديل ←</span>
            </div>

            <p v-if="project.aiBrief" class="text-xs sm:text-sm text-slate-700 dark:text-slate-300 line-clamp-3 leading-relaxed bg-white/70 dark:bg-slate-950/40 rounded-2xl p-3 border border-violet-100 dark:border-violet-900/40">
              {{ project.aiBrief }}
            </p>
            <div v-else class="text-xs text-slate-500 dark:text-slate-400 bg-white/60 dark:bg-slate-950/30 rounded-2xl p-3 border border-dashed border-violet-200 dark:border-violet-800/50">
              اكتب هنا نبذة العميل، طبيعة المشروع، والأهداف عشان أي وكيل ذكاء اصطناعي يفهم المشروع كامل في ثانية.
            </div>
          </div>
        </article>

        <!-- 2. Tasks Wall Card -->
        <article
          v-if="isModuleEnabled('tasks')"
          @click="openSection('tasks')"
          class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 hover:shadow-md active:scale-[0.99] transition cursor-pointer flex flex-col justify-between gap-3"
        >
          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-9 h-9 rounded-2xl bg-indigo-100 dark:bg-indigo-950/70 flex items-center justify-center text-lg">✅</span>
                <div>
                  <h2 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">المهام</h2>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">{{ openTasks.length }} مفتوحة • {{ completedTasksCount }} مكتملة</p>
                </div>
              </div>
              <button
                type="button"
                @click.stop="store.openQuickCapture(project.id)"
                class="min-h-[36px] px-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-600 hover:text-white transition cursor-pointer"
              >
                + مهمة
              </button>
            </div>

            <div v-if="openTasks.length > 0" class="space-y-2">
              <div
                v-for="task in openTasks.slice(0, 3)"
                :key="task.id"
                @click.stop
                class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 transition"
              >
                <div @click="toggleTaskDone(task)" class="flex items-center gap-2.5 cursor-pointer">
                  <span class="w-5 h-5 rounded-md border-2 border-slate-300 dark:border-slate-600 flex items-center justify-center shrink-0"></span>
                  <span class="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 truncate flex-1">{{ task.title }}</span>
                  <span class="text-[10px] font-bold text-slate-400 shrink-0">{{ task.status }}</span>
                </div>
                <SubtasksList
                  :subtasks="task.subtasks || []"
                  @add="(t) => store.addProjectTaskSubtask(task.id, t)"
                  @toggle="(sid) => store.toggleProjectTaskSubtask(task.id, sid)"
                  @delete="(sid) => store.deleteProjectTaskSubtask(task.id, sid)"
                />
              </div>
            </div>
            <div v-else class="text-xs text-slate-400 py-3 text-center bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl">
              مفيش مهام مفتوحة دلوقتي — اضغط + لإضافة مهمة
            </div>
          </div>

          <div class="text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
            <span>فتح كل المهام (ليست / كانبان)</span>
            <span>←</span>
          </div>
        </article>

        <!-- 3. Knowledge & Files Wall Card -->
        <article
          v-if="isModuleEnabled('knowledge')"
          @click="openSection('knowledge')"
          class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 hover:shadow-md active:scale-[0.99] transition cursor-pointer flex flex-col justify-between gap-3"
        >
          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-9 h-9 rounded-2xl bg-sky-100 dark:bg-sky-950/70 flex items-center justify-center text-lg">📚</span>
                <div>
                  <h2 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">الملفات والمعرفة</h2>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">{{ projectFiles.length }} ملف • {{ projectNotes.length }} مستند</p>
                </div>
              </div>
              <span class="text-xs font-bold text-sky-600 dark:text-sky-400">دخول ←</span>
            </div>

            <div v-if="projectFiles.length > 0 || projectNotes.length > 0" class="flex flex-wrap gap-1.5">
              <span
                v-for="doc in projectNotes.slice(0, 2)"
                :key="`n-${doc.id}`"
                class="text-xs font-semibold px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 truncate max-w-full"
              >
                📝 {{ doc.title || 'مستند' }}
              </span>
              <span
                v-for="file in projectFiles.slice(0, 2)"
                :key="`f-${file.id}`"
                class="text-xs font-semibold px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 truncate max-w-full"
              >
                📎 {{ file.name || file.original_name }}
              </span>
            </div>
            <p v-else class="text-xs text-slate-400 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3">
              ارفع ملفات المشروع ومستنداته هنا عشان تبقى مرجع واحد ليك وللوكلاء الذكيين.
            </p>
          </div>
        </article>

        <!-- 4. Resources & Links Wall Card (Optional Module) -->
        <article
          v-if="isModuleEnabled('resources')"
          @click="openSection('resources')"
          class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 hover:shadow-md active:scale-[0.99] transition cursor-pointer flex flex-col justify-between gap-3"
        >
          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 flex items-center justify-center text-lg">🔗</span>
                <div>
                  <h2 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">الروابط والموارد</h2>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">{{ projectResources.length }} رابط ومورد محفوظ</p>
                </div>
              </div>
              <span class="text-xs font-bold text-emerald-600 dark:text-emerald-400">إدارة ←</span>
            </div>

            <div v-if="pinnedResources.length > 0" class="flex flex-wrap gap-2">
              <a
                v-for="res in pinnedResources"
                :key="res.id"
                :href="res.url ? formatSafeUrl(res.url) : undefined"
                target="_blank"
                rel="noopener noreferrer"
                @click.stop
                class="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50 text-xs font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 transition"
              >
                <span>{{ getResourceIcon(res.type) }}</span>
                <span class="truncate max-w-[160px]">{{ res.title }}</span>
              </a>
            </div>
            <p v-else class="text-xs text-slate-400 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3">
              ثبّت لينكات الهوست، GitHub، Figma، Drive أو بيانات الوصول السريعة هنا.
            </p>
          </div>
        </article>

        <!-- 4.5 Access Credentials Wall Card (بيانات الوصول) -->
        <article
          v-if="isModuleEnabled('access')"
          @click="openSection('access')"
          class="bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-800/50 rounded-3xl p-4 sm:p-5 hover:shadow-md active:scale-[0.99] transition cursor-pointer flex flex-col justify-between gap-3"
        >
          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-9 h-9 rounded-2xl bg-teal-100 dark:bg-teal-950/70 flex items-center justify-center text-lg">🔐</span>
                <div>
                  <h2 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">بيانات الوصول</h2>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">{{ projectAccessCredentials.length }} حساب وبيانات دخول محفوظة</p>
                </div>
              </div>
              <span class="text-xs font-bold text-teal-600 dark:text-teal-400">إدارة ←</span>
            </div>

            <div v-if="previewAccessCredentials.length > 0" class="flex flex-wrap gap-1.5">
              <span
                v-for="cred in previewAccessCredentials"
                :key="`cred-${cred.id}`"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-800/50 text-xs font-bold text-teal-800 dark:text-teal-200 max-w-full"
              >
                <span>🔑</span>
                <span class="truncate max-w-[150px]">{{ cred.title }}</span>
              </span>
            </div>
            <p v-else class="text-xs text-slate-400 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3">
              احفظ حسابات الدخول للاستضافة، لوحة التحكم، الإيميلات والمفاتيح بشكل منظم ومشفّر.
            </p>
          </div>
        </article>

        <!-- 5. Social Media Wall Card (Optional Module) -->
        <article
          v-if="isModuleEnabled('social')"
          @click="openSection('social')"
          class="bg-white dark:bg-slate-900 border border-rose-200/70 dark:border-rose-800/50 rounded-3xl p-4 sm:p-5 hover:shadow-md active:scale-[0.99] transition cursor-pointer flex items-center justify-between gap-3"
        >
          <div class="flex items-center gap-3">
            <span class="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-950/70 flex items-center justify-center text-xl">📱</span>
            <div>
              <h2 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">السوشيال ميديا</h2>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                {{ projectSocialStats.channelsCount }} قناة • {{ projectSocialStats.scheduledPosts }} مجدول • {{ projectSocialStats.totalPosts }} منشور
              </p>
            </div>
          </div>
          <span class="text-xs font-bold text-rose-600 dark:text-rose-400">دخول ←</span>
        </article>

        <!-- 6. Notes Wall Card (Optional Module) -->
        <article
          v-if="isModuleEnabled('notes')"
          @click="openSection('notes')"
          class="bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-amber-800/50 rounded-3xl p-4 sm:p-5 hover:shadow-md active:scale-[0.99] transition cursor-pointer flex items-center justify-between gap-3"
        >
          <div class="flex items-center gap-3">
            <span class="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/70 flex items-center justify-center text-xl">📝</span>
            <div>
              <h2 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">ملاحظات واجتماعات</h2>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">{{ projectNotes.length }} ملاحظة محفوظة</p>
            </div>
          </div>
          <span class="text-xs font-bold text-amber-700 dark:text-amber-400">دخول ←</span>
        </article>

        <!-- Add Module Trigger Tile -->
        <button
          type="button"
          @click="isModulesSheetOpen = true"
          class="min-h-[84px] rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-violet-400 dark:hover:border-violet-600 p-4 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 transition cursor-pointer"
        >
          <span class="text-lg">+</span>
          <span>تخصيص أقسام البورد (الإضافات)</span>
        </button>
      </div>
    </section>

    <!-- ========================================================= -->
    <!-- MODE B: FOCUSED SECTION DRILL-DOWN                         -->
    <!-- ========================================================= -->

    <!-- Section: AI Context / Brief -->
    <section v-else-if="activeSection === 'ai_context'" class="space-y-4">
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-6 space-y-4">
        <div class="space-y-1">
          <h2 class="text-base font-black text-slate-900 dark:text-white">نبذة وتعليمات المشروع لوكلاء الذكاء الاصطناعي</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            اكتب كل ما يحتاجه Claude أو Gemini أو ChatGPT لفهم هذا المشروع: نوع العميل، الـ Tech Stack أو أسلوب البراند، الأهداف، والقواعد المهمة.
          </p>
        </div>

        <textarea
          v-model="briefDraft"
          rows="9"
          placeholder="مثال:
- العميل: شركة ...
- الهدف: بناء موقع تعريفي + لوحة تحكم
- التقنيات: Vue 3 + Laravel
- ملاحظات مهمة: ..."
          class="w-full p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-500"
        ></textarea>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <button
              type="button"
              @click="saveBrief"
              :disabled="isSavingBrief"
              class="min-h-[44px] px-5 rounded-xl bg-violet-600 text-white text-sm font-bold hover:bg-violet-700 disabled:opacity-50 transition cursor-pointer"
            >
              {{ isSavingBrief ? 'جاري الحفظ...' : 'حفظ السياق' }}
            </button>
            <button
              type="button"
              @click="toggleAiPreview"
              class="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              {{ showAiPreview ? 'إخفاء المعاينة' : 'معاينة حزمة الـ AI' }}
            </button>
          </div>
          <button
            type="button"
            @click="handleCopyAiContext"
            class="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-bold cursor-pointer"
          >
            نسخ الحزمة كاملة للـ AI ✨
          </button>
        </div>

        <pre
          v-if="showAiPreview"
          class="p-4 rounded-2xl bg-slate-950 text-slate-100 text-xs leading-relaxed overflow-x-auto whitespace-pre-wrap border border-slate-800"
        >{{ aiPreviewMarkdown }}</pre>
      </div>
    </section>

    <!-- Section: Tasks (List default + Kanban toggle) -->
    <section v-else-if="activeSection === 'tasks'" class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div class="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          <button
            type="button"
            @click="tasksSubView = 'list'"
            :class="[
              'min-h-[36px] px-3.5 rounded-lg text-xs font-bold transition cursor-pointer',
              tasksSubView === 'list' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
            ]"
          >
            قائمة سريعة
          </button>
          <button
            type="button"
            @click="tasksSubView = 'kanban'"
            :class="[
              'min-h-[36px] px-3.5 rounded-lg text-xs font-bold transition cursor-pointer',
              tasksSubView === 'kanban' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
            ]"
          >
            كانبان
          </button>
        </div>

        <button
          type="button"
          @click="store.openQuickCapture(project.id)"
          class="min-h-[40px] px-4 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 transition cursor-pointer"
        >
          + مهمة جديدة
        </button>
      </div>

      <TaskList v-if="tasksSubView === 'list'" />
      <TaskBoard v-else />
    </section>

    <!-- Section: Knowledge & Files -->
    <section v-else-if="activeSection === 'knowledge'" class="space-y-3">
      <ProjectDocuments />
    </section>

    <!-- Section: Resources & Links Vault -->
    <section v-else-if="activeSection === 'resources'" class="space-y-4">
      <form
        @submit.prevent="addResource"
        class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 space-y-3"
      >
        <h2 class="text-sm font-black text-slate-900 dark:text-white">إضافة رابط أو مورد للمشروع</h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            v-model="newResTitle"
            type="text"
            required
            placeholder="الاسم (مثال: لوحة الهوست، GitHub Repo، Figma)"
            class="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <select
            v-model="newResType"
            class="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option v-for="rt in RESOURCE_TYPES" :key="rt.id" :value="rt.id">{{ rt.icon }} {{ rt.label }}</option>
          </select>
          <input
            v-model="newResUrl"
            type="text"
            placeholder="الرابط URL (اختياري)"
            class="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <input
            v-model="newResNote"
            type="text"
            placeholder="ملاحظة سريعة (اختياري)"
            class="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div class="flex items-center justify-between gap-2 pt-1">
          <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
            <input v-model="newResPinned" type="checkbox" class="rounded accent-emerald-600 w-4 h-4" />
            <span>تثبيت على واجهة البورد</span>
          </label>
          <button
            type="submit"
            :disabled="!newResTitle.trim()"
            class="min-h-[42px] px-5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 disabled:opacity-40 transition cursor-pointer"
          >
            + حفظ المورد
          </button>
        </div>
      </form>

      <div v-if="projectResources.length > 0" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div
          v-for="res in projectResources"
          :key="res.id"
          class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-start justify-between gap-3"
        >
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-lg">{{ getResourceIcon(res.type) }}</span>
              <a
                v-if="res.url"
                :href="formatSafeUrl(res.url)"
                target="_blank"
                rel="noopener noreferrer"
                class="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 hover:underline truncate"
              >
                {{ res.title }}
              </a>
              <span v-else class="text-sm font-extrabold text-slate-900 dark:text-white truncate">{{ res.title }}</span>
            </div>
            <p v-if="res.url" class="text-[11px] text-slate-400 truncate">{{ res.url }}</p>
            <p v-if="res.note" class="text-xs text-slate-600 dark:text-slate-300">{{ res.note }}</p>
          </div>

          <div class="flex items-center gap-1 shrink-0">
            <button
              type="button"
              @click="togglePinResource(res.id)"
              :class="[
                'w-9 h-9 rounded-xl flex items-center justify-center text-sm transition cursor-pointer',
                res.pinned !== false ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
              ]"
              title="تثبيت على البورد"
            >
              📌
            </button>
            <button
              type="button"
              @click="removeResource(res.id)"
              class="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-600 flex items-center justify-center text-sm transition cursor-pointer"
              title="حذف"
            >
              ×
            </button>
          </div>
        </div>
      </div>
      <div v-else class="text-center py-8 text-xs text-slate-400">
        مفيش روابط محفوظة للمشروع ده لسه.
      </div>
    </section>

    <!-- Section: Access Credentials Vault (بيانات الوصول) -->
    <section v-else-if="activeSection === 'access'" class="space-y-4">
      <AccessCredentialsVault :project-id="project.id" />
    </section>

    <!-- Section: Social Media (Persistent Bidirectional Channel Linker + Project-Scoped Board) -->
    <section v-else-if="activeSection === 'social'" class="space-y-4">
      <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4 shadow-sm">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2.5">
            <span class="w-9 h-9 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center text-lg">🔗</span>
            <div>
              <h2 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                ربط قنوات السوشيال ميديا بمشروع "{{ project.name }}"
              </h2>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                كل قناة ترتبط بمشروع واحد فقط (أو تبقى غير مرتبطة) ويتم الحفظ مباشرة على السيرفر
              </p>
            </div>
          </div>
          <span class="px-3 py-1 rounded-full text-xs font-black bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            {{ linkedProjectAccounts.length }} قناة مرتبطة
          </span>
        </div>

        <div v-if="(store.socialAccounts || []).length === 0" class="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
          لا توجد قنوات سوشيال مربوطة بحسابك حتى الآن — يمكنك ربط حساب جديد من اللوحة بالأسفل.
        </div>

        <div v-else class="space-y-3">
          <!-- Linked to this project -->
          <div v-if="linkedProjectAccounts.length > 0" class="space-y-2">
            <div class="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400">
              ✓ القنوات المرتبطة بهذا المشروع ({{ linkedProjectAccounts.length }})
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div
                v-for="acc in linkedProjectAccounts"
                :key="'linked-' + acc.id"
                class="rounded-2xl p-3 bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/50 flex items-center justify-between gap-2"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <span
                    :class="['w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black text-white shrink-0', getSocialPlatformBadge(acc.platform).color]"
                  >
                    {{ getSocialPlatformBadge(acc.platform).icon }}
                  </span>
                  <div class="min-w-0">
                    <div class="text-xs font-black text-slate-900 dark:text-white truncate">{{ acc.account_name || acc.platform }}</div>
                    <div class="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {{ getSocialPlatformBadge(acc.platform).label }}
                      <span v-if="acc.followers_count"> • {{ Number(acc.followers_count).toLocaleString() }} متابع</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  @click="assignProjectSocialAccount(acc, null)"
                  :disabled="linkingAccountId === acc.id"
                  class="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 text-xs font-extrabold hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95 transition cursor-pointer shrink-0 disabled:opacity-50"
                >
                  إزالة الربط
                </button>
              </div>
            </div>
          </div>

          <!-- Unassigned channels -->
          <div v-if="unassignedSocialAccounts.length > 0" class="space-y-2">
            <div class="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
              🌐 قنوات غير مرتبطة بأي مشروع ({{ unassignedSocialAccounts.length }})
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div
                v-for="acc in unassignedSocialAccounts"
                :key="'unassigned-' + acc.id"
                class="rounded-2xl p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 flex items-center justify-between gap-2"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <span
                    :class="['w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black text-white shrink-0', getSocialPlatformBadge(acc.platform).color]"
                  >
                    {{ getSocialPlatformBadge(acc.platform).icon }}
                  </span>
                  <div class="min-w-0">
                    <div class="text-xs font-black text-slate-900 dark:text-white truncate">{{ acc.account_name || acc.platform }}</div>
                    <div class="text-[10px] text-slate-500 dark:text-slate-400 truncate">{{ getSocialPlatformBadge(acc.platform).label }} • غير مرتبط</div>
                  </div>
                </div>
                <button
                  type="button"
                  @click="assignProjectSocialAccount(acc, project.id)"
                  :disabled="linkingAccountId === acc.id"
                  class="min-h-[44px] px-3.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold active:scale-95 transition cursor-pointer shrink-0 disabled:opacity-50"
                >
                  ربط بالمشروع
                </button>
              </div>
            </div>
          </div>

          <!-- Linked to other projects -->
          <div v-if="otherProjectSocialAccounts.length > 0" class="space-y-2">
            <div class="text-[11px] font-extrabold text-amber-700 dark:text-amber-400">
              📁 قنوات مرتبطة بمشاريع أخرى ({{ otherProjectSocialAccounts.length }})
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div
                v-for="acc in otherProjectSocialAccounts"
                :key="'other-' + acc.id"
                class="rounded-2xl p-3 bg-amber-50/40 dark:bg-amber-950/15 border border-amber-200/70 dark:border-amber-800/40 flex items-center justify-between gap-2"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <span
                    :class="['w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black text-white shrink-0', getSocialPlatformBadge(acc.platform).color]"
                  >
                    {{ getSocialPlatformBadge(acc.platform).icon }}
                  </span>
                  <div class="min-w-0">
                    <div class="text-xs font-black text-slate-900 dark:text-white truncate">{{ acc.account_name || acc.platform }}</div>
                    <div class="text-[10px] text-amber-700 dark:text-amber-300 font-bold truncate">
                      مرتبط بـ: {{ getSocialAccountProjectName(acc) }}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  @click="assignProjectSocialAccount(acc, project.id)"
                  :disabled="linkingAccountId === acc.id"
                  class="min-h-[44px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold active:scale-95 transition cursor-pointer shrink-0 disabled:opacity-50"
                >
                  نقل لهذا المشروع
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <SocialMediaBoard :project-id="project.id" />
    </section>

    <!-- Section: Project Notes -->
    <section v-else-if="activeSection === 'notes'" class="space-y-4">
      <form
        @submit.prevent="handleAddProjectNote"
        class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 space-y-2.5"
      >
        <input
          v-model="newNoteTitle"
          type="text"
          placeholder="عنوان الملاحظة / الاجتماع (اختياري)"
          class="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
        />
        <textarea
          v-model="newNoteContent"
          rows="3"
          required
          placeholder="اكتب ملاحظتك أو ملخص مكالمة العميل..."
          class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
        ></textarea>
        <div class="flex justify-end">
          <button
            type="submit"
            :disabled="!newNoteContent.trim() || isSavingNote"
            class="min-h-[42px] px-5 rounded-xl bg-amber-500 text-white text-xs sm:text-sm font-bold hover:bg-amber-600 disabled:opacity-40 transition cursor-pointer"
          >
            + حفظ الملاحظة
          </button>
        </div>
      </form>

      <div v-if="projectNotes.length > 0" class="space-y-2.5">
        <article
          v-for="note in projectNotes"
          :key="note.id"
          class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1.5"
        >
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">{{ note.title || 'ملاحظة' }}</h3>
          <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">{{ note.content }}</p>
        </article>
      </div>
      <div v-else class="text-center py-8 text-xs text-slate-400">
        مفيش ملاحظات للمشروع ده لسه.
      </div>
    </section>

    <!-- ========================================================= -->
    <!-- MODULES / ADD-ONS MANAGER SHEET (+ الإضافات)               -->
    <!-- ========================================================= -->
    <div
      v-if="isModulesSheetOpen"
      @click.self="isModulesSheetOpen = false"
      class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div class="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-black text-slate-900 dark:text-white">أقسام وإضافات البورد</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">فعّل الأقسام اللي تناسب طبيعة المشروع ده بس</p>
          </div>
          <button @click="isModulesSheetOpen = false" class="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 text-lg cursor-pointer">×</button>
        </div>

        <div class="space-y-2">
          <button
            v-for="mod in ALL_MODULES"
            :key="mod.id"
            type="button"
            @click="toggleModule(mod.id)"
            :class="[
              'w-full min-h-[56px] p-3 rounded-2xl border flex items-center justify-between gap-3 text-right transition cursor-pointer',
              isModuleEnabled(mod.id)
                ? 'border-violet-500 bg-violet-50/70 dark:bg-violet-950/40'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
            ]"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="text-xl shrink-0">{{ mod.icon }}</span>
              <div class="min-w-0">
                <div class="text-sm font-extrabold text-slate-900 dark:text-white">{{ mod.title }}</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">{{ mod.subtitle }}</div>
              </div>
            </div>
            <span
              :class="[
                'w-11 h-6 rounded-full p-0.5 transition flex items-center shrink-0',
                isModuleEnabled(mod.id) ? 'bg-violet-600 justify-start' : 'bg-slate-300 dark:bg-slate-700 justify-end'
              ]"
            >
              <span class="w-5 h-5 rounded-full bg-white shadow-sm"></span>
            </span>
          </button>
        </div>

        <button
          type="button"
          @click="isModulesSheetOpen = false"
          class="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-bold cursor-pointer"
        >
          تم
        </button>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- PROJECT MEMBERS MANAGER MODAL (👥 الأعضاء)                -->
    <!-- ========================================================= -->
    <div
      v-if="isMembersModalOpen"
      @click.self="isMembersModalOpen = false"
      class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إدارة أعضاء المشروع"
    >
      <div class="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 class="text-base font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>👥</span>
              <span>أعضاء مشروع "{{ project.name }}"</span>
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              اختر الأشخاص المسموح لهم بالوصول لهذا المشروع ومهامه وبياناته
            </p>
          </div>
          <button
            type="button"
            @click="isMembersModalOpen = false"
            class="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 text-lg cursor-pointer shrink-0"
          >
            ×
          </button>
        </div>

        <input
          v-model="memberSearchQuery"
          type="text"
          placeholder="ابحث بالاسم أو البريد الإلكتروني..."
          class="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
        />

        <div class="flex-1 overflow-y-auto space-y-2 pr-0.5">
          <div
            v-if="filteredUsersForProject.length === 0"
            class="py-8 text-center text-xs text-slate-400"
          >
            لا يوجد مستخدمون مطابقون للبحث. يمكنك إضافة مستخدمين جدد من الإعدادات ⚙️.
          </div>

          <button
            v-for="u in filteredUsersForProject"
            :key="u.id"
            type="button"
            :data-test="`toggle-member-${u.id}`"
            @click="toggleProjectMember(u.id)"
            :class="[
              'w-full min-h-[54px] p-3 rounded-2xl border flex items-center justify-between gap-3 text-right transition cursor-pointer',
              projectMemberIds.includes(u.id)
                ? 'border-violet-500 bg-violet-50/70 dark:bg-violet-950/40'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
            ]"
          >
            <div class="min-w-0">
              <div class="text-sm font-extrabold text-slate-900 dark:text-white truncate">{{ u.name }}</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {{ u.email || u.roleName || u.role?.name || 'عضو' }}
              </div>
            </div>
            <span
              :class="[
                'px-3 py-1 rounded-xl text-xs font-extrabold shrink-0 transition',
                projectMemberIds.includes(u.id)
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              ]"
            >
              {{ projectMemberIds.includes(u.id) ? '✓ مضاف' : '+ إضافة' }}
            </span>
          </button>
        </div>

        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span class="text-xs font-bold text-slate-500 dark:text-slate-400">
            إجمالي الأعضاء: <strong class="text-violet-600 dark:text-violet-400">{{ projectMemberIds.length }}</strong>
          </span>
          <button
            type="button"
            @click="isMembersModalOpen = false"
            class="min-h-[42px] px-6 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-bold cursor-pointer"
          >
            تم
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
