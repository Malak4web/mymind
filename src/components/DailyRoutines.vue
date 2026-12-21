<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { store } from '../store'
import MobileBottomSheet from './MobileBottomSheet.vue'
import IdeasBoard from './IdeasBoard.vue'
import ChallengesBoard from './ChallengesBoard.vue'
import SubtasksList from './SubtasksList.vue'

// Date helpers
const formatDateKey = (dateObj) => {
  const y = dateObj.getFullYear()
  const m = String(dateObj.getMonth() + 1).padStart(2, '0')
  const d = String(dateObj.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const selectedDate = ref(new Date())
const selectedDateKey = computed(() => formatDateKey(selectedDate.value))

const isToday = computed(() => {
  return selectedDateKey.value === formatDateKey(new Date())
})

const changeDate = (offsetDays) => {
  const d = new Date(selectedDate.value)
  d.setDate(d.getDate() + offsetDays)
  selectedDate.value = d
}

const resetToToday = () => {
  selectedDate.value = new Date()
}

const onCustomDateChange = (event) => {
  const val = event.target?.value
  if (!val) return
  const parts = val.split('-')
  if (parts.length === 3) {
    const y = parseInt(parts[0], 10)
    const m = parseInt(parts[1], 10) - 1
    const d = parseInt(parts[2], 10)
    selectedDate.value = new Date(y, m, d)
  }
}

const selectNoteDate = (dateKey) => {
  if (!dateKey) return
  const parts = dateKey.split('-')
  if (parts.length === 3) {
    selectedDate.value = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
    notesViewMode.value = 'selected'
  }
}

const formatNoteDate = (dateKey) => {
  if (!dateKey) return ''
  try {
    const parts = dateKey.split('-')
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
      return d.toLocaleDateString('ar-EG', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })
    }
    return dateKey
  } catch (e) {
    return dateKey
  }
}

// Arabic Date Formatting
const formattedDateDisplay = computed(() => {
  const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }
  return selectedDate.value.toLocaleDateString('ar-EG', options)
})

// Current Week Days (Sun - Sat)
const weekDayLabels = [
  { id: 0, label: 'الأحد', short: 'أح' },
  { id: 1, label: 'الإثنين', short: 'إث' },
  { id: 2, label: 'الثلاثاء', short: 'ثل' },
  { id: 3, label: 'الأربعاء', short: 'أر' },
  { id: 4, label: 'الخميس', short: 'خم' },
  { id: 5, label: 'الجمعة', short: 'جم' },
  { id: 6, label: 'السبت', short: 'سب' }
]

const currentWeekDays = computed(() => {
  const current = new Date(selectedDate.value)
  const dayOfWeek = current.getDay() // 0 = Sunday
  const startOfWeek = new Date(current)
  startOfWeek.setDate(current.getDate() - dayOfWeek)

  const days = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfWeek)
    d.setDate(startOfWeek.getDate() + i)
    const key = formatDateKey(d)

    const scheduledForDay = store.habits.filter(h => {
      if (!h.frequency || !Array.isArray(h.frequency) || h.frequency.length === 0) return true
      return h.frequency.map(Number).includes(i)
    })
    const totalScheduled = scheduledForDay.length
    const completedCount = scheduledForDay.filter(h => h.logs?.[key]?.completed).length

    let completionState = 'none'
    if (totalScheduled === 0) {
      completionState = 'empty'
    } else if (completedCount === totalScheduled) {
      completionState = 'all'
    } else if (completedCount > 0) {
      completionState = 'partial'
    }

    days.push({
      dateObj: d,
      dateKey: key,
      dayIndex: i,
      dayName: weekDayLabels[i].short,
      fullDayName: weekDayLabels[i].label,
      dayNumber: d.getDate(),
      isToday: key === formatDateKey(new Date()),
      isSelected: key === selectedDateKey.value,
      totalScheduled,
      completedCount,
      completionState
    })
  }
  return days
})

// Active day index (0 to 6)
const activeDayOfWeek = computed(() => selectedDate.value.getDay())

// Get scheduled days for a specific habit
const getHabitScheduledDays = (habit) => {
  const current = new Date(selectedDate.value)
  const dayOfWeek = current.getDay()
  const startOfWeek = new Date(current)
  startOfWeek.setDate(current.getDate() - dayOfWeek)

  const arDayNames = ['أح', 'إث', 'ثل', 'أر', 'خم', 'جم', 'سب']
  
  const freq = Array.isArray(habit.frequency) && habit.frequency.length > 0
    ? habit.frequency.map(Number)
    : [0, 1, 2, 3, 4, 5, 6]

  return freq.map(dayIdx => {
    const d = new Date(startOfWeek)
    d.setDate(startOfWeek.getDate() + dayIdx)
    const key = formatDateKey(d)
    return {
      dayIndex: dayIdx,
      dayName: arDayNames[dayIdx],
      dayNumber: d.getDate(),
      dateKey: key,
      dateObj: d,
      isToday: key === formatDateKey(new Date()),
      isSelected: key === selectedDateKey.value,
      isCompleted: !!habit.logs?.[key]?.completed
    }
  })
}

// Filter habits scheduled for selected date's day of week
const activeHabits = computed(() => {
  const dayIndex = Number(activeDayOfWeek.value)
  return store.habits.filter(h => {
    if (!h.frequency || !Array.isArray(h.frequency) || h.frequency.length === 0) {
      return true
    }
    return h.frequency.map(Number).includes(dayIndex)
  })
})

// Calculate Streak
const getHabitStreak = (habit) => {
  if (!habit || !habit.logs) return 0
  let streak = 0
  let checkDate = new Date()
  
  const todayKey = formatDateKey(checkDate)
  if (!habit.logs[todayKey]?.completed) {
    checkDate.setDate(checkDate.getDate() - 1)
  }

  while (true) {
    const key = formatDateKey(checkDate)
    if (habit.logs[key]?.completed) {
      streak++
      checkDate.setDate(checkDate.getDate() - 1)
    } else {
      break
    }
  }
  return streak
}

// Stats summary for active habits
const selectedDateStats = computed(() => {
  const total = activeHabits.value.length
  if (total === 0) return { total: 0, completed: 0, percentage: 0 }
  
  const completed = activeHabits.value.filter(h => {
    return h.logs?.[selectedDateKey.value]?.completed
  }).length

  return {
    total,
    completed,
    percentage: Math.round((completed / total) * 100)
  }
})

const totalActiveStreaks = computed(() => {
  return store.habits.reduce((acc, h) => acc + getHabitStreak(h), 0)
})

// Level / Badge title helper
const getStreakBadgeInfo = (streak) => {
  if (streak >= 30) return { title: '👑 أسطورة الاستمرار الذهبي', color: 'from-amber-400 to-yellow-600 text-white' }
  if (streak >= 14) return { title: '🥇 بطل العادات الفضي', color: 'from-violet-500 to-indigo-600 text-white' }
  if (streak >= 7) return { title: '🥈 ملتزم متألق', color: 'from-blue-400 to-cyan-500 text-white' }
  if (streak >= 3) return { title: '🥉 بداية قوية', color: 'from-emerald-400 to-teal-500 text-white' }
  return { title: '🌱 خطوة أولى نحو النجاح', color: 'from-slate-400 to-slate-600 text-white' }
}

// Confetti Particle animation trigger
const showConfetti = ref(false)
const triggerConfetti = () => {
  if (!store.shouldCelebrate()) return
  showConfetti.value = true
  setTimeout(() => {
    showConfetti.value = false
  }, 2000)
}

// Check-in action with animation & haptic feedback
const handleToggleHabit = (habit, dateKey, e) => {
  if (e) e.stopPropagation()
  const currentStatus = habit.logs?.[dateKey]?.completed
  store.toggleHabitLog(habit.id, dateKey)
  if (!currentStatus) {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(25)
    }
    triggerConfetti()
  }
}

const handleToggleHabitDay = (habit, day, e) => {
  if (e) e.stopPropagation()
  selectedDate.value = day.dateObj
  const currentStatus = habit.logs?.[day.dateKey]?.completed
  store.toggleHabitLog(habit.id, day.dateKey)
  if (!currentStatus) {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(25)
    }
    triggerConfetti()
  }
}

// Modals State
const isAddModalOpen = ref(false)
const isStatsDrawerOpen = ref(false)
const activeHabitForStats = ref(null)

// Quick Detail Bottom Sheet State
const isQuickDetailOpen = ref(false)
const quickDetailHabit = ref(null)

const openQuickDetail = (habit) => {
  quickDetailHabit.value = habit
  isQuickDetailOpen.value = true
}

const closeQuickDetail = () => {
  isQuickDetailOpen.value = false
}

// Form for Adding New Habit
const customForm = ref({
  title: '',
  category: 'صحة ورشاقة',
  icon: '⭐',
  color: 'from-violet-500 to-indigo-500',
  frequency: [0, 1, 2, 3, 4, 5, 6] // default all 7 days
})

const presetCategories = ['صحة ورشاقة', 'تطوير ذات', 'هدوء وروحانيات', 'عمل وإنتاجية', 'عادات شخصية']
const presetEmojis = ['💧', '📖', '🤲', '🏃‍♂️', '🧘‍♂️', '💊', '💻', '🏋️‍♂️', '🍎', '🎨', '✍️', '😴', '⭐', '🔥']
const presetColors = [
  { label: 'بنفسجي', value: 'from-violet-500 to-indigo-500' },
  { label: 'أزرق', value: 'from-blue-500 to-cyan-500' },
  { label: 'زمردي', value: 'from-emerald-500 to-teal-500' },
  { label: 'برتقالي', value: 'from-amber-500 to-orange-500' },
  { label: 'وردي', value: 'from-pink-500 to-rose-500' },
  { label: 'أحمر', value: 'from-red-500 to-amber-600' }
]

const toggleFormDay = (dayIdx) => {
  const arr = [...customForm.value.frequency]
  const idx = arr.indexOf(dayIdx)
  if (idx > -1) {
    if (arr.length > 1) {
      arr.splice(idx, 1)
    }
  } else {
    arr.push(dayIdx)
  }
  customForm.value.frequency = arr
}

const submitNewHabit = () => {
  const titleStr = customForm.value.title ? customForm.value.title.trim() : ''
  if (!titleStr) return

  store.addHabit({
    title: titleStr,
    category: customForm.value.category || 'عادات شخصية',
    icon: customForm.value.icon || '⭐',
    color: customForm.value.color || 'from-violet-500 to-indigo-500',
    frequency: [...customForm.value.frequency]
  })

  // Reset form
  customForm.value = {
    title: '',
    category: 'صحة ورشاقة',
    icon: '⭐',
    color: 'from-violet-500 to-indigo-500',
    frequency: [0, 1, 2, 3, 4, 5, 6]
  }

  isAddModalOpen.value = false
  triggerConfetti()
}

const openHabitDetail = (habit, e) => {
  if (e) e.stopPropagation()
  window.location.hash = `#routines/habit-${habit.id}`
}

const openStatsDrawer = (habit, e) => {
  if (e) e.stopPropagation()
  activeHabitForStats.value = habit
  isStatsDrawerOpen.value = true
}

const closeStatsDrawer = () => {
  isStatsDrawerOpen.value = false
}

const confirmDeleteHabit = async (habit, e) => {
  if (e) e.stopPropagation()
  const confirmed = await store.askConfirm({
    title: 'حذف عادة',
    message: `هل أنت متأكد من حذف عادة "${habit.title}"؟`,
    confirmText: 'حذف',
    variant: 'danger'
  })
  if (confirmed) {
    store.deleteHabit(habit.id)
    if (activeHabitForStats.value?.id === habit.id) {
      isStatsDrawerOpen.value = false
    }
    if (quickDetailHabit.value?.id === habit.id) {
      isQuickDetailOpen.value = false
    }
  }
}

// Month stats for selected habit modal
const currentMonthDays = computed(() => {
  if (!activeHabitForStats.value) return []
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const list = []
  for (let i = 1; i <= daysInMonth; i++) {
    const d = new Date(year, month, i)
    const key = formatDateKey(d)
    const log = activeHabitForStats.value.logs?.[key]
    list.push({
      dayNum: i,
      dateKey: key,
      completed: !!log?.completed
    })
  }
  return list
})

const activeHabitCompletionPercentage = computed(() => {
  const days = currentMonthDays.value
  if (!days.length) return 0
  const completedCount = days.filter(d => d.completed).length
  return Math.round((completedCount / days.length) * 100)
})

// Navigation Tab State with dedicated URL hash per tab
const TAB_TO_HASH = {
  habits: '#habits',
  journal: '#journal',
  ideas: '#ideas',
  challenges: '#challenges'
}

const getTabFromHash = (hash) => {
  if (hash === '#journal' || hash === '#daily-tasks' || hash === '#routines/journal') return 'journal'
  if (hash === '#ideas' || hash === '#routines/ideas') return 'ideas'
  if (hash === '#challenges' || hash === '#routines/challenges') return 'challenges'
  if (hash === '#habits' || hash === '#routines' || hash === '#routines/habits') return 'habits'
  return null
}

const initialHashTab = typeof window !== 'undefined' ? getTabFromHash(window.location.hash) : null
const activeTab = ref(initialHashTab || 'habits') // 'habits' | 'journal' | 'ideas' | 'challenges'

const syncTabFromHash = () => {
  if (typeof window === 'undefined') return
  const tab = getTabFromHash(window.location.hash)
  if (tab && activeTab.value !== tab) {
    activeTab.value = tab
  }
}

watch(activeTab, (newTab) => {
  if (typeof window === 'undefined') return
  const targetHash = TAB_TO_HASH[newTab]
  if (targetHash && window.location.hash !== targetHash && !window.location.hash.startsWith('#routines/habit-')) {
    window.location.hash = targetHash
  }
})

onMounted(() => {
  if (typeof window === 'undefined') return
  syncTabFromHash()
  if (!window.location.hash || window.location.hash === '#routines') {
    window.location.hash = TAB_TO_HASH[activeTab.value] || '#habits'
  }
  window.addEventListener('hashchange', syncTabFromHash)
})

