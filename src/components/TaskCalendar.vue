<script setup>
import { store } from '../store'
import { computed, ref } from 'vue'

const projectTasks = computed(() => store.tasks.filter(t => t.projectId === store.activeProjectId))

// Dynamic Month & Year navigation state
const currentYear = ref(2026)
const currentMonth = ref(6) // 0-indexed (6 = July)

const monthNamesArabic = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
]

const monthName = computed(() => {
  return `${monthNamesArabic[currentMonth.value]} ${currentYear.value}`
})

const prevMonth = () => {
  if (currentMonth.value === 0) {
    currentMonth.value = 11
    currentYear.value--
  } else {
    currentMonth.value--
  }
}

const nextMonth = () => {
  if (currentMonth.value === 11) {
    currentMonth.value = 0
    currentYear.value++
  } else {
    currentMonth.value++
  }
}

const goToToday = () => {
  const today = new Date()
  currentYear.value = today.getFullYear()
  currentMonth.value = today.getMonth()
}

const todayDateString = computed(() => {
  const today = new Date()
  const y = today.getFullYear()
  const m = String(today.getMonth() + 1).padStart(2, '0')
  const d = String(today.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
})

// Weekdays in Arabic (starting Sunday to Saturday)
const weekdays = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

// Dynamic Days Grid computed
const calendarCells = computed(() => {
  const cells = []
  const yr = currentYear.value
  const mo = currentMonth.value

  const firstDayOfWeek = new Date(yr, mo, 1).getDay()
  const daysInMonth = new Date(yr, mo + 1, 0).getDate()

  // Pad previous month days
  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push({ dayNumber: '', dateString: '', isCurrentMonth: false })
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const dayStr = String(d).padStart(2, '0')
    const monthStr = String(mo + 1).padStart(2, '0')
    const dateStr = `${yr}-${monthStr}-${dayStr}`
    cells.push({
      dayNumber: d,
      dateString: dateStr,
      isCurrentMonth: true
    })
  }

  // Pad next month
  const totalCells = Math.ceil(cells.length / 7) * 7
  const remaining = totalCells - cells.length
  for (let i = 1; i <= remaining; i++) {
    cells.push({ dayNumber: '', dateString: '', isCurrentMonth: false })
  }

  return cells
})

// Drag and drop states
const draggedTaskId = ref(null)
const activeDragOverCell = ref(null)

const handleDragStart = (taskId) => {
  draggedTaskId.value = taskId
}

const handleDragOver = (e, dateString) => {
  e.preventDefault()
  if (activeDragOverCell.value !== dateString) {
    activeDragOverCell.value = dateString
  }
}

const handleDragLeave = () => {
  activeDragOverCell.value = null
}

const handleDrop = (dateString) => {
  if (!draggedTaskId.value || !dateString) return
  const task = store.tasks.find(t => String(t.id) === String(draggedTaskId.value))
  if (task) {
    // Preserve existing title, description, status, startDate, and projectId when updating deadline
    store.updateTask(task.id, {
      title: task.title,
      description: task.description,
      status: task.status,
      startDate: task.startDate,
      deadline: dateString,
      projectId: task.projectId
    })
  }
  draggedTaskId.value = null
  activeDragOverCell.value = null
}

const getTasksForDate = (dateString) => {
  if (!dateString) return []
  return projectTasks.value.filter(t => t.deadline === dateString)
}

const openEditTask = (taskId) => {
  store.selectedTaskIdForModal = taskId
  store.isTaskModalOpen = true
}

// Unified Agenda state (Projects + Daily Tasks + Social Posts)
const selectedAgendaDate = ref(todayDateString.value)

const agendaDaysStrip = computed(() => {
  const days = []
  const base = new Date()
  for (let i = -1; i <= 6; i++) {
    const d = new Date(base)
    d.setDate(base.getDate() + i)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const dayNum = String(d.getDate()).padStart(2, '0')
    const key = `${y}-${m}-${dayNum}`
    days.push({
      key,
      dayNumber: d.getDate(),
      dayName: weekdays[d.getDay()],
      isToday: key === todayDateString.value
    })
  }
  return days
})

