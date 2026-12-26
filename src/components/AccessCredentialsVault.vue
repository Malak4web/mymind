<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { store } from '../store'

const props = defineProps({
  projectId: {
    type: [Number, String],
    default: null
  }
})

const CATEGORIES = [
  { id: 'website', label: 'موقع / لوحة تحكم', icon: '🌐', badge: 'bg-sky-50 text-sky-700 border-sky-200/70 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/50' },
  { id: 'hosting', label: 'استضافة / سيرفر', icon: '🖥️', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/50' },
  { id: 'email', label: 'بريد إلكتروني', icon: '📧', badge: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50' },
  { id: 'social', label: 'سوشيال ميديا', icon: '📱', badge: 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50' },
  { id: 'database', label: 'قاعدة بيانات', icon: '🗄️', badge: 'bg-purple-50 text-purple-700 border-purple-200/70 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/50' },
  { id: 'api', label: 'API / مفاتيح', icon: '🔑', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50' },
  { id: 'domain', label: 'دومين / DNS', icon: '🌍', badge: 'bg-teal-50 text-teal-700 border-teal-200/70 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/50' },
  { id: 'other', label: 'أخرى', icon: '📁', badge: 'bg-slate-100 text-slate-700 border-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
]

const getCategoryMeta = (catId) => {
  return CATEGORIES.find(c => c.id === catId) || CATEGORIES[CATEGORIES.length - 1]
}

const isProjectScoped = computed(() => props.projectId !== null && props.projectId !== undefined && props.projectId !== '')
const scopedProjectIdNum = computed(() => isProjectScoped.value ? Number(props.projectId) : null)

const activeProjects = computed(() =>
  (store.projects || []).filter(p => !p.isDeleted)
)

const currentProject = computed(() =>
  isProjectScoped.value ? activeProjects.value.find(p => Number(p.id) === scopedProjectIdNum.value) || null : null
)

// Filters & View state
const searchQuery = ref('')
const selectedCategory = ref('all')
const selectedProjectFilter = ref('all') // 'all' | 'unassigned' | projectId (global mode only)
const groupByProject = ref(true)
const showUnassignedLinker = ref(false)

// Revealed password IDs & copied feedback key
const revealedIds = ref(new Set())
const copiedKey = ref(null)
let copiedTimer = null

// Modal state
const isModalOpen = ref(false)
const editingId = ref(null)
const isSaving = ref(false)
const showFormPassword = ref(false)
const linkingId = ref(null)

const form = ref({
  title: '',
  project_id: '',
  category: 'website',
  url: '',
  username: '',
  email: '',
  password: '',
  notes: '',
  is_pinned: false,
})

const getProjectById = (pid) => {
  if (!pid) return null
  return (store.projects || []).find(p => Number(p.id) === Number(pid)) || null
}

const getCredentialProjectName = (cred) => {
  if (cred?.project?.name) return cred.project.name
  const found = getProjectById(cred?.project_id)
  return found?.name || null
}

const getCredentialProjectIcon = (cred) => {
  if (cred?.project?.icon) return cred.project.icon
  const found = getProjectById(cred?.project_id)
  return found?.icon || '📁'
}

const allCredentials = computed(() => store.accessCredentials || [])

const baseCredentials = computed(() => {
  if (isProjectScoped.value) {
    return allCredentials.value.filter(c => Number(c.project_id) === scopedProjectIdNum.value)
  }
  if (selectedProjectFilter.value === 'unassigned') {
    return allCredentials.value.filter(c => c.project_id === null || c.project_id === undefined)
  }
  if (selectedProjectFilter.value !== 'all') {
    return allCredentials.value.filter(c => Number(c.project_id) === Number(selectedProjectFilter.value))
  }
  return allCredentials.value
})

const filteredCredentials = computed(() => {
  let list = baseCredentials.value
  if (selectedCategory.value !== 'all') {
    list = list.filter(c => (c.category || 'website') === selectedCategory.value)
  }
  const q = searchQuery.value.trim().toLowerCase()
  if (q) {
    list = list.filter(c => {
      const projName = (getCredentialProjectName(c) || '').toLowerCase()
      return (
        (c.title || '').toLowerCase().includes(q) ||
        (c.url || '').toLowerCase().includes(q) ||
        (c.username || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.notes || '').toLowerCase().includes(q) ||
        projName.includes(q)
      )
    })
  }
  return list
})

const unassignedCredentials = computed(() =>
  allCredentials.value.filter(c => c.project_id === null || c.project_id === undefined)
)

const linkedProjectsCount = computed(() => {
  const ids = new Set(allCredentials.value.filter(c => c.project_id).map(c => Number(c.project_id)))
  return ids.size
})

// Grouped by project for Global mode
const groupedCredentials = computed(() => {
  const groups = new Map()
  for (const cred of filteredCredentials.value) {
    const key = cred.project_id ? `p-${cred.project_id}` : 'unassigned'
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        projectId: cred.project_id ? Number(cred.project_id) : null,
        name: cred.project_id ? (getCredentialProjectName(cred) || `مشروع #${cred.project_id}`) : 'حسابات عامة (غير مرتبطة بمشروع)',
        icon: cred.project_id ? getCredentialProjectIcon(cred) : '🌐',
        items: [],
      })
    }
    groups.get(key).items.push(cred)
  }
  // Put linked projects first, unassigned last
  return Array.from(groups.values()).sort((a, b) => {
    if (a.projectId === null && b.projectId !== null) return 1
    if (a.projectId !== null && b.projectId === null) return -1
    return b.items.length - a.items.length
  })
})

const formatSafeUrl = (url) => {
  if (!url) return ''
  const trimmed = url.trim()
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

const isPasswordRevealed = (id) => revealedIds.value.has(id)

const toggleRevealPassword = (id) => {
  const next = new Set(revealedIds.value)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }
  revealedIds.value = next
}

const copyValue = async (value, key, label) => {
  if (!value) return
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
    } else {
      const el = document.createElement('textarea')
      el.value = value
      el.setAttribute('readonly', '')
      el.style.position = 'fixed'
      el.style.opacity = '0'
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
    }
    copiedKey.value = key
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copiedKey.value = null }, 1800)
    if (typeof store.toastSuccess === 'function') {
      store.toastSuccess(`تم نسخ ${label}`)
    }
  } catch (e) {
    if (typeof store.toastError === 'function') {
      store.toastError('تعذر النسخ إلى الحافظة')
    }
  }
}

const generateStrongPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*'
  let result = ''
  const array = new Uint32Array(16)
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(array)
    for (let i = 0; i < 16; i++) {
      result += chars[array[i] % chars.length]
    }
  } else {
    for (let i = 0; i < 16; i++) {
      result += chars[Math.floor(Math.random() * chars.length)]
    }
  }
  form.value.password = result
  showFormPassword.value = true
}

const openCreateModal = (presetProjectId = null) => {
  editingId.value = null
  showFormPassword.value = false
  let defaultProj = ''
  if (presetProjectId !== null && presetProjectId !== undefined) {
    defaultProj = String(presetProjectId)
  } else if (isProjectScoped.value) {
    defaultProj = String(scopedProjectIdNum.value)
  } else if (selectedProjectFilter.value !== 'all' && selectedProjectFilter.value !== 'unassigned') {
    defaultProj = String(selectedProjectFilter.value)
  }

  form.value = {
    title: '',
    project_id: defaultProj,
    category: selectedCategory.value !== 'all' ? selectedCategory.value : 'website',
    url: '',
    username: '',
    email: '',
    password: '',
    notes: '',
    is_pinned: false,
  }
  isModalOpen.value = true
}

const openEditModal = (cred) => {
  editingId.value = cred.id
  showFormPassword.value = false
  form.value = {
    title: cred.title || '',
    project_id: cred.project_id ? String(cred.project_id) : '',
    category: cred.category || 'website',
    url: cred.url || '',
    username: cred.username || '',
    email: cred.email || '',
    password: cred.password || '',
    notes: cred.notes || '',
    is_pinned: Boolean(cred.is_pinned),
  }
  isModalOpen.value = true
}

const closeModal = () => {
  isModalOpen.value = false
  editingId.value = null
}

const handleSubmit = async () => {
  if (!form.value.title.trim() || isSaving.value) return
  isSaving.value = true
  try {
    const payload = {
      title: form.value.title.trim(),
      project_id: form.value.project_id ? Number(form.value.project_id) : null,
      category: form.value.category || 'website',
      url: form.value.url.trim() || null,
      username: form.value.username.trim() || null,
      email: form.value.email.trim() || null,
      password: form.value.password || null,
      notes: form.value.notes.trim() || null,
      is_pinned: Boolean(form.value.is_pinned),
    }

    if (editingId.value) {
      const updated = await store.updateAccessCredential(editingId.value, payload)
      if (updated) {
        if (typeof store.toastSuccess === 'function') {
          store.toastSuccess('تم تحديث بيانات الوصول بنجاح')
        }
        closeModal()
      }
    } else {
      const created = await store.createAccessCredential(payload)
      if (created) {
        closeModal()
      }
    }
  } finally {
    isSaving.value = false
  }
}

