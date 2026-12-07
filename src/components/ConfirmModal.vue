<script setup>
import { store } from '../store'
import { onMounted, onUnmounted } from 'vue'

const handleKeydown = (e) => {
  if (!store.confirmDialog) return
  if (e.key === 'Escape') {
    e.preventDefault()
    store.resolveConfirm(false)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    store.resolveConfirm(true)
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Transition name="fade">
    <div
      v-if="store.confirmDialog"
      class="fixed inset-0 z-modal flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      :aria-label="store.confirmDialog.title || 'تأكيد العملية'"
      dir="rtl"
    >
      <div
        @click="store.resolveConfirm(false)"
        class="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
      ></div>

      <div class="relative w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 z-10 animate-fade-in text-right">
        <div class="flex items-start gap-3">
          <div
            :class="[
              'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
              store.confirmDialog.variant === 'danger'
                ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                : 'bg-violet-100 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400'
            ]"
          >
            <svg v-if="store.confirmDialog.variant === 'danger'" xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div class="min-w-0 flex-1">
            <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">
              {{ store.confirmDialog.title || 'تأكيد العملية' }}
            </h3>
            <p class="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed font-medium">
              {{ store.confirmDialog.message }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 pt-2">
          <button
            type="button"
            @click="store.resolveConfirm(true)"
            :class="[
              'flex-1 min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold text-white transition cursor-pointer shadow-sm',
              store.confirmDialog.variant === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-gradient-to-l from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700'
            ]"
          >
            {{ store.confirmDialog.confirmText || 'تأكيد' }}
          </button>
          <button
            type="button"
            @click="store.resolveConfirm(false)"
            class="flex-1 min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition cursor-pointer"
          >
            {{ store.confirmDialog.cancelText || 'إلغاء' }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>