const unifiedAgendaItems = computed(() => {
  const target = selectedAgendaDate.value
  const items = []

  // 1. Project Tasks across all projects
  const sourceTasks = (store.allProjectTasks && store.allProjectTasks.length > 0)
    ? store.allProjectTasks
    : projectTasks.value
  sourceTasks.forEach(t => {
    const due = t.deadline ? String(t.deadline).slice(0, 10) : null
    if (due === target) {
      const doneStatus = t.projectCompletedStatus || 'مكتمل'
      items.push({
        uid: `proj-${t.id}`,
        kind: 'project',
        id: t.id,
        projectId: t.projectId,
        title: t.title,
        subtitle: t.projectName || 'مشروع',
        badge: t.status,
        completed: t.status === doneStatus,
        raw: t
      })
    }
  })

  // 2. Daily Tasks
  ;(store.dailyTasks || []).forEach(dt => {
    const due = dt.dueDate ? String(dt.dueDate).slice(0, 10) : todayDateString.value
    if (due === target) {
      items.push({
        uid: `daily-${dt.id}`,
        kind: 'daily',
        id: dt.id,
        title: dt.title,
        subtitle: `يومياتي • ${dt.category || 'عام'}`,
        badge: dt.dueTime || 'يومي',
        completed: Boolean(dt.completed),
        raw: dt
      })
    }
  })

  // 3. Scheduled Social Posts
  ;(store.socialPosts || []).forEach(sp => {
    const sched = sp.scheduled_at ? String(sp.scheduled_at).slice(0, 10) : null
    if (sched === target) {
      items.push({
        uid: `social-${sp.id}`,
        kind: 'social',
        id: sp.id,
        title: sp.caption || sp.title || 'منشور مجدول',
        subtitle: `سوشيال • ${sp.platform || ''}`,
        badge: sp.status || 'مجدول',
        completed: sp.status === 'published',
        raw: sp
      })
    }
  })

  return items
})

const rescheduleAgendaItemTomorrow = async (item) => {
  const d = new Date(`${selectedAgendaDate.value}T12:00:00`)
  d.setDate(d.getDate() + 1)
  const nextKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (item.kind === 'project') {
    await store.rescheduleProjectTask(item.id, nextKey)
  } else if (item.kind === 'daily') {
    await store.updateDailyTask(item.id, { dueDate: nextKey })
    store.toastSuccess('تم تأجيل المهمة لليوم التالي')
  }
}

const toggleAgendaItem = async (item) => {
  if (item.kind === 'project') {
    await store.toggleProjectTaskDoneFromDaily(item.raw)
  } else if (item.kind === 'daily') {
    await store.toggleDailyTask(item.id)
  }
}

// Custom status badge colors inside cell items
const getStatusPillStyle = (status) => {
  if (!status) return 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300 border-r-2 border-r-slate-400 border-l-0'
  const s = status.toLowerCase()
  if (s.includes('todo') || s.includes('to do') || s.includes('بدء') || s.includes('بانتظار')) {
    return 'bg-blue-50/70 border-blue-200/50 text-blue-600 dark:bg-blue-950/20 dark:border-blue-900/30 dark:text-blue-400 border-r-2 border-r-blue-400 border-l-0'
  }
  if (s.includes('progress') || s.includes('عمل') || s.includes('approved') || s.includes('نشط')) {
    return 'bg-violet-50/70 border-violet-200/50 text-violet-600 dark:bg-violet-950/20 dark:border-violet-900/30 dark:text-violet-400 border-r-2 border-r-violet-500 border-l-0'
  }
  if (s.includes('review') || s.includes('مراجعة') || s.includes('schedule') || s.includes('مجدول')) {
    return 'bg-amber-50/70 border-amber-200/50 text-amber-700 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400 border-r-2 border-r-amber-400 border-l-0'
  }
  if (s.includes('done') || s.includes('مكتمل') || s.includes('منشور') || s.includes('publish') || s.includes('complete')) {
    return 'bg-emerald-50/70 border-emerald-200/50 text-emerald-600 dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-400 border-r-2 border-r-emerald-450 border-l-0'
  }
  return 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300 border-r-2 border-r-slate-400 border-l-0'
}
</script>