onUnmounted(() => {
  if (typeof window === 'undefined') return
  window.removeEventListener('hashchange', syncTabFromHash)
})

// Daily Quick Tasks State & Helpers
const newDailyTaskTitle = ref('')
const newDailyTaskProjectId = ref(null)
const dailyTaskProjectFilter = ref('all') // 'all' | 'none' | projectId

const liveProjectsForDaily = computed(() =>
  (store.projects || []).filter(p => !p.isDeleted)
)

const todayProjectTasks = computed(() => {
  const list = store.allProjectTasks || []
  const day = selectedDateKey.value
  return list.filter(t => {
    if (t.showInDaily === false) return false
    const doneStatus = t.projectCompletedStatus || 'مكتمل'
    const isDone = t.status === doneStatus
    const due = t.deadline ? String(t.deadline).slice(0, 10) : null
    if (due === day) return true
    if (isToday.value && !isDone && (!due || due <= day)) return true
    return false
  })
})

const isProjectTaskCompleted = (pt) => {
  return pt.status === (pt.projectCompletedStatus || 'مكتمل')
}

const projectTaskCountsInDaily = computed(() => {
  const counts = { all: 0, none: 0 }
  const generalCount = (store.dailyTasks || []).length
  counts.none = generalCount
  counts.all = generalCount + todayProjectTasks.value.length
  for (const pt of todayProjectTasks.value) {
    counts[pt.projectId] = (counts[pt.projectId] || 0) + 1
  }
  return counts
})
const newDailyTaskCategory = ref('عام')
const newDailyTaskPriority = ref('متوسطة')
const newDailyTaskTime = ref('')

const dailyTaskStatusFilter = ref('all') // 'all' | 'pending' | 'completed'
const dailyTaskCategoryFilter = ref('all')
const dailyTaskSearchQuery = ref('')

const dailyTaskCategories = computed(() => store.dailyTaskCategories || ['عام', 'عمل', 'شخصي', 'صحة', 'دراسة', 'عاجل'])

// Category Management Modal State
const isCategoryManageModalOpen = ref(false)
const newCategoryInput = ref('')

const handleAddCategory = () => {
  const name = newCategoryInput.value.trim()
  if (!name) return
  const added = store.addDailyTaskCategory(name)
  if (added) {
    newDailyTaskCategory.value = name
    newCategoryInput.value = ''
    triggerConfetti()
  } else {
    store.toastError('التصنيف موجود بالفعل!')
  }
}

const handleDeleteCategory = async (cat) => {
  if (cat === 'عام') {
    store.toastError('لا يمكن حذف التصنيف الافتراضي (عام)!')
    return
  }
  const confirmed = await store.askConfirm({
    title: 'حذف تصنيف',
    message: `هل أنت متأكد من حذف التصنيف "${cat}"؟`,
    confirmText: 'حذف',
    variant: 'danger'
  })
  if (confirmed) {
    store.deleteDailyTaskCategory(cat)
  }
}


const filteredDailyTasks = computed(() => {
  const mappedProjectTasks = todayProjectTasks.value.map(pt => ({
    id: pt.id,
    _uid: `pt-${pt.id}`,
    _isProjectTask: true,
    _rawProjectTask: pt,
    projectId: pt.projectId,
    projectName: pt.projectName || 'مشروع',
    projectIcon: pt.projectIcon || '📁',
    title: pt.title,
    notes: pt.description || '',
    category: 'عمل',
    priority: pt.priority === 'عاجل' ? 'عالية' : pt.priority === 'منخفض' ? 'منخفضة' : 'متوسطة',
    dueDate: pt.deadline || selectedDateKey.value,
    dueTime: '',
    completed: isProjectTaskCompleted(pt),
    subtasks: Array.isArray(pt.subtasks) ? pt.subtasks : []
  }))

  const mappedGeneralTasks = (store.dailyTasks || []).map(t => ({
    ...t,
    _uid: `dt-${t.id}`,
    _isProjectTask: false,
    projectId: null,
    subtasks: Array.isArray(t.subtasks) ? t.subtasks : []
  }))

  let list = [...mappedProjectTasks, ...mappedGeneralTasks]

  // Project filter
  if (dailyTaskProjectFilter.value === 'none') {
    list = list.filter(t => !t._isProjectTask)
  } else if (dailyTaskProjectFilter.value !== 'all') {
    list = list.filter(t => t._isProjectTask && Number(t.projectId) === Number(dailyTaskProjectFilter.value))
  }

  if (dailyTaskStatusFilter.value === 'pending') {
    list = list.filter(t => !t.completed)
  } else if (dailyTaskStatusFilter.value === 'completed') {
    list = list.filter(t => t.completed)
  } else if (dailyTaskStatusFilter.value === 'reminders') {
    list = list.filter(t => !t.completed && t.reminderAt)
  }

  if (dailyTaskCategoryFilter.value !== 'all') {
    list = list.filter(t => t.category === dailyTaskCategoryFilter.value)
  }

  if (dailyTaskSearchQuery.value.trim()) {
    const q = dailyTaskSearchQuery.value.trim().toLowerCase()
    list = list.filter(t =>
      (t.title || '').toLowerCase().includes(q) ||
      (t.notes || '').toLowerCase().includes(q) ||
      (t.projectName || '').toLowerCase().includes(q)
    )
  }

  return list
})

const dailyTaskCategoryCounts = computed(() => {
  const counts = {}
  for (const t of (store.dailyTasks || [])) {
    const cat = t.category || 'عام'
    counts[cat] = (counts[cat] || 0) + 1
  }
  return counts
})

// Drag & Drop Reordering State for Daily Tasks
const draggedDailyTaskId = ref(null)
const dragOverDailyTaskId = ref(null)

const handleDailyTaskDragStart = (event, task) => {
  draggedDailyTaskId.value = task.id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(task.id))
  }
}

const handleDailyTaskDragOver = (event, task) => {
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'move'
  }
  if (draggedDailyTaskId.value !== null && String(draggedDailyTaskId.value) !== String(task.id)) {
    dragOverDailyTaskId.value = task.id
  }
}

const handleDailyTaskDragLeave = (task) => {
  if (String(dragOverDailyTaskId.value) === String(task.id)) {
    dragOverDailyTaskId.value = null
  }
}

const handleDailyTaskDrop = async (event, targetTask) => {
  event.preventDefault()
  const sourceId = draggedDailyTaskId.value ?? event.dataTransfer?.getData('text/plain')
  dragOverDailyTaskId.value = null
  draggedDailyTaskId.value = null

  if (!sourceId || String(sourceId) === String(targetTask.id)) return

  const visibleIds = filteredDailyTasks.value.map(t => t.id)
  const fromIdx = visibleIds.findIndex(id => String(id) === String(sourceId))
  const toIdx = visibleIds.findIndex(id => String(id) === String(targetTask.id))

  if (fromIdx === -1 || toIdx === -1) return

  const reordered = [...visibleIds]
  const [moved] = reordered.splice(fromIdx, 1)
  reordered.splice(toIdx, 0, moved)

  await store.reorderDailyTasks(reordered)
}

const handleDailyTaskDragEnd = () => {
  draggedDailyTaskId.value = null
  dragOverDailyTaskId.value = null
}

// Touch-friendly Up/Down reorder helper for mobile devices
const moveDailyTaskByOffset = async (taskId, delta) => {
  const visibleIds = filteredDailyTasks.value.map(t => t.id)
  const idx = visibleIds.findIndex(id => String(id) === String(taskId))
  const targetIdx = idx + delta
  if (idx === -1 || targetIdx < 0 || targetIdx >= visibleIds.length) return

  const reordered = [...visibleIds]
  const [moved] = reordered.splice(idx, 1)
  reordered.splice(targetIdx, 0, moved)
  await store.reorderDailyTasks(reordered)
}

// Edit & Note Modal State for Unified Tasks (General + Project Tasks)
const isEditDailyTaskModalOpen = ref(false)
const editingDailyTask = ref(null)
const editTaskForm = ref({
  title: '',
  notes: '',
  category: 'عام',
  priority: 'متوسطة',
  dueTime: '',
  projectId: null
})

const openEditDailyTaskModal = (task) => {
  editingDailyTask.value = task
  editTaskForm.value = {
    title: task.title || '',
    notes: task.notes || '',
    category: task.category || 'عام',
    priority: task.priority || 'متوسطة',
    dueTime: task.dueTime || '',
    projectId: task._isProjectTask ? (task.projectId || null) : null
  }
  isEditDailyTaskModalOpen.value = true
}

const saveEditedDailyTask = async () => {
  if (!editingDailyTask.value) return
  const cleanTitle = editTaskForm.value.title.trim()
  if (!cleanTitle) return

  const task = editingDailyTask.value
  const targetProjectId = editTaskForm.value.projectId ? Number(editTaskForm.value.projectId) : null

  if (task._isProjectTask) {
    if (!targetProjectId) {
      // Convert project task to general daily task
      await store.moveProjectTaskToDaily(task._rawProjectTask, {
        title: cleanTitle,
        notes: editTaskForm.value.notes.trim(),
        category: editTaskForm.value.category || 'عام',
        priority: editTaskForm.value.priority || 'متوسطة',
        dueTime: editTaskForm.value.dueTime || ''
      })
    } else {
      // Update project task (and move to another project if projectId changed)
      const mappedPriority = editTaskForm.value.priority === 'عالية' ? 'عاجل' : editTaskForm.value.priority === 'منخفضة' ? 'منخفض' : 'متوسط'
      await store.updateProjectTaskFromDaily(task.id, {
        title: cleanTitle,
        description: editTaskForm.value.notes.trim(),
        priority: mappedPriority,
        projectId: targetProjectId
      })
    }
  } else {
    if (targetProjectId) {
      // Move general daily task into selected project
      await store.moveDailyTaskToProject(task, targetProjectId, {
        title: cleanTitle,
        notes: editTaskForm.value.notes.trim(),
        priority: editTaskForm.value.priority || 'متوسطة'
      })
    } else {
      await store.updateDailyTask(task.id, {
        title: cleanTitle,
        notes: editTaskForm.value.notes.trim(),
        category: editTaskForm.value.category || 'عام',
        priority: editTaskForm.value.priority || 'متوسطة',
        dueTime: editTaskForm.value.dueTime || ''
      })
    }
  }

  isEditDailyTaskModalOpen.value = false
  editingDailyTask.value = null
  if (typeof store.toastSuccess === 'function') {
    store.toastSuccess('تم تحديث المهمة بنجاح ✏️')
  }
}

const handleToggleUnifiedTask = async (task) => {
  if (task._isProjectTask) {
    const wasDone = task.completed
    await store.toggleProjectTaskDoneFromDaily(task._rawProjectTask)
    if (!wasDone) triggerConfetti()
  } else {
    handleToggleDailyTask(task.id)
  }
}

const handleDeleteUnifiedTask = async (task) => {
  if (task._isProjectTask) {
    await store.deleteProjectTaskFromDaily(task.id)
  } else {
    handleDeleteDailyTask(task.id)
  }
}

const dailyTasksStats = computed(() => {
  const list = store.dailyTasks || []
  const total = list.length
  if (total === 0) return { total: 0, completed: 0, percentage: 0 }
  const completed = list.filter(t => t.completed).length
  return {
    total,
    completed,
    percentage: Math.round((completed / total) * 100)
  }
})

// Reminder State and Handlers
const isReminderModalOpen = ref(false)
const activeReminderTask = ref(null)
const reminderForm = ref({
  date: new Date().toISOString().slice(0, 10),
  time: '12:00',
  repeat: 'none'
})

const showQuickReminderInput = ref(false)
const newDailyTaskReminderTime = ref('')
const newDailyTaskReminderRepeat = ref('none')

const openReminderModal = (task) => {
  activeReminderTask.value = task
  if (task.reminderAt) {
    const d = new Date(task.reminderAt)
    if (!isNaN(d.getTime())) {
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      const h = String(d.getHours()).padStart(2, '0')
      const min = String(d.getMinutes()).padStart(2, '0')
      reminderForm.value = {
        date: `${y}-${m}-${day}`,
        time: `${h}:${min}`,
        repeat: task.reminderRepeat || 'none'
      }
    }
  } else {
    const now = new Date()
    now.setHours(now.getHours() + 1)
    const y = now.getFullYear()
    const m = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    const h = String(now.getHours()).padStart(2, '0')
    const min = String(now.getMinutes()).padStart(2, '0')
    reminderForm.value = {
      date: `${y}-${m}-${day}`,
      time: `${h}:${min}`,
      repeat: 'none'
    }
  }

  try {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }
  } catch (e) {}

  isReminderModalOpen.value = true
}

const applyReminderPreset = (type) => {
  const now = new Date()
  if (type === '1hr') {
    now.setHours(now.getHours() + 1)
  } else if (type === 'tonight') {
    now.setHours(20, 0, 0, 0)
  } else if (type === 'tomorrow_morning') {
    now.setDate(now.getDate() + 1)
    now.setHours(9, 0, 0, 0)
  } else if (type === 'next_week') {
    now.setDate(now.getDate() + 7)
    now.setHours(10, 0, 0, 0)
  }

  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const h = String(now.getHours()).padStart(2, '0')
  const min = String(now.getMinutes()).padStart(2, '0')
  reminderForm.value.date = `${y}-${m}-${day}`
  reminderForm.value.time = `${h}:${min}`
}

const handleSaveReminder = async () => {
  if (!activeReminderTask.value) return
  const { date, time, repeat } = reminderForm.value
  if (!date || !time) {
    store.toastError('يرجى تحديد التاريخ والوقت للتذكير')
    return
  }

  const reminderIso = new Date(`${date}T${time}:00`).toISOString()
  await store.setTaskReminder(activeReminderTask.value.id, {
    reminderAt: reminderIso,
    reminderRepeat: repeat || 'none'
  })

  isReminderModalOpen.value = false
}

