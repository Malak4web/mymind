<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { store } from '../store'

const title = ref('')
const description = ref('')
const selectedProjectId = ref(null)
const priority = ref('متوسط')
const datePreset = ref('today') // 'today' | 'tomorrow' | 'none' | 'custom'
const customDate = ref('')
const alsoAddToToday = ref(false)
const isSubmitting = ref(false)
const inputRef = ref(null)

const liveProjects = computed(() =>
  (store.projects || []).filter(p => !p.isDeleted)
)

const todayKey = () => (store.getTodayDateKey ? store.getTodayDateKey() : new Date().toISOString().slice(0, 10))

const tomorrowKey = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const resolvedDueDate = computed(() => {
  if (datePreset.value === 'today') return todayKey()
  if (datePreset.value === 'tomorrow') return tomorrowKey()
  if (datePreset.value === 'custom') return customDate.value || null
  return null
})

watch(() => store.isQuickCaptureOpen, async (open) => {
  if (open) {
    title.value = ''
    description.value = ''
    priority.value = 'متوسط'
    datePreset.value = 'today'
    customDate.value = ''
    alsoAddToToday.value = false
    selectedProjectId.value = store.quickCapturePrefillProjectId ?? (store.activeView === 'project' ? store.activeProjectId : null)
    await nextTick()
    inputRef.value?.focus()
  }
}, { immediate: true })

// Live #project hashtag detection
const hashtagMatch = computed(() => {
  const m = title.value.match(/#([^\s#]*)$/)
  return m ? m[1].toLowerCase() : null
})

const hashtagSuggestions = computed(() => {
  if (hashtagMatch.value === null) return []
  return liveProjects.value
    .filter(p => p.name.toLowerCase().includes(hashtagMatch.value))
    .slice(0, 5)
})

const pickHashtag = (proj) => {
  selectedProjectId.value = proj.id
  title.value = title.value.replace(/#([^\s#]*)$/, '').trim()
}

const handleSubmit = async () => {
  const clean = title.value.trim()
  if (!clean || isSubmitting.value) return
  isSubmitting.value = true
  try {
    let targetProjectId = selectedProjectId.value
    let finalTitle = clean
    if (!targetProjectId) {
      const tag = clean.match(/#([^\s#]+)/)
      if (tag) {
        const found = liveProjects.value.find(p => p.name.toLowerCase().includes(tag[1].toLowerCase()))
        if (found) {
          targetProjectId = found.id
          finalTitle = clean.replace(tag[0], '').trim() || clean
        }
      }
    }

    const ok = await store.quickCaptureItem({
      title: finalTitle,
      description: description.value.trim(),
      projectId: targetProjectId,
      dueDate: resolvedDueDate.value,
      priority: priority.value,
      alsoAddToToday: Boolean(targetProjectId && alsoAddToToday.value)
    })

    if (ok) {
      store.closeQuickCapture()
    }
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="store.isQuickCaptureOpen"
      @click.self="store.closeQuickCapture()"
      class="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="التقاط سريع لمهمة"
    >
      <div class="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <!-- Mobile drag handle -->
        <div class="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto sm:hidden"></div>

        <div class="flex items-center justify-between">
          <h2 class="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span>⚡</span>
            <span>إضافة سريعة</span>
          </h2>
          <button
            type="button"
            @click="store.closeQuickCapture()"
            class="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 text-lg cursor-pointer"
            aria-label="إغلاق"
          >
            ×
          </button>
        </div>

        <form @submit.prevent="handleSubmit" class="space-y-4">
          <!-- Title input + #project autocomplete -->
          <div class="relative">
            <input
              ref="inputRef"
              v-model="title"
              type="text"
              required
              placeholder="اكتب المهمة أو الفكرة... (استخدم # لربطها بمشروع)"
              class="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm sm:text-base font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            <div
              v-if="hashtagSuggestions.length > 0"
              class="absolute left-0 right-0 top-full mt-1 z-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-1.5 space-y-0.5"
            >
              <button
                v-for="proj in hashtagSuggestions"
                :key="proj.id"
                type="button"
                @click="pickHashtag(proj)"
                class="w-full min-h-[40px] px-3 py-2 rounded-xl text-right text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-violet-50 dark:hover:bg-violet-950/50 flex items-center justify-between cursor-pointer"
              >
                <span>{{ proj.icon || '📁' }} {{ proj.name }}</span>
                <span class="text-[11px] text-slate-400">{{ proj.openTasksCount || 0 }} مهام</span>
              </button>
            </div>
          </div>

          <!-- Project Chips -->
          <div class="space-y-1.5">
            <label class="text-xs font-bold text-slate-500 dark:text-slate-400">فين تحفظها؟</label>
            <div class="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                @click="selectedProjectId = null"
                :class="[
                  'min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border',
                  selectedProjectId === null
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                ]"
              >
                🗓️ يومياتي (عام)
              </button>
              <button
                v-for="proj in liveProjects"
                :key="proj.id"
                type="button"
                @click="selectedProjectId = proj.id"
                :class="[
                  'min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border',
                  selectedProjectId === proj.id
                    ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                ]"
              >
                {{ proj.icon || '📁' }} {{ proj.name }}
              </button>
            </div>
          </div>

          <!-- Date & Priority Row -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label class="text-xs font-bold text-slate-500 dark:text-slate-400">الموعد</label>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button
                  v-for="opt in [
                    { id: 'today', label: 'اليوم' },
                    { id: 'tomorrow', label: 'غداً' },
                    { id: 'none', label: 'بدون' }
                  ]"
                  :key="opt.id"
                  type="button"
                  @click="datePreset = opt.id"
                  :class="[
                    'min-h-[36px] px-3 rounded-xl text-xs font-bold transition cursor-pointer border',
                    datePreset === opt.id
                      ? 'bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-300 dark:border-violet-700'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  ]"
                >
                  {{ opt.label }}
                </button>
                <input
                  v-model="customDate"
                  @focus="datePreset = 'custom'"
                  type="date"
                  class="min-h-[36px] px-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
                />
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-bold text-slate-500 dark:text-slate-400">الأولوية</label>
              <div class="flex items-center gap-1.5">
                <button
                  v-for="p in ['منخفض', 'متوسط', 'عاجل']"
                  :key="p"
                  type="button"
                  @click="priority = p"
                  :class="[
                    'flex-1 min-h-[36px] rounded-xl text-xs font-bold transition cursor-pointer border',
                    priority === p
                      ? (p === 'عاجل'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-violet-600 text-white border-violet-600')
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  ]"
                >
                  {{ p }}
                </button>
              </div>
            </div>
          </div>

          <!-- Optional mirror to Today when linked to a project -->
          <label
            v-if="selectedProjectId"
            class="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <input v-model="alsoAddToToday" type="checkbox" class="w-4 h-4 rounded accent-violet-600" />
            <span>أظهرها كمان في قائمة يومياتي النهارده</span>
          </label>

          <!-- Optional details -->
          <textarea
            v-model="description"
            rows="2"
            placeholder="تفاصيل إضافية (اختياري)..."
            class="w-full p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
          ></textarea>

          <!-- Submit -->
          <button
            type="submit"
            :disabled="!title.trim() || isSubmitting"
            class="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-sm font-black shadow-lg shadow-violet-500/25 hover:opacity-95 disabled:opacity-40 active:scale-[0.99] transition cursor-pointer"
          >
            {{ isSubmitting ? 'جاري الحفظ...' : (selectedProjectId ? 'حفظ في المشروع' : 'حفظ في يومياتي') }}
          </button>
        </form>
      </div>
    </div>
  </Teleport>
</template>