const togglePin = async (cred) => {
  await store.updateAccessCredential(cred.id, { is_pinned: !cred.is_pinned })
}

const handleQuickProjectChange = async (cred, newProjectId) => {
  const target = newProjectId ? Number(newProjectId) : null
  if (Number(cred.project_id || 0) === Number(target || 0)) return
  linkingId.value = cred.id
  try {
    await store.assignAccessCredentialToProject(cred.id, target)
  } finally {
    linkingId.value = null
  }
}

const handleDelete = async (cred) => {
  const confirmed = typeof store.confirmAction === 'function'
    ? await store.confirmAction({
        title: 'حذف بيانات الوصول',
        message: `هل أنت متأكد من حذف "${cred.title}" نهائياً؟`,
        confirmText: 'حذف نهائي',
        danger: true
      })
    : window.confirm(`هل أنت متأكد من حذف "${cred.title}"؟`)

  if (!confirmed) return
  await store.deleteAccessCredential(cred.id)
}

const jumpToProjectAccess = (projectId) => {
  if (!projectId) return
  if (typeof store.openProjectWall === 'function') {
    store.openProjectWall(Number(projectId), 'access')
  }
}

const openGlobalVault = () => {
  store.activeView = 'access'
  window.location.hash = '#access'
}

const handleExternalCreateTrigger = () => {
  if (!isProjectScoped.value) {
    openCreateModal()
  }
}

onMounted(() => {
  if (typeof store.loadAccessCredentials === 'function' && (store.accessCredentials || []).length === 0) {
    store.loadAccessCredentials(true)
  }
  window.addEventListener('open-access-creator', handleExternalCreateTrigger)
})