const handleRemoveReminder = async (taskId) => {
  await store.removeTaskReminder(taskId)
  isReminderModalOpen.value = false
}

const formatReminderDisplay = (task) => {
  if (!task.reminderAt) return ''
  const d = new Date(task.reminderAt)
  if (isNaN(d.getTime())) return ''
  
  const now = new Date()
  const isTodayDate = d.toDateString() === now.toDateString()
  const timeStr = d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  const dateStr = isTodayDate ? 'اليوم' : d.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' })
  
  const repeatLabel = task.reminderRepeat === 'daily' ? '🔁 يومي' :
                      task.reminderRepeat === 'weekly' ? '🔁 أسبوعي' :
                      task.reminderRepeat === 'monthly' ? '🔁 شهري' : ''

  return `${dateStr} ${timeStr} ${repeatLabel}`.trim()
}

const handleCreateDailyTask = () => {
  const title = newDailyTaskTitle.value.trim()
  if (!title) return

  let reminderAt = null
  if (showQuickReminderInput.value && newDailyTaskReminderTime.value) {
    const todayStr = new Date().toISOString().slice(0, 10)
    reminderAt = new Date(`${todayStr}T${newDailyTaskReminderTime.value}:00`).toISOString()
  }

  // Resolve linked project either from explicit selector or #ProjectName hashtag
  let targetProjectId = newDailyTaskProjectId.value ? Number(newDailyTaskProjectId.value) : null
  let cleanTitle = title
  if (!targetProjectId) {
    const tagMatch = title.match(/#([^\s#]+)/)
    if (tagMatch && Array.isArray(store.projects) && store.projects.length > 0) {
      const query = tagMatch[1].toLowerCase()
      const matchedProj = store.projects.find(p => !p.isDeleted && p.name && p.name.toLowerCase().includes(query))
      if (matchedProj) {
        targetProjectId = matchedProj.id
        cleanTitle = title.replace(tagMatch[0], '').trim() || title
      }
    }
  }

  if (targetProjectId && typeof store.quickCaptureItem === 'function') {
    store.quickCaptureItem({
      title: cleanTitle,
      projectId: targetProjectId,
      dueDate: selectedDateKey.value || null,
      priority: newDailyTaskPriority.value === 'عالية' ? 'عاجل' : newDailyTaskPriority.value === 'منخفضة' ? 'منخفض' : 'متوسط',
      alsoAddToToday: false
    })
  } else {
    store.addDailyTask({
      title,
      category: newDailyTaskCategory.value || 'عام',
      priority: newDailyTaskPriority.value || 'متوسطة',
      dueDate: selectedDateKey.value,
      dueTime: newDailyTaskTime.value || '',
      reminderAt,
      reminderRepeat: newDailyTaskReminderRepeat.value || 'none'
    })
  }

  newDailyTaskTitle.value = ''
  newDailyTaskProjectId.value = null
  newDailyTaskTime.value = ''
  newDailyTaskReminderTime.value = ''
  newDailyTaskReminderRepeat.value = 'none'
  showQuickReminderInput.value = false
  triggerConfetti()
}

const handleToggleDailyTask = (id) => {
  const task = (store.dailyTasks || []).find(t => t.id === id)
  const isCompleting = task && !task.completed
  store.toggleDailyTask(id)
  if (isCompleting) {
    triggerConfetti()
  }
}

const handleDeleteDailyTask = (id) => {
  store.deleteDailyTask(id)
}

// Touch/Swipe Gesture Handlers with 50px threshold & RTL direction support
const touchStartX = ref(null)
const touchStartY = ref(null)
const touchEndX = ref(null)
const touchEndY = ref(null)
const isTouchOriginExcluded = ref(false)

const isExcludedTouchTarget = (target) => {
  if (isAddModalOpen.value || isStatsDrawerOpen.value || isQuickDetailOpen.value) {
    return true
  }
  if (!target) return false
  if (typeof target.closest === 'function') {
    return !!target.closest('.overflow-x-auto, [role="dialog"], .mobile-bottom-sheet')
  }
  return false
}

const onTouchStart = (e) => {
  if (isExcludedTouchTarget(e.target)) {
    isTouchOriginExcluded.value = true
    touchStartX.value = null
    return
  }
  isTouchOriginExcluded.value = false
  const touch = e.touches?.[0] || e.changedTouches?.[0]
  if (touch) {
    touchStartX.value = touch.clientX
    touchStartY.value = touch.clientY
    touchEndX.value = touch.clientX
    touchEndY.value = touch.clientY
  }
}

const onTouchMove = (e) => {
  if (isTouchOriginExcluded.value || touchStartX.value === null) return
  if (isExcludedTouchTarget(e.target)) return
  const touch = e.touches?.[0] || e.changedTouches?.[0]
  if (touch) {
    touchEndX.value = touch.clientX
    touchEndY.value = touch.clientY
  }
}

const onTouchEnd = (e) => {
  if (isTouchOriginExcluded.value || touchStartX.value === null) {
    touchStartX.value = null
    touchStartY.value = null
    touchEndX.value = null
    touchEndY.value = null
    isTouchOriginExcluded.value = false
    return
  }
  if (isExcludedTouchTarget(e.target)) {
    touchStartX.value = null
    touchStartY.value = null
    touchEndX.value = null
    touchEndY.value = null
    isTouchOriginExcluded.value = false
    return
  }

  const touch = e.changedTouches?.[0] || e.touches?.[0]
  if (touch) {
    touchEndX.value = touch.clientX
    touchEndY.value = touch.clientY
  }

  const deltaX = touchEndX.value - (touchStartX.value || 0)
  const deltaY = touchEndY.value - (touchStartY.value || 0)

  if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 50) {
    if (deltaX < -50 && activeTab.value === 'journal') {
      activeTab.value = 'habits'
    } else if (deltaX > 50 && activeTab.value === 'habits') {
      activeTab.value = 'journal'
    }
  }

  touchStartX.value = null
  touchStartY.value = null
  touchEndX.value = null
  touchEndY.value = null
  isTouchOriginExcluded.value = false
}

// Mobile Daily Notes Inline Journal Editing State & Actions
const dailyNoteInput = ref('')
const isSavingNote = ref(false)
const noteError = ref('')

// Notes are persisted server-side now. They used to be written into an
// undeclared store property that was never saved anywhere, so every note
// disappeared on refresh.
const savedDailyNotes = computed(() => store.notesForDate(selectedDateKey.value))

const notesViewMode = ref('selected') // 'selected' | 'all'
const notesSearchQuery = ref('')

const allDailyNotes = computed(() => {
  return [...(store.dailyNotes || [])].sort((a, b) => {
    if (a.dateKey !== b.dateKey) {
      return (b.dateKey || '').localeCompare(a.dateKey || '')
    }
    return (b.id || 0) - (a.id || 0)
  })
})

const displayedDailyNotes = computed(() => {
  let list = []
  if (notesViewMode.value === 'all') {
    list = allDailyNotes.value
  } else {
    list = savedDailyNotes.value
  }

  if (notesSearchQuery.value.trim()) {
    const q = notesSearchQuery.value.trim().toLowerCase()
    list = list.filter(n => (n.content || '').toLowerCase().includes(q))
  }
  return list
})

const handleCopyDailyNote = async (text) => {
  if (!text) return
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = text
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    store.toastSuccess('تم نسخ الملاحظة إلى الحافظة 📋')
  } catch (err) {
    console.error('Failed to copy', err)
  }
}

const noteTime = (createdAt) => {
  if (!createdAt) return ''
  try {
    return new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' })
      .format(new Date(createdAt))
  } catch (e) {
    return ''
  }
}

const handleSaveDailyNote = async () => {
  const text = dailyNoteInput.value.trim()
  if (!text || isSavingNote.value) return

  isSavingNote.value = true
  noteError.value = ''

  const created = await store.addDailyNote(selectedDateKey.value, text)
  if (created) {
    dailyNoteInput.value = ''
    triggerConfetti()
  } else {
    noteError.value = 'تعذّر حفظ الملاحظة. تحقق من الاتصال وحاول مرة أخرى.'
  }
  isSavingNote.value = false
}

const handleDeleteDailyNote = (noteId) => {
  store.deleteDailyNote(noteId)
}
</script>