<template>
  <div class="glass-card rounded-2xl p-5 shadow-glass-sm space-y-5 text-right">
    
    <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-900 pb-4">
      <h2 class="text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5 text-violet-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        التقويم والجدولة الزمنية
      </h2>

      <!-- Dynamic Month/Year Navigation Controls -->
      <div class="flex items-center gap-2">
        <button 
          @click="prevMonth" 
          class="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
          title="الشهر السابق" aria-label="الشهر السابق"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>
        <span class="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-950/60 border border-slate-200/50 dark:border-slate-800 px-3.5 py-1 rounded-xl shadow-sm">
          {{ monthName }}
        </span>
        <button 
          @click="nextMonth" 
          class="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
          title="الشهر التالي" aria-label="الشهر التالي"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <button 
          @click="goToToday" 
          class="text-xs font-bold px-3 py-1 rounded-xl border border-violet-200 dark:border-violet-800 text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/30 transition cursor-pointer"
        >
          اليوم
        </button>
      </div>
    </div>

    <!-- Unified Agenda Strip (Projects + Daily Tasks + Social Posts) -->
    <section class="bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h3 class="text-xs sm:text-sm font-black text-slate-900 dark:text-white">الأجندة الموحدة</h3>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">مهام المشاريع + يومياتي + السوشيال في خط زمني واحد</p>
        </div>
        <button
          type="button"
          @click="selectedAgendaDate = todayDateString"
          class="min-h-[34px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-violet-600 dark:text-violet-400 cursor-pointer"
        >
          اليوم
        </button>
      </div>

      <!-- 7-Day Thumb Scroll Strip -->
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          v-for="day in agendaDaysStrip"
          :key="day.key"
          type="button"
          @click="selectedAgendaDate = day.key"
          :class="[
            'min-w-[58px] min-h-[54px] px-2.5 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition cursor-pointer shrink-0 border',
            selectedAgendaDate === day.key
              ? 'bg-violet-600 text-white border-violet-600 shadow-sm font-black'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-800 font-bold'
          ]"
        >
          <span class="text-[10px] opacity-80">{{ day.isToday ? 'اليوم' : day.dayName }}</span>
          <span class="text-sm font-black">{{ day.dayNumber }}</span>
        </button>
      </div>

      <!-- Unified Agenda Items -->
      <div v-if="unifiedAgendaItems.length > 0" class="space-y-2">
        <div
          v-for="item in unifiedAgendaItems"
          :key="item.uid"
          class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-2.5"
        >
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              v-if="item.kind !== 'social'"
              type="button"
              @click="toggleAgendaItem(item)"
              :class="[
                'w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition cursor-pointer',
                item.completed ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'
              ]"
            >
              <span v-if="item.completed" class="text-xs font-black">✓</span>
            </button>
            <span v-else class="text-base shrink-0">📱</span>

            <div class="min-w-0 flex-1">
              <div :class="['text-xs sm:text-sm font-extrabold truncate', item.completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white']">
                {{ item.title }}
              </div>
              <div class="flex items-center gap-1.5 mt-0.5">
                <span
                  :class="[
                    'text-[10px] font-bold px-2 py-0.5 rounded-full',
                    item.kind === 'project'
                      ? 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                      : item.kind === 'daily'
                        ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                  ]"
                >
                  {{ item.subtitle }}
                </span>
              </div>
            </div>
          </div>

          <button
            v-if="item.kind !== 'social' && !item.completed"
            type="button"
            @click="rescheduleAgendaItemTomorrow(item)"
            class="min-h-[34px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-violet-600 hover:text-white transition cursor-pointer shrink-0"
            title="تأجيل لليوم التالي"
          >
            غداً ←
          </button>
        </div>
      </div>
      <div v-else class="text-center py-4 text-xs text-slate-400">
        يومك رايق في التاريخ ده — مفيش مواعيد مسجلة.
      </div>
    </section>

    <!-- Mobile Day List / Agenda View (< 640px screens) -->
    <div class="block sm:hidden space-y-3">
      <div class="text-xs font-bold text-slate-400 mb-2">جدول المواعيد والمهام (Agenda View)</div>
      
      <div v-if="projectTasks.length === 0" class="py-12 text-center text-slate-400 italic text-xs font-semibold bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
        لا توجد أي مهام مجدولة في هذا المشروع.
      </div>
      
      <div v-else class="space-y-3">
        <div 
          v-for="cell in calendarCells.filter(c => c.isCurrentMonth && getTasksForDate(c.dateString).length > 0)" 
          :key="'agenda-' + cell.dateString"
          class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-2.5 shadow-sm text-right"
        >
          <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <span class="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>📅</span>
              <span>{{ cell.dateString }}</span>
              <span v-if="cell.dateString === todayDateString" class="px-2 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-black">اليوم</span>
            </span>
            <span class="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg">
              {{ getTasksForDate(cell.dateString).length }} مهام
            </span>
          </div>

          <div class="space-y-2">
            <div 
              v-for="task in getTasksForDate(cell.dateString)" 
              :key="'agenda-task-' + task.id"
              @click="store.openTaskInspector(task.id)"
              @dblclick="openEditTask(task.id)"
              :class="[
                'p-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 min-h-[44px] min-w-[44px]',
                getStatusPillStyle(task.status)
              ]"
            >
              <div class="font-extrabold text-xs truncate flex-1">{{ task.title }}</div>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/50 dark:bg-slate-800/50 shrink-0">{{ task.status }}</span>
            </div>
          </div>
        </div>

        <div v-if="calendarCells.filter(c => c.isCurrentMonth && getTasksForDate(c.dateString).length > 0).length === 0" class="text-center py-8 text-xs text-slate-400 italic bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          لا توجد مهام مطابقة لتواريخ هذا الشهر.
        </div>
      </div>
    </div>

    <!-- Desktop Grid-based Calendar Box (hidden sm:block) -->
    <div class="hidden sm:block space-y-2.5">
      <!-- Weekdays header cards -->
      <div class="hidden sm:grid grid-cols-7 gap-2.5 text-center">
        <div 
          v-for="d in weekdays" 
          :key="d" 
          class="py-2.5 bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200/40 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400"
        >
          {{ d }}
        </div>
      </div>

      <!-- Days Grid (Modern SaaS Card layout) -->
      <div class="hidden sm:grid grid-cols-7 gap-2.5">
        <div 
          v-for="(cell, index) in calendarCells" 
          :key="index"
          @dragover="handleDragOver($event, cell.dateString)"
          @dragleave="handleDragLeave"
          @drop="handleDrop(cell.dateString)"
          :class="[
            'rounded-2xl p-3 flex flex-col justify-between min-h-[110px] transition-all duration-300 shadow-[0_2px_4px_rgba(0,0,0,0.005)] relative border',
            !cell.isCurrentMonth
              ? 'bg-slate-50/30 dark:bg-slate-950/5 border-slate-200/30 dark:border-slate-900/20 opacity-30 dark:opacity-20 cursor-not-allowed'
              : cell.dateString === todayDateString
                ? 'bg-gradient-to-tr from-violet-500/[0.02] to-indigo-500/[0.02] border-violet-200 dark:border-violet-800 shadow-md ring-2 ring-violet-500/10'
                : 'bg-white dark:bg-slate-900/60 border-slate-200/60 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm hover:scale-[1.01]',
            activeDragOverCell === cell.dateString ? 'border-dashed border-violet-500 bg-violet-500/[0.04] dark:bg-violet-950/20 scale-[0.98] ring-2 ring-violet-500/20' : ''
          ]"
        >
          <!-- Day number & Today Tag -->
          <div class="flex justify-between items-start flex-row-reverse w-full">
            <span 
              :class="[
                'text-xs font-bold font-sans',
                cell.isCurrentMonth ? 'text-slate-900 dark:text-slate-200' : 'text-slate-400',
                cell.dateString === todayDateString ? 'bg-violet-600 text-white rounded-full w-6 h-6 flex items-center justify-center font-extrabold shadow-sm shadow-violet-500/30' : ''
              ]"
            >
              {{ cell.dayNumber }}
            </span>
            <span v-if="cell.dateString === todayDateString" class="text-[10px] font-bold text-violet-600 dark:text-violet-400 leading-none pt-1">
              اليوم
            </span>
          </div>

          <!-- Tasks lists in Cell (Draggable for rescheduling) -->
          <div class="space-y-1.5 flex-1 overflow-y-auto max-h-[75px] pl-0.5 mt-2.5 scrollbar-hide text-right">
            <div 
              v-for="task in getTasksForDate(cell.dateString)" 
              :key="task.id"
              draggable="true"
              @dragstart="handleDragStart(task.id)"
              @click.stop="store.openTaskInspector(task.id)"
              @dblclick.stop="openEditTask(task.id)"
              :class="[
                'text-[11px] font-bold p-1.5 rounded-lg border shadow-sm hover:shadow-md hover:-translate-y-0.5 cursor-grab active:cursor-grabbing transition duration-150 truncate text-right mb-1 block',
                getStatusPillStyle(task.status)
              ]"
              :title="task.title"
            >
              {{ task.title }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