onUnmounted(() => {
  window.removeEventListener('open-access-creator', handleExternalCreateTrigger)
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<template>
  <div class="w-full max-w-6xl mx-auto space-y-4" dir="rtl">
    <!-- Top Header Banner -->
    <section class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center text-xl shadow-md shadow-teal-500/20 shrink-0">
            🔐
          </div>
          <div class="min-w-0">
            <h2 class="text-base sm:text-xl font-black text-slate-900 dark:text-white truncate">
              {{ isProjectScoped ? `بيانات الوصول — ${currentProject?.name || 'المشروع'}` : 'خزنة بيانات الوصول' }}
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              {{
                isProjectScoped
                  ? 'كل حسابات الدخول والروابط والمفاتيح الخاصة بهذا المشروع منظمة ومشفرة'
                  : 'أضف بيانات الدخول لأي موقع أو حساب واربطها بالمشروع المناسب لتسمع فيه مباشرة'
              }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            v-if="isProjectScoped && unassignedCredentials.length > 0"
            type="button"
            @click="showUnassignedLinker = !showUnassignedLinker"
            class="min-h-[42px] px-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 text-amber-700 dark:text-amber-300 text-xs font-extrabold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer"
          >
            🔗 ربط من الخارج ({{ unassignedCredentials.length }})
          </button>

          <button
            v-if="isProjectScoped"
            type="button"
            @click="openGlobalVault"
            class="min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
          >
            كل الخزنة ↗
          </button>

          <button
            type="button"
            @click="openCreateModal()"
            data-test="add-credential-btn"
            class="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white text-xs sm:text-sm font-extrabold shadow-sm shadow-teal-500/20 active:scale-95 transition cursor-pointer flex items-center gap-1.5"
          >
            <span class="text-base leading-none">+</span>
            <span>إضافة بيانات وصول</span>
          </button>
        </div>
      </div>

      <!-- Quick Stats Row (Global Mode) -->
      <div v-if="!isProjectScoped" class="grid grid-cols-3 gap-2.5">
        <div class="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 p-3">
          <div class="text-[11px] font-bold text-slate-500 dark:text-slate-400">إجمالي الحسابات</div>
          <div class="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-0.5">{{ allCredentials.length }}</div>
        </div>
        <div class="rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/60 dark:border-teal-800/50 p-3">
          <div class="text-[11px] font-bold text-teal-700 dark:text-teal-300">مشاريع مربوطة</div>
          <div class="text-lg sm:text-xl font-black text-teal-800 dark:text-teal-200 mt-0.5">{{ linkedProjectsCount }}</div>
        </div>
        <div class="rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/50 p-3">
          <div class="text-[11px] font-bold text-amber-700 dark:text-amber-300">بدون مشروع</div>
          <div class="text-lg sm:text-xl font-black text-amber-800 dark:text-amber-200 mt-0.5">{{ unassignedCredentials.length }}</div>
        </div>
      </div>

      <!-- Search + Project Filter + View Toggle -->
      <div class="flex flex-col md:flex-row gap-2.5">
        <div class="relative flex-1">
          <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            v-model="searchQuery"
            type="text"
            placeholder="ابحث بالاسم، الرابط، اسم المستخدم، الإيميل أو المشروع..."
            class="w-full min-h-[42px] pr-10 pl-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <select
          v-if="!isProjectScoped"
          v-model="selectedProjectFilter"
          aria-label="تصفية حسب المشروع"
          class="min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value="all">📁 كل المشاريع ({{ allCredentials.length }})</option>
          <option value="unassigned">🌐 بدون مشروع ({{ unassignedCredentials.length }})</option>
          <option v-for="proj in activeProjects" :key="proj.id" :value="String(proj.id)">
            {{ proj.icon || '📁' }} {{ proj.name }}
          </option>
        </select>

        <div v-if="!isProjectScoped && selectedProjectFilter === 'all'" class="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0 self-start md:self-auto">
          <button
            type="button"
            @click="groupByProject = true"
            :class="[
              'min-h-[34px] px-3 rounded-lg text-xs font-bold transition cursor-pointer',
              groupByProject ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs' : 'text-slate-500'
            ]"
          >
            حسب المشروع
          </button>
          <button
            type="button"
            @click="groupByProject = false"
            :class="[
              'min-h-[34px] px-3 rounded-lg text-xs font-bold transition cursor-pointer',
              !groupByProject ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs' : 'text-slate-500'
            ]"
          >
            عرض موحد
          </button>
        </div>
      </div>

      <!-- Category Filter Pills -->
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
        <button
          type="button"
          @click="selectedCategory = 'all'"
          :class="[
            'min-h-[34px] px-3 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border',
            selectedCategory === 'all'
              ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
              : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/70 hover:border-teal-400'
          ]"
        >
          الكل ({{ baseCredentials.length }})
        </button>
        <button
          v-for="cat in CATEGORIES"
          :key="cat.id"
          type="button"
          @click="selectedCategory = cat.id"
          :class="[
            'min-h-[34px] px-3 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border flex items-center gap-1.5',
            selectedCategory === cat.id
              ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
              : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/70 hover:border-teal-400'
          ]"
        >
          <span>{{ cat.icon }}</span>
          <span>{{ cat.label }}</span>
        </button>
      </div>
    </section>

    <!-- Project-Scoped Quick Linker for Unassigned External Credentials -->
    <section
      v-if="isProjectScoped && showUnassignedLinker && unassignedCredentials.length > 0"
      class="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 rounded-3xl p-4 space-y-3"
    >
      <div class="flex items-center justify-between gap-2">
        <div>
          <h3 class="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-200">
            🔗 بيانات وصول محفوظة من الخارج بدون مشروع
          </h3>
          <p class="text-[11px] text-amber-700 dark:text-amber-400">
            اضغط "ربط بالمشروع" لنقل أي حساب مباشرة إلى "{{ currentProject?.name }}"
          </p>
        </div>
        <button type="button" @click="showUnassignedLinker = false" class="text-xs font-bold text-amber-700 dark:text-amber-300 px-2 py-1 cursor-pointer">
          إخفاء ✕
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div
          v-for="cred in unassignedCredentials"
          :key="'unassigned-' + cred.id"
          class="bg-white dark:bg-slate-900 rounded-2xl p-3 border border-amber-200/70 dark:border-amber-800/50 flex items-center justify-between gap-2"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="text-lg shrink-0">{{ getCategoryMeta(cred.category).icon }}</span>
            <div class="min-w-0">
              <div class="text-xs font-black text-slate-900 dark:text-white truncate">{{ cred.title }}</div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 truncate">{{ cred.username || cred.email || cred.url || getCategoryMeta(cred.category).label }}</div>
            </div>
          </div>
          <button
            type="button"
            @click="handleQuickProjectChange(cred, scopedProjectIdNum)"
            :disabled="linkingId === cred.id"
            class="min-h-[36px] px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold transition cursor-pointer shrink-0 disabled:opacity-50"
          >
            ربط بالمشروع
          </button>
        </div>
      </div>
    </section>

    <!-- Empty State -->
    <section
      v-if="filteredCredentials.length === 0"
      class="bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-3"
    >
      <div class="w-14 h-14 mx-auto rounded-2xl bg-teal-50 dark:bg-teal-950/50 flex items-center justify-center text-3xl">
        🔐
      </div>
      <div class="space-y-1">
        <h3 class="text-sm sm:text-base font-black text-slate-900 dark:text-white">
          {{ searchQuery || selectedCategory !== 'all' ? 'مفيش نتائج مطابقة للبحث' : 'مفيش بيانات وصول محفوظة لسه' }}
        </h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          {{
            isProjectScoped
              ? 'احفظ هنا حسابات الاستضافة، لوحة التحكم، الدومين، الإيميلات أو مفاتيح الـ API الخاصة بالمشروع عشان توصلها في ثانية.'
              : 'ابدأ بإضافة بيانات الدخول لأي موقع أو حساب واربطه بالمشروع المناسب — هيسمع فيه فوراً.'
          }}
        </p>
      </div>
      <button
        type="button"
        @click="openCreateModal()"
        class="min-h-[42px] px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-extrabold transition cursor-pointer inline-flex items-center gap-1.5"
      >
        <span>+</span>
        <span>إضافة أول بيانات وصول</span>
      </button>
    </section>

    <!-- Grouped By Project View (Global Mode) -->
    <div v-else-if="!isProjectScoped && selectedProjectFilter === 'all' && groupByProject" class="space-y-5">
      <section
        v-for="group in groupedCredentials"
        :key="group.key"
        class="space-y-2.5"
      >
        <div class="flex items-center justify-between gap-2 px-1">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-lg shrink-0">{{ group.icon }}</span>
            <h3 class="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">{{ group.name }}</h3>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {{ group.items.length }}
            </span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              v-if="group.projectId"
              type="button"
              @click="openCreateModal(group.projectId)"
              class="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
            >
              + إضافة للمشروع
            </button>
            <button
              v-if="group.projectId"
              type="button"
              @click="jumpToProjectAccess(group.projectId)"
              class="text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
            >
              فتح المشروع ←
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <article
            v-for="cred in group.items"
            :key="cred.id"
            class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs hover:shadow-md transition space-y-3 flex flex-col justify-between"
          >
            <div class="space-y-3">
              <!-- Card Header -->
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg shrink-0">
                    {{ getCategoryMeta(cred.category).icon }}
                  </span>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <h4 class="text-sm font-black text-slate-900 dark:text-white truncate">{{ cred.title }}</h4>
                      <span v-if="cred.is_pinned" class="text-xs" title="مثبّت">📌</span>
                    </div>
                    <span :class="['inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border mt-0.5', getCategoryMeta(cred.category).badge]">
                      {{ getCategoryMeta(cred.category).label }}
                    </span>
                  </div>
                </div>

                <div class="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    @click="togglePin(cred)"
                    :class="[
                      'w-8 h-8 rounded-lg flex items-center justify-center text-xs transition cursor-pointer',
                      cred.is_pinned ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-amber-600'
                    ]"
                    title="تثبيت"
                  >
                    📌
                  </button>
                  <button
                    type="button"
                    @click="openEditModal(cred)"
                    class="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-teal-600 flex items-center justify-center text-xs transition cursor-pointer"
                    title="تعديل"
                  >
                    ✏️
                  </button>
                  <button
                    type="button"
                    @click="handleDelete(cred)"
                    class="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-600 flex items-center justify-center text-xs transition cursor-pointer"
                    title="حذف"
                  >
                    🗑️
                  </button>
                </div>
              </div>

              <!-- Credential Fields -->
              <div class="space-y-1.5 text-xs">
                <!-- URL -->
                <div v-if="cred.url" class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="text-slate-400 shrink-0">🔗</span>
                    <a
                      :href="formatSafeUrl(cred.url)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="font-semibold text-teal-700 dark:text-teal-400 hover:underline truncate"
                      dir="ltr"
                    >
                      {{ cred.url }}
                    </a>
                  </div>
                  <button
                    type="button"
                    @click="copyValue(cred.url, `url-${cred.id}`, 'الرابط')"
                    class="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-teal-400 cursor-pointer shrink-0"
                  >
                    {{ copiedKey === `url-${cred.id}` ? '✓ نُسخ' : 'نسخ' }}
                  </button>
                </div>

                <!-- Username -->
                <div v-if="cred.username" class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="text-slate-400 shrink-0">👤</span>
                    <span class="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate" dir="ltr">{{ cred.username }}</span>
                  </div>
                  <button
                    type="button"
                    @click="copyValue(cred.username, `user-${cred.id}`, 'اسم المستخدم')"
                    class="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-teal-400 cursor-pointer shrink-0"
                  >
                    {{ copiedKey === `user-${cred.id}` ? '✓ نُسخ' : 'نسخ' }}
                  </button>
                </div>

                <!-- Email -->
                <div v-if="cred.email" class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="text-slate-400 shrink-0">📧</span>
                    <span class="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate" dir="ltr">{{ cred.email }}</span>
                  </div>
                  <button
                    type="button"
                    @click="copyValue(cred.email, `email-${cred.id}`, 'البريد الإلكتروني')"
                    class="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-teal-400 cursor-pointer shrink-0"
                  >
                    {{ copiedKey === `email-${cred.id}` ? '✓ نُسخ' : 'نسخ' }}
                  </button>
                </div>

                <!-- Password -->
                <div v-if="cred.password" class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="text-slate-400 shrink-0">🔑</span>
                    <span class="font-mono font-bold text-slate-800 dark:text-slate-100 truncate" dir="ltr">
                      {{ isPasswordRevealed(cred.id) ? cred.password : '••••••••••••' }}
                    </span>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      @click="toggleRevealPassword(cred.id)"
                      class="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-teal-400 cursor-pointer"
                      :title="isPasswordRevealed(cred.id) ? 'إخفاء' : 'إظهار'"
                    >
                      {{ isPasswordRevealed(cred.id) ? '🙈 إخفاء' : '👁️ إظهار' }}
                    </button>
                    <button
                      type="button"
                      @click="copyValue(cred.password, `pass-${cred.id}`, 'كلمة المرور')"
                      class="px-2 py-1 rounded-lg bg-teal-600 text-white text-[10px] font-bold hover:bg-teal-700 cursor-pointer"
                    >
                      {{ copiedKey === `pass-${cred.id}` ? '✓ نُسخ' : 'نسخ' }}
                    </button>
                  </div>
                </div>

                <!-- Notes -->
                <p v-if="cred.notes" class="text-[11px] text-slate-600 dark:text-slate-300 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-900/40 rounded-xl p-2.5 whitespace-pre-wrap leading-relaxed">
                  {{ cred.notes }}
                </p>
              </div>
            </div>

            <!-- Quick Project Assignment Footer (Global Mode) -->
            <div class="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span class="text-[10px] font-bold text-slate-400">المشروع المرتبط:</span>
              <select
                :value="cred.project_id ? String(cred.project_id) : ''"
                @change="handleQuickProjectChange(cred, $event.target.value)"
                :disabled="linkingId === cred.id"
                aria-label="تغيير المشروع المرتبط"
                class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500 max-w-[200px]"
              >
                <option value="">🌐 بدون مشروع (عام)</option>
                <option v-for="proj in activeProjects" :key="proj.id" :value="String(proj.id)">
                  {{ proj.icon || '📁' }} {{ proj.name }}
                </option>
              </select>
            </div>
          </article>
        </div>
      </section>
    </div>

    <!-- Flat Grid View (Project-Scoped Mode OR Global Un-grouped Mode) -->
    <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <article
        v-for="cred in filteredCredentials"
        :key="cred.id"
        class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs hover:shadow-md transition space-y-3 flex flex-col justify-between"
      >
        <div class="space-y-3">
          <!-- Card Header -->
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg shrink-0">
                {{ getCategoryMeta(cred.category).icon }}
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <h4 class="text-sm font-black text-slate-900 dark:text-white truncate">{{ cred.title }}</h4>
                  <span v-if="cred.is_pinned" class="text-xs" title="مثبّت">📌</span>
                </div>
                <div class="flex items-center gap-1.5 flex-wrap mt-0.5">
                  <span :class="['inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border', getCategoryMeta(cred.category).badge]">
                    {{ getCategoryMeta(cred.category).label }}
                  </span>
                  <button
                    v-if="!isProjectScoped && cred.project_id"
                    type="button"
                    @click="jumpToProjectAccess(cred.project_id)"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-800/50 hover:bg-violet-100 cursor-pointer"
                  >
                    <span>{{ getCredentialProjectIcon(cred) }}</span>
                    <span class="truncate max-w-[120px]">{{ getCredentialProjectName(cred) }}</span>
                  </button>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                @click="togglePin(cred)"
                :class="[
                  'w-8 h-8 rounded-lg flex items-center justify-center text-xs transition cursor-pointer',
                  cred.is_pinned ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-amber-600'
                ]"
                title="تثبيت"
              >
                📌
              </button>
              <button
                type="button"
                @click="openEditModal(cred)"
                class="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-teal-600 flex items-center justify-center text-xs transition cursor-pointer"
                title="تعديل"
              >
                ✏️
              </button>
              <button
                type="button"
                @click="handleDelete(cred)"
                class="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-600 flex items-center justify-center text-xs transition cursor-pointer"
                title="حذف"
              >
                🗑️
              </button>
            </div>
          </div>

          <!-- Credential Fields -->
          <div class="space-y-1.5 text-xs">
            <div v-if="cred.url" class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-slate-400 shrink-0">🔗</span>
                <a
                  :href="formatSafeUrl(cred.url)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="font-semibold text-teal-700 dark:text-teal-400 hover:underline truncate"
                  dir="ltr"
                >
                  {{ cred.url }}
                </a>
              </div>
              <button
                type="button"
                @click="copyValue(cred.url, `url-${cred.id}`, 'الرابط')"
                class="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-teal-400 cursor-pointer shrink-0"
              >
                {{ copiedKey === `url-${cred.id}` ? '✓ نُسخ' : 'نسخ' }}
              </button>
            </div>

            <div v-if="cred.username" class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-slate-400 shrink-0">👤</span>
                <span class="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate" dir="ltr">{{ cred.username }}</span>
              </div>
              <button
                type="button"
                @click="copyValue(cred.username, `user-${cred.id}`, 'اسم المستخدم')"
                class="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-teal-400 cursor-pointer shrink-0"
              >
                {{ copiedKey === `user-${cred.id}` ? '✓ نُسخ' : 'نسخ' }}
              </button>
            </div>

            <div v-if="cred.email" class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-slate-400 shrink-0">📧</span>
                <span class="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate" dir="ltr">{{ cred.email }}</span>
              </div>
              <button
                type="button"
                @click="copyValue(cred.email, `email-${cred.id}`, 'البريد الإلكتروني')"
                class="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-teal-400 cursor-pointer shrink-0"
              >
                {{ copiedKey === `email-${cred.id}` ? '✓ نُسخ' : 'نسخ' }}
              </button>
            </div>

            <div v-if="cred.password" class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-slate-400 shrink-0">🔑</span>
                <span class="font-mono font-bold text-slate-800 dark:text-slate-100 truncate" dir="ltr">
                  {{ isPasswordRevealed(cred.id) ? cred.password : '••••••••••••' }}
                </span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  @click="toggleRevealPassword(cred.id)"
                  class="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-teal-400 cursor-pointer"
                >
                  {{ isPasswordRevealed(cred.id) ? '🙈 إخفاء' : '👁️ إظهار' }}
                </button>
                <button
                  type="button"
                  @click="copyValue(cred.password, `pass-${cred.id}`, 'كلمة المرور')"
                  class="px-2 py-1 rounded-lg bg-teal-600 text-white text-[10px] font-bold hover:bg-teal-700 cursor-pointer"
                >
                  {{ copiedKey === `pass-${cred.id}` ? '✓ نُسخ' : 'نسخ' }}
                </button>
              </div>
            </div>

            <p v-if="cred.notes" class="text-[11px] text-slate-600 dark:text-slate-300 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-900/40 rounded-xl p-2.5 whitespace-pre-wrap leading-relaxed">
              {{ cred.notes }}
            </p>
          </div>
        </div>

        <div v-if="!isProjectScoped" class="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <span class="text-[10px] font-bold text-slate-400">المشروع المرتبط:</span>
          <select
            :value="cred.project_id ? String(cred.project_id) : ''"
            @change="handleQuickProjectChange(cred, $event.target.value)"
            :disabled="linkingId === cred.id"
            aria-label="تغيير المشروع المرتبط"
            class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500 max-w-[200px]"
          >
            <option value="">🌐 بدون مشروع (عام)</option>
            <option v-for="proj in activeProjects" :key="proj.id" :value="String(proj.id)">
              {{ proj.icon || '📁' }} {{ proj.name }}
            </option>
          </select>
        </div>
      </article>
    </div>

    <!-- Add / Edit Credential Modal -->
    <div
      v-if="isModalOpen"
      @click.self="closeModal"
      class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إدارة بيانات الوصول"
    >
      <form
        @submit.prevent="handleSubmit"
        class="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-xl">🔐</span>
            <h3 class="text-base font-black text-slate-900 dark:text-white">
              {{ editingId ? 'تعديل بيانات الوصول' : 'إضافة بيانات وصول جديدة' }}
            </h3>
          </div>
          <button
            type="button"
            @click="closeModal"
            class="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 text-lg cursor-pointer"
          >
            ×
          </button>
        </div>

        <div class="space-y-3">
          <!-- Linked Project Selector -->
          <div>
            <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
              المشروع المرتبط
            </label>
            <select
              v-model="form.project_id"
              data-test="credential-project-select"
              class="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="">🌐 بدون مشروع (حساب عام)</option>
              <option v-for="proj in activeProjects" :key="proj.id" :value="String(proj.id)">
                {{ proj.icon || '📁' }} {{ proj.name }}
              </option>
            </select>
          </div>

          <!-- Title & Category -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                اسم الموقع أو الحساب <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="form.title"
                type="text"
                required
                data-test="credential-title-input"
                placeholder="مثال: لوحة Hostinger، WordPress Admin"
                class="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                التصنيف
              </label>
              <select
                v-model="form.category"
                class="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option v-for="cat in CATEGORIES" :key="cat.id" :value="cat.id">
                  {{ cat.icon }} {{ cat.label }}
                </option>
              </select>
            </div>
          </div>

          <!-- URL -->
          <div>
            <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
              رابط الدخول (URL)
            </label>
            <input
              v-model="form.url"
              type="text"
              dir="ltr"
              placeholder="https://example.com/admin"
              class="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-left"
            />
          </div>

          <!-- Username & Email -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                اسم المستخدم (Username)
              </label>
              <input
                v-model="form.username"
                type="text"
                dir="ltr"
                placeholder="admin"
                class="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-left"
              />
            </div>

            <div>
              <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                البريد الإلكتروني (Email)
              </label>
              <input
                v-model="form.email"
                type="text"
                dir="ltr"
                placeholder="admin@domain.com"
                class="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-left"
              />
            </div>
          </div>

          <!-- Password + Show/Hide + Generate -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                كلمة المرور / المفتاح السري
              </label>
              <button
                type="button"
                @click="generateStrongPassword"
                class="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
              >
                🎲 توليد كلمة مرور قوية
              </button>
            </div>
            <div class="relative flex items-center gap-1.5">
              <input
                v-model="form.password"
                :type="showFormPassword ? 'text' : 'password'"
                dir="ltr"
                autocomplete="new-password"
                placeholder="••••••••••••"
                class="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-left"
              />
              <button
                type="button"
                @click="showFormPassword = !showFormPassword"
                class="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
              >
                {{ showFormPassword ? 'إخفاء' : 'إظهار' }}
              </button>
            </div>
          </div>

          <!-- Notes -->
          <div>
            <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
              ملاحظات إضافية (IP، Port، تفاصيل 2FA، أكواد استرداد...)
            </label>
            <textarea
              v-model="form.notes"
              rows="3"
              placeholder="أي ملاحظات أو تفاصيل إضافية مهمة للدخول..."
              class="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            ></textarea>
          </div>

          <!-- Pin checkbox -->
          <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input v-model="form.is_pinned" type="checkbox" class="rounded accent-teal-600 w-4 h-4" />
            <span>📌 تثبيت في أعلى القائمة وإظهاره على واجهة المشروع</span>
          </label>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            @click="closeModal"
            class="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs sm:text-sm font-bold cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="submit"
            :disabled="!form.title.trim() || isSaving"
            data-test="save-credential-btn"
            class="min-h-[44px] px-6 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white text-xs sm:text-sm font-extrabold disabled:opacity-50 transition cursor-pointer"
          >
            {{ isSaving ? 'جاري الحفظ...' : (editingId ? 'حفظ التعديلات' : 'حفظ بيانات الوصول') }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
