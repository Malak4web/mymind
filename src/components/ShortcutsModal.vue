<script setup>
defineProps({
  isOpen: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close'])

const shortcuts = [
  { keys: ['Ctrl', 'K'], desc: 'فتح البحث السريع في المشاريع والمهام' },
  { keys: ['?'], desc: 'عرض أو إغلاق قائمة اختصارات الكيبورد' },
  { keys: ['Esc'], desc: 'إغلاق النافذة المفتوحة أو وضع التركيز' },
  { keys: ['1'], desc: 'الانتقال إلى لوحة المهام (Kanban)' },
  { keys: ['2'], desc: 'الانتقال إلى جدول المهام (List)' },
  { keys: ['3'], desc: 'الانتقال إلى التقويم (Calendar)' },
  { keys: ['4'], desc: 'الانتقال إلى يومياتي والعادات' },
  { keys: ['5'], desc: 'الانتقال إلى السوشيال ميديا' },
]
</script>

<template>
  <Transition name="fade">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-modal flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="اختصارات لوحة المفاتيح"
      dir="rtl"
    >
      <div @click="emit('close')" class="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"></div>

      <div class="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 z-10 animate-fade-in text-right">
        <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div class="flex items-center gap-2">
            <span class="w-8 h-8 rounded-xl bg-violet-100 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center font-black text-sm">⌨</span>
            <div>
              <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">اختصارات لوحة المفاتيح</h3>
              <p class="text-[11px] text-slate-500 font-medium">تنقّل بسرعة داخل مساحة العمل</p>
            </div>
          </div>
          <button
            type="button"
            @click="emit('close')"
            class="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition cursor-pointer"
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>

        <div class="space-y-2">
          <div
            v-for="(item, idx) in shortcuts"
            :key="idx"
            class="flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
          >
            <span class="text-xs font-bold text-slate-700 dark:text-slate-300">{{ item.desc }}</span>
            <div class="flex items-center gap-1 shrink-0" dir="ltr">
              <kbd
                v-for="k in item.keys"
                :key="k"
                class="px-2 py-0.5 text-[11px] font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 shadow-xs"
              >
                {{ k }}
              </kbd>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
