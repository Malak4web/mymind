<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  subtasks: {
    type: Array,
    default: () => []
  },
  compact: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['add', 'toggle', 'delete'])

const isExpanded = ref(false)
const newSubtaskTitle = ref('')

const doneCount = computed(() => (props.subtasks || []).filter(s => s.completed).length)
const totalCount = computed(() => (props.subtasks || []).length)

const handleAdd = () => {
  const clean = newSubtaskTitle.value.trim()
  if (!clean) return
  emit('add', clean)
  newSubtaskTitle.value = ''
  isExpanded.value = true
}
</script>

<template>
  <div class="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/70" @click.stop>
    <!-- Toggle / Summary Row -->
    <div class="flex items-center justify-between gap-2">
      <button
        type="button"
        @click="isExpanded = !isExpanded"
        class="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 transition cursor-pointer py-0.5"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          :class="['h-3.5 w-3.5 transition-transform', isExpanded ? 'rotate-90 text-violet-600' : '']"
          fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"
        >
          <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        <span v-if="totalCount > 0">مهام فرعية ({{ doneCount }}/{{ totalCount }})</span>
        <span v-else>+ إضافة مهمة فرعية</span>
      </button>

      <!-- Mini progress bar when subtasks exist -->
      <div v-if="totalCount > 0" class="w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div
          class="h-full rounded-full bg-emerald-500 transition-all duration-300"
          :style="{ width: `${Math.round((doneCount / totalCount) * 100)}%` }"
        ></div>
      </div>
    </div>

    <!-- Expanded Subtasks List + Inline Add -->
    <div v-if="isExpanded" class="mt-2 space-y-1.5 pr-1">
      <div
        v-for="sub in subtasks"
        :key="sub.id"
        class="flex items-center justify-between gap-2 py-1 px-2 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 group"
      >
        <button
          type="button"
          @click="emit('toggle', sub.id)"
          class="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
        >
          <span
            :class="[
              'w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition text-[10px]',
              sub.completed
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
            ]"
          >
            <span v-if="sub.completed">✓</span>
          </span>
          <span
            :class="[
              'text-xs font-semibold truncate',
              sub.completed ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-200'
            ]"
          >
            {{ sub.title }}
          </span>
        </button>
        <button
          type="button"
          @click="emit('delete', sub.id)"
          class="w-6 h-6 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center text-xs transition cursor-pointer shrink-0"
          title="حذف المهمة الفرعية"
          aria-label="حذف المهمة الفرعية"
        >
          ×
        </button>
      </div>

      <!-- Inline Add Subtask Input -->
      <form @submit.prevent="handleAdd" class="flex items-center gap-1.5 pt-0.5">
        <input
          v-model="newSubtaskTitle"
          type="text"
          placeholder="اكتب مهمة فرعية واضغط Enter..."
          class="flex-1 min-h-[34px] px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/40"
        />
        <button
          type="submit"
          :disabled="!newSubtaskTitle.trim()"
          class="min-h-[34px] px-2.5 rounded-xl bg-violet-600 text-white text-[11px] font-bold hover:bg-violet-700 disabled:opacity-40 transition cursor-pointer shrink-0"
        >
          + إضافة
        </button>
      </form>
    </div>
  </div>
</template>