<template>
  <div class="w-full max-w-6xl mx-auto px-1 sm:px-3 py-1 relative overflow-x-hidden" @touchstart="onTouchStart" @touchmove="onTouchMove" @touchend="onTouchEnd">
    
    <!-- Animated Confetti Overlay -->
    <div v-if="showConfetti" class="fixed inset-0 pointer-events-none z-[120] overflow-hidden">
      <div v-for="n in 30" :key="n" 
           class="absolute animate-fall rounded-full opacity-80"
           :style="{
             left: `${Math.random() * 100}%`,
             top: `-10px`,
             width: `${Math.random() * 10 + 6}px`,
             height: `${Math.random() * 10 + 6}px`,
             backgroundColor: ['#8b5cf6', '#ec4899', '#3b82f6', '#10b981', '#f59e0b'][n % 5],
             animationDuration: `${Math.random() * 2 + 1.5}s`,
             animationDelay: `${Math.random() * 0.5}s`
           }">
      </div>
    </div>

    <!-- Main Top Sticky Segmented Control (العادات vs اليوميات) with Glassmorphism & Active Sliding Pill Indicator -->
    <div class="sticky top-0 z-30 mb-2 sm:mb-4 bg-white/80 dark:bg-slate-900/80 p-1 sm:p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-md backdrop-blur-xl glass-header">
      <div class="relative flex items-center justify-between gap-1.5 py-1 px-1.5 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl">
        <!-- Active Sliding Pill Indicator -->
        <div
          class="absolute top-1 bottom-1 w-[calc(25%-4px)] rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 shadow-md shadow-violet-600/30 transition-all duration-300 ease-out"
          :class="activeTab === 'habits' ? 'right-1' : (activeTab === 'journal' ? 'right-[calc(25%+1px)]' : (activeTab === 'ideas' ? 'right-[calc(50%+2px)]' : 'right-[calc(75%+2px)]'))"
        ></div>

        <button
          @click="activeTab = 'habits'"
          :class="[
            'relative z-10 flex-1 px-1.5 sm:px-3 py-1.5 rounded-xl font-extrabold text-[11px] sm:text-sm transition-all duration-200 flex items-center justify-center gap-1 sm:gap-1.5 min-h-[44px] min-w-[44px] cursor-pointer',
            activeTab === 'habits'
              ? 'text-white'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          ]"
        >
          <span>⚡ العادات</span>
          <span :class="[
            'px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold transition-colors',
            activeTab === 'habits' ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
          ]">
            {{ activeHabits.length }}
          </span>
        </button>

        <button
          @click="activeTab = 'journal'"
          :class="[
            'relative z-10 flex-1 px-1.5 sm:px-3 py-1.5 rounded-xl font-extrabold text-[11px] sm:text-sm transition-all duration-200 flex items-center justify-center gap-1 sm:gap-1.5 min-h-[44px] min-w-[44px] cursor-pointer',
            activeTab === 'journal'
              ? 'text-white'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          ]"
        >
          <span>📝 اليوميات</span>
          <span :class="[
            'px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold transition-colors',
            activeTab === 'journal' ? 'bg-white/20 text-white' : 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
          ]">
            {{ store.dailyTasks ? store.dailyTasks.length : 0 }}
          </span>
        </button>

        <button
          @click="activeTab = 'ideas'"
          :class="[
            'relative z-10 flex-1 px-1.5 sm:px-3 py-1.5 rounded-xl font-extrabold text-[11px] sm:text-sm transition-all duration-200 flex items-center justify-center gap-1 sm:gap-1.5 min-h-[44px] min-w-[44px] cursor-pointer',
            activeTab === 'ideas'
              ? 'text-white'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          ]"
        >
          <span>💡 أفكاري</span>
          <span :class="[
            'px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold transition-colors',
            activeTab === 'ideas' ? 'bg-white/20 text-white' : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
          ]">
            {{ store.ideas ? store.ideas.length : 0 }}
          </span>
        </button>

        <button
          @click="activeTab = 'challenges'"
          :class="[
            'relative z-10 flex-1 px-1.5 sm:px-3 py-1.5 rounded-xl font-extrabold text-[11px] sm:text-sm transition-all duration-200 flex items-center justify-center gap-1 sm:gap-1.5 min-h-[44px] min-w-[44px] cursor-pointer',
            activeTab === 'challenges'
              ? 'text-white'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          ]"
        >
          <span>🎯 التحديات</span>
          <span :class="[
            'px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold transition-colors',
            activeTab === 'challenges' ? 'bg-white/20 text-white' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
          ]">
            {{ store.challenges ? store.challenges.length : 0 }}
          </span>
        </button>
      </div>
    </div>

    <!-- Mobile Sticky Compact Progress Gauge & Streak Bar (<768px) -->
    <div class="block md:hidden sticky top-[52px] z-20 mb-2 sm:mb-4 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-md">
      <div class="flex items-center justify-between gap-2 text-xs font-bold">
        <div class="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0 text-[11px]">
          <span class="animate-pulse">🔥</span>
          <span>{{ totalActiveStreaks }} يوم streak</span>
        </div>
        <div class="flex-1 min-w-0 flex items-center gap-2">
          <div class="w-full h-1.5 sm:h-2 rounded-full bg-slate-200 dark:bg-slate-700/80 overflow-hidden">
            <div
              class="h-full bg-gradient-to-r from-violet-500 via-indigo-500 to-emerald-400 rounded-full transition-all duration-500"
              :style="{ width: `${activeTab === 'habits' ? selectedDateStats.percentage : dailyTasksStats.percentage}%` }"
            ></div>
          </div>
          <span class="text-[10px] font-black text-violet-600 dark:text-violet-400 shrink-0">
            {{ activeTab === 'habits' ? `${selectedDateStats.completed}/${selectedDateStats.total}` : `${dailyTasksStats.completed}/${dailyTasksStats.total}` }} ({{ activeTab === 'habits' ? selectedDateStats.percentage : dailyTasksStats.percentage }}%)
          </span>
        </div>
      </div>
    </div>

    <!-- Habits Tab View -->
    <div v-if="activeTab === 'habits'">
      <!-- Top Glass Header Summary -->
      <div class="relative bg-white/70 dark:bg-slate-900/70 backdrop-blur-2xl border border-white/40 dark:border-slate-800/60 shadow-xl rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 overflow-hidden mb-2 sm:mb-4">

      <!-- Ambient Radial Glow Mesh -->
      <div class="absolute -top-24 -right-24 w-96 h-96 bg-gradient-to-tr from-violet-500/10 via-indigo-500/10 to-emerald-500/10 rounded-full blur-3xl pointer-events-none"></div>
      <div class="absolute -bottom-24 -left-24 w-96 h-96 bg-gradient-to-bl from-indigo-500/10 via-teal-500/10 to-violet-500/10 rounded-full blur-3xl pointer-events-none"></div>

      <div class="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-6">
        
        <div>
          <div class="flex items-center gap-2 mb-1">
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1 shadow-sm animate-pulse">
              🔥 {{ totalActiveStreaks }} يوم مجموع السلاسل
            </span>
          </div>
          <h2 class="text-lg sm:text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            يومياتي والعادات
          </h2>
          <p class="text-[11px] sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5 font-semibold leading-tight">
            سجل إنجازك اليومي، أو اضغط على أي عادة لملاحظة المعاينة والإحصائيات ✨
          </p>
        </div>

        <button 
          @click="isAddModalOpen = true"
          class="w-full sm:w-auto px-4 py-2 sm:px-6 sm:py-3 rounded-xl sm:rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-lg shadow-violet-600/25 hover:scale-105 active:scale-95 min-h-[44px] sm:min-h-[44px]"
        >
          <span class="text-sm sm:text-base font-black">+</span>
          <span>إضافة عادة</span>
        </button>

      </div>

      <!-- Date Navigator & Integrated Progress Gauge -->
      <div class="relative z-10 mt-3 sm:mt-8 pt-3 sm:pt-6 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4">
        
        <!-- Date Selector Stepper -->
        <div class="flex items-center gap-1 sm:gap-2 bg-slate-100/80 dark:bg-slate-800/60 p-1 sm:p-1.5 rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-slate-700/50 w-full sm:w-auto justify-between shadow-inner">
          <button 
            @click="changeDate(-1)" 
            class="p-1.5 sm:p-2 rounded-lg sm:rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50 transition cursor-pointer min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center shrink-0" 
            title="اليوم السابق" aria-label="اليوم السابق"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 transform rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          <div class="text-center px-2 min-w-0 flex-1">
            <span class="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">{{ formattedDateDisplay }}</span>
            <span v-if="isToday" class="text-[10px] font-bold text-violet-600 dark:text-violet-400 block -mt-0.5">اليوم الحاضر 🎯</span>
          </div>

          <button 
            @click="changeDate(1)" 
            class="p-1.5 sm:p-2 rounded-lg sm:rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50 transition cursor-pointer min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center shrink-0" 
            title="اليوم التالي" aria-label="اليوم التالي"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          <label 
            class="p-1.5 sm:p-2 rounded-lg sm:rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50 transition cursor-pointer min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center shrink-0 relative" 
            title="اختيار تاريخ مخصص من التقويم"
          >
            <span class="text-sm">📅</span>
            <input 
              type="date" 
              :value="selectedDateKey" 
              @change="onCustomDateChange" 
              class="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            />
          </label>

          <button 
            v-if="!isToday" 
            @click="resetToToday" 
            class="mr-1 px-2 py-1 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold bg-violet-600 text-white hover:bg-violet-500 transition cursor-pointer min-h-[44px] sm:min-h-[44px] flex items-center shrink-0 shadow-sm"
          >
            العودة
          </button>
        </div>

        <!-- Integrated Daily Progress Gauge Bar (Desktop only, mobile uses top sticky gauge) -->
        <div class="hidden md:block w-full sm:w-72 bg-slate-100/80 dark:bg-slate-800/50 p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-slate-700/50 shadow-inner">
          <div class="flex justify-between items-center text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            <span>إنجاز اليوم</span>
            <span class="text-violet-600 dark:text-violet-400 font-black">{{ selectedDateStats.completed }} من {{ selectedDateStats.total }} ({{ selectedDateStats.percentage }}%)</span>
          </div>
          <div class="w-full h-1.5 sm:h-2 rounded-full bg-slate-200 dark:bg-slate-700/80 overflow-hidden p-0.5">
            <div 
              class="h-full bg-gradient-to-r from-violet-500 via-indigo-500 to-emerald-400 transition-all duration-700 rounded-full shadow-sm"
              :style="{ width: `${selectedDateStats.percentage}%` }"
            ></div>
          </div>
        </div>

      </div>
    </div>

    <!-- Weekly Day Picker Bar (Sunday to Saturday) -->
    <div class="mb-2 sm:mb-4 p-1.5 sm:p-3 bg-white/70 dark:bg-slate-900/70 backdrop-blur-2xl rounded-2xl sm:rounded-3xl border border-white/40 dark:border-slate-800/60 shadow-xl">
      <div class="grid grid-cols-7 gap-1 sm:gap-2">
        <button 
          v-for="day in currentWeekDays" 
          :key="day.dateKey"
          @click="selectedDate = day.dateObj"
          :class="[
            'relative flex flex-col items-center justify-center py-1 sm:py-3 px-0.5 rounded-xl sm:rounded-2xl transition-all duration-300 cursor-pointer min-h-[44px] sm:min-h-[64px] w-full min-w-0',
            day.isSelected
              ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-500/25 scale-105 ring-2 ring-violet-400/30'
              : 'bg-white/70 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/50'
          ]"
        >
          <!-- Day Name -->
          <span :class="['text-[10px] sm:text-xs font-extrabold truncate', day.isSelected ? 'text-violet-100' : 'text-slate-500 dark:text-slate-400']">
            {{ day.dayName }}
          </span>

          <!-- Date Number -->
          <span :class="['text-xs sm:text-base font-black font-mono my-0.5', day.isSelected ? 'text-white' : 'text-slate-900 dark:text-white']">
            {{ day.dayNumber }}
          </span>

          <!-- Micro Completion Status Dot per Day -->
          <div class="flex items-center gap-1 mt-0.5">
            <span 
              v-if="day.completionState === 'all'" 
              :class="[
                'w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-transform',
                day.isSelected ? 'bg-emerald-300 ring-2 ring-white/40' : 'bg-emerald-500 shadow-sm shadow-emerald-500/50'
              ]"
              title="جميع العادات مكتملة"
            ></span>
            <span 
              v-else-if="day.completionState === 'partial'" 
              :class="[
                'w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-transform',
                day.isSelected ? 'bg-amber-300 ring-2 ring-white/40' : 'bg-amber-400 shadow-sm shadow-amber-400/50'
              ]"
              title="مكتمل جزئياً"
            ></span>
            <span 
              v-else 
              :class="[
                'w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full opacity-40',
                day.isSelected ? 'bg-white/60' : 'bg-slate-300 dark:bg-slate-600'
              ]"
            ></span>

            <span v-if="day.isToday && !day.isSelected" class="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full bg-violet-500 animate-ping"></span>
          </div>
        </button>
      </div>
    </div>

    <!-- Empty State -->
    <div v-if="activeHabits.length === 0" class="text-center py-12 sm:py-16 bg-white/80 dark:bg-slate-900/80 rounded-2xl sm:rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
      <div class="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-violet-100 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 flex items-center justify-center mx-auto mb-3 sm:mb-4 text-2xl sm:text-3xl">
        🌱
      </div>
      <h3 class="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">لا توجد عادات مخصصة لهذا اليوم</h3>
      <p class="text-xs sm:text-sm text-slate-400 mt-1 max-w-sm mx-auto">قم بإضافة عادتك الأولى واختيار أيام تكرارها البسيطة</p>
      <button 
        @click="isAddModalOpen = true"
        class="mt-4 sm:mt-5 px-5 py-2 sm:px-6 sm:py-2.5 rounded-xl bg-violet-600 text-white font-bold text-xs sm:text-sm shadow-md hover:bg-violet-500 transition cursor-pointer min-h-[44px] sm:min-h-[44px]"
      >
        + إضافة عادة جديدة
      </button>
    </div>

    <!-- Streamlined Modern Routine Cards List (High-Density Compact Layout) -->
    <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-2">
      
      <div 
        v-for="habit in activeHabits" 
        :key="habit.id"
        @click="openQuickDetail(habit)"
        :class="[
          'group relative rounded-2xl sm:rounded-3xl p-2.5 border transition-all duration-300 shadow-sm hover:shadow-xl cursor-pointer overflow-hidden flex flex-col justify-between gap-2',
          habit.logs?.[selectedDateKey]?.completed 
            ? 'border-emerald-500/50 bg-gradient-to-r from-emerald-50/40 to-teal-50/20 dark:from-emerald-950/20 dark:to-teal-950/10 shadow-emerald-500/5' 
            : 'border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 hover:border-violet-400 dark:hover:border-violet-600'
        ]"
      >
        <!-- Row 1: Primary Habit Details & Sleek 32-36px Check-in Toggle -->
        <div class="flex items-center justify-between gap-2">
          
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <!-- Icon Badge -->
            <div 
              :class="[
                'w-9 h-9 rounded-xl flex items-center justify-center text-lg shadow-md bg-gradient-to-tr text-white transition-transform duration-300 group-hover:scale-110 shrink-0',
                habit.color || 'from-violet-500 to-indigo-500'
              ]"
            >
              {{ habit.icon || '⭐' }}
            </div>

            <!-- Title, Category & Streak Badges -->
            <div class="min-w-0 flex-1">
              <h4 class="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-50 truncate flex items-center gap-1.5 leading-tight">
                {{ habit.title }}
              </h4>

              <div class="flex items-center gap-1 flex-wrap mt-0.5">
                <!-- Category Badge -->
                <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/60 shrink-0 leading-tight">
                  {{ habit.category || 'عادات يومية' }}
                </span>

                <!-- Streak Counter Badge -->
                <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-0.5 shrink-0 leading-tight">
                  🔥 {{ getHabitStreak(habit) }} يوم
                </span>
              </div>
            </div>
          </div>

          <!-- Sleek 32-36px Check-in Toggle Button -->
          <button 
            @click="(e) => handleToggleHabit(habit, selectedDateKey, e)"
            :class="[
              'w-9 h-9 min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-base font-black transition-all duration-300 shadow-md cursor-pointer shrink-0 transform active:scale-90 hover:scale-105',
              habit.logs?.[selectedDateKey]?.completed
                ? 'bg-gradient-to-tr from-emerald-500 to-teal-500 text-white shadow-lg shadow-emerald-500/30 scale-105 ring-2 ring-emerald-400/40'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 hover:bg-violet-600 hover:text-white hover:shadow-lg hover:shadow-violet-600/30 border border-slate-200 dark:border-slate-700'
            ]"
            title="تسجيل الإنجاز"
          >
            <span v-if="habit.logs?.[selectedDateKey]?.completed" class="animate-pulse">✓</span>
            <span v-else class="text-base font-black text-slate-400 group-hover:text-white">+</span>
          </button>

        </div>

        <!-- Row 2: Scheduled Days Overview & Secondary Action Controls -->
        <div class="pt-1.5 sm:pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1.5">
          
          <!-- Scheduled Days Micro Dots / Pills Strip -->
          <div class="flex items-center gap-1 overflow-x-auto scrollbar-hide py-0.5">
            <span class="text-[10px] sm:text-[11px] font-bold text-slate-400 ml-0.5 shrink-0">الأيام:</span>
            <button 
              v-for="day in getHabitScheduledDays(habit)" 
              :key="day.dateKey"
              @click="(e) => handleToggleHabitDay(habit, day, e)"
              :class="[
                'px-1.5 py-1 sm:px-2.5 sm:py-1.5 rounded-lg sm:rounded-xl flex items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-extrabold transition-all cursor-pointer border min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] shrink-0',
                day.isCompleted
                  ? 'bg-emerald-500 text-white border-emerald-400 shadow-sm'
                  : day.isSelected
                    ? 'bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-300 border-violet-400'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/80 hover:border-slate-400'
              ]"
              :title="`${day.dayName} (${day.dayNumber}) - ${day.isCompleted ? 'مكتمل' : 'انقر للتسجيل'}`"
            >
              <span>{{ day.dayName }}</span>
              <span v-if="day.isCompleted" class="text-[10px] sm:text-[10px]">✓</span>
            </button>
          </div>

          <!-- Secondary Actions (Full Detail, Stats Drawer & Delete Button) -->
          <div class="flex items-center gap-0.5 shrink-0">
            <!-- Expand into full #routines/habit-[ID] detail view -->
            <button 
              @click="(e) => openHabitDetail(habit, e)"
              class="min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] px-1.5 py-1 sm:px-2.5 sm:py-1.5 rounded-lg sm:rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-50 dark:hover:bg-slate-800 transition cursor-pointer flex items-center justify-center"
              title="فتح التفاصيل الكاملة"
            >
              ↗
            </button>

            <!-- Stats Drawer Trigger -->
            <button 
              @click="(e) => openStatsDrawer(habit, e)"
              class="min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] px-1.5 py-1 sm:px-2.5 sm:py-1.5 rounded-lg sm:rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-50 dark:hover:bg-slate-800 transition cursor-pointer flex items-center justify-center gap-0.5"
              title="عرض تقويم وإحصائيات العادة"
            >
              <span>📊</span>
            </button>

            <!-- Delete Button -->
            <button 
              @click="(e) => confirmDeleteHabit(habit, e)"
              class="min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl text-slate-300 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-slate-800 transition cursor-pointer flex items-center justify-center"
              title="حذف العادة"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>

        </div>

      </div>
    </div>
    </div>
    <!-- End Habits Tab View -->

    <!-- Daily Tasks / Journal Tab View -->
    <div v-if="activeTab === 'journal'" class="space-y-4 sm:space-y-6">
      
      <!-- Top Glass Card for Quick Entry & Progress -->
      <div class="relative bg-white/70 dark:bg-slate-900/70 backdrop-blur-2xl border border-white/40 dark:border-slate-800/60 shadow-xl rounded-2xl sm:rounded-3xl p-3 sm:p-5 md:p-8 overflow-hidden">
        
        <!-- Header Info & Progress Bar -->
        <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-6 mb-4 sm:mb-6 pb-4 sm:pb-6 border-b border-slate-200/80 dark:border-slate-800">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-violet-500/15 text-violet-600 dark:text-violet-300 border border-violet-500/30">
                📌 مفكرة المهام اليومية السريعة
              </span>
            </div>
            <h2 class="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              سجل اليوميات والتاسكات السريعة
            </h2>
            <p class="text-[11px] sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-tight">
              أضف مهامك اليومية الخفيفة، صنفها حسب المجال، وتابع نسبة إنجازك اليومي 🚀
            </p>
          </div>

          <!-- Progress Gauge -->
          <div class="w-full sm:w-72 bg-slate-100/80 dark:bg-slate-800/50 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-slate-700/50 shadow-inner">
            <div class="flex justify-between items-center text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              <span>تقدم اليوميات</span>
              <span class="text-violet-600 dark:text-violet-400 font-black">
                {{ dailyTasksStats.completed }} / {{ dailyTasksStats.total }} ({{ dailyTasksStats.percentage }}%)
              </span>
            </div>
            <div class="w-full h-1.5 sm:h-3.5 rounded-full bg-slate-200 dark:bg-slate-700/80 overflow-hidden p-0.5">
              <div
                class="h-full bg-gradient-to-r from-violet-500 via-indigo-500 to-emerald-400 transition-all duration-700 rounded-full shadow-sm"
                :style="{ width: `${dailyTasksStats.percentage}%` }"
              ></div>
            </div>
          </div>
        </div>

        <!-- Date Navigator & Stepper for Journal -->
        <div class="mb-4 pt-1 pb-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          <!-- Date Selector Stepper -->
          <div class="flex items-center gap-1 sm:gap-2 bg-slate-100/80 dark:bg-slate-800/60 p-1 sm:p-1.5 rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-slate-700/50 w-full sm:w-auto justify-between shadow-inner">
            <button 
              type="button"
              @click="changeDate(-1)" 
              class="p-1.5 sm:p-2 rounded-lg sm:rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50 transition cursor-pointer min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center shrink-0" 
              title="اليوم السابق" aria-label="اليوم السابق"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 transform rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            <div class="text-center px-2 min-w-0 flex-1">
              <span class="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">{{ formattedDateDisplay }}</span>
              <span v-if="isToday" class="text-[10px] font-bold text-violet-600 dark:text-violet-400 block -mt-0.5">اليوم الحاضر 🎯</span>
            </div>

            <button 
              type="button"
              @click="changeDate(1)" 
              class="p-1.5 sm:p-2 rounded-lg sm:rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50 transition cursor-pointer min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center shrink-0" 
              title="اليوم التالي" aria-label="اليوم التالي"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            <!-- Custom Date Picker via Native Input -->
            <label 
              class="p-1.5 sm:p-2 rounded-lg sm:rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/50 transition cursor-pointer min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center shrink-0 relative" 
              title="اختيار تاريخ مخصص من التقويم"
            >
              <span class="text-sm">📅</span>
              <input 
                type="date" 
                :value="selectedDateKey" 
                @change="onCustomDateChange" 
                class="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
            </label>

            <button 
              v-if="!isToday" 
              type="button"
              @click="resetToToday" 
              class="mr-1 px-2.5 py-1 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold bg-violet-600 text-white hover:bg-violet-500 transition cursor-pointer min-h-[44px] flex items-center shrink-0 shadow-sm"
            >
              العودة
            </button>
          </div>

          <!-- Weekdays Mini Pills -->
          <div class="grid grid-cols-7 gap-1 w-full sm:w-auto">
            <button
              v-for="day in currentWeekDays"
              :key="day.dateKey"
              type="button"
              @click="selectedDate = day.dateObj"
              :class="[
                'py-1 sm:py-1.5 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex flex-col items-center min-h-[44px] min-w-[36px]',
                day.isSelected
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md'
                  : 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              ]"
            >
              <span class="text-[10px] opacity-75">{{ day.dayName }}</span>
              <span>{{ day.dayNumber }}</span>
            </button>
          </div>
        </div>

        <!-- Quick Task Entry Form -->
        <form @submit.prevent="handleCreateDailyTask" class="space-y-3 sm:space-y-4">
          <div class="flex flex-col md:flex-row gap-2.5 sm:gap-3">
            <!-- Task Title Input -->
            <div class="flex-1 relative">
              <input
                v-model="newDailyTaskTitle"
                type="text"
                placeholder="أضف مهمة جديدة لسجل يومياتك اليوم... (مثلاً: الاتصال بالعميل، مراجعة ملف الميزانية)"
                class="w-full px-3.5 py-2.5 sm:px-4 sm:py-3.5 rounded-xl sm:rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500 transition min-h-[44px] sm:min-h-[48px]"
                required
              />
            </div>

            <!-- Options Row: Project Link, Category, Priority, Due Time, Reminder Toggle, Submit -->
            <div class="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2">
              <!-- Optional Project Link Selector (Bidirectional Sync) -->
              <select
                v-if="liveProjectsForDaily.length > 0"
                v-model="newDailyTaskProjectId"
                class="px-2.5 py-2 sm:px-3 sm:py-3 rounded-lg sm:rounded-xl bg-violet-50/70 dark:bg-violet-950/40 border border-violet-200/80 dark:border-violet-800/50 text-violet-800 dark:text-violet-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer min-h-[44px] sm:min-h-[48px] max-w-[165px]"
                title="ربط المهمة بمشروع لتظهر في المشروع واليوميات معاً"
                aria-label="ربط المهمة بمشروع"
              >
                <option :value="null">🗓️ عام (يومياتي)</option>
                <option v-for="proj in liveProjectsForDaily" :key="proj.id" :value="proj.id">
                  {{ proj.icon || '📁' }} {{ proj.name }}
                </option>
              </select>

              <!-- Category Selector -->
              <select
                v-model="newDailyTaskCategory"
                class="px-2.5 py-2 sm:px-3 sm:py-3 rounded-lg sm:rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer min-h-[44px] sm:min-h-[48px]"
              >
                <option v-for="cat in dailyTaskCategories" :key="cat" :value="cat">🏷️ {{ cat }}</option>
              </select>

              <!-- Priority Selector -->
              <select
                v-model="newDailyTaskPriority"
                class="px-2.5 py-2 sm:px-3 sm:py-3 rounded-lg sm:rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer min-h-[44px] sm:min-h-[48px]"
              >
                <option value="منخفضة">🟢 منخفضة</option>
                <option value="متوسطة">🟡 متوسطة</option>
                <option value="عالية">🔴 عالية</option>
              </select>

              <!-- Optional Time Input -->
              <input
                v-model="newDailyTaskTime"
                type="time"
                class="px-2.5 py-2 sm:px-3 sm:py-3 rounded-lg sm:rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer min-h-[44px] sm:min-h-[48px]"
                title="تحديد موعد اختياري"
              />

              <!-- Quick Reminder Toggle -->
              <button
                type="button"
                @click="showQuickReminderInput = !showQuickReminderInput"
                :class="[
                  'px-2.5 py-2 sm:px-3 sm:py-3 rounded-lg sm:rounded-xl border text-xs font-bold transition flex items-center gap-1 min-h-[44px] sm:min-h-[48px] cursor-pointer',
                  showQuickReminderInput
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-amber-600'
                ]"
                title="ضبط تذكير"
              >
                <span>🔔</span>
                <span class="hidden sm:inline">تذكير</span>
              </button>

              <!-- Submit Button -->
              <button
                type="submit"
                class="px-4 py-2 sm:px-6 sm:py-3 rounded-lg sm:rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-black text-xs transition-all cursor-pointer flex items-center justify-center gap-1 shadow-md shadow-violet-600/20 active:scale-95 min-h-[44px] sm:min-h-[48px] shrink-0"
              >
                <span class="text-sm sm:text-base font-bold">+</span>
                <span>إضافة</span>
              </button>
            </div>
          </div>

          <!-- Expanded Quick Reminder Bar -->
          <div v-if="showQuickReminderInput" class="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs">
            <span class="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1">
              <span>⏰ موعد التذكير اليوم:</span>
            </span>
            <input
              v-model="newDailyTaskReminderTime"
              type="time"
              class="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-slate-900 dark:text-white font-bold"
              required
            />
            <select
              v-model="newDailyTaskReminderRepeat"
              class="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-slate-900 dark:text-white font-bold"
            >
              <option value="none">بدون تكرار (مرة واحدة)</option>
              <option value="daily">يتكرر يومياً 🔁</option>
              <option value="weekly">يتكرر أسبوعياً 🔁</option>
              <option value="monthly">يتكرر شهرياً 🔁</option>
            </select>
          </div>
        </form>
      </div>

      <!-- Daily Notes Inline Journal Editor (R2 Mobile Ergonomics & Daily Notes) -->
      <div class="relative bg-white/70 dark:bg-slate-900/70 backdrop-blur-2xl border border-white/40 dark:border-slate-800/60 shadow-xl rounded-2xl sm:rounded-3xl p-3 sm:p-5 md:p-6 overflow-hidden">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
          <div class="flex items-center gap-2">
            <h3 class="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-1.5 sm:gap-2">
              <span>📖</span>
              <span>ملاحظات اليوميات</span>
            </h3>
            <span class="text-xs font-bold text-violet-600 dark:text-violet-400">
              ({{ displayedDailyNotes.length }})
            </span>
          </div>

          <!-- Notes View Mode Toggle -->
          <div class="flex items-center gap-1 bg-slate-100/90 dark:bg-slate-800/90 p-1 rounded-xl self-start sm:self-auto">
            <button
              type="button"
              @click="notesViewMode = 'selected'"
              :class="[
                'px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer min-h-[36px] flex items-center gap-1',
                notesViewMode === 'selected'
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              ]"
            >
              <span>اليوم المحدد</span>
              <span class="text-[10px] px-1 py-0.2 rounded-full" :class="notesViewMode === 'selected' ? 'bg-white/20' : 'bg-slate-200 dark:bg-slate-700'">
                {{ savedDailyNotes.length }}
              </span>
            </button>

            <button
              type="button"
              @click="notesViewMode = 'all'"
              :class="[
                'px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer min-h-[36px] flex items-center gap-1',
                notesViewMode === 'all'
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              ]"
            >
              <span>كل الملاحظات (الأرشيف)</span>
              <span class="text-[10px] px-1 py-0.2 rounded-full" :class="notesViewMode === 'all' ? 'bg-white/20' : 'bg-slate-200 dark:bg-slate-700'">
                {{ allDailyNotes.length }}
              </span>
            </button>
          </div>
        </div>

        <!-- Search Bar for Notes (Available in All mode or if > 2 notes) -->
        <div v-if="allDailyNotes.length > 2 || notesViewMode === 'all'" class="mb-3">
          <div class="relative">
            <input
              v-model="notesSearchQuery"
              type="text"
              placeholder="🔍 ابحث في الملاحظات بالكلمات الدلالية..."
              class="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500 transition min-h-[40px]"
            />
            <button
              v-if="notesSearchQuery"
              type="button"
              @click="notesSearchQuery = ''"
              class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs p-1"
            >
              ✕
            </button>
          </div>
        </div>

        <form @submit.prevent="handleSaveDailyNote" class="space-y-2.5 sm:space-y-3">
          <div class="relative">
            <textarea
              v-model="dailyNoteInput"
              :placeholder="`اكتب ملاحظة أو خاطر سريع لسجل يوم (${formattedDateDisplay})...`"
              class="w-full px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500 transition min-h-[70px] sm:min-h-[80px] resize-none"
              required
            ></textarea>
          </div>
          
          <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <span class="text-[11px] text-slate-400 font-medium">
              تاريخ الملاحظة: <strong class="text-violet-600 dark:text-violet-400 font-bold">{{ formattedDateDisplay }}</strong>
            </span>
            <button
              type="submit"
              class="glass-fab-mobile px-4 py-2 sm:px-6 sm:py-2.5 rounded-xl text-white font-black text-xs cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px]"
            >
              <span>💬 حفظ الملاحظة</span>
            </button>
          </div>
        </form>

        <!-- Saved Notes List -->
        <div v-if="displayedDailyNotes.length > 0" class="mt-3 space-y-2 pt-3 border-t border-slate-200/60 dark:border-slate-800">
          <div
            v-for="note in displayedDailyNotes"
            :key="note.id"
            class="p-2.5 sm:p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700 flex items-start justify-between gap-2 text-xs hover:border-violet-300 dark:hover:border-violet-700 transition"
          >
            <div class="flex-1 min-w-0">
              <p class="font-semibold text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">{{ note.content }}</p>
              <div class="flex flex-wrap items-center gap-2 mt-2">
                <button
                  type="button"
                  @click="selectNoteDate(note.dateKey)"
                  class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-900/30 text-violet-600 dark:text-violet-300 hover:underline cursor-pointer flex items-center gap-1"
                  title="الانتقال لهذا التاريخ في التقويم"
                >
                  <span>📅</span>
                  <span>{{ formatNoteDate(note.dateKey) }}</span>
                </button>
                <span class="text-[10px] text-slate-400 font-medium">⏰ {{ noteTime(note.createdAt) }}</span>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                @click="handleCopyDailyNote(note.content)"
                class="p-1 rounded-lg text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer transition"
                title="نسخ نص الملاحظة" aria-label="نسخ نص الملاحظة"
              >
                📋
              </button>
              <button
                type="button"
                @click="handleDeleteDailyNote(note.id)"
                class="p-1 rounded-lg text-slate-400 hover:text-rose-500 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 cursor-pointer transition"
                title="حذف الملاحظة" aria-label="حذف الملاحظة"
              >
                🗑️
              </button>
            </div>
          </div>
        </div>

        <!-- Empty State with One-Click Archive Access -->
        <div v-else-if="notesViewMode === 'selected' && allDailyNotes.length > 0" class="mt-4 p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-center">
          <p class="text-xs text-slate-500 dark:text-slate-400 font-semibold mb-2">
            لا توجد ملاحظات مسجلة لتاريخ {{ formattedDateDisplay }}
          </p>
          <button
            type="button"
            @click="notesViewMode = 'all'"
            class="px-3 py-1.5 rounded-lg bg-violet-50 dark:bg-violet-900/30 text-violet-600 dark:text-violet-300 text-xs font-bold hover:bg-violet-100 dark:hover:bg-violet-800/40 transition cursor-pointer"
          >
            📚 استعراض جميع الملاحظات السابقة ({{ allDailyNotes.length }})
          </button>
        </div>
      </div>

      <!-- Filters & Tasks Controls -->
      <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 bg-white/50 dark:bg-slate-900/50 backdrop-blur-md p-3 sm:p-4 rounded-2xl border border-slate-200/60 dark:border-slate-800/60">
        <!-- Status Filter Pills -->
        <div class="flex items-center gap-1 sm:gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          <button
            @click="dailyTaskStatusFilter = 'all'"
            :class="[
              'px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 min-h-[44px] sm:min-h-[44px] min-w-[44px] sm:min-w-[44px] flex items-center justify-center',
              dailyTaskStatusFilter === 'all'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            ]"
          >
            الكل ({{ store.dailyTasks ? store.dailyTasks.length : 0 }})
          </button>

          <button
            @click="dailyTaskStatusFilter = 'pending'"
            :class="[
              'px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 min-h-[44px] sm:min-h-[44px] min-w-[44px] sm:min-w-[44px] flex items-center justify-center',
              dailyTaskStatusFilter === 'pending'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            ]"
          >
            المعلقة ({{ store.dailyTasks ? store.dailyTasks.filter(t => !t.completed).length : 0 }})
          </button>

          <button
            @click="dailyTaskStatusFilter = 'reminders'"
            :class="[
              'px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 min-h-[44px] sm:min-h-[44px] min-w-[44px] sm:min-w-[44px] flex items-center justify-center gap-1',
              dailyTaskStatusFilter === 'reminders'
                ? 'bg-amber-600 text-white shadow-sm shadow-amber-600/30'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            ]"
          >
            <span>🔔</span>
            <span>تذكيرات ({{ store.dailyTasks ? store.dailyTasks.filter(t => !t.completed && t.reminderAt).length : 0 }})</span>
          </button>

          <button
            @click="dailyTaskStatusFilter = 'completed'"
            :class="[
              'px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 min-h-[44px] sm:min-h-[44px] min-w-[44px] sm:min-w-[44px] flex items-center justify-center',
              dailyTaskStatusFilter === 'completed'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            ]"
          >
            المكتملة ({{ store.dailyTasks ? store.dailyTasks.filter(t => t.completed).length : 0 }})
          </button>
        </div>

        <!-- Search & Category Filter -->
        <div class="flex items-center gap-2">
          <select
            v-model="dailyTaskCategoryFilter"
            class="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold border border-slate-200 dark:border-slate-700 focus:outline-none cursor-pointer min-h-[44px] sm:min-h-[44px]"
          >
            <option value="all">كل التصنيفات</option>
            <option v-for="cat in dailyTaskCategories" :key="cat" :value="cat">{{ cat }}</option>
          </select>

          <button
            @click="isCategoryManageModalOpen = true"
            type="button"
            class="px-2 py-2 rounded-xl bg-violet-500/10 hover:bg-violet-500/20 text-violet-600 dark:text-violet-300 text-xs font-bold border border-violet-500/20 transition cursor-pointer flex items-center gap-1 shrink-0 min-h-[44px] sm:min-h-[44px]"
            title="إدارة التصنيفات" aria-label="إدارة التصنيفات"
          >
            <span>⚙️</span>
            <span class="hidden sm:inline">إدارة التصنيفات</span>
          </button>

          <input
            v-model="dailyTaskSearchQuery"
            type="text"
            placeholder="بحث في المهام والملاحظات..."
            class="flex-1 sm:flex-none px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 text-xs font-semibold border border-slate-200 dark:border-slate-700 focus:outline-none sm:w-48 min-h-[44px]"
          />
        </div>
      </div>

      <!-- Quick Category Filter Pills -->
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        <button
          type="button"
          @click="dailyTaskCategoryFilter = 'all'"
          :class="[
            'px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 flex items-center gap-1.5 border',
            dailyTaskCategoryFilter === 'all'
              ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
              : 'bg-white/70 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-800 hover:border-violet-400'
          ]"
        >
          <span>🏷️ كل التصنيفات</span>
          <span class="text-[10px] opacity-80">({{ store.dailyTasks ? store.dailyTasks.length : 0 }})</span>
        </button>

        <button
          v-for="cat in dailyTaskCategories"
          :key="'pill-' + cat"
          type="button"
          @click="dailyTaskCategoryFilter = dailyTaskCategoryFilter === cat ? 'all' : cat"
          :class="[
            'px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 flex items-center gap-1.5 border',
            dailyTaskCategoryFilter === cat
              ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
              : 'bg-white/70 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-800 hover:border-violet-400'
          ]"
        >
          <span>{{ cat }}</span>
          <span class="text-[10px] opacity-75">({{ dailyTaskCategoryCounts[cat] || 0 }})</span>
        </button>
      </div>

      <!-- Project Filter Pills + AI Daily Summary (Unified Tasks List Filter) -->
      <div v-if="liveProjectsForDaily.length > 0" class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar flex-1">
          <button
            type="button"
            @click="dailyTaskProjectFilter = 'all'"
            :class="[
              'min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border shrink-0',
              dailyTaskProjectFilter === 'all'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent shadow-sm'
                : 'bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:border-violet-400'
            ]"
          >
            📁 كل المشاريع ({{ projectTaskCountsInDaily.all }})
          </button>

          <button
            type="button"
            @click="dailyTaskProjectFilter = dailyTaskProjectFilter === 'none' ? 'all' : 'none'"
            :class="[
              'min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border shrink-0',
              dailyTaskProjectFilter === 'none'
                ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                : 'bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:border-violet-400'
            ]"
          >
            🗓️ عام ({{ projectTaskCountsInDaily.none }})
          </button>

          <button
            v-for="proj in liveProjectsForDaily"
            :key="`pf-${proj.id}`"
            type="button"
            @click="dailyTaskProjectFilter = Number(dailyTaskProjectFilter) === proj.id ? 'all' : proj.id"
            :class="[
              'min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border shrink-0',
              Number(dailyTaskProjectFilter) === proj.id
                ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                : 'bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:border-violet-400'
            ]"
          >
            {{ proj.icon || '📁' }} {{ proj.name }}
            <span class="text-[10px] opacity-80">({{ projectTaskCountsInDaily[proj.id] || 0 }})</span>
          </button>
        </div>

        <button
          type="button"
          @click="store.copyDailyAiSummary(selectedDateKey)"
          class="min-h-[34px] px-3 rounded-xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800/60 text-[11px] font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-600 hover:text-white transition cursor-pointer shrink-0"
          title="نسخ ملخص اليوم للذكاء الاصطناعي"
        >
          ملخص للـ AI ✨
        </button>
      </div>

      <!-- Unified Daily & Project Tasks List -->
      <div v-if="filteredDailyTasks.length > 0" class="space-y-2.5 sm:space-y-3">
        <div
          v-for="task in filteredDailyTasks"
          :key="task._uid || task.id"
          :draggable="!task._isProjectTask"
          @dragstart="!task._isProjectTask && handleDailyTaskDragStart($event, task)"
          @dragover="!task._isProjectTask && handleDailyTaskDragOver($event, task)"
          @dragleave="!task._isProjectTask && handleDailyTaskDragLeave(task)"
          @drop="!task._isProjectTask && handleDailyTaskDrop($event, task)"
          @dragend="handleDailyTaskDragEnd"
          :class="[
            'group relative p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 glass-card-hover',
            String(draggedDailyTaskId) === String(task.id) ? 'opacity-50 scale-[0.99]' : '',
            String(dragOverDailyTaskId) === String(task.id) ? 'border-violet-500 ring-2 ring-violet-500/25 -translate-y-0.5' : '',
            task.completed
              ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-900/40 opacity-80'
              : 'bg-white dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md'
          ]"
        >
          <!-- Primary Content: Drag Handle (desktop), Checkbox, Full-Width Title, Pills & Note -->
          <div class="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1 w-full">
            <!-- Drag Handle (Desktop only) -->
            <div
              class="hidden sm:block pt-1 text-slate-300 dark:text-slate-600 hover:text-violet-500 dark:hover:text-violet-400 cursor-grab active:cursor-grabbing shrink-0 select-none transition"
              title="اسحب لإعادة الترتيب"
              aria-label="اسحب لإعادة الترتيب"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M7 4a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm0 6a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm-1.5 7.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm9-13.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm0 6a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm-1.5 7.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z" />
              </svg>
            </div>

            <!-- Custom Checkbox Button -->
            <button
              @click="handleToggleUnifiedTask(task)"
              :class="[
                'w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all duration-300 shrink-0 cursor-pointer min-h-[44px] min-w-[44px] -m-1.5 p-1.5',
                task.completed
                  ? 'bg-emerald-500 border-emerald-500 text-white shadow-sm shadow-emerald-500/30'
                  : 'border-slate-300 dark:border-slate-600 hover:border-violet-500 text-transparent'
              ]"
              title="تغيير حالة الإنجاز" aria-label="تغيير حالة الإنجاز"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 stroke-[3]" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </button>

            <div class="min-w-0 flex-1 space-y-2">
              <!-- Task Title (Full readable width on mobile) -->
              <div
                @dblclick="openEditDailyTaskModal(task)"
                :class="[
                  'text-[15px] sm:text-base font-extrabold tracking-tight transition-all leading-relaxed break-words',
                  task.completed
                    ? 'line-through text-slate-400 dark:text-slate-500'
                    : 'text-slate-900 dark:text-white'
                ]"
              >
                {{ task.title }}
              </div>

              <!-- Metadata Pills (Project, Category, Priority, Time) -->
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <!-- Linked Project Pill (if project task) -->
                <button
                  v-if="task._isProjectTask"
                  type="button"
                  @click.stop="store.openProjectWall(task.projectId, 'tasks')"
                  class="px-2.5 py-0.5 rounded-lg bg-indigo-600/10 hover:bg-indigo-600 hover:text-white text-indigo-700 dark:text-indigo-300 border border-indigo-500/25 transition cursor-pointer flex items-center gap-1"
                  title="فتح بورد المشروع"
                >
                  <span>{{ task.projectIcon || '📁' }}</span>
                  <span>{{ task.projectName }}</span>
                </button>

                <!-- Category Pill (click to filter) -->
                <button
                  type="button"
                  @click.stop="dailyTaskCategoryFilter = dailyTaskCategoryFilter === (task.category || 'عام') ? 'all' : (task.category || 'عام')"
                  class="px-2.5 py-0.5 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-500/20 transition cursor-pointer"
                  title="تصفية حسب هذا التصنيف"
                >
                  🏷️ {{ task.category || 'عام' }}
                </button>

                <!-- Priority Pill -->
                <span
                  :class="[
                    'px-2 py-0.5 rounded-lg border',
                    task.priority === 'عالية' ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20' :
                    task.priority === 'منخفضة' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' :
                    'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                  ]"
                >
                  {{ task.priority === 'عالية' ? '🔴 عالية' : task.priority === 'منخفضة' ? '🟢 منخفضة' : '🟡 متوسطة' }}
                </span>

                <!-- Optional Due Time -->
                <span v-if="task.dueTime" class="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 flex items-center gap-1">
                  ⏰ {{ task.dueTime }}
                </span>

                <!-- Active Reminder Badge -->
                <button
                  v-if="task.reminderAt"
                  @click.stop="openReminderModal(task)"
                  type="button"
                  class="px-2.5 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1 font-bold hover:bg-amber-500/25 transition cursor-pointer"
                  title="تعديل موعد التذكير"
                >
                  <span class="animate-pulse">🔔</span>
                  <span>{{ formatReminderDisplay(task) }}</span>
                </button>
              </div>

              <!-- Optional Task Note Preview -->
              <div
                v-if="task.notes"
                @click.stop="openEditDailyTaskModal(task)"
                class="px-3 py-2 rounded-xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-800/40 text-xs text-slate-700 dark:text-slate-300 font-medium whitespace-pre-line cursor-pointer hover:bg-amber-50 dark:hover:bg-amber-950/35 transition flex items-start gap-2 leading-relaxed"
                title="انقر لتعديل الملاحظة"
              >
                <span class="shrink-0">📝</span>
                <span class="line-clamp-3">{{ task.notes }}</span>
              </div>
              <!-- Subtasks under Unified Task -->
              <SubtasksList
                :subtasks="task.subtasks || []"
                @add="(t) => task._isProjectTask ? store.addProjectTaskSubtask(task.id, t) : store.addDailyTaskSubtask(task.id, t)"
                @toggle="(sid) => task._isProjectTask ? store.toggleProjectTaskSubtask(task.id, sid) : store.toggleDailyTaskSubtask(task.id, sid)"
                @delete="(sid) => task._isProjectTask ? store.deleteProjectTaskSubtask(task.id, sid) : store.deleteDailyTaskSubtask(task.id, sid)"
              />
            </div>
          </div>

          <!-- Actions Bar (Clean bottom strip on mobile, inline on desktop) -->
          <div class="flex items-center justify-between sm:justify-end gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800/70 w-full sm:w-auto shrink-0">
            <!-- Mobile Touch Reorder Pill -->
            <div class="flex sm:hidden items-center gap-1 bg-slate-100/80 dark:bg-slate-800/80 rounded-xl p-0.5 border border-slate-200/60 dark:border-slate-700/60">
              <button
                @click.stop="moveDailyTaskByOffset(task.id, -1)"
                type="button"
                class="min-h-[44px] min-w-[44px] rounded-lg text-slate-500 hover:text-violet-600 hover:bg-white dark:hover:bg-slate-700 flex items-center justify-center text-xs font-extrabold cursor-pointer transition"
                title="نقل لأعلى" aria-label="نقل لأعلى"
              >▲</button>
              <div class="w-px h-4 bg-slate-200 dark:bg-slate-700"></div>
              <button
                @click.stop="moveDailyTaskByOffset(task.id, 1)"
                type="button"
                class="min-h-[44px] min-w-[44px] rounded-lg text-slate-500 hover:text-violet-600 hover:bg-white dark:hover:bg-slate-700 flex items-center justify-center text-xs font-extrabold cursor-pointer transition"
                title="نقل لأسفل" aria-label="نقل لأسفل"
              >▼</button>
            </div>

            <div class="flex items-center gap-1">
              <!-- Edit & Note Button -->
              <button
                @click.stop="openEditDailyTaskModal(task)"
                type="button"
                :class="[
                  'px-2.5 sm:px-2 py-1.5 rounded-xl transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 text-xs font-bold',
                  task.notes
                    ? 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-950/60 border border-violet-200/60 dark:border-violet-800/40'
                    : 'text-slate-500 dark:text-slate-400 bg-slate-50 sm:bg-transparent dark:bg-slate-800/50 sm:dark:bg-transparent hover:text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/30'
                ]"
                title="تعديل المهمة وإضافة ملاحظة" aria-label="تعديل المهمة وإضافة ملاحظة"
              >
                <span>✏️</span>
                <span class="sm:hidden">{{ task.notes ? 'نوت' : 'تعديل' }}</span>
              </button>

              <!-- Set Reminder Button (if not already set) -->
              <button
                v-if="!task.reminderAt"
                @click.stop="openReminderModal(task)"
                type="button"
                class="p-2 rounded-xl text-slate-400 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="ضبط تذكير" aria-label="ضبط تذكير"
              >
                🔔
              </button>

              <!-- Delete Button -->
              <button
                @click="handleDeleteUnifiedTask(task)"
                class="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="حذف المهمة" aria-label="حذف المهمة"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-else class="text-center py-10 sm:py-12 bg-white/40 dark:bg-slate-900/40 backdrop-blur-md rounded-2xl sm:rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 p-4">
        <div class="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-2 sm:mb-3 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center text-xl sm:text-2xl">
          📝
        </div>
        <h3 class="text-sm sm:text-base font-black text-slate-800 dark:text-slate-200">لا توجد تاسكات يومية هنا حالياً</h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">أضف مهمة جديدة من الشريط العلوي لسجل اليوميات</p>
      </div>

    </div>
    <!-- End Daily Tasks / Journal Tab View -->

    <!-- Ideas Tab View (أفكاري) -->
    <div v-if="activeTab === 'ideas'">
      <IdeasBoard />
    </div>
    <!-- End Ideas Tab View -->

    <!-- Challenges Tab View (التحديات) -->
    <div v-if="activeTab === 'challenges'">
      <ChallengesBoard />
    </div>
    <!-- End Challenges Tab View -->

    <!-- Micro Floating Action Button (Micro-FAB) -->
    <button
      @click="isAddModalOpen = true"
      class="fixed above-nav left-4 z-float md:hidden w-11 h-11 min-h-[44px] min-w-[44px] rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-lg flex items-center justify-center text-xl font-bold active:scale-95 transition-all micro-fab cursor-pointer"
      title="إضافة جديدة" aria-label="إضافة جديدة"
    >
      +
    </button>

    <!-- 1. Bottom Sheet: Add New Habit -->
    <MobileBottomSheet 
      :isOpen="isAddModalOpen" 
      @close="isAddModalOpen = false"
      title="إضافة عادة جديدة"
      icon="✨"
      maxWidth="max-w-md"
    >
      <form @submit.prevent="submitNewHabit" class="space-y-4 sm:space-y-5">
        <!-- Title -->
        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">اسم العادة</label>
          <input 
            v-model="customForm.title"
            type="text"
            placeholder="مثلاً: شرب ماء، قراءة، ممارسة الرياضة..."
            required
            class="w-full px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold focus:ring-2 focus:ring-violet-500 outline-none"
          />
        </div>

        <!-- Category Picker -->
        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">التصنيف</label>
          <div class="flex items-center gap-2 flex-wrap">
            <button 
              v-for="cat in presetCategories" 
              :key="cat"
              type="button"
              @click="customForm.category = cat"
              :class="[
                'px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer min-h-[44px] sm:min-h-[44px] flex items-center justify-center',
                customForm.category === cat 
                  ? 'bg-violet-600 text-white border-violet-600 shadow-sm' 
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              ]"
            >
              {{ cat }}
            </button>
          </div>
        </div>

        <!-- Emoji Picker -->
        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">الأيقونة</label>
          <div class="flex items-center gap-2 flex-wrap">
            <button 
              v-for="e in presetEmojis" 
              :key="e"
              type="button"
              @click="customForm.icon = e"
              :class="[
                'w-10 h-10 sm:w-11 sm:h-11 min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl text-lg flex items-center justify-center border transition cursor-pointer',
                customForm.icon === e ? 'bg-violet-600 text-white border-violet-600 shadow-md scale-110' : 'bg-slate-100 dark:bg-slate-800 border-transparent'
              ]"
            >
              {{ e }}
            </button>
          </div>
        </div>

        <!-- Color Picker -->
        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">اللون المميز</label>
          <div class="flex items-center gap-2.5 flex-wrap">
            <button 
              v-for="c in presetColors" 
              :key="c.value"
              type="button"
              @click="customForm.color = c.value"
              :class="[
                'w-10 h-10 sm:w-11 sm:h-11 min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl bg-gradient-to-tr border-2 transition cursor-pointer',
                c.value,
                customForm.color === c.value ? 'border-white dark:border-slate-900 ring-2 ring-violet-500 scale-110' : 'border-transparent opacity-80'
              ]"
              :title="c.label" aria-label="c.label"
            ></button>
          </div>
        </div>

        <!-- Days Frequency Picker Grid -->
        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">أيام التكرار الأسبوعية</label>
          <div class="grid grid-cols-7 gap-1 text-center">
            <button 
              v-for="day in weekDayLabels"
              :key="day.id"
              type="button"
              @click="toggleFormDay(day.id)"
              :class="[
                'py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer min-h-[44px] sm:min-h-[44px] w-full min-w-0 h-10 sm:h-11 flex items-center justify-center',
                customForm.frequency.includes(day.id)
                  ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-transparent'
              ]"
            >
              {{ day.short }}
            </button>
          </div>
          <span class="text-[10.5px] text-slate-400 mt-1.5 block">اختر الأيام التي ترغب بالتكرار فيها (محدد {{ customForm.frequency.length }} أيام)</span>
        </div>

        <div class="pt-3">
          <button 
            type="submit" 
            class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-extrabold text-sm shadow-lg shadow-violet-600/30 transition cursor-pointer hover:scale-[1.02] min-h-[44px] flex items-center justify-center"
          >
            حفظ العادة
          </button>
        </div>
      </form>
    </MobileBottomSheet>

    <!-- 2. Bottom Sheet: Habit Stats & Overview Drawer -->
    <MobileBottomSheet 
      :isOpen="isStatsDrawerOpen" 
      @close="closeStatsDrawer"
      drawerMode
      title="إحصائيات وتقويم العادة"
      icon="📊"
      maxWidth="max-w-md"
    >
      <div v-if="activeHabitForStats" class="text-center relative">
        <!-- Top Glow -->
        <div class="w-32 h-32 bg-violet-500/15 rounded-full blur-2xl absolute top-0 right-1/2 translate-x-1/2 pointer-events-none"></div>

        <!-- Habit Icon Badge Header -->
        <div 
          :class="[
            'w-20 h-20 rounded-3xl mx-auto mt-2 mb-4 flex items-center justify-center text-4xl shadow-xl bg-gradient-to-tr text-white animate-bounce-slow',
            activeHabitForStats.color || 'from-violet-500 to-indigo-500'
          ]"
        >
          {{ activeHabitForStats.icon || '⭐' }}
        </div>

        <h3 class="text-xl font-black text-slate-900 dark:text-white mb-1">
          {{ activeHabitForStats.title }}
        </h3>

        <!-- Level Badge -->
        <div class="inline-block px-4 py-1.5 rounded-full bg-gradient-to-r text-white text-xs font-black shadow-md mb-6 animate-pulse"
             :class="getStreakBadgeInfo(getHabitStreak(activeHabitForStats)).color">
          {{ getStreakBadgeInfo(getHabitStreak(activeHabitForStats)).title }}
        </div>

        <!-- Animated Flame Streak Counter -->
        <div class="bg-gradient-to-b from-slate-50 to-amber-50/40 dark:from-slate-800 dark:to-amber-950/20 rounded-3xl p-5 border border-amber-200/50 dark:border-amber-900/30 mb-6 shadow-inner relative overflow-hidden">
          <div class="text-5xl mb-2 animate-pulse">🔥</div>
          
          <div class="text-4xl font-black text-amber-500 tracking-tight mb-1">
            {{ getHabitStreak(activeHabitForStats) }} <span class="text-lg font-bold text-slate-600 dark:text-slate-300">أيام</span>
          </div>

          <p class="text-xs font-extrabold text-slate-500 dark:text-slate-400">
            سلسلة إنجاز متواصلة بدون انقطاع 🎉
          </p>
        </div>

        <!-- Circular Completion Gauge -->
        <div class="flex items-center justify-around bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/60 dark:border-slate-800 mb-6">
          <div class="relative w-20 h-20 flex items-center justify-center">
            <svg class="w-full h-full transform -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
              <path class="text-slate-200 dark:text-slate-700" stroke-width="3.5" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
              <path 
                class="text-violet-500 transition-all duration-1000 ease-out" 
                :stroke-dasharray="`${activeHabitCompletionPercentage}, 100`"
                stroke-width="3.5" 
                stroke-linecap="round" 
                stroke="currentColor" 
                fill="none" 
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" 
              />
            </svg>
            <span class="absolute text-xs font-black text-slate-900 dark:text-white">%{{ activeHabitCompletionPercentage }}</span>
          </div>

          <div class="text-right">
            <span class="text-xs font-bold text-slate-400 block">نسبة الالتزام بالشهر</span>
            <span class="text-sm font-black text-slate-900 dark:text-white mt-0.5 block">
              {{ currentMonthDays.filter(d => d.completed).length }} / {{ currentMonthDays.length }} يوم مكتمل
            </span>
            <span class="text-[10px] text-emerald-500 font-extrabold block mt-1">حافظ على الإنجاز 🚀</span>
          </div>
        </div>

        <!-- Monthly Calendar Heatmap Grid -->
        <div class="text-right mb-6">
          <h5 class="text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">تقويم إنجاز هذا الشهر:</h5>
          <div class="grid grid-cols-7 gap-1.5 text-center">
            <div 
              v-for="item in currentMonthDays" 
              :key="item.dateKey"
              :class="[
                'h-7 rounded-lg flex items-center justify-center text-[10px] font-black transition-all min-w-0',
                item.completed
                  ? 'bg-emerald-500 text-white shadow-sm scale-105'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
              ]"
            >
              {{ item.dayNum }}
            </div>
          </div>
        </div>

        <!-- Action Row inside Stats Drawer: Full Details link & Close -->
        <div class="space-y-2.5">
          <button 
            @click="openHabitDetail(activeHabitForStats); closeStatsDrawer()"
            class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
          >
            <span>الانتقال للتفاصيل الكاملة والمهام الفرعية ↗</span>
          </button>

          <button 
            @click="closeStatsDrawer"
            class="w-full py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition cursor-pointer min-h-[44px]"
          >
            متابعة التحدي 💪
          </button>
        </div>
      </div>
    </MobileBottomSheet>

    <!-- 3. Bottom Sheet: Quick Habit Detail Preview -->
    <MobileBottomSheet 
      :isOpen="isQuickDetailOpen" 
      @close="closeQuickDetail"
      title="معاينة العادة"
      icon="🔍"
      maxWidth="max-w-md"
    >
      <div v-if="quickDetailHabit" class="space-y-5 text-right">
        
        <!-- Hero Row (Icon, Title, Category, Streak & Level) -->
        <div class="flex items-center gap-3.5 bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
          <div 
            :class="[
              'w-14 h-14 rounded-2xl flex items-center justify-center text-3xl shadow-md bg-gradient-to-tr text-white shrink-0',
              quickDetailHabit.color || 'from-violet-500 to-indigo-500'
            ]"
          >
            {{ quickDetailHabit.icon || '⭐' }}
          </div>

          <div class="min-w-0 flex-1">
            <h4 class="text-base font-black text-slate-900 dark:text-white truncate">
              {{ quickDetailHabit.title }}
            </h4>

            <div class="flex items-center gap-1.5 flex-wrap mt-1">
              <span class="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {{ quickDetailHabit.category || 'عادات يومية' }}
              </span>

              <span class="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                🔥 {{ getHabitStreak(quickDetailHabit) }} يوم
              </span>
            </div>
          </div>
        </div>

        <!-- Today's Status & Quick Action Button -->
        <div class="flex items-center justify-between p-4 rounded-2xl bg-gradient-to-r from-violet-500/10 to-indigo-500/10 border border-violet-500/20">
          <div>
            <span class="text-xs font-extrabold text-slate-700 dark:text-slate-300 block">حالة اليوم</span>
            <span :class="['text-xs font-black mt-0.5 block', quickDetailHabit.logs?.[selectedDateKey]?.completed ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400']">
              {{ quickDetailHabit.logs?.[selectedDateKey]?.completed ? 'مكتملة بنجاح 🎉' : 'غير مكتملة بعد ⏳' }}
            </span>
          </div>

          <button 
            @click="handleToggleHabit(quickDetailHabit, selectedDateKey)"
            :class="[
              'px-5 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer shadow-md min-h-[44px] flex items-center justify-center gap-1.5',
              quickDetailHabit.logs?.[selectedDateKey]?.completed
                ? 'bg-emerald-500 text-white shadow-emerald-500/30'
                : 'bg-violet-600 hover:bg-violet-500 text-white shadow-violet-600/30'
            ]"
          >
            <span>{{ quickDetailHabit.logs?.[selectedDateKey]?.completed ? '✓ مكتملة' : '+ تسجيل الإنجاز' }}</span>
          </button>
        </div>

        <!-- Subtasks Checklist Preview -->
        <div class="bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div class="flex items-center justify-between">
            <h5 class="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <span>📋</span> قائمة المهام الفرعية
            </h5>
            <span class="text-[11px] font-black text-violet-600 dark:text-violet-400">
              {{ quickDetailHabit.checklist?.filter(c => c.completed).length || 0 }} / {{ quickDetailHabit.checklist?.length || 0 }}
            </span>
          </div>

          <!-- Preview checklist items (up to 3) -->
          <div v-if="quickDetailHabit.checklist && quickDetailHabit.checklist.length > 0" class="space-y-1.5">
            <div 
              v-for="item in quickDetailHabit.checklist.slice(0, 3)" 
              :key="item.id"
              @click="store.toggleHabitChecklistItem(quickDetailHabit.id, item.id)"
              class="flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 cursor-pointer min-h-[44px]"
            >
              <div :class="['w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-black border', item.completed ? 'bg-emerald-500 text-white border-emerald-500' : 'border-slate-300 dark:border-slate-600']">
                <span v-if="item.completed">✓</span>
              </div>
              <span :class="['text-xs font-bold truncate flex-1', item.completed ? 'line-through opacity-60' : 'text-slate-800 dark:text-slate-200']">
                {{ item.title }}
              </span>
            </div>
            <div v-if="quickDetailHabit.checklist.length > 3" class="text-[11px] font-bold text-slate-400 text-center pt-1">
              + {{ quickDetailHabit.checklist.length - 3 }} عناصر أخرى في التفاصيل الكاملة
            </div>
          </div>
          <div v-else class="text-[11px] text-slate-400 font-semibold text-center py-2">
            لا توجد مهام فرعية مضافة بعد.
          </div>
        </div>

        <!-- Notes Preview -->
        <div class="bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-2">
          <div class="flex items-center justify-between">
            <h5 class="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <span>📝</span> الملاحظات واليوميات
            </h5>
            <span class="text-[11px] font-bold text-slate-400">
              {{ quickDetailHabit.notesList?.length || 0 }} ملاحظة
            </span>
          </div>

          <div v-if="quickDetailHabit.notesList && quickDetailHabit.notesList.length > 0" class="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200/60 dark:border-slate-800 truncate">
            "{{ quickDetailHabit.notesList[0].content }}"
          </div>
          <div v-else class="text-[11px] text-slate-400 font-semibold text-center py-1">
            لا توجد ملاحظات مدونة بعد.
          </div>
        </div>

        <!-- Action Buttons Row -->
        <div class="pt-2 space-y-2">
          <button 
            @click="openHabitDetail(quickDetailHabit); closeQuickDetail()"
            class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-extrabold text-xs shadow-lg shadow-violet-600/30 transition cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
          >
            <span>عرض التفاصيل الكاملة والتعديل ↗</span>
          </button>

          <div class="flex items-center gap-2">
            <button 
              @click="openStatsDrawer(quickDetailHabit); closeQuickDetail()"
              class="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition cursor-pointer min-h-[44px] flex items-center justify-center gap-1.5"
            >
              <span>📊</span>
              <span>الإحصائيات</span>
            </button>

            <button 
              @click="confirmDeleteHabit(quickDetailHabit); closeQuickDetail()"
              class="px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 font-bold text-xs transition cursor-pointer min-h-[44px] flex items-center justify-center gap-1"
            >
              <span>🗑️</span>
              <span>حذف</span>
            </button>
          </div>
        </div>

      </div>
    </MobileBottomSheet>

    <!-- 3. Bottom Sheet: Category Management Modal -->
    <MobileBottomSheet 
      :isOpen="isCategoryManageModalOpen" 
      @close="isCategoryManageModalOpen = false"
      title="إدارة وتخصيص التصنيفات"
      icon="🏷️"
      maxWidth="max-w-md"
    >
      <div class="space-y-6">
        <!-- Quick Category Creation Form -->
        <form @submit.prevent="handleAddCategory" class="space-y-3">
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300">إضافة تصنيف جديد</label>
          <div class="flex items-center gap-2">
            <input
              v-model="newCategoryInput"
              type="text"
              placeholder="مثلاً: سفر، ميزانية، تسوق..."
              class="flex-1 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold focus:ring-2 focus:ring-violet-500 outline-none"
              required
            />
            <button
              type="submit"
              class="px-5 py-3 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs shadow-md transition cursor-pointer min-h-[44px] shrink-0"
            >
              + إضافة
            </button>
          </div>
        </form>

        <!-- Existing Categories List -->
        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-3">التصنيفات المتاحة حالياً</label>
          <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
            <div
              v-for="cat in store.dailyTaskCategories"
              :key="cat"
              class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-3"
            >
              <div class="flex items-center gap-2">
                <span class="w-7 h-7 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center text-xs font-black">
                  🏷️
                </span>
                <span class="text-sm font-extrabold text-slate-900 dark:text-white">{{ cat }}</span>
                <span v-if="cat === 'عام'" class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">افتراضي</span>
              </div>

              <button
                v-if="cat !== 'عام'"
                @click="handleDeleteCategory(cat)"
                class="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="حذف التصنيف" aria-label="حذف التصنيف"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </MobileBottomSheet>

    <!-- 4. Bottom Sheet: Edit Daily Task & Note Modal -->
    <MobileBottomSheet
      :isOpen="isEditDailyTaskModalOpen"
      @close="isEditDailyTaskModalOpen = false"
      title="تعديل المهمة والملاحظات"
      icon="✏️"
      maxWidth="max-w-lg"
    >
      <form v-if="editingDailyTask" @submit.prevent="saveEditedDailyTask" class="space-y-4">
        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">عنوان المهمة *</label>
          <input
            v-model="editTaskForm.title"
            type="text"
            required
            placeholder="عنوان المهمة..."
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-violet-500"
          />
        </div>

        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">ملاحظة / نوت على المهمة 📝</label>
          <textarea
            v-model="editTaskForm.notes"
            rows="4"
            placeholder="أضف تفاصيل، روابط، أو ملاحظات خاصة بهذه المهمة..."
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs sm:text-sm font-medium border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-violet-500 resize-y"
          ></textarea>
        </div>

        <!-- Linked Project Selector inside Edit Modal (Move / Assign Project) -->
        <div v-if="liveProjectsForDaily.length > 0">
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">المشروع المرتبط 📁</label>
          <select
            v-model="editTaskForm.projectId"
            class="w-full px-3.5 py-2.5 rounded-xl bg-violet-50/70 dark:bg-violet-950/40 text-violet-900 dark:text-violet-200 text-xs sm:text-sm font-bold border border-violet-200 dark:border-violet-800/60 focus:outline-none focus:border-violet-500 cursor-pointer"
          >
            <option :value="null">🗓️ عام (بدون مشروع - يومياتي فقط)</option>
            <option v-for="proj in liveProjectsForDaily" :key="'edit-proj-' + proj.id" :value="proj.id">
              {{ proj.icon || '📁' }} {{ proj.name }}
            </option>
          </select>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">التصنيف</label>
            <select
              v-model="editTaskForm.category"
              class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 focus:outline-none cursor-pointer"
            >
              <option v-for="cat in dailyTaskCategories" :key="'edit-cat-' + cat" :value="cat">{{ cat }}</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">الأولوية</label>
            <select
              v-model="editTaskForm.priority"
              class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="عالية">🔴 عالية</option>
              <option value="متوسطة">🟡 متوسطة</option>
              <option value="منخفضة">🟢 منخفضة</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">الوقت (اختياري)</label>
            <input
              v-model="editTaskForm.dueTime"
              type="time"
              class="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 focus:outline-none"
            />
          </div>
        </div>

        <div class="flex items-center gap-2 pt-2">
          <button
            type="submit"
            class="flex-1 py-2.5 rounded-xl bg-gradient-to-l from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-extrabold text-xs sm:text-sm transition cursor-pointer shadow-md shadow-violet-500/20"
          >
            حفظ التعديلات
          </button>
          <button
            type="button"
            @click="isEditDailyTaskModalOpen = false"
            class="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs sm:text-sm transition cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      </form>
    </MobileBottomSheet>

    <!-- 5. Bottom Sheet: Reminder Setup Modal -->
    <MobileBottomSheet 
      :isOpen="isReminderModalOpen" 
      @close="isReminderModalOpen = false"
      :title="activeReminderTask ? `تذكير بمهمة: ${activeReminderTask.title}` : 'ضبط تذكير المهمة'"
      icon="⏰"
      maxWidth="max-w-md"
    >
      <div v-if="activeReminderTask" class="space-y-4 sm:space-y-5">
        <!-- Quick Presets -->
        <div>
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">خيارات سريعة</label>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
            <button
              type="button"
              @click="applyReminderPreset('1hr')"
              class="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-violet-500/15 hover:text-violet-600 dark:hover:text-violet-400 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 min-h-[44px]"
            >
              <span>⏳ بعد ساعة</span>
            </button>
            <button
              type="button"
              @click="applyReminderPreset('tonight')"
              class="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-violet-500/15 hover:text-violet-600 dark:hover:text-violet-400 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 min-h-[44px]"
            >
              <span>🌙 مساء اليوم</span>
            </button>
            <button
              type="button"
              @click="applyReminderPreset('tomorrow_morning')"
              class="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-violet-500/15 hover:text-violet-600 dark:hover:text-violet-400 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 min-h-[44px]"
            >
              <span>☀️ صباح الغد</span>
            </button>
            <button
              type="button"
              @click="applyReminderPreset('next_week')"
              class="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-violet-500/15 hover:text-violet-600 dark:hover:text-violet-400 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 min-h-[44px]"
            >
              <span>📅 الأسبوع القادم</span>
            </button>
          </div>
        </div>

        <form @submit.prevent="handleSaveReminder" class="space-y-4">
          <!-- Date & Time Row -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">تاريخ التذكير</label>
              <input
                v-model="reminderForm.date"
                type="date"
                class="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs sm:text-sm font-bold focus:ring-2 focus:ring-violet-500 outline-none min-h-[44px]"
                required
              />
            </div>
            <div>
              <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">وقت التنبيه</label>
              <input
                v-model="reminderForm.time"
                type="time"
                class="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs sm:text-sm font-bold focus:ring-2 focus:ring-violet-500 outline-none min-h-[44px]"
                required
              />
            </div>
          </div>

          <!-- Recurrence / Repeat Frequency -->
          <div>
            <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">تكرار التذكير (تاريخ متجدد)</label>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
              <button
                type="button"
                @click="reminderForm.repeat = 'none'"
                :class="[
                  'px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer min-h-[44px] flex items-center justify-center',
                  reminderForm.repeat === 'none'
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                ]"
              >
                مرة واحدة
              </button>
              <button
                type="button"
                @click="reminderForm.repeat = 'daily'"
                :class="[
                  'px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer min-h-[44px] flex items-center justify-center gap-1',
                  reminderForm.repeat === 'daily'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                ]"
              >
                <span>🔁</span>
                <span>يومي</span>
              </button>
              <button
                type="button"
                @click="reminderForm.repeat = 'weekly'"
                :class="[
                  'px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer min-h-[44px] flex items-center justify-center gap-1',
                  reminderForm.repeat === 'weekly'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                ]"
              >
                <span>🔁</span>
                <span>أسبوعي</span>
              </button>
              <button
                type="button"
                @click="reminderForm.repeat = 'monthly'"
                :class="[
                  'px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer min-h-[44px] flex items-center justify-center gap-1',
                  reminderForm.repeat === 'monthly'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                ]"
              >
                <span>🔁</span>
                <span>شهري</span>
              </button>
            </div>
          </div>

          <!-- Info Alert -->
          <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-start gap-2">
            <span class="text-sm">🔔</span>
            <span>سيتم إرسال إشعار في مركز الإشعارات وإشعار منبثق على جهازك عند حلول الوقت المحدد، ويتجدد تلقائياً عند اختيار التكرار.</span>
          </div>

          <!-- Modal Actions -->
          <div class="flex items-center justify-between gap-3 pt-3 border-t border-slate-200/60 dark:border-slate-800">
            <button
              v-if="activeReminderTask.reminderAt"
              type="button"
              @click="handleRemoveReminder(activeReminderTask.id)"
              class="px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 text-xs font-bold transition cursor-pointer min-h-[44px] flex items-center justify-center gap-1"
            >
              <span>🗑️</span>
              <span>إلغاء التذكير</span>
            </button>
            <div v-else></div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="isReminderModalOpen = false"
                class="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-200 transition cursor-pointer min-h-[44px]"
              >
                إلغاء
              </button>
              <button
                type="submit"
                class="px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-black hover:from-violet-500 hover:to-indigo-500 shadow-md shadow-violet-600/20 transition cursor-pointer min-h-[44px] flex items-center gap-1.5"
              >
                <span>💾</span>
                <span>حفظ التذكير</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </MobileBottomSheet>

  </div>
</template>

<style scoped>
@keyframes fall {
  0% { transform: translateY(0) rotate(0deg); opacity: 1; }
  100% { transform: translateY(100vh) rotate(360deg); opacity: 0; }
}
.animate-fall {
  animation: fall linear forwards;
}

@keyframes bounceSlow {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
.animate-bounce-slow {
  animation: bounceSlow 3s ease-in-out infinite;
}
</style>
