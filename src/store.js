import { reactive, watch } from 'vue'
import { initEcho, disconnectEcho, getSocketId } from './echo.js'

// Dedup/throttle: prevents the same load function from firing twice within 2 seconds
// This eliminates duplicate fetches when local code + Pusher event both trigger reload
const _loadTimestamps = {}
function shouldSkipLoad(key, cooldownMs = 2000) {
  const now = Date.now()
  if (_loadTimestamps[key] && (now - _loadTimestamps[key]) < cooldownMs) {
    return true // skip — was called recently
  }
  _loadTimestamps[key] = now
  return false
}

export const store = reactive({
  // Connection and Authentication
  apiBase: import.meta.env.VITE_API_BASE_URL || (typeof window !== 'undefined' && window.location && window.location.origin ? `${window.location.origin}/api` : 'https://mind.zadians.com/api'),
  token: localStorage.getItem('mymind_token') || '',
  isAuthenticated: false,
  currentUser: null,

  // Application Data States
  projects: [],
  trashedProjects: [],
  projectCategories: [],
  dailyNotes: [],
  tasks: [],
  allProjectTasks: [],
  folders: [],
  projectFiles: [],
  notes: [],
  activeDocumentFolderId: null,
  notifications: [],
  toasts: [],
  confirmDialog: null,
  _confirmResolver: null,
  isLoadingData: false,
  messages: [],
  emailQueue: [],
  batchedEmails: [],
  globalStatuses: ['بانتظار البدء', 'قيد العمل', 'تحت المراجعة', 'مكتمل'],
  projectTemplates: [],
  taskTemplates: [],
  users: [],

  // Habit & Routines State (يومياتي - خاص بكل مستخدم)
  habits: [],

  // Daily Quick Tasks State (اليوميات - خاص بكل مستخدم)
  dailyTasks: [],

  // Dynamic Categories for Daily Tasks & Routines (User Scoped)
  dailyTaskCategories: ['عام', 'عمل', 'شخصي', 'صحة', 'دراسة', 'عاجل'],

  // Ideas Board State (أفكاري - خاص بكل مستخدم)
  ideas: [],

  // Dynamic Categories for Ideas Board
  ideaCategories: ['عام', 'إبداع', 'مشاريع', 'محتوى', 'شخصي', 'تسويق', 'تطوير'],

  // Challenges State (التحديات - خاص بكل مستخدم وشريكه)
  challenges: [],

  // Social Media Management State (إدارة السوشيال ميديا - خاص بكل مستخدم)
  socialAccounts: [],

  // Access Credentials Vault State (بيانات الوصول - غير مخزنة في localStorage لأمان كلمات المرور)
  accessCredentials: [],
  accessCredentialsLoading: false,
  socialPosts: [],
  socialLastSyncedAt: null,
  activeSocialProjectFilter: 'all', // 'all' | 'unassigned' | number
  socialAnalytics: {
    summary: {
      total_pages: 0,
      total_posts: 0,
      total_followers: 0,
      total_likes: 0,
      total_comments: 0,
      total_shares: 0,
      total_interactions: 0,
      average_engagement_rate: 0,
      total_reach: 0,
      total_impressions: 0,
      last_synced_at: null,
    },
    projects: [],
    pages: [],
    posts: [],
  },
  socialSettings: {
    facebook: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', webhook_verify_token: '', is_active: false },
    instagram: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', webhook_verify_token: '', is_active: false },
    youtube: { api_key: '', app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', is_active: false },
    linkedin: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', is_active: false },
  },
  socialSummary: {
    total_accounts: 0,
    total_posts: 0,
    published_posts: 0,
    scheduled_posts: 0,
    draft_posts: 0,
    failed_posts: 0,
    by_project: [],
  },
  // Navigation and UI States
  activeProjectId: null,
  activeCategoryId: null,
  activeView: 'home',
  activeProjectSection: null,
  isQuickCaptureOpen: false,
  quickCapturePrefillProjectId: null,
  isFocusMode: false,
  theme: localStorage.getItem('mymind_theme') || 'light',
  // The confetti + synthesised brass fanfare is the best-authored moment in
  // the app, and it fires on a checkbox in an open-plan office with no way
  // to stop it. Make it a choice, and honour the OS motion preference.
  celebrationsEnabled: localStorage.getItem('mymind_celebrations') !== 'off',
  isOnline: true,
  isNotificationDrawerOpen: false,
  selectedTaskIdForModal: null,
  isTaskModalOpen: false,
  prefilledTaskTitle: '',
  prefilledTaskStatus: '',
  pushPermission: 'default',
  typingCollaborators: {},

  // Layout and Inspector States
  isSidebarCollapsed: localStorage.getItem('mymind_sidebar_collapsed') === 'true',
  isInspectorOpen: false,
  activeInspectorTaskId: null,

  // Layout & Inspector Actions
  toggleSidebar() {
    this.isSidebarCollapsed = !this.isSidebarCollapsed
    localStorage.setItem('mymind_sidebar_collapsed', String(this.isSidebarCollapsed))
  },

  openTaskInspector(taskId) {
    this.activeInspectorTaskId = taskId
    this.isInspectorOpen = true
  },

  closeTaskInspector() {
    this.isInspectorOpen = false
    this.activeInspectorTaskId = null
  },

  askConfirm(options = {}) {
    const opts = typeof options === 'string'
      ? { message: options }
      : options
    return new Promise((resolve) => {
      this._confirmResolver = resolve
      this.confirmDialog = {
        title: opts.title || 'تأكيد العملية',
        message: opts.message || 'هل أنت متأكد من المتابعة؟',
        confirmText: opts.confirmText || 'تأكيد',
        cancelText: opts.cancelText || 'إلغاء',
        variant: opts.variant || 'danger'
      }
    })
  },

  resolveConfirm(result) {
    const resolver = this._confirmResolver
    this.confirmDialog = null
    this._confirmResolver = null
    if (typeof resolver === 'function') {
      resolver(Boolean(result))
    }
  },

  // Check role permissions helper
  hasPermission(permissionSlug) {
    if (!this.currentUser || !this.currentUser.role) return false
    // Admin has absolute control
    if (this.currentUser.role.name === 'مدير') return true
    // Otherwise check permissions slug array
    return this.currentUser.role.permissions?.some(p => p.slug === permissionSlug) || false
  },

  getAuthHeaders(customHeaders = {}) {
    const headers = { 'Accept': 'application/json', ...customHeaders }
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`
    }
    // Send socket ID so broadcast()->toOthers() excludes this browser
    const socketId = getSocketId()
    if (socketId) {
      headers['X-Socket-ID'] = socketId
    }
    return headers
  },

  // Initialize and load profile/data
  async init() {
    if (!this.token) {
      this.isAuthenticated = false
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/profile`, {
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
        this.currentUser = await res.json()
        this.isAuthenticated = true

        // Load user-scoped local cache first
        try {
          const cachedHabits = localStorage.getItem(this.getHabitsStorageKey())
          if (cachedHabits) this.habits = JSON.parse(cachedHabits)
          const cachedDailyTasks = localStorage.getItem(this.getDailyTasksStorageKey())
          if (cachedDailyTasks) this.dailyTasks = JSON.parse(cachedDailyTasks)
          const cachedIdeas = localStorage.getItem(this.getIdeasStorageKey())
          if (cachedIdeas) this.ideas = JSON.parse(cachedIdeas)
          const cachedChallenges = localStorage.getItem(this.getChallengesStorageKey())
          if (cachedChallenges) this.challenges = JSON.parse(cachedChallenges)
          const cachedSocialAccounts = localStorage.getItem(this.getSocialAccountsStorageKey())
          if (cachedSocialAccounts) this.socialAccounts = JSON.parse(cachedSocialAccounts)
          const cachedSocialPosts = localStorage.getItem(this.getSocialPostsStorageKey())
          if (cachedSocialPosts) this.socialPosts = JSON.parse(cachedSocialPosts)
          const cachedSocialSettings = localStorage.getItem(this.getSocialSettingsStorageKey())
          if (cachedSocialSettings) this.socialSettings = JSON.parse(cachedSocialSettings)
        } catch (e) {}

        this.loadDailyTaskCategories()
        await this.loadProjectCategories()
        await this.loadProjects()
        await this.loadAllProjectTasks()
        // Project-scoped data (tasks, folders, files, notes) is loaded
        // automatically by the watch(activeProjectId) at the bottom of the file
        await this.loadNotifications()
        await this.loadDigestInfo()
        await this.loadProjectTemplates()
        await this.loadTaskTemplates()
        await this.loadUsers()
        await this.loadDailyTasks()
        await this.loadDailyNotes()
        await this.loadHabits()
        await this.loadIdeas()
        await this.loadChallenges()
        await this.loadSocialAccounts()
        await this.migrateLegacyProjectSocialMeta()
        await this.loadSocialPosts()
        await this.loadSocialSettings()
        await this.loadSocialSummary()
        await this.loadAccessCredentials()
        this.startRealtimeSync()
        this._startReminderEngine()
      } else {
        // Token expired/invalid
        this.logout();
      }
    } catch (e) {
      console.error("فشل الاتصال بالخادم الرئيسي في مرحلة التحقق من الهوية", e)
    }
  },

  logout() {
    const tokenToRevoke = this.token
    if (tokenToRevoke && typeof fetch === 'function') {
      try {
        Promise.resolve(
          fetch(`${this.apiBase}/logout`, {
            method: 'POST',
            headers: {
              'Accept': 'application/json',
              'Authorization': `Bearer ${tokenToRevoke}`
            }
          })
        ).catch(() => {})
      } catch (e) {}
    }

    this.stopRealtimeSync()
    localStorage.removeItem('mymind_token')
    localStorage.removeItem('mymind_admin_token')
    localStorage.removeItem('mymind_impersonated_user_name')
    this.token = ''
    this.isAuthenticated = false
    this.currentUser = null
    this.projectCategories = []
    this.dailyTaskCategories = ['عام', 'عمل', 'شخصي', 'صحة', 'دراسة', 'عاجل']
    this.projects = []
    this.tasks = []
    this.folders = []
    this.projectFiles = []
    this.notes = []
    this.ideas = []
    this.challenges = []
    this.habits = []
    this.dailyTasks = []
    this.socialAccounts = []
    this.socialPosts = []
    this.accessCredentials = []
    this.socialLastSyncedAt = null
    this.activeSocialProjectFilter = 'all'
    this.socialAnalytics = {
      summary: {
        total_pages: 0,
        total_posts: 0,
        total_followers: 0,
        total_likes: 0,
        total_comments: 0,
        total_shares: 0,
        total_interactions: 0,
        average_engagement_rate: 0,
        total_reach: 0,
        total_impressions: 0,
        last_synced_at: null,
      },
      projects: [],
      pages: [],
      posts: [],
    }
    this.socialSettings = {
      facebook: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', webhook_verify_token: '', is_active: false },
      instagram: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', webhook_verify_token: '', is_active: false },
      youtube: { api_key: '', app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', is_active: false },
      linkedin: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', is_active: false },
    }
    this.socialSummary = {
      total_accounts: 0,
      total_posts: 0,
      published_posts: 0,
      scheduled_posts: 0,
      draft_posts: 0,
      failed_posts: 0,
      by_project: [],
    }
    this.activeDocumentFolderId = null
    this.notifications = []
    this.trashedProjects = []
    this.dailyNotes = []
    this.toasts = []
  },

  // Load Project Categories
  async loadProjectCategories(force = false) {
    if (!force && shouldSkipLoad('projectCategories')) return
    try {
      const res = await fetch(`${this.apiBase}/project-categories`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        this.projectCategories = await res.json()
        // Auto-select first category if none active
        if (this.projectCategories.length > 0 && !this.activeCategoryId) {
          this.activeCategoryId = null // null = show all
        }
      }
    } catch (e) {
      console.error("فشل تحميل تصنيفات المشاريع", e)
    }
  },

  // Create Project Category
  async createProjectCategory(name, description = '', color = '#8b5cf6', icon = '📂') {
    try {
      if (!this.token) {
        const localCat = {
          id: Date.now(),
          name,
          description,
          color,
          icon,
          projects_count: 0
        }
        this.projectCategories.push(localCat)
        this.addNotification('تصنيف جديد', `تم إنشاء التصنيف "${name}" بنجاح.`)
        return localCat
      }

      const res = await fetch(`${this.apiBase}/project-categories`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name, description, color, icon })
      })
      if (res.ok) {
        const newCat = await res.json()
        const idx = this.projectCategories.findIndex(c => c.id === newCat.id)
        if (idx === -1) {
          this.projectCategories.push(newCat)
        } else {
          this.projectCategories[idx] = newCat
        }
        await this.loadProjectCategories(true)
        this.addNotification('تصنيف جديد', `تم إنشاء التصنيف "${name}" بنجاح.`)
        return newCat
      } else {
        const err = await res.json().catch(() => ({}))
        console.error("فشل إنشاء التصنيف:", err)
        this.addNotification('تنبيه', err.message || 'فشل في إنشاء التصنيف، يرجى المحاولة لاحقاً.', 'warning')
        return null
      }
    } catch (e) {
      console.error("خطأ في إنشاء التصنيف", e)
      // Fallback local addition if network fails
      const fallbackCat = {
        id: Date.now(),
        name,
        description,
        color,
        icon,
        projects_count: 0
      }
      this.projectCategories.push(fallbackCat)
      this.addNotification('تصنيف محلي', `تم إضافة التصنيف "${name}" محلياً.`)
      return fallbackCat
    }
  },

  // Update Project Category
  async updateProjectCategory(id, data) {
    try {
      const cat = this.projectCategories.find(c => c.id === id)
      if (cat) {
        Object.assign(cat, data)
      }

      if (!this.token) return

      const res = await fetch(`${this.apiBase}/project-categories/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(data)
      })
      if (res.ok) {
        await this.loadProjectCategories(true)
        await this.loadProjects(true)
        this.addNotification('تعديل تصنيف', `تم تحديث التصنيف بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في تحديث التصنيف", e)
    }
  },

  // Delete Project Category
  async deleteProjectCategory(id) {
    try {
      if (this.activeCategoryId === id) this.activeCategoryId = null
      this.projectCategories = this.projectCategories.filter(c => c.id !== id)
      this.projects.forEach(p => {
        if (p.categoryId === id || p.category_id === id) {
          p.categoryId = null
          p.category_id = null
          p.category = null
        }
      })

      if (!this.token) return

      const res = await fetch(`${this.apiBase}/project-categories/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        this.projects.forEach(p => {
          if (p.categoryId === id) {
            p.categoryId = null
            p.categoryName = null
          }
        })
        await this.loadProjectCategories(true)
        await this.loadProjects(true)
        this.addNotification('حذف تصنيف', 'تم حذف التصنيف بنجاح.')
      }
    } catch (e) {
      console.error("خطأ في حذف التصنيف", e)
    }
  },

  // Load Projects
  async loadProjects(force = false) {
    if (!force && shouldSkipLoad('projects')) return
    try {
      const res = await fetch(`${this.apiBase}/projects`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const rawProjects = await res.json()
        // Map backend custom fields, member relations, and category
        this.projects = rawProjects.map(p => {
          const localMeta = this.getProjectLocalMeta(p.id)
          return {
            id: p.id,
            name: p.name,
            description: p.description,
            statuses: p.statuses || this.globalStatuses,
            completedStatus: p.completed_status || p.completedStatus || localMeta?.completedStatus || (p.statuses && p.statuses.includes('مكتمل') ? 'مكتمل' : (p.statuses && p.statuses.length > 0 ? p.statuses[p.statuses.length - 1] : 'مكتمل')),
            separators: p.separators || localMeta?.separators || [],
            columnOrders: p.column_orders || p.columnOrders || localMeta?.columnOrders || {},
            customFields: p.custom_fields || [],
            memberIds: p.member_ids || [],
            categoryId: p.category_id || null,
            categoryName: p.category_name || null,
            task_counts: p.task_counts || {},
            total_tasks_count: p.total_tasks_count || 0,
            openTasksCount: p.open_tasks_count ?? Math.max(0, (p.total_tasks_count || 0) - ((p.task_counts || {})[p.completed_status || 'مكتمل'] || 0)),
            recentTasks: Array.isArray(p.recent_tasks) ? p.recent_tasks : [],
            filesCount: p.files_count ?? 0,
            notesCount: p.notes_count ?? 0,
            aiBrief: p.ai_brief ?? localMeta?.aiBrief ?? '',
            modules: (Array.isArray(p.modules) && p.modules.length > 0)
              ? p.modules
              : (Array.isArray(localMeta?.modules) && localMeta.modules.length > 0
                  ? localMeta.modules
                  : ['ai_context', 'tasks', 'knowledge', 'resources']),
            resources: Array.isArray(p.resources) ? p.resources : (Array.isArray(localMeta?.resources) ? localMeta.resources : []),
            accentColor: p.accent_color || localMeta?.accentColor || null,
            icon: p.icon || localMeta?.icon || null,
            lastActivityAt: p.last_activity_at || p.updated_at || localMeta?.lastActivityAt || null,
            isDeleted: p.is_deleted
          }
        })

        // Sort projects by saved order if exists
        try {
          const savedOrder = JSON.parse(localStorage.getItem('mymind_projects_order') || '[]')
          if (savedOrder && savedOrder.length > 0) {
            this.projects.sort((a, b) => {
              const idxA = savedOrder.indexOf(a.id)
              const idxB = savedOrder.indexOf(b.id)
              if (idxA === -1 && idxB === -1) return 0
              if (idxA === -1) return 1
              if (idxB === -1) return -1
              return idxA - idxB
            })
          }
        } catch (e) {
          console.error("خطأ في ترتيب المشاريع المحفوظة", e)
        }

        // Auto-select active project if not set or deleted
        if (this.projects.length > 0) {
          if (!this.activeProjectId || !this.projects.some(p => p.id === this.activeProjectId)) {
            this.activeProjectId = this.projects[0].id
          }
        } else {
          this.activeProjectId = null
          this.tasks = []
          this.messages = []
        }
      }
    } catch (e) {
      console.error("فشل تحميل المشاريع", e)
      this.toastError('تعذّر تحميل المشاريع. تحقق من الاتصال.')
    }
  },

  // Load Tasks
  async loadTasks(force = false) {
    if (!this.activeProjectId) return
    if (!force && shouldSkipLoad('tasks')) return
    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/tasks`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const rawTasks = await res.json()
        if (Array.isArray(rawTasks)) {
          this.tasks = rawTasks.map(t => {
            const values = {}
            if (t.custom_field_values) {
              t.custom_field_values.forEach(v => {
                values[v.custom_field_definition_id] = v.value
              })
            }
            return {
              id: t.id,
              projectId: t.project_id,
              title: t.title,
              description: t.description,
              status: t.status,
              priority: t.priority || null,
              startDate: t.start_date,
              deadline: t.deadline,
              subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
              showInDaily: t.show_in_daily !== false,
              attachments: t.attachments || [],
              comments: t.comments || [],
              customFieldValues: values
            }
          })
          this.updateProjectTaskCounts()
          this.syncActiveTasksIntoAll()
        }
      }
    } catch (e) {
      console.error("فشل تحميل المهام", e)
      this.toastError('تعذّر تحميل المهام. تحقق من الاتصال.')
    }
  },

  syncActiveTasksIntoAll() {
    if (!this.activeProjectId) return
    const proj = this.projects.find(p => p.id === this.activeProjectId)
    const others = (this.allProjectTasks || []).filter(t => t.projectId !== this.activeProjectId)
    const mapped = (this.tasks || []).map(t => ({
      ...t,
      projectId: t.projectId || this.activeProjectId,
      projectName: proj?.name || '',
      projectIcon: proj?.icon || '📁',
      projectCompletedStatus: proj?.completedStatus || 'مكتمل',
      subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
      showInDaily: t.showInDaily !== false
    }))
    this.allProjectTasks = [...mapped, ...others]
  },

  async loadAllProjectTasks(force = false) {
    if (!force && shouldSkipLoad('allProjectTasks', 3000)) return
    try {
      const res = await fetch(`${this.apiBase}/tasks/all`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const raw = await res.json()
        if (Array.isArray(raw)) {
          this.allProjectTasks = raw.map(t => ({
            id: t.id,
            projectId: t.project_id,
            projectName: t.project_name || '',
            projectIcon: t.project_icon || '📁',
            projectCompletedStatus: t.project_completed_status || 'مكتمل',
            title: t.title,
            description: t.description,
            status: t.status,
            priority: t.priority || 'متوسط',
            startDate: t.start_date,
            deadline: t.deadline,
            subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
            showInDaily: t.show_in_daily !== false,
            updatedAt: t.updated_at || null
          }))
        }
      }
    } catch (e) {
      // Silent fallback to local tasks if endpoint unavailable
    }
  },

  updateProjectTaskCounts() {
    if (!this.activeProjectId) return
    const activeProj = this.projects.find(p => p.id === this.activeProjectId)
    if (activeProj) {
      const counts = {};
      (activeProj.statuses || []).forEach(s => { counts[s] = 0 });
      (this.tasks || []).forEach(t => {
        counts[t.status] = (counts[t.status] || 0) + 1
      });
      activeProj.task_counts = counts
      activeProj.total_tasks_count = (this.tasks || []).length
    }
  },

  // Load Folders
  async loadFolders(force = false) {
    if (!this.activeProjectId) return
    if (!force && shouldSkipLoad('folders')) return
    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/folders`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        this.folders = await res.json()
      }
    } catch (e) {
      console.error("خطأ في تحميل المجلدات", e)
    }
  },

  // Load Project Files
  async loadProjectFiles(force = false) {
    if (!this.activeProjectId) return
    if (!force && shouldSkipLoad('projectFiles')) return
    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/project-files`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        this.projectFiles = await res.json()
      }
    } catch (e) {
      console.error("خطأ في تحميل ملفات المشروع", e)
    }
  },

  // Reorder Projects
  reorderProjects(fromIndex, toIndex) {
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return
    const item = this.projects.splice(fromIndex, 1)[0]
    this.projects.splice(toIndex, 0, item)
    this.projects = [...this.projects]

    try {
      const orderIds = this.projects.map(p => p.id)
      localStorage.setItem('mymind_projects_order', JSON.stringify(orderIds))
    } catch (e) {
      console.error("فشل حفظ ترتيب المشاريع", e)
    }
  },

  // Load Notes

  async loadNotes(force = false) {
    if (!this.activeProjectId) return
    if (!force && shouldSkipLoad('notes')) return
    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/notes`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        this.notes = await res.json()
      }
    } catch (e) {
      console.error("خطأ في تحميل الملاحظات", e)
    }
  },

  // Load Messages
  async loadMessages() {
    if (!this.activeProjectId) return
    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/messages`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const rawMsgs = await res.json()
        this.messages = Array.isArray(rawMsgs) ? rawMsgs : []
      }
    } catch (e) {
      console.error("خطأ في تحميل الرسائل", e)
      this.messages = []
    }
  },

  // Load Notifications
  async loadNotifications(force = false) {
    if (!force && shouldSkipLoad('notifications')) return
    try {
      const res = await fetch(`${this.apiBase}/notifications`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const rawNotifs = await res.json()
        if (Array.isArray(rawNotifs)) {
          this.notifications = rawNotifs.map(n => ({
            id: n.id,
            title: n.title,
            text: n.text,
            isRead: n.is_read,
            timestamp: new Date(n.created_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
          }))
        }
      }
    } catch (e) {
      console.error("فشل تحميل الإشعارات", e)
    }
  },

  // Load digest details
  // The digest endpoints expose task activity across every project, so they
  // are now admin-only (SEC-19). Skip the call entirely for everyone else
  // rather than firing two requests that can only come back 403.
  async loadDigestInfo() {
    if (!this.hasPermission('manage-users')) {
      this.emailQueue = []
      this.batchedEmails = []
      return
    }

    try {
      const resQueue = await fetch(`${this.apiBase}/digest/queue`, {
        headers: this.getAuthHeaders()
      })
      if (resQueue.ok) {
        this.emailQueue = await resQueue.json()
      }
      const resEmails = await fetch(`${this.apiBase}/digest/emails`, {
        headers: this.getAuthHeaders()
      })
      if (resEmails.ok) {
        this.batchedEmails = await resEmails.json()
      }
    } catch (e) {
      console.error("فشل تحميل ملخص البريد", e)
    }
  },

  // Load Users/Members for mentions and assignment
  async loadUsers() {
    try {
      const res = await fetch(`${this.apiBase}/users`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const rawUsers = await res.json()
        this.users = rawUsers.map(u => ({
          id: u.id,
          name: u.name,
          email: u.email,
          roleName: u.role?.name || 'عضو'
        }))
      } else {
        this.setFallbackUsers()
      }
    } catch (e) {
      this.setFallbackUsers()
    }
  },

  setFallbackUsers() {
    this.users = [
      { id: 1, name: 'خالد', email: 'khaled@mymind.com', roleName: 'مدير' },
      { id: 2, name: 'سارة', email: 'sara@mymind.com', roleName: 'عضو' },
      { id: 3, name: 'أحمد', email: 'ahmed@mymind.com', roleName: 'مشاهد' }
    ]
  },

  // Impersonate User Methods (الدخول كـ مستخدم آخر)
  async impersonateUser(userId) {
    if (!this.hasPermission('manage-users')) {
      this.toastError('غير مصرح لك بمحاكاة الدخول كـ مستخدمين آخرين.')
      return false
    }

    try {
      const res = await fetch(`${this.apiBase}/users/${userId}/impersonate`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' })
      })

      if (res.ok) {
        const data = await res.json()
        // Save original admin token if not currently impersonating
        if (!localStorage.getItem('mymind_admin_token')) {
          localStorage.setItem('mymind_admin_token', this.token)
        }
        localStorage.setItem('mymind_impersonated_user_name', data.user.name)
        localStorage.setItem('mymind_token', data.token)
        this.token = data.token
        this.currentUser = data.user
        
        // Re-initialize store with target user's context
        await this.init()
        return true
      } else {
        const err = await res.json()
        this.toastError(err.message || 'فشل تسجيل الدخول كـ هذا المستخدم')
        return false
      }
    } catch (e) {
      console.error('خطأ أثناء محاكاة المستخدم', e)
      this.toastError('حدث خطأ أثناء الاتصال بالسيرفر')
      return false
    }
  },

  async changePassword(currentPassword, newPassword, newPasswordConfirmation) {
    try {
      const res = await fetch(`${this.apiBase}/profile/password`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          new_password_confirmation: newPasswordConfirmation
        })
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        return { ok: true, message: data.message || 'تم تغيير كلمة المرور بنجاح.' }
      }
      const firstError = data.errors
        ? Object.values(data.errors).flat()[0]
        : null
      return { ok: false, message: firstError || data.message || 'فشل تغيير كلمة المرور.' }
    } catch (e) {
      return { ok: false, message: 'حدث خطأ في الاتصال بالخادم.' }
    }
  },

  async stopImpersonating() {
    const adminToken = localStorage.getItem('mymind_admin_token')
    const impersonatedToken = this.token
    if (adminToken) {
      if (impersonatedToken && impersonatedToken !== adminToken && typeof fetch === 'function') {
        try {
          await fetch(`${this.apiBase}/logout`, {
            method: 'POST',
            headers: {
              'Accept': 'application/json',
              'Authorization': `Bearer ${impersonatedToken}`
            }
          }).catch(() => {})
        } catch (e) {}
      }
      localStorage.setItem('mymind_token', adminToken)
      localStorage.removeItem('mymind_admin_token')
      localStorage.removeItem('mymind_impersonated_user_name')
      this.token = adminToken
      await this.init()
    }
  },

  isImpersonating() {
    return Boolean(localStorage.getItem('mymind_admin_token'))
  },

  getImpersonatedUserName() {
    return localStorage.getItem('mymind_impersonated_user_name') || ''
  },

  // Create Project
  async createProject(name, description, projectTemplateId = null, memberIds = [], categoryId = null) {
    if (!this.hasPermission('manage-projects')) {
      this.toastError("غير مصرح لك بإنشاء مشاريع.")
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/projects`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name,
          description,
          project_template_id: projectTemplateId ? parseInt(projectTemplateId) : null,
          member_ids: memberIds,
          category_id: categoryId ? parseInt(categoryId) : null
        })
      })

      if (res.ok) {
        const data = await res.json()
        await this.loadProjects(true)
        await this.loadProjectCategories(true)
        this.activeProjectId = data.id
        this.addNotification('إنشاء مشروع جديد', `تم إنشاء المشروع "${name}" بنجاح.`)
        return data
      }
    } catch (e) {
      console.error("خطأ في إنشاء المشروع", e)
      this.toastError('تعذّر إنشاء المشروع. حاول مرة أخرى.')
    }
  },

  // Update Project
  async updateProject(id, name, description, memberIds = [], categoryId = undefined) {
    if (!this.hasPermission('manage-projects')) {
      this.toastError("غير مصرح لك بتعديل المشاريع.")
      return false
    }

    try {
      const body = { name, description, member_ids: memberIds }
      if (categoryId !== undefined) {
        body.category_id = categoryId ? parseInt(categoryId) : null
      }
      const res = await fetch(`${this.apiBase}/projects/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(body)
      })

      if (res.ok) {
        await this.loadProjects(true)
        await this.loadProjectCategories(true)
        this.addNotification('تعديل مشروع', `تم تحديث تفاصيل المشروع "${name}" بنجاح.`)
        return true
      }
      return false
    } catch (e) {
      console.error("خطأ في تحديث المشروع", e)
      this.toastError('تعذّر حفظ المشروع. حاول مرة أخرى.')
      return false
    }
  },

  // Rename Project (تعديل اسم المشروع)
  async renameProject(id, newName) {
    const trimmed = (newName || '').trim()
    if (!trimmed) return false
    const proj = this.projects.find(p => p.id === id)
    if (!proj) return false
    const oldName = proj.name
    proj.name = trimmed
    const success = await this.updateProject(id, trimmed, proj.description || '', proj.memberIds || [], proj.categoryId)
    if (!success) {
      proj.name = oldName
      return false
    }
    return true
  },

    getProjectLocalMeta(projectId) {
      try {
        return JSON.parse(localStorage.getItem(`mymind_proj_meta_${projectId}`) || '{}')
      } catch (e) {
        return {}
      }
    },

    saveProjectLocalMeta(projectId, data) {
      try {
        const current = this.getProjectLocalMeta(projectId)
        const merged = { ...current, ...data }
        localStorage.setItem(`mymind_proj_meta_${projectId}`, JSON.stringify(merged))
      } catch (e) {
        console.error('Failed to save project local meta', e)
      }
    },

    openProjectWall(projectId, section = null) {
      if (!projectId) return
      const changed = this.activeProjectId !== projectId
      this.activeProjectId = projectId
      this.activeProjectSection = section
      this.activeView = 'project'
      if (changed) {
        this.loadTasks(true)
        this.loadFolders(true)
        this.loadProjectFiles(true)
        this.loadNotes(true)
      } else {
        this.loadTasks()
        this.loadFolders()
        this.loadProjectFiles()
        this.loadNotes()
      }
    },

    openQuickCapture(projectId = null) {
      this.quickCapturePrefillProjectId = projectId
      this.isQuickCaptureOpen = true
    },

    closeQuickCapture() {
      this.isQuickCaptureOpen = false
      this.quickCapturePrefillProjectId = null
    },

    async createProjectWithPreset({ name, description = '', categoryId = null, modules = null, accentColor = null, icon = null, aiBrief = '' }) {
      if (!this.hasPermission('manage-projects')) {
        this.toastError('غير مصرح لك بإنشاء مشاريع.')
        return null
      }
      try {
        const payload = {
          name,
          description,
          ai_brief: aiBrief || null,
          modules: Array.isArray(modules) && modules.length ? modules : ['ai_context', 'tasks', 'knowledge', 'resources'],
          accent_color: accentColor || null,
          icon: icon || null,
          category_id: categoryId ? parseInt(categoryId) : null
        }
        const res = await fetch(`${this.apiBase}/projects`, {
          method: 'POST',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload)
        })
        if (res.ok) {
          const data = await res.json()
          this.saveProjectLocalMeta(data.id, {
            aiBrief: payload.ai_brief || '',
            modules: payload.modules,
            accentColor: payload.accent_color,
            icon: payload.icon,
            lastActivityAt: new Date().toISOString()
          })
          await this.loadProjects(true)
          await this.loadProjectCategories(true)
          this.toastSuccess(`تم إنشاء "${name}" بنجاح`)
          return data
        }
        return null
      } catch (e) {
        console.error('خطأ في إنشاء المشروع', e)
        this.toastError('تعذّر إنشاء المشروع. حاول مرة أخرى.')
        return null
      }
    },

    async updateProjectMeta(projectId, patch = {}) {
      const proj = this.projects.find(p => p.id === projectId)
      if (!proj) return false

      const nowIso = new Date().toISOString()
      const localPatch = { lastActivityAt: nowIso }
      const apiBody = { name: proj.name }

      if (patch.aiBrief !== undefined) {
        proj.aiBrief = patch.aiBrief
        localPatch.aiBrief = patch.aiBrief
        apiBody.ai_brief = patch.aiBrief
      }
      if (patch.modules !== undefined) {
        proj.modules = patch.modules
        localPatch.modules = patch.modules
        apiBody.modules = patch.modules
      }
      if (patch.resources !== undefined) {
        proj.resources = patch.resources
        localPatch.resources = patch.resources
        apiBody.resources = patch.resources
      }
      if (patch.accentColor !== undefined) {
        proj.accentColor = patch.accentColor
        localPatch.accentColor = patch.accentColor
        apiBody.accent_color = patch.accentColor
      }
      if (patch.icon !== undefined) {
        proj.icon = patch.icon
        localPatch.icon = patch.icon
        apiBody.icon = patch.icon
      }
      if (patch.description !== undefined) {
        proj.description = patch.description
        apiBody.description = patch.description
      }

      proj.lastActivityAt = nowIso
      this.saveProjectLocalMeta(projectId, localPatch)

      try {
        const res = await fetch(`${this.apiBase}/projects/${projectId}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(apiBody)
        })
        return res.ok
      } catch (e) {
        console.error('خطأ في تحديث بيانات المشروع', e)
        return false
      }
    },

    buildProjectAiMarkdown(projectId) {
      const proj = this.projects.find(p => p.id === projectId)
      if (!proj) return ''
      const completedStatus = proj.completedStatus || 'مكتمل'
      const projectTasks = this.tasks.filter(t => t.projectId === projectId || t.project_id === projectId)
      const openTasks = projectTasks.filter(t => t.status !== completedStatus)
      const projectNotes = this.notes.filter(n => (n.project_id || n.projectId) === projectId)
      const projectFiles = this.projectFiles.filter(f => (f.project_id || f.projectId) === projectId)
      const resources = proj.resources || []

      const lines = [`# مشروع: ${proj.name}`]
      if (proj.description) lines.push(`> ${proj.description}`)
      lines.push('')

      if (proj.aiBrief) {
        lines.push('## سياق وتعليمات المشروع (AI Brief)')
        lines.push(proj.aiBrief.trim())
        lines.push('')
      }

      if (resources.length > 0) {
        lines.push('## الروابط والموارد السريعة')
        resources.forEach(r => {
          const notePart = r.note ? ` — ${r.note}` : ''
          lines.push(r.url ? `- **${r.title || 'رابط'}**: ${r.url}${notePart}` : `- **${r.title || 'مورد'}**${notePart}`)
        })
        lines.push('')
      }

      lines.push(`## المهام المفتوحة (${openTasks.length})`)
      if (openTasks.length === 0) {
        lines.push('- لا توجد مهام مفتوحة حالياً.')
      } else {
        openTasks.forEach(t => {
          const meta = [t.status && `الحالة: ${t.status}`, t.priority && `الأولوية: ${t.priority}`, t.deadline && `الموعد: ${t.deadline}`].filter(Boolean).join(' | ')
          lines.push(`- [ ] **${t.title}**${meta ? ` (${meta})` : ''}`)
          if (t.description) {
            lines.push(`  - ${String(t.description).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').slice(0, 240)}`)
          }
        })
      }
      lines.push('')

      if (projectNotes.length > 0) {
        lines.push(`## مستندات وملاحظات المعرفة (${projectNotes.length})`)
        projectNotes.forEach(n => {
          lines.push(`### ${n.title || 'ملاحظة'}`)
          lines.push(String(n.content || '').replace(/<[^>]+>/g, '').trim())
          lines.push('')
        })
      }

      if (projectFiles.length > 0) {
        lines.push(`## الملفات المرفوعة (${projectFiles.length})`)
        projectFiles.forEach(f => lines.push(`- ${f.name || f.original_name || 'ملف'}`))
        lines.push('')
      }

      return lines.join('\n')
    },

    async copyProjectAiContext(projectId) {
      let markdown = ''
      try {
        const res = await fetch(`${this.apiBase}/projects/${projectId}/ai-context`, {
          headers: this.getAuthHeaders()
        })
        if (res.ok) {
          const data = await res.json()
          markdown = data.markdown || ''
        }
      } catch (e) {
        // Fallback to local markdown builder
      }

      if (!markdown) {
        markdown = this.buildProjectAiMarkdown(projectId)
      }

      try {
        if (navigator?.clipboard?.writeText) {
          await navigator.clipboard.writeText(markdown)
        }
        this.toastSuccess('تم نسخ سياق المشروع بصيغة جاهزة للذكاء الاصطناعي (Claude / Gemini / GPT)')
        return markdown
      } catch (e) {
        this.toastInfo('تعذّر النسخ التلقائي — يمكنك النسخ يدوياً')
        return markdown
      }
    },

    getTodayDateKey() {
      const now = new Date()
      const y = now.getFullYear()
      const m = String(now.getMonth() + 1).padStart(2, '0')
      const d = String(now.getDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    },

    async quickCaptureItem({ title, projectId = null, dueDate = null, priority = 'متوسط', description = '', alsoAddToToday = false }) {
      const cleanTitle = (title || '').trim()
      if (!cleanTitle) return false

      if (projectId) {
        const proj = this.projects.find(p => p.id === projectId)
        const defaultStatus = proj?.statuses?.[0] || 'بانتظار البدء'
        try {
          const res = await fetch(`${this.apiBase}/projects/${projectId}/tasks`, {
            method: 'POST',
            headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              title: cleanTitle,
              description: description || null,
              status: defaultStatus,
              priority: priority || 'متوسط',
              deadline: dueDate || null
            })
          })
          if (res.ok) {
            const created = await res.json()
            if (proj) {
              proj.lastActivityAt = new Date().toISOString()
              proj.openTasksCount = (proj.openTasksCount || 0) + 1
              proj.total_tasks_count = (proj.total_tasks_count || 0) + 1
              proj.recentTasks = [
                { id: created.id, title: cleanTitle, status: defaultStatus, priority, deadline: dueDate },
                ...(proj.recentTasks || []).slice(0, 2)
              ]
            }
            const normalizedCreated = {
              id: created.id,
              projectId,
              projectName: proj?.name || '',
              projectIcon: proj?.icon || '📁',
              projectCompletedStatus: proj?.completedStatus || 'مكتمل',
              title: cleanTitle,
              description: description || null,
              status: defaultStatus,
              priority: priority || 'متوسط',
              deadline: dueDate || null,
              subtasks: [],
              showInDaily: true
            }
            this.allProjectTasks = [normalizedCreated, ...(this.allProjectTasks || []).filter(t => t.id !== created.id)]
            if (this.activeProjectId === projectId) {
              await this.loadTasks(true)
            }
            if (alsoAddToToday) {
              await this.addDailyTask({
                title: `${cleanTitle} (#${proj?.name || 'مشروع'})`,
                dueDate: dueDate || this.getTodayDateKey(),
                priority: priority === 'عاجل' ? 'high' : priority === 'منخفض' ? 'low' : 'medium',
                category: 'عمل'
              })
            }
            this.toastSuccess(`تمت إضافة المهمة إلى "${proj?.name || 'المشروع'}"`)
            return true
          }
        } catch (e) {
          console.error('خطأ في الالتقاط السريع للمشروع', e)
          this.toastError('تعذّر حفظ المهمة في المشروع.')
          return false
        }
      } else {
        await this.addDailyTask({
          title: cleanTitle,
          notes: description || '',
          dueDate: dueDate || this.getTodayDateKey(),
          priority: priority === 'عاجل' ? 'high' : priority === 'منخفض' ? 'low' : 'medium',
          category: 'عام'
        })
        this.toastSuccess('تمت إضافة المهمة إلى يومياتي')
        return true
      }
      return false
    },

    async linkDailyTaskToProject(dailyTask, projectId) {
      if (!dailyTask || !projectId) return false
      return await this.quickCaptureItem({
        title: dailyTask.title,
        description: dailyTask.notes || '',
        projectId,
        dueDate: dailyTask.dueDate || dailyTask.due_date || null,
        priority: dailyTask.priority === 'high' ? 'عاجل' : dailyTask.priority === 'low' ? 'منخفض' : 'متوسط',
        alsoAddToToday: false
      })
    },

    // --- Unified Bidirectional Project Task Actions & Subtasks ---
    async toggleProjectTaskDoneFromDaily(task) {
      if (!task || !task.id) return false
      const proj = this.projects.find(p => p.id === (task.projectId || task.project_id))
      const doneStatus = task.projectCompletedStatus || proj?.completedStatus || 'مكتمل'
      const firstStatus = proj?.statuses?.[0] || 'بانتظار البدء'
      const isDone = task.status === doneStatus
      const nextStatus = isDone ? firstStatus : doneStatus

      // Optimistic update across both arrays
      const patchList = (list) => (list || []).map(t => t.id === task.id ? { ...t, status: nextStatus } : t)
      this.allProjectTasks = patchList(this.allProjectTasks)
      this.tasks = patchList(this.tasks)
      if (proj) {
        proj.openTasksCount = Math.max(0, (proj.openTasksCount || 0) + (isDone ? 1 : -1))
      }

      try {
        const res = await fetch(`${this.apiBase}/tasks/${task.id}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ status: nextStatus })
        })
        return res.ok
      } catch (e) {
        return false
      }
    },

    async rescheduleProjectTask(taskId, newDeadline) {
      const patchList = (list) => (list || []).map(t => t.id === taskId ? { ...t, deadline: newDeadline } : t)
      this.allProjectTasks = patchList(this.allProjectTasks)
      this.tasks = patchList(this.tasks)
      try {
        const res = await fetch(`${this.apiBase}/tasks/${taskId}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ deadline: newDeadline })
        })
        if (res.ok) this.toastSuccess('تم تحديث موعد المهمة')
        return res.ok
      } catch (e) {
        return false
      }
    },

    async updateProjectTaskFromDaily(taskId, patch = {}) {
      const targetProj = patch.projectId ? this.projects.find(p => p.id === Number(patch.projectId)) : null
      const applyPatch = (t) => {
        if (t.id !== taskId) return t
        const next = { ...t }
        if (patch.title !== undefined) next.title = patch.title
        if (patch.description !== undefined) next.description = patch.description
        if (patch.priority !== undefined) next.priority = patch.priority
        if (patch.deadline !== undefined) next.deadline = patch.deadline
        if (targetProj) {
          next.projectId = targetProj.id
          next.projectName = targetProj.name
          next.projectIcon = targetProj.icon || '📁'
          next.projectCompletedStatus = targetProj.completedStatus || 'مكتمل'
        }
        return next
      }

      this.allProjectTasks = (this.allProjectTasks || []).map(applyPatch)
      if (targetProj && this.activeProjectId && targetProj.id !== this.activeProjectId) {
        this.tasks = (this.tasks || []).filter(t => t.id !== taskId)
      } else {
        this.tasks = (this.tasks || []).map(applyPatch)
      }

      const apiBody = {}
      if (patch.title !== undefined) apiBody.title = patch.title
      if (patch.description !== undefined) apiBody.description = patch.description
      if (patch.priority !== undefined) apiBody.priority = patch.priority
      if (patch.deadline !== undefined) apiBody.deadline = patch.deadline
      if (targetProj) apiBody.project_id = targetProj.id

      try {
        const res = await fetch(`${this.apiBase}/tasks/${taskId}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(apiBody)
        })
        if (res.ok && targetProj && this.activeProjectId === targetProj.id) {
          await this.loadTasks(true)
        }
        return res.ok
      } catch (e) {
        return false
      }
    },

    async moveDailyTaskToProject(dailyTask, targetProjectId, overrides = {}) {
      if (!dailyTask || !targetProjectId) return false
      const proj = this.projects.find(p => p.id === Number(targetProjectId))
      if (!proj) return false
      const title = (overrides.title ?? dailyTask.title ?? '').trim()
      if (!title) return false
      const description = overrides.notes !== undefined ? overrides.notes : (dailyTask.notes || '')
      const priority = overrides.priority || dailyTask.priority || 'متوسطة'
      const mappedPriority = (priority === 'عالية' || priority === 'high' || priority === 'عاجل')
        ? 'عاجل'
        : (priority === 'منخفضة' || priority === 'low' || priority === 'منخفض')
          ? 'منخفض'
          : 'متوسط'
      const status = dailyTask.completed ? (proj.completedStatus || 'مكتمل') : (proj.statuses?.[0] || 'بانتظار البدء')
      const deadline = overrides.dueDate !== undefined ? overrides.dueDate : (dailyTask.dueDate || this.getTodayDateKey())
      const subtasks = Array.isArray(dailyTask.subtasks) ? dailyTask.subtasks : []

      try {
        const res = await fetch(`${this.apiBase}/projects/${proj.id}/tasks`, {
          method: 'POST',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            title,
            description: description || null,
            status,
            priority: mappedPriority,
            deadline: deadline || null,
            subtasks,
            show_in_daily: true
          })
        })
        if (res.ok) {
          const created = await res.json()
          const normalized = {
            id: created.id,
            projectId: proj.id,
            projectName: proj.name,
            projectIcon: proj.icon || '📁',
            projectCompletedStatus: proj.completedStatus || 'مكتمل',
            title,
            description: description || null,
            status,
            priority: mappedPriority,
            deadline: deadline || null,
            subtasks,
            showInDaily: true
          }
          this.allProjectTasks = [normalized, ...(this.allProjectTasks || []).filter(t => t.id !== created.id)]
          if (this.activeProjectId === proj.id) {
            await this.loadTasks(true)
          }
          await this.deleteDailyTask(dailyTask.id)
          return true
        }
        return false
      } catch (e) {
        return false
      }
    },

    async moveProjectTaskToDaily(projectTask, overrides = {}) {
      if (!projectTask) return false
      const doneStatus = projectTask.projectCompletedStatus || 'مكتمل'
      const title = (overrides.title ?? projectTask.title ?? '').trim()
      if (!title) return false
      await this.addDailyTask({
        title,
        notes: overrides.notes !== undefined ? overrides.notes : (projectTask.description || ''),
        category: overrides.category || 'عام',
        priority: overrides.priority || 'متوسطة',
        dueDate: overrides.dueDate || projectTask.deadline || this.getTodayDateKey(),
        dueTime: overrides.dueTime || '',
        completed: projectTask.status === doneStatus,
        subtasks: Array.isArray(projectTask.subtasks) ? projectTask.subtasks : []
      })
      await this.deleteProjectTaskFromDaily(projectTask.id)
      return true
    },

    async deleteProjectTaskFromDaily(taskId) {
      this.allProjectTasks = (this.allProjectTasks || []).filter(t => t.id !== taskId)
      this.tasks = (this.tasks || []).filter(t => t.id !== taskId)
      try {
        await fetch(`${this.apiBase}/tasks/${taskId}`, {
          method: 'DELETE',
          headers: this.getAuthHeaders()
        })
        return true
      } catch (e) {
        return false
      }
    },

    async updateProjectTaskSubtasks(taskId, subtasks) {
      const clean = Array.isArray(subtasks) ? subtasks : []
      const patchList = (list) => (list || []).map(t => t.id === taskId ? { ...t, subtasks: clean } : t)
      this.tasks = patchList(this.tasks)
      this.allProjectTasks = patchList(this.allProjectTasks)
      try {
        const res = await fetch(`${this.apiBase}/tasks/${taskId}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ subtasks: clean })
        })
        return res.ok
      } catch (e) {
        return false
      }
    },

    async addProjectTaskSubtask(taskId, title) {
      const cleanTitle = (title || '').trim()
      if (!cleanTitle) return false
      const target = (this.tasks || []).find(t => t.id === taskId) || (this.allProjectTasks || []).find(t => t.id === taskId)
      const current = Array.isArray(target?.subtasks) ? target.subtasks : []
      const next = [...current, { id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title: cleanTitle, completed: false }]
      return await this.updateProjectTaskSubtasks(taskId, next)
    },

    async toggleProjectTaskSubtask(taskId, subtaskId) {
      const target = (this.tasks || []).find(t => t.id === taskId) || (this.allProjectTasks || []).find(t => t.id === taskId)
      const current = Array.isArray(target?.subtasks) ? target.subtasks : []
      const next = current.map(s => s.id === subtaskId ? { ...s, completed: !s.completed } : s)
      return await this.updateProjectTaskSubtasks(taskId, next)
    },

    async deleteProjectTaskSubtask(taskId, subtaskId) {
      const target = (this.tasks || []).find(t => t.id === taskId) || (this.allProjectTasks || []).find(t => t.id === taskId)
      const current = Array.isArray(target?.subtasks) ? target.subtasks : []
      const next = current.filter(s => s.id !== subtaskId)
      return await this.updateProjectTaskSubtasks(taskId, next)
    },

    async addDailyTaskSubtask(dailyTaskId, title) {
      const cleanTitle = (title || '').trim()
      if (!cleanTitle) return false
      const task = (this.dailyTasks || []).find(t => String(t.id) === String(dailyTaskId))
      if (!task) return false
      const current = Array.isArray(task.subtasks) ? task.subtasks : []
      const next = [...current, { id: `dst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title: cleanTitle, completed: false }]
      await this.updateDailyTask(dailyTaskId, { subtasks: next })
      return true
    },

    async toggleDailyTaskSubtask(dailyTaskId, subtaskId) {
      const task = (this.dailyTasks || []).find(t => String(t.id) === String(dailyTaskId))
      if (!task) return false
      const current = Array.isArray(task.subtasks) ? task.subtasks : []
      const next = current.map(s => s.id === subtaskId ? { ...s, completed: !s.completed } : s)
      await this.updateDailyTask(dailyTaskId, { subtasks: next })
      return true
    },

    async deleteDailyTaskSubtask(dailyTaskId, subtaskId) {
      const task = (this.dailyTasks || []).find(t => String(t.id) === String(dailyTaskId))
      if (!task) return false
      const current = Array.isArray(task.subtasks) ? task.subtasks : []
      const next = current.filter(s => s.id !== subtaskId)
      await this.updateDailyTask(dailyTaskId, { subtasks: next })
      return true
    },

    async copyDailyAiSummary(dateKey = null) {
      const day = dateKey || this.getTodayDateKey()
      const dailyForDay = (this.dailyTasks || []).filter(t => !t.dueDate || t.dueDate === day)
      const projectOpen = (this.allProjectTasks || []).filter(t => t.status !== (t.projectCompletedStatus || 'مكتمل'))
      const habits = this.habits || []
      const doneHabits = habits.filter(h => {
        const logs = h.logs || h.completedDates || {}
        return Array.isArray(logs) ? logs.includes(day) : Boolean(logs[day])
      })

      const lines = [
        `# ملخص يومي (${day})`,
        '',
        `## مهام يومياتي (${dailyForDay.filter(t => t.completed).length}/${dailyForDay.length})`,
        ...(dailyForDay.length === 0 ? ['- لا توجد مهام عامة اليوم.'] : dailyForDay.map(t => {
          const base = `- [${t.completed ? 'x' : ' '}] ${t.title}`
          const subs = Array.isArray(t.subtasks) && t.subtasks.length
            ? '\n' + t.subtasks.map(s => `  - [${s.completed ? 'x' : ' '}] ${s.title}`).join('\n')
            : ''
          return base + subs
        })),
        '',
        `## مهام المشاريع المفتوحة (${projectOpen.length})`,
        ...(projectOpen.length === 0 ? ['- لا توجد مهام مشاريع مفتوحة.'] : projectOpen.slice(0, 20).map(t => {
          const base = `- [ ] **${t.title}** (${t.projectName || 'مشروع'}${t.deadline ? ` | الموعد: ${t.deadline}` : ''})`
          const subs = Array.isArray(t.subtasks) && t.subtasks.length
            ? '\n' + t.subtasks.map(s => `  - [${s.completed ? 'x' : ' '}] ${s.title}`).join('\n')
            : ''
          return base + subs
        })),
        '',
        `## العادات (${doneHabits.length}/${habits.length})`,
        ...(habits.map(h => `- [${doneHabits.includes(h) ? 'x' : ' '}] ${h.name || h.title}`))
      ]

      const md = lines.join('\n')
      try {
        if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(md)
        this.toastSuccess('تم نسخ ملخص يومك بصيغة جاهزة للـ AI ✨')
      } catch (e) {
        this.toastInfo('تعذّر النسخ التلقائي')
      }
      return md
    },

    async promoteIdeaToProject(idea) {
      if (!idea) return null
      const title = (idea.title || 'مشروع جديد').trim()
      const brief = [idea.content || idea.description || '', idea.category ? `التصنيف: ${idea.category}` : ''].filter(Boolean).join('\n\n')
      const created = await this.createProjectWithPreset({
        name: title,
        description: (idea.content || '').slice(0, 140),
        aiBrief: brief,
        modules: ['ai_context', 'tasks', 'knowledge', 'resources'],
        icon: '💡',
        accentColor: 'amber'
      })
      if (created?.id) {
        this.openProjectWall(created.id)
      }
      return created
    },

    async sendIdeaToProjectAsTask(idea, projectId) {
      if (!idea || !projectId) return false
      return await this.quickCaptureItem({
        title: idea.title || 'فكرة جديدة',
        description: idea.content || '',
        projectId,
        dueDate: this.getTodayDateKey(),
        priority: 'متوسط'
      })
    },

    getProjectCompletedStatus(projectOrId) {
      let project = (projectOrId && typeof projectOrId === 'object') ? projectOrId : this.projects.find(p => p.id === projectOrId)
      if (!project && this.activeProjectId) {
        project = this.projects.find(p => p.id === this.activeProjectId)
      }
      if (!project) return 'مكتمل'
      if (project.completedStatus && (project.statuses || []).includes(project.completedStatus)) {
        return project.completedStatus
      }
      if ((project.statuses || []).includes('مكتمل')) {
        return 'مكتمل'
      }
      return (project.statuses && project.statuses.length > 0)
        ? project.statuses[project.statuses.length - 1]
        : 'مكتمل'
    },

    isTaskCompleted(task) {
      if (!task) return false
      const project = this.projects.find(p => p.id === (task.projectId || task.project_id))
      const compStatus = this.getProjectCompletedStatus(project)
      return task.status === compStatus || task.status === 'مكتمل'
    },

    async setProjectCompletedStatus(projectId, statusName) {
      const project = this.projects.find(p => p.id === projectId)
      if (!project || !statusName) return
      project.completedStatus = statusName
      this.saveProjectLocalMeta(projectId, { completedStatus: statusName })

      try {
        await fetch(`${this.apiBase}/projects/${projectId}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name: project.name,
            description: project.description,
            member_ids: project.memberIds,
            category_id: project.categoryId,
            statuses: project.statuses,
            completed_status: statusName,
            separators: project.separators,
            column_orders: project.columnOrders
          })
        })
      } catch (e) {
        console.error('Error updating project completed status', e)
      }
      this.toastSuccess(`تم تعيين الحالة "${statusName}" كحالة للمهام المكتملة`)
    },

    // Save full project separators & column orders
    async saveProjectSeparators(projectId, separators, columnOrders = null) {
      const project = this.projects.find(p => p.id === projectId)
      if (!project) return
      project.separators = [...separators]
      if (columnOrders) {
        project.columnOrders = { ...columnOrders }
      }
      this.saveProjectLocalMeta(projectId, {
        separators: project.separators,
        columnOrders: project.columnOrders
      })

      try {
        await fetch(`${this.apiBase}/projects/${projectId}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name: project.name,
            description: project.description,
            member_ids: project.memberIds,
            category_id: project.categoryId,
            statuses: project.statuses,
            completed_status: project.completedStatus,
            separators: project.separators,
            column_orders: project.columnOrders
          })
        })
      } catch (e) {
        console.error('Error saving separators', e)
      }
    },

    getNormalizedColumnOrder(projectId, status) {
      const project = this.projects.find(p => p.id === projectId)
      if (!project) return []

      const tasksInCol = this.tasks.filter(t => (t.projectId === projectId || t.project_id === projectId) && t.status === status)
      const sepsInCol = (project.separators || []).filter(s => s.status === status)

      const existingOrder = Array.isArray(project.columnOrders?.[status]) ? project.columnOrders[status] : []
      const result = []
      const seen = new Set()

      // 1. Keep everything already ordered in existingOrder
      for (const id of existingOrder) {
        const key = String(id)
        if (!seen.has(key)) {
          result.push(id)
          seen.add(key)
        }
      }

      // 2. Append any tasks in this column not yet in existingOrder
      for (const t of tasksInCol) {
        const key = String(t.id)
        if (!seen.has(key)) {
          result.push(t.id)
          seen.add(key)
        }
      }

      // 3. Append any separators in this column not yet in existingOrder
      for (const s of sepsInCol) {
        const key = String(s.id)
        if (!seen.has(key)) {
          result.push(s.id)
          seen.add(key)
        }
      }

      return result
    },

    async addProjectSeparator(projectId, status, title, afterItemId = null) {
      const project = this.projects.find(p => p.id === projectId)
      if (!project || !status || !title || !title.trim()) return null
      const trimmedTitle = title.trim()
      const newSeparator = {
        id: 'sep_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        projectId,
        status,
        title: trimmedTitle,
        createdAt: new Date().toISOString()
      }

      if (!Array.isArray(project.separators)) {
        project.separators = []
      }
      project.separators.push(newSeparator)

      const colOrder = this.getNormalizedColumnOrder(projectId, status).filter(id => String(id) !== String(newSeparator.id))

      if (afterItemId) {
        const targetIdx = colOrder.findIndex(id => String(id) === String(afterItemId))
        if (targetIdx !== -1) {
          colOrder.splice(targetIdx + 1, 0, newSeparator.id)
        } else {
          colOrder.push(newSeparator.id)
        }
      } else {
        colOrder.push(newSeparator.id)
      }

      if (!project.columnOrders) project.columnOrders = {}
      project.columnOrders[status] = colOrder

      await this.saveProjectSeparators(projectId, project.separators, project.columnOrders)
      this.toastSuccess(`تمت إضافة العنوان الفاصل "${trimmedTitle}"`)
      return newSeparator
    },

    async updateProjectSeparator(projectId, separatorId, newTitle) {
      const project = this.projects.find(p => p.id === projectId)
      if (!project || !Array.isArray(project.separators)) return
      const sep = project.separators.find(s => s.id === separatorId)
      if (!sep) return
      sep.title = String(newTitle).trim()
      await this.saveProjectSeparators(projectId, project.separators, project.columnOrders)
      this.toastSuccess('تم تحديث العنوان الفاصل بنجاح')
    },

    async deleteProjectSeparator(projectId, separatorId) {
      const project = this.projects.find(p => p.id === projectId)
      if (!project || !Array.isArray(project.separators)) return
      const sep = project.separators.find(s => s.id === separatorId)
      const status = sep?.status
      project.separators = project.separators.filter(s => s.id !== separatorId)

      if (status) {
        const colOrder = this.getNormalizedColumnOrder(projectId, status).filter(id => String(id) !== String(separatorId))
        if (!project.columnOrders) project.columnOrders = {}
        project.columnOrders[status] = colOrder
      }

      await this.saveProjectSeparators(projectId, project.separators, project.columnOrders)
      this.toastSuccess('تم حذف العنوان الفاصل')
    },

    async moveProjectSeparator(projectId, separatorId, direction) {
      const project = this.projects.find(p => p.id === projectId)
      if (!project || !Array.isArray(project.separators)) return
      const sep = project.separators.find(s => s.id === separatorId)
      if (!sep) return
      const status = sep.status

      const orderList = this.getNormalizedColumnOrder(projectId, status)
      const currIdx = orderList.findIndex(id => String(id) === String(separatorId))
      if (currIdx === -1) return
      const targetIdx = direction === 'up' ? currIdx - 1 : currIdx + 1
      if (targetIdx < 0 || targetIdx >= orderList.length) return

      const [item] = orderList.splice(currIdx, 1)
      orderList.splice(targetIdx, 0, item)
      if (!project.columnOrders) project.columnOrders = {}
      project.columnOrders[status] = orderList

      await this.saveProjectSeparators(projectId, project.separators, project.columnOrders)
    },

    async reorderColumnItem(projectId, itemId, targetStatus, targetItemId = null, position = 'after') {
      const project = this.projects.find(p => p.id === projectId)
      if (!project) return
      if (!project.columnOrders) project.columnOrders = {}

      const sep = (project.separators || []).find(s => String(s.id) === String(itemId))
      const isSep = Boolean(sep) || (typeof itemId === 'string' && itemId.startsWith('sep'))
      let sourceStatus = null

      if (isSep) {
        if (sep) {
          sourceStatus = sep.status
          sep.status = targetStatus
        }
      } else {
        const task = this.tasks.find(t => String(t.id) === String(itemId))
        if (task) {
          sourceStatus = task.status
          if (task.status !== targetStatus) {
            await this.updateTask(task.id, {
              title: task.title,
              description: task.description,
              status: targetStatus,
              startDate: task.startDate,
              deadline: task.deadline
            })
          }
        }
      }

      // If sourceStatus was different, update source column order
      if (sourceStatus && sourceStatus !== targetStatus) {
        const sourceCol = this.getNormalizedColumnOrder(projectId, sourceStatus).filter(id => String(id) !== String(itemId))
        project.columnOrders[sourceStatus] = sourceCol
      }

      // Get normalized order of targetStatus
      let targetCol = this.getNormalizedColumnOrder(projectId, targetStatus).filter(id => String(id) !== String(itemId))

      if (targetItemId && String(targetItemId) !== String(itemId)) {
        const targetIdx = targetCol.findIndex(id => String(id) === String(targetItemId))
        if (targetIdx !== -1) {
          const insertIdx = position === 'before' ? targetIdx : targetIdx + 1
          targetCol.splice(insertIdx, 0, itemId)
        } else {
          targetCol.push(itemId)
        }
      } else {
        targetCol.push(itemId)
      }

      project.columnOrders[targetStatus] = targetCol
      await this.saveProjectSeparators(projectId, project.separators || [], project.columnOrders)
    },

    // Update Project Statuses (إعادة ترتيب أو تعديل حالات المشروع وتعيين حالة الإكمال)
    async updateProjectStatuses(projectId, newStatuses, newCompletedStatus = null) {
      const project = this.projects.find(p => p.id === projectId)
      if (!project) return
      project.statuses = [...newStatuses]
      if (newCompletedStatus) {
        project.completedStatus = newCompletedStatus
      } else if (project.completedStatus && !newStatuses.includes(project.completedStatus)) {
        project.completedStatus = newStatuses.includes('مكتمل') ? 'مكتمل' : newStatuses[newStatuses.length - 1]
      }
      this.saveProjectLocalMeta(projectId, {
        completedStatus: project.completedStatus
      })

      try {
        const res = await fetch(`${this.apiBase}/projects/${projectId}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name: project.name,
            description: project.description,
            member_ids: project.memberIds,
            category_id: project.categoryId,
            statuses: newStatuses,
            completed_status: project.completedStatus,
            separators: project.separators,
            column_orders: project.columnOrders
          })
        })

        if (res.ok) {
        } else {
        }
      } catch (e) {
        console.error("خطأ في تحديث حالات المشروع", e)
      }
    },

  async addProjectStatus(projectId, statusName) {
    const project = this.projects.find(p => p.id === projectId)
    if (!project || !statusName) return
    const trimmed = String(statusName).trim()
    if (!trimmed) return

    if ((project.statuses || []).includes(trimmed)) {
      this.toastError('هذه الحالة موجودة بالفعل في المشروع.')
      return
    }

    const updatedStatuses = [...(project.statuses || []), trimmed]
    await this.updateProjectStatuses(projectId, updatedStatuses)
    this.addNotification('حالة جديدة', `تمت إضافة الحالة "${trimmed}" إلى المشروع.`)
  },

  async renameProjectStatus(projectId, oldStatus, newStatus) {
    const project = this.projects.find(p => p.id === projectId)
    if (!project || !newStatus) return
    const trimmed = String(newStatus).trim()
    if (!trimmed || oldStatus === trimmed) return

    const updatedStatuses = (project.statuses || []).map(s => s === oldStatus ? trimmed : s)
    await this.updateProjectStatuses(projectId, updatedStatuses)

    // Update tasks with oldStatus to newStatus
    const affectedTasks = this.tasks.filter(t => t.projectId === projectId && t.status === oldStatus)
    for (const task of affectedTasks) {
      await this.updateTask(task.id, { status: trimmed })
    }
    this.addNotification('تعديل حالة', `تمت إعادة تسمية الحالة إلى "${trimmed}".`)
  },

  async deleteProjectStatus(projectId, statusToDelete, fallbackStatus = null) {
    const project = this.projects.find(p => p.id === projectId)
    if (!project) return

    const updatedStatuses = (project.statuses || []).filter(s => s !== statusToDelete)
    if (updatedStatuses.length === 0) {
      this.toastError('يجب أن يحتوي المشروع على حالة واحدة على الأقل.')
      return
    }

    const targetStatus = fallbackStatus || updatedStatuses[0]
    const affectedTasks = this.tasks.filter(t => t.projectId === projectId && t.status === statusToDelete)

    for (const task of affectedTasks) {
      await this.updateTask(task.id, { status: targetStatus })
    }

    await this.updateProjectStatuses(projectId, updatedStatuses)
    this.addNotification('حذف حالة', `تم حذف الحالة ونقل مهامها إلى "${targetStatus}".`)
  },

  // Soft Delete Project
  async deleteProject(id) {
    if (!this.hasPermission('manage-projects')) {
      this.toastError("غير مصرح لك بحذف المشاريع.")
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/projects/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
        const project = this.projects.find(p => p.id === id)
        const projectName = project?.name || ''
        
        // Immediately remove locally
        this.projects = this.projects.filter(p => p.id !== id)
        
        // If deleted project was active, switch to next available project
        if (this.activeProjectId === id) {
          const remaining = this.projects.filter(p => !p.isDeleted)
          this.activeProjectId = remaining.length > 0 ? remaining[0].id : null
        }

        await this.loadProjects(true)
        await this.loadTrashedProjects(true)
        await this.loadProjectCategories(true)
        this.addNotification('نقل للمهملات', `تم نقل المشروع "${projectName}" إلى سلة المهملات.`)
      }
    } catch (e) {
      console.error("خطأ في حذف المشروع", e)
      this.toastError('تعذّر حذف المشروع. حاول مرة أخرى.')
    }
  },

  // Restore Project
  async restoreProject(id) {
    if (!this.hasPermission('manage-projects')) {
      this.toastError("غير مصرح لك باستعادة المشاريع.")
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/projects/${id}/restore`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
        await this.loadProjects(true)
        await this.loadTrashedProjects(true)
        await this.loadProjectCategories(true)
        this.activeProjectId = id
        const project = this.projects.find(p => p.id === id)
        this.addNotification('استعادة مشروع', `تمت استعادة المشروع "${project?.name}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في استعادة المشروع", e)
    }
  },

  // Create Task
  async createTask(title, description, status, startDate, deadline, customFieldsObj = {}) {
    if (!this.hasPermission('manage-tasks')) {
      this.toastError("غير مصرح لك بإنشاء مهام.")
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/tasks`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ title, description, status, start_date: startDate, deadline })
      })

      if (res.ok) {
        const task = await res.json()

        // Save custom fields value if present
        for (const [fieldId, val] of Object.entries(customFieldsObj)) {
          if (val) {
            await fetch(`${this.apiBase}/tasks/${task.id}/custom-fields`, {
              method: 'POST',
              headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({ custom_field_definition_id: fieldId, value: String(val) })
            })
          }
        }

        await this.loadTasks()
        await this.loadDigestInfo()
        this.addNotification('مهمة جديدة', `تمت إضافة المهمة "${title}" إلى قائمة المهام.`)
      }
    } catch (e) {
      console.error("خطأ في إنشاء المهمة", e)
      this.toastError('تعذّر إنشاء المهمة. حاول مرة أخرى.')
    }
  },

  // Update Task
  async updateTask(taskId, updates) {
    if (!this.hasPermission('manage-tasks')) {
      this.toastError("غير مصرح لك بتعديل المهام.")
      return
    }

    try {
      const existingTask = this.tasks.find(t => String(t.id) === String(taskId))
      const body = {
        title: updates.title !== undefined ? updates.title : existingTask?.title,
        description: updates.description !== undefined ? updates.description : existingTask?.description,
        status: updates.status !== undefined ? updates.status : existingTask?.status,
        start_date: updates.startDate !== undefined ? updates.startDate : (updates.start_date !== undefined ? updates.start_date : existingTask?.startDate),
        deadline: updates.deadline !== undefined ? updates.deadline : existingTask?.deadline,
        project_id: updates.projectId !== undefined ? updates.projectId : existingTask?.projectId
      }

      const res = await fetch(`${this.apiBase}/tasks/${taskId}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(body)
      })

      if (res.ok) {
        // Save custom field values if specified in updates
        if (updates.customFieldValues) {
          for (const [fieldId, val] of Object.entries(updates.customFieldValues)) {
            await fetch(`${this.apiBase}/tasks/${taskId}/custom-fields`, {
              method: 'POST',
              headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({ custom_field_definition_id: fieldId, value: String(val) })
            })
          }
        }

        await this.loadTasks()
        await this.loadDigestInfo()
      }
    } catch (e) {
      console.error("خطأ في تعديل المهمة", e)
      this.toastError('تعذّر حفظ التعديل. حاول مرة أخرى.')
    }
  },

  // Delete Task
  async deleteTask(taskId) {
    if (!this.hasPermission('manage-tasks')) {
      this.toastError("غير مصرح لك بحذف المهام.")
      return
    }

    try {
      const task = this.tasks.find(t => String(t.id) === String(taskId))
      const res = await fetch(`${this.apiBase}/tasks/${taskId}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
        await this.loadTasks()
        this.addNotification('حذف مهمة', `تمت إزالة المهمة "${task?.title}" نهائياً.`)
      }
    } catch (e) {
      console.error("خطأ في حذف المهمة", e)
      this.toastError('تعذّر حذف المهمة. حاول مرة أخرى.')
    }
  },

  // Custom Fields Configurations
  async addCustomFieldToProject(projectId, name, type) {
    if (!this.hasPermission('manage-projects')) {
      this.toastError("غير مصرح لك بإعداد الحقول المخصصة للمشروع.")
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/projects/${projectId}/custom-fields`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name, type })
      })

      if (res.ok) {
      }
    } catch (e) {
      console.error("خطأ في إضافة الحقل المخصص", e)
    }
  },

  async removeCustomFieldFromProject(projectId, fieldId) {
    if (!this.hasPermission('manage-projects')) {
      this.toastError("غير مصرح لك بحذف الحقول المخصصة للمشروع.")
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/projects/${projectId}/custom-fields/${fieldId}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
      }
    } catch (e) {
      console.error("خطأ في حذف الحقل المخصص", e)
    }
  },

  // Upload File Attachment
  async uploadFileToTask(taskId, name, size, fileObj = null, simulateFailure = false) {
    let fileBlob = fileObj || new Blob(['mymind file content dummy'], { type: 'image/png' })
    // Ensure the blob is wrapped as a proper File with a name
    if (fileBlob instanceof Blob && !(fileBlob instanceof File)) {
      fileBlob = new File([fileBlob], name, { type: fileBlob.type || 'image/png' })
    }
    const formData = new FormData()
    formData.append('file', fileBlob, name)
    if (simulateFailure) {
      formData.append('simulate_failure', '1')
    }

    let interval = null
    // Set temp local preview for responsive progress feedback
    const task = this.tasks.find(t => String(t.id) === String(taskId))
    if (task) {
      if (!task.attachments) task.attachments = []
      const tempFile = { name, size, progress: 0, status: 'uploading' }
      task.attachments.push(tempFile)

      // Simulate step progress increments before API response return
      interval = setInterval(() => {
        if (tempFile.progress < 80) {
          tempFile.progress += 20
        } else if (interval) {
          clearInterval(interval)
          interval = null
        }
      }, 100)
    }

    try {
      // For FormData upload, do NOT set Content-Type header — browser sets it with boundary
      const uploadHeaders = {}
      if (this.token) {
        uploadHeaders['Authorization'] = `Bearer ${this.token}`
      }
      uploadHeaders['Accept'] = 'application/json'

      const res = await fetch(`${this.apiBase}/tasks/${taskId}/attachments`, {
        method: 'POST',
        headers: uploadHeaders,
        body: formData
      })

      if (res.ok) {
        this.addNotification('مرفق جديد', `تم إرفاق الملف "${name}" بنجاح في المهمة.`)
      } else {
        // Failed simulation response mapping
      }
    } catch (e) {
      console.error("خطأ في رفع المرفق", e)
      this.toastError('تعذّر رفع الملف. تحقق من نوعه وحجمه.')
    } finally {
      if (interval) {
        clearInterval(interval)
        interval = null
      }
    }
  },

  // Delete Attachment
  async deleteAttachment(attachmentId) {
    try {
      const res = await fetch(`${this.apiBase}/attachments/${attachmentId}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
      }
    } catch (e) {
      console.error("خطأ في حذف المرفق", e)
    }
  },

  // Create Folder
  async createFolder(name, parentId = null) {
    if (!this.activeProjectId) return
    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/folders`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name, parent_id: parentId })
      })
      if (res.ok) {
        await this.loadFolders()
        this.addNotification('إنشاء مجلد', `تم إنشاء المجلد "${name}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في إنشاء المجلد", e)
      this.toastError('تعذّر إنشاء المجلد. حاول مرة أخرى.')
    }
  },

  // Delete Folder
  async deleteFolder(id) {
    try {
      const res = await fetch(`${this.apiBase}/folders/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        await this.loadFolders()
        await this.loadProjectFiles()
        await this.loadNotes()
        this.addNotification('حذف مجلد', 'تم حذف المجلد وكافة محتوياته بنجاح.')
      }
    } catch (e) {
      console.error("خطأ في حذف المجلد", e)
    }
  },

  // Upload Project File
  async uploadProjectFile(file, folderId = null) {
    if (!this.activeProjectId) return
    const formData = new FormData()
    formData.append('file', file)
    if (folderId) {
      formData.append('folder_id', folderId)
    }

    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/project-files`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: formData
      })
      if (res.ok) {
        await this.loadProjectFiles()
        this.addNotification('ملف جديد', `تم رفع الملف "${file.name}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في رفع ملف المشروع", e)
      this.toastError('تعذّر رفع الملف. تحقق من نوعه وحجمه.')
    }
  },

  // Delete Project File
  async deleteProjectFile(id) {
    try {
      const res = await fetch(`${this.apiBase}/project-files/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        await this.loadProjectFiles()
        this.addNotification('حذف ملف', 'تم حذف الملف بنجاح.')
      }
    } catch (e) {
      console.error("خطأ في حذف ملف المشروع", e)
    }
  },

  // Create Note
  async createNote(title, content, folderId = null) {
    if (!this.activeProjectId) return
    try {
      const res = await fetch(`${this.apiBase}/projects/${this.activeProjectId}/notes`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ title, content, folder_id: folderId })
      })
      if (res.ok) {
        await this.loadNotes()
        this.addNotification('ملاحظة جديدة', `تم حفظ الملاحظة "${title}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في إنشاء الملاحظة", e)
      this.toastError('تعذّر حفظ الملاحظة. حاول مرة أخرى.')
    }
  },

  // Update Note
  async updateNote(id, title, content, folderId = null) {
    try {
      const res = await fetch(`${this.apiBase}/notes/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ title, content, folder_id: folderId })
      })
      if (res.ok) {
        await this.loadNotes()
        this.addNotification('تعديل ملاحظة', `تم تحديث الملاحظة "${title}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في تحديث الملاحظة", e)
    }
  },

  // Delete Note
  async deleteNote(id) {
    try {
      const res = await fetch(`${this.apiBase}/notes/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        await this.loadNotes()
        this.addNotification('حذف ملاحظة', 'تم حذف الملاحظة بنجاح.')
      }
    } catch (e) {
      console.error("خطأ في حذف الملاحظة", e)
    }
  },

  // Mark single Notification read
  async markNotificationRead(notificationId) {
    try {
      const res = await fetch(`${this.apiBase}/notifications/${notificationId}/read`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
      }
    } catch (e) {
      console.error("خطأ في تحديث الإشعار", e)
    }
  },

  // Mark all notifications read
  async markAllNotificationsRead() {
    try {
      const res = await fetch(`${this.apiBase}/notifications/read-all`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
      }
    } catch (e) {
      console.error("خطأ في تحديث الإشعارات", e)
    }
  },

  // Trigger Send Batched Email Digest artisan command on backend
  async sendBatchedEmail() {
    try {
      const res = await fetch(`${this.apiBase}/digest/send`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      })

      if (res.ok) {
      }
    } catch (e) {
      console.error("خطأ في إرسال الملخص المجمع", e)
    }
  },

  // Client-side quick notification generator (triggers push simulation)
  async addNotification(title, text, tone = 'info') {
    // Surface it immediately; the drawer is closed by default, so a durable
    // record alone meant the user saw nothing.
    this.toast(text || title, tone)

    try {
      const res = await fetch(`${this.apiBase}/notifications`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ title, text })
      })

      if (res.ok) {
        let created = {}
        try { created = await res.json() } catch (e) {}
        const newNotif = {
          id: created.id || Date.now(),
          title: created.title || title,
          text: created.text || text,
          isRead: Boolean(created.is_read),
          timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
        }
        this.notifications.unshift(newNotif)
        // Trigger browser push simulation
        if (this.pushPermission === 'granted') {
          console.log(`[إشعار سطح المكتب]: ${title} - ${text}`)
        }
      }
    } catch (e) {
      // Offline fallback
      const newNotif = {
        id: Date.now(),
        title,
        text,
        isRead: false,
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
      }
      this.notifications.unshift(newNotif)
    }
  },

  // Push Permission Simulator
  requestPushPermission() {
    this.pushPermission = 'granted'
    this.addNotification('تفعيل التنبيهات', 'تم تفعيل إشعارات سطح المكتب بنجاح!')
  },

  denyPushPermission() {
    this.pushPermission = 'denied'
  },

  toggleCelebrations() {
    this.celebrationsEnabled = !this.celebrationsEnabled
    localStorage.setItem('mymind_celebrations', this.celebrationsEnabled ? 'on' : 'off')
  },

  prefersReducedMotion() {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  },

  shouldCelebrate() {
    return this.celebrationsEnabled && !this.prefersReducedMotion()
  },

  // Theme Toggler
  toggleTheme() {
    this.theme = this.theme === 'light' ? 'dark' : 'light'
    localStorage.setItem('mymind_theme', this.theme)
  },

  // Drawer Toggle
  toggleNotificationDrawer() {
    this.isNotificationDrawerOpen = !this.isNotificationDrawerOpen
    if (this.isNotificationDrawerOpen) {
      this.loadNotifications()
    }
  },

  // Offline / Online toggle simulation
  toggleOnline() {
    this.isOnline = !this.isOnline
  },

  // Delete status custom trigger helper
  async deleteProjectStatus(projectId, status, fallbackStatus) {
    if (!this.hasPermission('manage-projects')) {
      this.toastError("غير مصرح لك بتعديل إعدادات المشروع.")
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/projects/${projectId}/statuses`, {
        method: 'DELETE',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status, fallback_status: fallbackStatus })
      })

      if (res.ok) {
        this.addNotification('حذف حالة', `تم إزالة الحالة "${status}" وتحديث مهام المشروع.`)
      } else {
        const data = await res.json()
        this.toastError(data.error || 'فشل حذف الحالة.')
      }
    } catch (e) {
      console.error("خطأ في حذف الحالة", e)
    }
  },

  // Add status custom trigger helper
  async addProjectStatus(projectId, status) {
    if (!this.hasPermission('manage-projects')) {
      this.toastError("غير مصرح لك بتعديل إعدادات المشروع.")
      return
    }

    try {
      const res = await fetch(`${this.apiBase}/projects/${projectId}/statuses`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status })
      })

      if (res.ok) {
        this.addNotification('إضافة حالة', `تم إضافة الحالة الجديدة "${status}" للمشروع.`)
      }
    } catch (e) {
      console.error("خطأ في إضافة الحالة", e)
    }
  },

  updateGlobalStatusName(oldName, newName) {
    const idx = this.globalStatuses.indexOf(oldName)
    if (idx !== -1) {
      this.globalStatuses[idx] = newName
    }
  },

  // Load Project Templates
  async loadProjectTemplates() {
    try {
      const res = await fetch(`${this.apiBase}/project-templates`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        this.projectTemplates = await res.json()
      }
    } catch (e) {
      console.error("خطأ في تحميل قوالب المشاريع", e)
    }
  },

  // Create Project Template
  async createProjectTemplate(name, isDefault, statuses, taskTemplateIds) {
    try {
      const res = await fetch(`${this.apiBase}/project-templates`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name, is_default: isDefault, statuses, task_template_ids: taskTemplateIds })
      })
      if (res.ok) {
        await this.loadProjectTemplates()
        this.addNotification('قالب مشروع جديد', `تم إنشاء قالب المشروع "${name}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في إنشاء قالب المشروع", e)
    }
  },

  // Update Project Template
  async updateProjectTemplate(id, name, isDefault, statuses, taskTemplateIds) {
    try {
      const res = await fetch(`${this.apiBase}/project-templates/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name, is_default: isDefault, statuses, task_template_ids: taskTemplateIds })
      })
      if (res.ok) {
        await this.loadProjectTemplates()
        this.addNotification('تعديل قالب المشروع', `تم تحديث قالب المشروع "${name}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في تحديث قالب المشروع", e)
    }
  },

  // Delete Project Template
  async deleteProjectTemplate(id) {
    try {
      const res = await fetch(`${this.apiBase}/project-templates/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        await this.loadProjectTemplates()
      }
    } catch (e) {
      console.error("خطأ في حذف قالب المشروع", e)
    }
  },

  // Set Project Template as Default
  async setProjectTemplateDefault(id) {
    try {
      const res = await fetch(`${this.apiBase}/project-templates/${id}/set-default`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        await this.loadProjectTemplates()
      }
    } catch (e) {
      console.error("خطأ في تحديد القالب الافتراضي", e)
    }
  },

  // Load Task Templates
  async loadTaskTemplates() {
    try {
      const res = await fetch(`${this.apiBase}/task-templates`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        this.taskTemplates = await res.json()
      }
    } catch (e) {
      console.error("خطأ في تحميل قوالب المهام", e)
    }
  },

  // Create Task Template
  async createTaskTemplate(name, isDefault, title, description, status, customFieldsValues, priority, startDateOffset, dueDateOffset, attachments) {
    try {
      const res = await fetch(`${this.apiBase}/task-templates`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name,
          is_default: isDefault,
          title,
          description,
          status,
          custom_fields_values: customFieldsValues,
          priority,
          start_date_offset: startDateOffset !== '' ? parseInt(startDateOffset) : null,
          due_date_offset: dueDateOffset !== '' ? parseInt(dueDateOffset) : null,
          attachments
        })
      })
      if (res.ok) {
        await this.loadTaskTemplates()
        this.addNotification('قالب مهمة جديد', `تم إنشاء قالب المهمة "${name}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في إنشاء قالب المهمة", e)
    }
  },

  // Update Task Template
  async updateTaskTemplate(id, name, isDefault, title, description, status, customFieldsValues, priority, startDateOffset, dueDateOffset, attachments) {
    try {
      const res = await fetch(`${this.apiBase}/task-templates/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name,
          is_default: isDefault,
          title,
          description,
          status,
          custom_fields_values: customFieldsValues,
          priority,
          start_date_offset: startDateOffset !== '' && startDateOffset !== null ? parseInt(startDateOffset) : null,
          due_date_offset: dueDateOffset !== '' && dueDateOffset !== null ? parseInt(dueDateOffset) : null,
          attachments
        })
      })
      if (res.ok) {
        await this.loadTaskTemplates()
        this.addNotification('تعديل قالب المهمة', `تم تحديث قالب المهمة "${name}" بنجاح.`)
      }
    } catch (e) {
      console.error("خطأ في تحديث قالب المهمة", e)
    }
  },

  // Delete Task Template
  async deleteTaskTemplate(id) {
    try {
      const res = await fetch(`${this.apiBase}/task-templates/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        await this.loadTaskTemplates()
      }
    } catch (e) {
      console.error("خطأ في حذف قالب المهمة", e)
    }
  },

  // Set Task Template as Default
  async setTaskTemplateDefault(id) {
    try {
      const res = await fetch(`${this.apiBase}/task-templates/${id}/set-default`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        await this.loadTaskTemplates()
      }
    } catch (e) {
      console.error("خطأ في تحديد قالب المهمة الافتراضي", e)
    }
  },

  // ── Task comments ─────────────────────────────────────────────────
  // These used to live in a component-local ref with no server behind them,
  // so every comment was discarded on the next refresh.

  async addComment(taskId, body) {
    const text = (body || '').trim()
    if (!text || !taskId) return null

    try {
      const res = await fetch(`${this.apiBase}/tasks/${taskId}/comments`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ body: text })
      })
      if (!res.ok) return null

      const created = await res.json()
      const task = this.tasks.find(t => String(t.id) === String(taskId))
      if (task) {
        if (!Array.isArray(task.comments)) task.comments = []
        task.comments.push(created)
      }
      return created
    } catch (e) {
      console.error('فشل إضافة التعليق', e)
      return null
    }
  },

  async deleteComment(taskId, commentId) {
    try {
      const res = await fetch(`${this.apiBase}/comments/${commentId}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (!res.ok) return false

      const task = this.tasks.find(t => String(t.id) === String(taskId))
      if (task && Array.isArray(task.comments)) {
        task.comments = task.comments.filter(c => String(c.id) !== String(commentId))
      }
      return true
    } catch (e) {
      console.error('فشل حذف التعليق', e)
      return false
    }
  },

  // ── Journal notes ─────────────────────────────────────────────────
  // Previously written into an undeclared store property that was never
  // persisted, so notes vanished on refresh.

  async loadDailyNotes(force = false) {
    if (!force && shouldSkipLoad('dailyNotes')) return
    try {
      const res = await fetch(`${this.apiBase}/daily-notes`, {
        headers: this.getAuthHeaders()
      })
      if (!res.ok) return
      const raw = await res.json()
      if (Array.isArray(raw)) {
        this.dailyNotes = raw.map(n => ({
          id: n.id,
          dateKey: String(n.note_date).slice(0, 10),
          content: n.content,
          createdAt: n.created_at
        }))
      }
    } catch (e) {
      console.error('فشل تحميل ملاحظات اليوميات', e)
    }
  },

  notesForDate(dateKey) {
    return this.dailyNotes.filter(n => n.dateKey === dateKey)
  },

  async addDailyNote(dateKey, content) {
    const text = (content || '').trim()
    if (!text || !dateKey) return null

    try {
      const res = await fetch(`${this.apiBase}/daily-notes`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ note_date: dateKey, content: text })
      })
      if (!res.ok) return null

      const created = await res.json()
      const note = {
        id: created.id,
        dateKey: String(created.note_date).slice(0, 10),
        content: created.content,
        createdAt: created.created_at
      }
      this.dailyNotes = [note, ...this.dailyNotes]
      return note
    } catch (e) {
      console.error('فشل حفظ ملاحظة اليوميات', e)
      return null
    }
  },

  async deleteDailyNote(noteId) {
    const before = this.dailyNotes
    this.dailyNotes = this.dailyNotes.filter(n => String(n.id) !== String(noteId))
    try {
      const res = await fetch(`${this.apiBase}/daily-notes/${noteId}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (!res.ok) this.dailyNotes = before
    } catch (e) {
      this.dailyNotes = before
      console.error('فشل حذف ملاحظة اليوميات', e)
    }
  },

  // ── Project bin ───────────────────────────────────────────────────
  // The bin panel could never populate: the server filtered deleted projects
  // out of every response, so `restoreProject` was unreachable.

  async loadTrashedProjects(force = false) {
    if (!force && shouldSkipLoad('trashedProjects')) return
    try {
      const res = await fetch(`${this.apiBase}/projects?trashed=1`, {
        headers: this.getAuthHeaders()
      })
      if (!res.ok) return
      const raw = await res.json()
      if (Array.isArray(raw)) {
        this.trashedProjects = raw.map(p => ({
          id: p.id,
          name: p.name,
          description: p.description,
          categoryName: p.category_name || null,
          isDeleted: true
        }))
      }
    } catch (e) {
      console.error('فشل تحميل سلة المهملات', e)
    }
  },

  // ── Transient feedback ────────────────────────────────────────────
  // Separate from `notifications`, which is durable and belongs to events
  // other people should see. Copying a task title to the clipboard used to
  // write a row to the database; that is what this replaces.

  _toastSeq: 0,
  _toastTimers: {},

  toast(text, tone = 'info', { timeout = 4000, action = null } = {}) {
    if (!text) return null
    const id = ++this._toastSeq
    this.toasts = [...this.toasts, { id, text, tone, action }]

    if (timeout > 0) {
      this._toastTimers[id] = setTimeout(() => this.dismissToast(id), timeout)
    }
    return id
  },

  toastSuccess(text, opts) { return this.toast(text, 'success', opts) },
  toastError(text, opts)   { return this.toast(text, 'error', { timeout: 7000, ...opts }) },

  dismissToast(id) {
    const timer = this._toastTimers[id]
    if (timer) {
      clearTimeout(timer)
      delete this._toastTimers[id]
    }
    this.toasts = this.toasts.filter(t => t.id !== id)
  },

  runToastAction(id) {
    const t = this.toasts.find(x => x.id === id)
    if (t && typeof t.action?.run === 'function') t.action.run()
    this.dismissToast(id)
  },

  // Real-time synchronization via Pusher WebSocket & Multi-Device Polling
  _echoChannel: null,
  _syncListenersAttached: false,
  _syncInterval: null,

  startRealtimeSync() {
    if (!this.currentUser || !this.currentUser.id) return

    const userId = this.currentUser.id

    // Initialize Echo WebSocket connection if not already active
    if (!this._echoChannel) {
      try {
        const echo = initEcho(this.token, this.apiBase)

        this._echoChannel = echo.private(`user.${userId}`)
          .listen('.data.changed', (event) => {
            this._handleRealtimeEvent(event)
          })

        console.log(`[Pusher] ✅ متصل بقناة user.${userId}`)
      } catch (e) {
        console.error('[Pusher] ❌ فشل الاتصال بـ Pusher', e)
      }
    }

    // Attach multi-device sync lifecycle listeners (focus, visibility, online)
    if (!this._syncListenersAttached && typeof window !== 'undefined') {
      this._syncListenersAttached = true

      window.addEventListener('focus', () => {
        this.syncRealtimeData(true)
      })

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.syncRealtimeData(true)
        }
      })

      window.addEventListener('online', () => {
        this.syncRealtimeData(true)
        if (!this._echoChannel) {
          this.startRealtimeSync()
        }
      })

      if (this._syncInterval) clearInterval(this._syncInterval)
      this._syncInterval = setInterval(() => {
        if (this.isAuthenticated && typeof document !== 'undefined' && document.visibilityState === 'visible') {
          this.syncRealtimeData(true)
        }
      }, 15000)
    }
  },

  async syncRealtimeData(isSilent = true) {
    if (!this.isAuthenticated || !this.token) return
    try {
      if (this.activeProjectId) {
        await this.loadTasks(isSilent)
      }
      await this.loadProjects(isSilent)
      await this.loadNotifications(isSilent)
      await this.loadDailyTasks(isSilent)
      await this.loadHabits(isSilent)
    } catch (e) {
      // Ignore background fetch errors
    }
  },

  stopRealtimeSync() {
    if (this._echoChannel) {
      this._echoChannel = null
    }
    if (this._syncInterval) {
      clearInterval(this._syncInterval)
      this._syncInterval = null
    }
    disconnectEcho()
  },

  _handleRealtimeEvent(event) {
    const type = event.type
    const projectId = event.projectId

    console.log(`[Pusher] 📡 تحديث مباشر: ${type}`, projectId ? `(مشروع ${projectId})` : '')

    switch (type) {
      case 'tasks':
        if (!projectId || String(projectId) === String(this.activeProjectId)) {
          this.loadTasks(true)
        }
        break
      case 'projects':
        this.loadProjects(true)
        this.loadTrashedProjects(true)
        break
      case 'notifications':
        this.loadNotifications(true)
        break
      case 'notes':
        if (!projectId || String(projectId) === String(this.activeProjectId)) {
          this.loadNotes(true)
        }
        break
      case 'folders':
        if (!projectId || String(projectId) === String(this.activeProjectId)) {
          this.loadFolders(true)
        }
        break
      case 'project_files':
        if (!projectId || String(projectId) === String(this.activeProjectId)) {
          this.loadProjectFiles(true)
        }
        break
      case 'project_categories':
        this.loadProjectCategories(true)
        break
      case 'daily_tasks':
        this.loadDailyTasks(true)
        break
      case 'habits':
        this.loadHabits(true)
        break
      case 'daily_notes':
        this.loadDailyNotes(true)
        break
      case 'ideas':
        this.loadIdeas(true)
        break
      case 'challenges':
        this.loadChallenges(true)
        break
      case 'social_accounts':
        this.loadSocialAccounts(true)
        this.loadSocialSummary()
        break
      case 'social_posts':
        this.loadSocialPosts(true)
        this.loadSocialSummary()
        break
      case 'access_credentials':
        this.loadAccessCredentials(true)
        break
      default:
        console.log(`[Pusher] نوع غير معروف: ${type}`)
    }
  },

  // Daily Tasks Management Methods (اليوميات)
  _dailyWritesPending: 0,
  _dailySyncing: false, // prevent concurrent syncs

  async loadDailyTasks(isSilent = false) {
    // Don't run while writes are pending or another sync is in progress
    if (this._dailyWritesPending > 0) return
    if (this._dailySyncing) return
    this._dailySyncing = true

    try {
      const res = await fetch(`${this.apiBase}/daily-tasks`, {
        headers: this.getAuthHeaders()
      })
      if (!res.ok) {
        // Server error or unauthenticated - don't touch local data
        this._dailySyncing = false
        return
      }

      const rawTasks = await res.json()
      if (!Array.isArray(rawTasks)) { this._dailySyncing = false; return }

      // Re-check pending writes after async fetch
      if (this._dailyWritesPending > 0) { this._dailySyncing = false; return }

      const serverTasks = rawTasks.map(t => ({
        id: t.id,
        projectId: t.project_id || null,
        title: t.title,
        notes: t.notes || '',
        subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
        category: t.category || 'عام',
        priority: t.priority || 'متوسطة',
        dueDate: t.due_date ? String(t.due_date).slice(0, 10) : null,
        dueTime: t.due_time || '',
        reminderAt: t.reminder_at || null,
        reminderRepeat: t.reminder_repeat || 'none',
        reminderSentAt: t.reminder_sent_at || null,
        completed: Boolean(t.completed),
        sortOrder: t.sort_order ?? 0,
        createdAt: t.created_at || new Date().toISOString()
      }))

      this.dailyTasks = serverTasks
      this.saveDailyTasks()
    } catch (e) {
      if (!isSilent) console.error('فشل تحميل اليوميات من السيرفر', e)
    } finally {
      this._dailySyncing = false
    }
  },

  getDailyTasksStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_daily_tasks_user_${userId}`
  },

  saveDailyTasks() {
    try {
      localStorage.setItem(this.getDailyTasksStorageKey(), JSON.stringify(this.dailyTasks))
    } catch (e) {
      console.error('فشل حفظ اليوميات في التخزين المحلي', e)
    }
  },

  async addDailyTask(taskData) {
    const tempId = Date.now()
    const minSort = (this.dailyTasks || []).reduce((min, t) => Math.min(min, t.sortOrder ?? 0), 0)
    const newTask = {
      id: tempId,
      notes: '',
      category: 'عام',
      priority: 'متوسطة',
      dueDate: new Date().toISOString().slice(0, 10),
      dueTime: '',
      reminderAt: taskData.reminderAt || null,
      reminderRepeat: taskData.reminderRepeat || 'none',
      reminderSentAt: null,
      completed: false,
      sortOrder: minSort - 1,
      createdAt: new Date().toISOString(),
      ...taskData
    }
    this.dailyTasks = [newTask, ...this.dailyTasks]
    this.saveDailyTasks()
    this._dailyWritesPending++

    try {
      const res = await fetch(`${this.apiBase}/daily-tasks`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: newTask.title,
          notes: newTask.notes || null,
          category: newTask.category,
          priority: newTask.priority,
          due_date: newTask.dueDate,
          due_time: newTask.dueTime,
          reminder_at: newTask.reminderAt,
          reminder_repeat: newTask.reminderRepeat,
          completed: newTask.completed,
          sort_order: newTask.sortOrder
        })
      })
      if (res.ok) {
        const created = await res.json()
        const idx = this.dailyTasks.findIndex(t => t.id === tempId)
        if (idx !== -1 && created.id) {
          this.dailyTasks[idx].id = created.id
          this.dailyTasks = [...this.dailyTasks]
          this.saveDailyTasks()
        }
      }
    } catch (e) {
      console.error('فشل إضافة المهمة اليومية إلى السيرفر', e)
    } finally {
      this._dailyWritesPending = Math.max(0, this._dailyWritesPending - 1)
    }
    return newTask
  },

  async toggleDailyTask(id) {
    const task = this.dailyTasks.find(t => String(t.id) === String(id))
    if (task) {
      task.completed = !task.completed
      this.dailyTasks = [...this.dailyTasks]
      this.saveDailyTasks()
      this._dailyWritesPending++

      try {
        await fetch(`${this.apiBase}/daily-tasks/${id}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ completed: task.completed })
        })
      } catch (e) {
        console.error('فشل تحديث المهمة اليومية على السيرفر', e)
      } finally {
        this._dailyWritesPending = Math.max(0, this._dailyWritesPending - 1)
      }
    }
  },

  async deleteDailyTask(id) {
    this.dailyTasks = this.dailyTasks.filter(t => String(t.id) !== String(id))
    this.saveDailyTasks()
    this._dailyWritesPending++

    try {
      await fetch(`${this.apiBase}/daily-tasks/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
    } catch (e) {
      console.error('فشل حذف المهمة اليومية من السيرفر', e)
    } finally {
      this._dailyWritesPending = Math.max(0, this._dailyWritesPending - 1)
    }
  },

  async updateDailyTask(id, data) {
    const taskIndex = this.dailyTasks.findIndex(t => String(t.id) === String(id))
    if (taskIndex !== -1) {
      const current = this.dailyTasks[taskIndex]
      const updated = { ...current, ...data }
      if (data.reminder_at !== undefined) updated.reminderAt = data.reminder_at
      if (data.reminder_repeat !== undefined) updated.reminderRepeat = data.reminder_repeat
      if (data.reminder_sent_at !== undefined) updated.reminderSentAt = data.reminder_sent_at

      this.dailyTasks[taskIndex] = updated
      this.dailyTasks = [...this.dailyTasks]
      this.saveDailyTasks()
      this._dailyWritesPending++

      try {
        const payload = {}
        if (data.title !== undefined) payload.title = data.title
        if (data.notes !== undefined) payload.notes = data.notes
        if (data.subtasks !== undefined) payload.subtasks = data.subtasks
        if (data.projectId !== undefined || data.project_id !== undefined) payload.project_id = data.projectId !== undefined ? data.projectId : data.project_id
        if (data.category !== undefined) payload.category = data.category
        if (data.priority !== undefined) payload.priority = data.priority
        if (data.dueDate !== undefined || data.due_date !== undefined) payload.due_date = data.dueDate !== undefined ? data.dueDate : data.due_date
        if (data.dueTime !== undefined || data.due_time !== undefined) payload.due_time = data.dueTime !== undefined ? data.dueTime : data.due_time
        if (data.reminderAt !== undefined || data.reminder_at !== undefined) payload.reminder_at = data.reminderAt !== undefined ? data.reminderAt : data.reminder_at
        if (data.reminderRepeat !== undefined || data.reminder_repeat !== undefined) payload.reminder_repeat = data.reminderRepeat || data.reminder_repeat
        if (data.reminderSentAt !== undefined || data.reminder_sent_at !== undefined) payload.reminder_sent_at = data.reminderSentAt || data.reminder_sent_at
        if (data.completed !== undefined) payload.completed = data.completed
        if (data.sortOrder !== undefined || data.sort_order !== undefined) payload.sort_order = data.sortOrder !== undefined ? data.sortOrder : data.sort_order

        await fetch(`${this.apiBase}/daily-tasks/${id}`, {
          method: 'PUT',
          headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload)
        })
      } catch (e) {
        console.error('فشل تعديل المهمة اليومية على السيرفر', e)
      } finally {
        this._dailyWritesPending = Math.max(0, this._dailyWritesPending - 1)
      }
    }
  },

  async reorderDailyTasks(orderedIds) {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) return

    const idMap = new Map((this.dailyTasks || []).map(t => [String(t.id), t]))
    const orderedSet = new Set(orderedIds.map(id => String(id)))

    // Replace the positions of items present in orderedIds while keeping others in place
    const queue = orderedIds.map(id => idMap.get(String(id))).filter(Boolean)
    let qIdx = 0
    const nextList = (this.dailyTasks || []).map(task => {
      if (orderedSet.has(String(task.id)) && qIdx < queue.length) {
        return queue[qIdx++]
      }
      return task
    })

    this.dailyTasks = nextList.map((t, index) => ({ ...t, sortOrder: index }))
    this.saveDailyTasks()
    this._dailyWritesPending++

    try {
      const serverIds = this.dailyTasks
        .map(t => Number(t.id))
        .filter(id => Number.isInteger(id) && id > 0)

      await fetch(`${this.apiBase}/daily-tasks/reorder`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ids: serverIds })
      })
    } catch (e) {
      console.error('فشل حفظ ترتيب المهام اليومية على السيرفر', e)
    } finally {
      this._dailyWritesPending = Math.max(0, this._dailyWritesPending - 1)
    }
  },

  async setTaskReminder(taskId, { reminderAt, reminderRepeat = 'none' }) {
    await this.updateDailyTask(taskId, {
      reminderAt,
      reminder_at: reminderAt,
      reminderRepeat,
      reminder_repeat: reminderRepeat
    })
    this.toastSuccess('تم ضبط التذكير بنجاح ⏰')
  },

  async removeTaskReminder(taskId) {
    await this.updateDailyTask(taskId, {
      reminderAt: null,
      reminder_at: null,
      reminderRepeat: 'none',
      reminder_repeat: 'none'
    })
    this.toastSuccess('تم إلغاء التذكير')
  },

  // ── Smart Recurring Reminder Engine ────────────────────────────────
  _reminderTimer: null,
  _firedReminders: new Set(),

  _startReminderEngine() {
    if (this._reminderTimer) return
    this._reminderTimer = setInterval(() => {
      this._checkDueReminders()
    }, 15000)
    this._checkDueReminders()
  },

  _checkDueReminders() {
    if (!this.dailyTasks || this.dailyTasks.length === 0) return
    const now = new Date()

    this.dailyTasks.forEach(task => {
      if (task.completed || !task.reminderAt) return

      const reminderTime = new Date(task.reminderAt)
      if (isNaN(reminderTime.getTime())) return

      if (reminderTime <= now) {
        const fireKey = `${task.id}_${task.reminderAt}`
        if (this._firedReminders.has(fireKey)) return
        this._firedReminders.add(fireKey)

        const repeatLabel = task.reminderRepeat === 'daily' ? ' (يتكرر يومياً)' :
                            task.reminderRepeat === 'weekly' ? ' (يتكرر أسبوعياً)' :
                            task.reminderRepeat === 'monthly' ? ' (يتكرر شهرياً)' : ''

        const notifTitle = `⏰ تذكير بمهمة: ${task.title}`
        const notifText = `موعد إنجاز المهمة [${task.title}] - تصنيف: ${task.category || 'عام'}${repeatLabel}`

        // Immediate reactive store update
        const memNotif = {
          id: Date.now(),
          title: notifTitle,
          text: notifText,
          isRead: false,
          timestamp: now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
        }
        this.notifications = [memNotif, ...this.notifications]

        // Persist to server / broadcast
        this.addNotification(notifTitle, notifText)

        // Toast feedback
        this.toastSuccess(`⏰ تذكير بمهمة: ${task.title}`, { timeout: 6000 })

        // Browser native push notification
        try {
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            new window.Notification(`⏰ تذكير بمهمة: ${task.title}`, {
              body: `تصنيف: ${task.category || 'عام'} | الأولوية: ${task.priority || 'متوسطة'}${repeatLabel}`,
              icon: '/favicon.ico'
            })
          }
        } catch (e) {}

        // Haptic feedback
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([150, 75, 150])
          }
        } catch (e) {}

        // Calculate next recurrence if recurring
        let nextReminderAt = null
        if (task.reminderRepeat && task.reminderRepeat !== 'none') {
          const nextDate = new Date(reminderTime)
          if (task.reminderRepeat === 'daily') {
            nextDate.setDate(nextDate.getDate() + 1)
          } else if (task.reminderRepeat === 'weekly') {
            nextDate.setDate(nextDate.getDate() + 7)
          } else if (task.reminderRepeat === 'monthly') {
            nextDate.setMonth(nextDate.getMonth() + 1)
          }
          nextReminderAt = nextDate.toISOString()
        }

        // Persist update
        this.updateDailyTask(task.id, {
          reminderAt: nextReminderAt,
          reminder_at: nextReminderAt,
          reminderSentAt: now.toISOString(),
          reminder_sent_at: now.toISOString()
        })
      }
    })
  },

  // Daily Task Categories Management (User Scoped)
  getDailyCategoriesStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_daily_task_categories_user_${userId}`
  },

  loadDailyTaskCategories() {
    try {
      const key = this.getDailyCategoriesStorageKey()
      const saved = localStorage.getItem(key)
      if (saved) {
        this.dailyTaskCategories = JSON.parse(saved)
        return
      }
    } catch (e) {
      console.error('فشل تحميل تصنيفات اليوميات للمستخدم', e)
    }
    this.dailyTaskCategories = ['عام', 'عمل', 'شخصي', 'صحة', 'دراسة', 'عاجل']
  },

  saveDailyTaskCategories() {
    try {
      const key = this.getDailyCategoriesStorageKey()
      localStorage.setItem(key, JSON.stringify(this.dailyTaskCategories))
    } catch (e) {
      console.error('فشل حفظ تصنيفات اليوميات في التخزين المحلي', e)
    }
  },

  addDailyTaskCategory(categoryName) {
    const name = categoryName ? categoryName.trim() : ''
    if (!name || this.dailyTaskCategories.includes(name)) return false
    this.dailyTaskCategories = [...this.dailyTaskCategories, name]
    this.saveDailyTaskCategories()
    return true
  },

  deleteDailyTaskCategory(categoryName) {
    if (categoryName === 'عام') return false
    this.dailyTaskCategories = this.dailyTaskCategories.filter(c => c !== categoryName)
    this.saveDailyTaskCategories()
    return true
  },

  // Habits Management Methods (يومياتي - العادات)
  _habitWritesPending: 0,
  _habitSyncing: false,

  async loadHabits(isSilent = false) {
    if (this._habitWritesPending > 0) return
    if (this._habitSyncing) return
    this._habitSyncing = true

    try {
      const res = await fetch(`${this.apiBase}/habits`, {
        headers: this.getAuthHeaders()
      })
      if (!res.ok) {
        this._habitSyncing = false
        return
      }

      const rawHabits = await res.json()
      if (!Array.isArray(rawHabits)) { this._habitSyncing = false; return }

      if (this._habitWritesPending > 0) { this._habitSyncing = false; return }

      const serverHabits = rawHabits.map(h => ({
        id: h.id,
        title: h.title,
        category: h.category || 'عام',
        icon: h.icon || '📌',
        color: h.color || 'from-blue-500 to-indigo-500',
        timeOfDay: h.time_of_day || 'anytime',
        type: h.type || 'boolean',
        targetValue: h.target_value || 1,
        unit: h.unit || 'مرة',
        frequency: h.frequency || [0, 1, 2, 3, 4, 5, 6],
        logs: h.logs || {},
        notesList: h.notes_list || [],
        checklist: h.checklist || []
      }))

      this.habits = serverHabits
      this.saveHabits()
    } catch (e) {
      if (!isSilent) console.error('فشل تحميل العادات من السيرفر', e)
    } finally {
      this._habitSyncing = false
    }
  },

  getHabitsStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_habits_user_${userId}`
  },

  saveHabits() {
    try {
      localStorage.setItem(this.getHabitsStorageKey(), JSON.stringify(this.habits))
    } catch (e) {
      console.error('فشل حفظ العادات في التخزين المحلي', e)
    }
  },

  async addHabit(habitData) {
    const tempId = Date.now() + Math.floor(Math.random() * 1000)
    const newHabit = {
      id: tempId,
      logs: {},
      frequency: [0, 1, 2, 3, 4, 5, 6],
      timeOfDay: 'anytime',
      type: 'boolean',
      targetValue: 1,
      unit: 'مرة',
      ...habitData
    }
    this.habits = [...this.habits, newHabit]
    this.saveHabits()
    this._habitWritesPending++

    try {
      const res = await fetch(`${this.apiBase}/habits`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: newHabit.title,
          category: newHabit.category,
          icon: newHabit.icon,
          color: newHabit.color,
          time_of_day: newHabit.timeOfDay,
          type: newHabit.type,
          target_value: newHabit.targetValue,
          unit: newHabit.unit,
          frequency: newHabit.frequency,
          logs: newHabit.logs,
          notes_list: newHabit.notesList,
          checklist: newHabit.checklist
        })
      })
      if (res.ok) {
        const created = await res.json()
        const idx = this.habits.findIndex(h => h.id === tempId)
        if (idx !== -1 && created.id) {
          this.habits[idx].id = created.id
          this.habits = [...this.habits]
          this.saveHabits()
        }
      }
    } catch (e) {
      console.error('فشل حفظ العادة في السيرفر', e)
    } finally {
      this._habitWritesPending = Math.max(0, this._habitWritesPending - 1)
    }
    return newHabit
  },

  async deleteHabit(id) {
    this.habits = this.habits.filter(h => String(h.id) !== String(id))
    this.saveHabits()
    this._habitWritesPending++

    try {
      await fetch(`${this.apiBase}/habits/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
    } catch (e) {
      console.error('فشل حذف العادة من السيرفر', e)
    } finally {
      this._habitWritesPending = Math.max(0, this._habitWritesPending - 1)
    }
  },

  async _saveHabitToServer(habit) {
    if (Number(habit.id) > 1_000_000_000) return // unsynced temp habit, _pushUnsyncedHabits will handle it
    this._habitWritesPending++
    try {
      await fetch(`${this.apiBase}/habits/${habit.id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: habit.title,
          category: habit.category,
          icon: habit.icon,
          color: habit.color,
          time_of_day: habit.timeOfDay,
          type: habit.type,
          target_value: habit.targetValue,
          unit: habit.unit,
          frequency: habit.frequency,
          logs: habit.logs,
          notes_list: habit.notesList,
          checklist: habit.checklist
        })
      })
    } catch (e) {
      console.error('فشل تحديث العادة على السيرفر', e)
    } finally {
      this._habitWritesPending = Math.max(0, this._habitWritesPending - 1)
    }
  },

  toggleHabitLog(habitId, dateStr, value = null, note = null) {
    const habitIndex = this.habits.findIndex(h => String(h.id) === String(habitId))
    if (habitIndex === -1) return

    const habit = this.habits[habitIndex]
    const logs = habit.logs ? { ...habit.logs } : {}

    const currentLog = logs[dateStr] || { completed: false, count: 0, note: '' }
    
    let updatedLog
    if (habit.type === 'numeric') {
      let newCount = typeof value === 'number' ? value : (currentLog.count + 1)
      if (newCount < 0) newCount = 0
      const isDone = newCount >= (habit.targetValue || 1)
      updatedLog = {
        completed: isDone,
        count: newCount,
        note: note !== null ? note : (currentLog.note || ''),
        updatedAt: new Date().toISOString()
      }
    } else {
      const isCompleted = typeof value === 'boolean' ? value : !currentLog.completed
      updatedLog = {
        completed: isCompleted,
        count: isCompleted ? 1 : 0,
        note: note !== null ? note : (currentLog.note || ''),
        updatedAt: new Date().toISOString()
      }
    }

    logs[dateStr] = updatedLog
    habit.logs = logs
    this.habits = [...this.habits]
    this.saveHabits()
    this._saveHabitToServer(habit)
  },

  updateHabitNote(habitId, dateStr, note) {
    const habit = this.habits.find(h => String(h.id) === String(habitId))
    if (!habit) return
    if (!habit.logs) habit.logs = {}
    if (!habit.logs[dateStr]) {
      habit.logs[dateStr] = { completed: false, count: 0, note: note }
    } else {
      habit.logs[dateStr].note = note
    }
    this.habits = [...this.habits]
    this.saveHabits()
    this._saveHabitToServer(habit)
  },

  addHabitNote(habitId, content, dateStr = null) {
    const habit = this.habits.find(h => String(h.id) === String(habitId))
    if (!habit) return
    if (!habit.notesList) habit.notesList = []
    
    let formattedDate = dateStr
    if (!formattedDate) {
      const now = new Date()
      const y = now.getFullYear()
      const m = String(now.getMonth() + 1).padStart(2, '0')
      const d = String(now.getDate()).padStart(2, '0')
      formattedDate = `${y}-${m}-${d}`
    }

    const newNote = {
      id: Date.now(),
      content: content.trim(),
      dateStr: formattedDate,
      createdAt: new Date().toISOString()
    }
    habit.notesList.unshift(newNote)
    this.habits = [...this.habits]
    this.saveHabits()
    this._saveHabitToServer(habit)
    return newNote
  },

  deleteHabitNote(habitId, noteId) {
    const habit = this.habits.find(h => String(h.id) === String(habitId))
    if (!habit || !habit.notesList) return
    habit.notesList = habit.notesList.filter(n => String(n.id) !== String(noteId))
    this.habits = [...this.habits]
    this.saveHabits()
    this._saveHabitToServer(habit)
  },

  addHabitChecklistItem(habitId, title) {
    const habit = this.habits.find(h => String(h.id) === String(habitId))
    if (!habit) return
    if (!habit.checklist) habit.checklist = []
    
    const newItem = {
      id: Date.now(),
      title: title.trim(),
      completed: false
    }
    habit.checklist.push(newItem)
    this.habits = [...this.habits]
    this.saveHabits()
    this._saveHabitToServer(habit)
    return newItem
  },

  toggleHabitChecklistItem(habitId, itemId) {
    const habit = this.habits.find(h => String(h.id) === String(habitId))
    if (!habit || !habit.checklist) return
    const item = habit.checklist.find(i => String(i.id) === String(itemId))
    if (item) {
      item.completed = !item.completed
      this.habits = [...this.habits]
      this.saveHabits()
      this._saveHabitToServer(habit)
    }
  },

  deleteHabitChecklistItem(habitId, itemId) {
    const habit = this.habits.find(h => String(h.id) === String(habitId))
    if (!habit || !habit.checklist) return
    habit.checklist = habit.checklist.filter(i => String(i.id) !== String(itemId))
    this.habits = [...this.habits]
    this.saveHabits()
    this._saveHabitToServer(habit)
  },

  // ── Ideas Board Management (أفكاري) ──────────────────────────────────
  _ideasWritesPending: 0,
  _ideasSyncing: false,

  getIdeasStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_ideas_user_${userId}`
  },

  getIdeaCategoriesStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_idea_categories_user_${userId}`
  },

  saveIdeas() {
    try {
      localStorage.setItem(this.getIdeasStorageKey(), JSON.stringify(this.ideas))
    } catch (e) {
      console.error('فشل حفظ الأفكار في التخزين المحلي', e)
    }
  },

  saveIdeaCategories() {
    try {
      localStorage.setItem(this.getIdeaCategoriesStorageKey(), JSON.stringify(this.ideaCategories))
    } catch (e) {
      console.error('فشل حفظ تصنيفات الأفكار', e)
    }
  },

  async loadIdeas(isSilent = false) {
    if (this._ideasWritesPending > 0) return
    if (this._ideasSyncing) return
    this._ideasSyncing = true

    try {
      const res = await fetch(`${this.apiBase}/ideas`, {
        headers: this.getAuthHeaders()
      })
      if (!res.ok) {
        this._ideasSyncing = false
        return
      }

      const rawIdeas = await res.json()
      if (!Array.isArray(rawIdeas)) { this._ideasSyncing = false; return }

      if (this._ideasWritesPending > 0) { this._ideasSyncing = false; return }

      const serverIdeas = rawIdeas.map(item => ({
        id: item.id,
        title: item.title,
        content: item.content || '',
        images: Array.isArray(item.images) ? item.images : [],
        color: item.color || 'amber',
        category: item.category || 'عام',
        is_pinned: Boolean(item.is_pinned),
        idea_date: item.idea_date ? String(item.idea_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
        sort_order: typeof item.sort_order === 'number' ? item.sort_order : 0,
        createdAt: item.created_at || new Date().toISOString()
      }))

      this.ideas = serverIdeas
      this.saveIdeas()
    } catch (e) {
      if (!isSilent) console.error('فشل تحميل الأفكار من السيرفر', e)
    } finally {
      this._ideasSyncing = false
    }
  },

  async addIdea(ideaData) {
    const tempId = Date.now()
    const newIdea = {
      id: tempId,
      title: ideaData.title || '',
      content: ideaData.content || '',
      images: Array.isArray(ideaData.images) ? ideaData.images : [],
      color: ideaData.color || 'amber',
      category: ideaData.category || 'عام',
      is_pinned: Boolean(ideaData.is_pinned),
      idea_date: ideaData.idea_date || new Date().toISOString().slice(0, 10),
      sort_order: typeof ideaData.sort_order === 'number' ? ideaData.sort_order : 0,
      createdAt: new Date().toISOString()
    }

    if (newIdea.is_pinned) {
      this.ideas = [newIdea, ...this.ideas]
    } else {
      const firstUnpinnedIndex = this.ideas.findIndex(i => !i.is_pinned)
      if (firstUnpinnedIndex === -1) {
        this.ideas = [...this.ideas, newIdea]
      } else {
        this.ideas.splice(firstUnpinnedIndex, 0, newIdea)
        this.ideas = [...this.ideas]
      }
    }

    this.saveIdeas()
    this._ideasWritesPending++

    try {
      const res = await fetch(`${this.apiBase}/ideas`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: newIdea.title,
          content: newIdea.content,
          images: newIdea.images,
          color: newIdea.color,
          category: newIdea.category,
          is_pinned: newIdea.is_pinned,
          idea_date: newIdea.idea_date,
          sort_order: newIdea.sort_order
        })
      })

      if (res.ok) {
        const created = await res.json()
        const idx = this.ideas.findIndex(t => t.id === tempId)
        if (idx !== -1 && created && created.id) {
          this.ideas[idx].id = created.id
          this.ideas = [...this.ideas]
          this.saveIdeas()
        }
        return { ...newIdea, ...(created || {}) }
      }
    } catch (e) {
      console.error('فشل حفظ الفكرة على السيرفر، تم الحفظ محلياً', e)
    } finally {
      this._ideasWritesPending = Math.max(0, this._ideasWritesPending - 1)
    }
    return newIdea
  },

  async updateIdea(id, data) {
    const idx = this.ideas.findIndex(i => String(i.id) === String(id))
    if (idx === -1) return

    this.ideas[idx] = { ...this.ideas[idx], ...data }
    this.ideas = [...this.ideas]
    this.saveIdeas()
    this._ideasWritesPending++

    try {
      const payload = {}
      if (data.title !== undefined) payload.title = data.title
      if (data.content !== undefined) payload.content = data.content
      if (data.images !== undefined) payload.images = data.images
      if (data.color !== undefined) payload.color = data.color
      if (data.category !== undefined) payload.category = data.category
      if (data.is_pinned !== undefined) payload.is_pinned = data.is_pinned
      if (data.idea_date !== undefined) payload.idea_date = data.idea_date
      if (data.sort_order !== undefined) payload.sort_order = data.sort_order

      const res = await fetch(`${this.apiBase}/ideas/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      })

      if (res.ok) {
        const updated = await res.json()
        return updated
      }
    } catch (e) {
      console.error('فشل تحديث الفكرة على السيرفر', e)
    } finally {
      this._ideasWritesPending = Math.max(0, this._ideasWritesPending - 1)
    }
  },

  async deleteIdea(id) {
    this.ideas = this.ideas.filter(i => String(i.id) !== String(id))
    this.saveIdeas()
    this._ideasWritesPending++

    try {
      await fetch(`${this.apiBase}/ideas/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
    } catch (e) {
      console.error('فشل حذف الفكرة من السيرفر', e)
    } finally {
      this._ideasWritesPending = Math.max(0, this._ideasWritesPending - 1)
    }
  },

  async togglePinIdea(id) {
    const idea = this.ideas.find(i => String(i.id) === String(id))
    if (!idea) return
    const newPinned = !idea.is_pinned
    await this.updateIdea(id, { is_pinned: newPinned })
    this.ideas.sort((a, b) => {
      if (a.is_pinned === b.is_pinned) return (a.sort_order || 0) - (b.sort_order || 0)
      return a.is_pinned ? -1 : 1
    })
    this.ideas = [...this.ideas]
    this.saveIdeas()
  },

  async reorderIdeas(orderedIds) {
    const map = new Map(this.ideas.map(i => [String(i.id), i]))
    const newIdeas = []
    orderedIds.forEach((id, index) => {
      const item = map.get(String(id))
      if (item) {
        item.sort_order = index
        newIdeas.push(item)
      }
    })
    this.ideas.forEach(i => {
      if (!orderedIds.map(String).includes(String(i.id))) {
        newIdeas.push(i)
      }
    })

    this.ideas = newIdeas
    this.saveIdeas()
    this._ideasWritesPending++

    try {
      await fetch(`${this.apiBase}/ideas/reorder`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ids: orderedIds })
      })
    } catch (e) {
      console.error('فشل حفظ ترتيب الأفكار على السيرفر', e)
    } finally {
      this._ideasWritesPending = Math.max(0, this._ideasWritesPending - 1)
    }
  },

  async uploadIdeaImage(file) {
    const formData = new FormData()
    formData.append('file', file)

    const res = await fetch(`${this.apiBase}/ideas/upload-image`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: formData
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.message || 'فشل رفع الصورة')
    }

    return await res.json()
  },

  addIdeaCategory(name) {
    const trimmed = name.trim()
    if (!trimmed || this.ideaCategories.includes(trimmed)) return false
    this.ideaCategories.push(trimmed)
    this.saveIdeaCategories()
    return true
  },

  deleteIdeaCategory(name) {
    if (name === 'عام') return false
    this.ideaCategories = this.ideaCategories.filter(c => c !== name)
    this.saveIdeaCategories()
    return true
  },

  // Challenges Management Methods (قسم التحديات)
  _challengesWritesPending: 0,
  _challengesSyncing: false,

  getChallengesStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_challenges_user_${userId}`
  },

  saveChallenges() {
    try {
      localStorage.setItem(this.getChallengesStorageKey(), JSON.stringify(this.challenges))
    } catch (e) {
      console.error('فشل حفظ التحديات محلياً', e)
    }
  },

  async loadChallenges(isSilent = false) {
    if (this._challengesWritesPending > 0) return
    if (this._challengesSyncing) return
    this._challengesSyncing = true

    try {
      const res = await fetch(`${this.apiBase}/challenges`, {
        headers: this.getAuthHeaders()
      })
      if (!res.ok) {
        this._challengesSyncing = false
        return
      }

      const rawChallenges = await res.json()
      if (!Array.isArray(rawChallenges)) { this._challengesSyncing = false; return }

      if (this._challengesWritesPending > 0) { this._challengesSyncing = false; return }

      const serverChallenges = rawChallenges.map(item => ({
        id: item.id,
        user_id: item.user_id,
        partner_id: item.partner_id,
        user: item.user || null,
        partner: item.partner || null,
        title: item.title,
        description: item.description || '',
        category: item.category || 'عام',
        icon: item.icon || '🎯',
        color: item.color || 'from-violet-600 to-indigo-600',
        start_date: item.start_date ? String(item.start_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
        end_date: item.end_date ? String(item.end_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
        total_days: Number(item.total_days) || 7,
        reward_title: item.reward_title || '',
        reward_icon: item.reward_icon || '🏆',
        reward_description: item.reward_description || '',
        conditions: Array.isArray(item.conditions) ? item.conditions : [],
        days_progress: (item.days_progress && typeof item.days_progress === 'object') ? item.days_progress : {},
        status: item.status || 'active',
        cheers: Array.isArray(item.cheers) ? item.cheers : [],
        created_at: item.created_at || new Date().toISOString()
      }))

      this.challenges = serverChallenges
      this.saveChallenges()
    } catch (e) {
      if (!isSilent) console.error('فشل تحميل التحديات من السيرفر', e)
    } finally {
      this._challengesSyncing = false
    }
  },

  async addChallenge(challengeData) {
    const tempId = Date.now()
    const newChallenge = {
      id: tempId,
      user_id: this.currentUser?.id,
      partner_id: challengeData.partner_id || null,
      user: this.currentUser ? { id: this.currentUser.id, name: this.currentUser.name, email: this.currentUser.email } : null,
      partner: challengeData.partner || null,
      title: challengeData.title || '',
      description: challengeData.description || '',
      category: challengeData.category || 'عام',
      icon: challengeData.icon || '🎯',
      color: challengeData.color || 'from-violet-600 to-indigo-600',
      start_date: challengeData.start_date || new Date().toISOString().slice(0, 10),
      end_date: challengeData.end_date || new Date().toISOString().slice(0, 10),
      total_days: Number(challengeData.total_days) || 7,
      reward_title: challengeData.reward_title || '',
      reward_icon: challengeData.reward_icon || '🏆',
      reward_description: challengeData.reward_description || '',
      conditions: Array.isArray(challengeData.conditions) ? challengeData.conditions : [],
      days_progress: challengeData.days_progress || {},
      status: 'active',
      cheers: [],
      created_at: new Date().toISOString()
    }

    this.challenges = [newChallenge, ...this.challenges]
    this.saveChallenges()
    this._challengesWritesPending++

    try {
      const res = await fetch(`${this.apiBase}/challenges`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: newChallenge.title,
          description: newChallenge.description,
          category: newChallenge.category,
          icon: newChallenge.icon,
          color: newChallenge.color,
          start_date: newChallenge.start_date,
          end_date: newChallenge.end_date,
          total_days: newChallenge.total_days,
          reward_title: newChallenge.reward_title,
          reward_icon: newChallenge.reward_icon,
          reward_description: newChallenge.reward_description,
          conditions: newChallenge.conditions,
          partner_id: newChallenge.partner_id,
          days_progress: newChallenge.days_progress,
          status: newChallenge.status
        })
      })

      if (res.ok) {
        const created = await res.json()
        const idx = this.challenges.findIndex(c => c.id === tempId)
        if (idx !== -1) {
          this.challenges[idx] = { ...this.challenges[idx], ...created, id: created.id }
          this.challenges = [...this.challenges]
          this.saveChallenges()
        }
        return created
      } else {
        console.error('فشل حفظ التحدي بالسيرفر')
        return newChallenge
      }
    } catch (e) {
      console.error('خطأ أثناء حفظ التحدي', e)
      return newChallenge
    } finally {
      this._challengesWritesPending = Math.max(0, this._challengesWritesPending - 1)
    }
  },

  async updateChallenge(id, updates) {
    const idx = this.challenges.findIndex(c => String(c.id) === String(id))
    if (idx === -1) return null

    const current = this.challenges[idx]
    const updated = { ...current, ...updates }

    // Check completion if days_progress or total_days changed
    if (updated.days_progress) {
      let completedDays = 0
      const totalDays = Number(updated.total_days) || 1
      for (const key in updated.days_progress) {
        if (updated.days_progress[key]?.completed) {
          completedDays++
        }
      }
      if (completedDays >= totalDays && totalDays > 0) {
        updated.status = 'completed'
      } else if (updated.status === 'completed' && completedDays < totalDays) {
        updated.status = 'active'
      }
    }

    this.challenges[idx] = updated
    this.challenges = [...this.challenges]
    this.saveChallenges()
    this._challengesWritesPending++

    try {
      const res = await fetch(`${this.apiBase}/challenges/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(updates)
      })

      if (res.ok) {
        const serverData = await res.json()
        const freshIdx = this.challenges.findIndex(c => String(c.id) === String(id))
        if (freshIdx !== -1) {
          this.challenges[freshIdx] = { ...this.challenges[freshIdx], ...serverData }
          this.challenges = [...this.challenges]
          this.saveChallenges()
        }
        return serverData
      }
    } catch (e) {
      console.error('خطأ تحديث التحدي في السيرفر', e)
    } finally {
      this._challengesWritesPending = Math.max(0, this._challengesWritesPending - 1)
    }
    return updated
  },

  async deleteChallenge(id) {
    this.challenges = this.challenges.filter(c => String(c.id) !== String(id))
    this.saveChallenges()
    this._challengesWritesPending++

    try {
      await fetch(`${this.apiBase}/challenges/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
    } catch (e) {
      console.error('فشل حذف التحدي من السيرفر', e)
    } finally {
      this._challengesWritesPending = Math.max(0, this._challengesWritesPending - 1)
    }
  },

  async toggleChallengeCondition(challengeId, dayNumber, conditionIndex) {
    const challenge = this.challenges.find(c => String(c.id) === String(challengeId))
    if (!challenge) return

    const daysProgress = { ...(challenge.days_progress || {}) }
    const dayKey = String(dayNumber)
    const currentDay = daysProgress[dayKey] ? { ...daysProgress[dayKey] } : { completed: false, items: {} }
    const items = { ...(currentDay.items || {}) }

    items[conditionIndex] = !items[conditionIndex]

    const conditions = challenge.conditions || []
    const allDone = conditions.length > 0 && conditions.every((_, idx) => Boolean(items[idx]))
    currentDay.items = items
    currentDay.completed = allDone
    if (allDone) {
      currentDay.completed_at = new Date().toISOString()
    } else {
      delete currentDay.completed_at
    }

    daysProgress[dayKey] = currentDay
    return await this.updateChallenge(challengeId, { days_progress: daysProgress })
  },

  async addChallengeCheer(challengeId, { message, reaction }) {
    const idx = this.challenges.findIndex(c => String(c.id) === String(challengeId))
    if (idx === -1) return null

    const current = this.challenges[idx]
    const tempCheer = {
      id: Date.now(),
      challenge_id: challengeId,
      user_id: this.currentUser?.id,
      user: this.currentUser ? { id: this.currentUser.id, name: this.currentUser.name, email: this.currentUser.email } : null,
      message: message || null,
      reaction: reaction || null,
      created_at: new Date().toISOString()
    }

    current.cheers = [...(current.cheers || []), tempCheer]
    this.challenges = [...this.challenges]
    this.saveChallenges()

    try {
      const res = await fetch(`${this.apiBase}/challenges/${challengeId}/cheer`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ message, reaction })
      })

      if (res.ok) {
        const savedCheer = await res.json()
        const freshIdx = this.challenges.findIndex(c => String(c.id) === String(challengeId))
        if (freshIdx !== -1) {
          const cheers = [...(this.challenges[freshIdx].cheers || [])]
          const cheerIdx = cheers.findIndex(ch => ch.id === tempCheer.id)
          if (cheerIdx !== -1) {
            cheers[cheerIdx] = savedCheer
          } else {
            cheers.push(savedCheer)
          }
          this.challenges[freshIdx].cheers = cheers
          this.challenges = [...this.challenges]
          this.saveChallenges()
        }
        return savedCheer
      }
    } catch (e) {
      console.error('فشل إرسال التشجيع للسيرفر', e)
    }
    return tempCheer
  },

  // ==========================================
  // Social Media Management (إدارة السوشيال ميديا)
  // ==========================================
  _socialAccountsPending: 0,
  _socialPostsPending: 0,

  getSocialAccountsStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_social_accounts_user_${userId}`
  },

  getSocialPostsStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_social_posts_user_${userId}`
  },

  getSocialSettingsStorageKey() {
    const userId = this.currentUser?.id || 'guest'
    return `mymind_social_settings_user_${userId}`
  },

  saveSocialAccountsLocal() {
    try {
      localStorage.setItem(this.getSocialAccountsStorageKey(), JSON.stringify(this.socialAccounts))
    } catch (e) {
      console.error('فشل حفظ الحسابات محلياً', e)
    }
  },

  saveSocialPostsLocal() {
    try {
      localStorage.setItem(this.getSocialPostsStorageKey(), JSON.stringify(this.socialPosts))
    } catch (e) {
      console.error('فشل حفظ المنشورات محلياً', e)
    }
  },

  saveSocialSettingsLocal() {
    try {
      localStorage.setItem(this.getSocialSettingsStorageKey(), JSON.stringify(this.socialSettings))
    } catch (e) {
      console.error('فشل حفظ الإعدادات محلياً', e)
    }
  },

  _normalizeSocialSetting(platform, raw = {}) {
    const base = {
      ...(this.socialSettings?.[platform] || {}),
      ...(raw || {}),
    }
    const normalized = {
      ...base,
      app_id: base.app_id ?? '',
      app_secret: base.app_secret ?? '',
      access_token: base.access_token ?? '',
      page_or_channel_id: base.page_or_channel_id ?? '',
      is_active: Boolean(base.is_active),
    }
    if (platform === 'youtube' || 'api_key' in base) {
      normalized.api_key = base.api_key ?? ''
    }
    if (platform === 'facebook' || platform === 'instagram' || 'webhook_verify_token' in base) {
      normalized.webhook_verify_token = base.webhook_verify_token ?? ''
    }
    return normalized
  },

  async loadSocialAccounts(isSilent = false, projectId = null) {
    if (!this.token) return []
    const hasProjectScope = projectId !== null && projectId !== undefined && projectId !== '' && projectId !== 'all'
    if (!hasProjectScope && this._socialAccountsPending > 0) return this.socialAccounts
    try {
      const params = new URLSearchParams()
      if (hasProjectScope) {
        params.append('project_id', String(projectId))
      }
      const queryStr = params.toString() ? `?${params.toString()}` : ''
      const res = await fetch(`${this.apiBase}/social/accounts${queryStr}`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data)) {
          if (!hasProjectScope) {
            this.socialAccounts = data
            this.saveSocialAccountsLocal()
          }
          return data
        }
      } else if (!isSilent) {
        const err = await res.json().catch(() => ({}))
        this.toastError(err.message || 'تعذر تحميل حسابات السوشيال ميديا')
      }
    } catch (e) {
      if (!isSilent) {
        console.error('فشل تحميل حسابات السوشيال ميديا', e)
        this.toastError('تعذر الاتصال بالخادم أثناء تحميل الحسابات')
      }
    }
    return []
  },

  async connectSocialAccount(accountData) {
    this._socialAccountsPending++
    try {
      const res = await fetch(`${this.apiBase}/social/accounts`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(accountData)
      })
      if (res.ok) {
        const saved = await res.json()
        const nextAccounts = [...(this.socialAccounts || [])]
        const idx = nextAccounts.findIndex(a => a.id === saved.id || (a.platform === saved.platform && a.account_id === saved.account_id))
        if (idx !== -1) {
          nextAccounts[idx] = saved
        } else {
          nextAccounts.unshift(saved)
        }
        this.socialAccounts = nextAccounts
        this.saveSocialAccountsLocal()
        this.addNotification('ربط حساب', `تم ربط حساب ${saved.account_name} بنجاح.`)
        await this.loadSocialSummary()
        return saved
      } else {
        const err = await res.json().catch(() => ({}))
        const firstErr = err.errors ? Object.values(err.errors).flat()[0] : null
        this.toastError(firstErr || err.message || 'تعذر ربط الحساب، يرجى المحاولة مجدداً')
        return null
      }
    } catch (e) {
      console.error('فشل ربط الحساب', e)
      this.toastError('تعذر الاتصال بالخادم أثناء ربط الحساب')
      return null
    } finally {
      this._socialAccountsPending = Math.max(0, this._socialAccountsPending - 1)
    }
  },

  async assignSocialAccountToProject(socialAccountDbId, projectId) {
    const targetProjectId = (projectId !== null && projectId !== undefined && projectId !== '' && projectId !== 'unassigned')
      ? Number(projectId)
      : null
    const normalizedProjectId = (targetProjectId !== null && Number.isFinite(targetProjectId) && targetProjectId > 0)
      ? targetProjectId
      : null

    const prevAccounts = (this.socialAccounts || []).map(a => ({ ...a }))
    const idx = (this.socialAccounts || []).findIndex(a => Number(a.id) === Number(socialAccountDbId))
    const matchedProj = normalizedProjectId !== null
      ? (this.projects || []).find(p => Number(p.id) === normalizedProjectId)
      : null

    if (idx !== -1) {
      const next = [...this.socialAccounts]
      next[idx] = {
        ...next[idx],
        project_id: normalizedProjectId,
        project: matchedProj
          ? {
              id: matchedProj.id,
              name: matchedProj.name,
              icon: matchedProj.icon || null,
              accent_color: matchedProj.accentColor || matchedProj.accent_color || null,
            }
          : null,
      }
      this.socialAccounts = next
      this.saveSocialAccountsLocal()
    }

    this._socialAccountsPending++
    try {
      const res = await fetch(`${this.apiBase}/social/accounts/${socialAccountDbId}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ project_id: normalizedProjectId })
      })
      if (res.ok) {
        const updated = await res.json()
        const freshIdx = (this.socialAccounts || []).findIndex(a => Number(a.id) === Number(socialAccountDbId))
        if (freshIdx !== -1) {
          const next = [...this.socialAccounts]
          next[freshIdx] = updated
          this.socialAccounts = next
          this.saveSocialAccountsLocal()
        }
        if (normalizedProjectId !== null) {
          const projName = updated?.project?.name || matchedProj?.name
          this.toastSuccess(projName ? `تم ربط القناة بمشروع "${projName}" بنجاح` : 'تم ربط القناة بالمشروع بنجاح')
        } else {
          this.toastSuccess('تم إلغاء ربط القناة بالمشروع بنجاح')
        }
        await this.loadSocialSummary()
        await this.loadSocialAnalytics()
        return updated
      } else {
        this.socialAccounts = prevAccounts
        this.saveSocialAccountsLocal()
        const err = await res.json().catch(() => ({}))
        const firstErr = err.errors ? Object.values(err.errors).flat()[0] : null
        this.toastError(firstErr || err.message || 'تعذر تحديث ربط القناة بالمشروع')
        return null
      }
    } catch (e) {
      this.socialAccounts = prevAccounts
      this.saveSocialAccountsLocal()
      console.error('فشل ربط القناة بالمشروع', e)
      this.toastError('تعذر الاتصال بالخادم أثناء تحديث ربط القناة')
      return null
    } finally {
      this._socialAccountsPending = Math.max(0, this._socialAccountsPending - 1)
    }
  },

  getProjectSocialAccounts(projectId) {
    if (projectId === 'unassigned') {
      return (this.socialAccounts || []).filter(a => a.project_id === null || a.project_id === undefined)
    }
    if (projectId === null || projectId === undefined || projectId === '') {
      return []
    }
    const targetId = Number(projectId)
    return (this.socialAccounts || []).filter(
      a => a.project_id !== null && a.project_id !== undefined && Number(a.project_id) === targetId
    )
  },

  getProjectSocialStats(projectId) {
    const projectAccounts = this.getProjectSocialAccounts(projectId)
    const summaryRow = (this.socialSummary?.by_project || []).find(
      bp => bp && bp.project_id !== null && bp.project_id !== undefined && Number(bp.project_id) === Number(projectId)
    )

    if (projectAccounts.length === 0 && (this.socialAccounts || []).length === 0 && summaryRow) {
      return {
        channelsCount: Number(summaryRow.accounts_count || 0),
        totalFollowers: Number(summaryRow.total_followers || 0),
        totalPosts: Number(summaryRow.total_posts || 0),
        scheduledPosts: Number(summaryRow.scheduled_posts || 0),
        publishedPosts: Number(summaryRow.published_posts || 0),
        draftPosts: Number(summaryRow.draft_posts || 0),
        totalInteractions: Number(summaryRow.total_interactions || 0),
      }
    }

    const channelsCount = projectAccounts.length
    const totalFollowers = projectAccounts.reduce((sum, a) => sum + Number(a.followers_count || 0), 0)
    const projectAccountIds = new Set(projectAccounts.map(a => String(a.account_id)))

    if (channelsCount === 0) {
      return {
        channelsCount: 0,
        totalFollowers: 0,
        totalPosts: 0,
        scheduledPosts: 0,
        publishedPosts: 0,
        draftPosts: 0,
        totalInteractions: 0,
      }
    }

    if ((this.socialPosts || []).length === 0 && summaryRow) {
      return {
        channelsCount,
        totalFollowers,
        totalPosts: Number(summaryRow.total_posts || 0),
        scheduledPosts: Number(summaryRow.scheduled_posts || 0),
        publishedPosts: Number(summaryRow.published_posts || 0),
        draftPosts: Number(summaryRow.draft_posts || 0),
        totalInteractions: Number(summaryRow.total_interactions || 0),
      }
    }

    const dedupedPosts = []
    const seenPostIds = new Set()
    for (const post of (this.socialPosts || [])) {
      if (!post) continue
      const postAccIds = Array.isArray(post.account_ids) ? post.account_ids.map(String) : []
      const matchesAccount = postAccIds.some(aid => projectAccountIds.has(aid))
      const matchesPostProject = postAccIds.length === 0 && post.project_id != null && Number(post.project_id) === Number(projectId)
      if (!matchesAccount && !matchesPostProject) continue

      const key = post.id !== undefined && post.id !== null ? String(post.id) : null
      if (key) {
        if (seenPostIds.has(key)) continue
        seenPostIds.add(key)
      }
      dedupedPosts.push(post)
    }

    let scheduledPosts = 0
    let publishedPosts = 0
    let draftPosts = 0
    let totalInteractions = 0

    for (const post of dedupedPosts) {
      if (post.status === 'scheduled') scheduledPosts++
      else if (post.status === 'published') publishedPosts++
      else if (post.status === 'draft') draftPosts++

      const m = post.metrics || {}
      totalInteractions += Number(m.likes || 0) + Number(m.comments || 0) + Number(m.shares || 0)
    }

    return {
      channelsCount,
      totalFollowers,
      totalPosts: dedupedPosts.length,
      scheduledPosts,
      publishedPosts,
      draftPosts,
      totalInteractions,
    }
  },

  async migrateLegacyProjectSocialMeta() {
    if (typeof localStorage === 'undefined') return
    const keys = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('mymind_proj_meta_')) {
        keys.push(k)
      }
    }

    for (const key of keys) {
      const rawId = key.slice('mymind_proj_meta_'.length)
      const projectId = Number(rawId)
      if (!Number.isFinite(projectId) || projectId <= 0) continue

      let meta
      try {
        meta = JSON.parse(localStorage.getItem(key) || '{}')
      } catch (e) {
        continue
      }

      if (!meta || typeof meta !== 'object' || !Object.prototype.hasOwnProperty.call(meta, 'socialAccountIds')) {
        continue
      }

      const legacyIds = Array.isArray(meta.socialAccountIds) ? meta.socialAccountIds : []
      if (legacyIds.length > 0 && (this.projects || []).some(p => Number(p.id) === projectId)) {
        for (const accId of legacyIds) {
          const acc = (this.socialAccounts || []).find(a => Number(a.id) === Number(accId))
          if (acc && (acc.project_id === null || acc.project_id === undefined)) {
            await this.assignSocialAccountToProject(acc.id, projectId)
          }
        }
      }

      delete meta.socialAccountIds
      try {
        localStorage.setItem(key, JSON.stringify(meta))
      } catch (e) {
        console.error('فشل تنظيف بيانات ربط السوشيال القديمة للمشروع', e)
      }
    }
  },

  async disconnectSocialAccount(id) {
    const prevAccounts = [...(this.socialAccounts || [])]
    const prevPosts = [...(this.socialPosts || [])]
    const targetAccount = this.socialAccounts.find(a => a.id === id)
    const targetAccountId = targetAccount ? String(targetAccount.account_id) : null

    this.socialAccounts = this.socialAccounts.filter(a => a.id !== id)
    if (targetAccountId) {
      this.socialPosts = this.socialPosts.filter(p => {
        const accIds = (p.account_ids || []).map(String)
        if (accIds.includes(targetAccountId)) {
          return accIds.length > 1
        }
        return true
      })
      this.saveSocialPostsLocal()
    }
    this.saveSocialAccountsLocal()
    this._socialAccountsPending++

    try {
      const res = await fetch(`${this.apiBase}/social/accounts/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (!res.ok) {
        this.socialAccounts = prevAccounts
        this.socialPosts = prevPosts
        this.saveSocialAccountsLocal()
        this.saveSocialPostsLocal()
        const err = await res.json().catch(() => ({}))
        this.toastError(err.message || 'تعذر فصل الحساب، يرجى المحاولة لاحقاً')
        return false
      } else {
        this.addNotification('فصل حساب', 'تم فصل الحساب وحذف منشوراته بنجاح.')
        await this.loadSocialPosts()
        await this.loadSocialAnalytics()
        await this.loadSocialSummary()
        return true
      }
    } catch (e) {
      this.socialAccounts = prevAccounts
      this.socialPosts = prevPosts
      this.saveSocialAccountsLocal()
      this.saveSocialPostsLocal()
      console.error('فشل فصل الحساب', e)
      this.toastError('تعذر الاتصال بالخادم أثناء فصل الحساب')
      return false
    } finally {
      this._socialAccountsPending = Math.max(0, this._socialAccountsPending - 1)
    }
  },

  async loadAvailablePages(platform = 'facebook') {
    if (!this.token) return { needs_login: true, pages: [] }
    try {
      const res = await fetch(`${this.apiBase}/social/available-pages?platform=${encodeURIComponent(platform)}`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data)) {
          return { needs_login: false, pages: data }
        }
        return data
      } else {
        const err = await res.json().catch(() => ({}))
        if (res.status === 401) {
          return { needs_login: true, pages: [], message: err.message }
        }
        this.toastError(err.message || 'تعذر جلب الصفحات المتاحة من المنصة')
        return null
      }
    } catch (e) {
      console.error('فشل جلب الصفحات المتاحة', e)
      this.toastError('تعذر الاتصال بالخادم أثناء جلب الصفحات المتاحة')
      return null
    }
  },

  async getSocialOAuthRedirectUrl(platform = 'facebook') {
    if (!this.token) return null
    try {
      const res = await fetch(`${this.apiBase}/social/oauth/${platform}/redirect`, {
        headers: this.getAuthHeaders()
      })
      const data = await res.json()
      if (res.ok) {
        return data
      }
      return { error: data.error || 'error', message: data.message || 'تعذر بدء تسجيل الدخول' }
    } catch (e) {
      return { error: 'network_error', message: 'خطأ في الاتصال بالخادم' }
    }
  },

  async checkSocialAuthStatus(platform = 'facebook') {
    if (!this.token) return { is_authenticated: false, has_app_credentials: false }
    try {
      const res = await fetch(`${this.apiBase}/social/oauth/${platform}/status`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        return await res.json()
      }
    } catch (e) {
      console.error('فشل فحص حالة تسجيل الدخول', e)
    }
    return { is_authenticated: false, has_app_credentials: false }
  },

  async socialDemoLogin(platform = 'facebook', token = null) {
    if (!this.token) return false
    try {
      const res = await fetch(`${this.apiBase}/social/oauth/${platform}/demo-login`, {
        method: 'POST',
        headers: {
          ...this.getAuthHeaders(),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ access_token: token })
      })
      return res.ok
    } catch (e) {
      console.error('فشل تسجيل الدخول', e)
      return false
    }
  },

  async socialLogout(platform = 'facebook') {
    if (!this.token) return false
    try {
      const res = await fetch(`${this.apiBase}/social/oauth/${platform}/logout`, {
        method: 'POST',
        headers: this.getAuthHeaders()
      })
      return res.ok
    } catch (e) {
      console.error('فشل تسجيل الخروج', e)
      return false
    }
  },

  async loadSocialPosts(isSilent = false, filters = {}) {
    if (!this.token) return []
    const safeFilters = filters && typeof filters === 'object' ? filters : {}
    const hasStatus = Boolean(safeFilters.status && safeFilters.status !== 'all')
    const hasPlatform = Boolean(safeFilters.platform && safeFilters.platform !== 'all')
    const hasAccount = Boolean(safeFilters.account_id && safeFilters.account_id !== 'all')
    const hasProject = safeFilters.project_id !== null && safeFilters.project_id !== undefined && safeFilters.project_id !== '' && safeFilters.project_id !== 'all'
    const hasSearch = Boolean(safeFilters.search && String(safeFilters.search).trim())
    const isNarrowed = hasStatus || hasPlatform || hasAccount || hasProject || hasSearch

    if (!isNarrowed && this._socialPostsPending > 0) return this.socialPosts
    try {
      const params = new URLSearchParams()
      if (hasStatus) params.append('status', safeFilters.status)
      if (hasPlatform) params.append('platform', safeFilters.platform)
      if (hasAccount) params.append('account_id', safeFilters.account_id)
      if (hasProject) params.append('project_id', String(safeFilters.project_id))
      if (hasSearch) params.append('search', String(safeFilters.search))

      const url = `${this.apiBase}/social/posts${params.toString() ? '?' + params.toString() : ''}`
      const res = await fetch(url, { headers: this.getAuthHeaders() })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data)) {
          if (!isNarrowed) {
            this.socialPosts = data
            this.saveSocialPostsLocal()
          }
          return data
        }
      } else if (!isSilent) {
        const err = await res.json().catch(() => ({}))
        this.toastError(err.message || 'تعذر تحميل منشورات السوشيال ميديا')
      }
    } catch (e) {
      if (!isSilent) {
        console.error('فشل تحميل منشورات السوشيال ميديا', e)
        this.toastError('تعذر الاتصال بالخادم أثناء تحميل المنشورات')
      }
    }
    return []
  },

  async loadSocialAnalytics(platform = 'all', accountId = null, projectId = null) {
    if (!this.token) return null
    let effPlatform = platform || 'all'
    let effAccountId = accountId
    let effProjectId = projectId
    if (typeof platform === 'object' && platform !== null) {
      effPlatform = platform.platform || 'all'
      effAccountId = platform.accountId ?? platform.account_id ?? null
      effProjectId = platform.projectId ?? platform.project_id ?? null
    }

    try {
      const params = new URLSearchParams()
      if (effPlatform && effPlatform !== 'all') params.append('platform', effPlatform)
      if (effAccountId && effAccountId !== 'all') params.append('account_id', effAccountId)
      if (effProjectId !== null && effProjectId !== undefined && effProjectId !== '' && effProjectId !== 'all') {
        params.append('project_id', String(effProjectId))
      }

      const url = `${this.apiBase}/social/analytics${params.toString() ? '?' + params.toString() : ''}`
      const res = await fetch(url, { headers: this.getAuthHeaders() })
      if (res.ok) {
        const data = await res.json()
        const normalizedAnalytics = {
          summary: data?.summary || {
            total_pages: 0,
            total_posts: 0,
            total_followers: 0,
            total_likes: 0,
            total_comments: 0,
            total_shares: 0,
            total_interactions: 0,
            average_engagement_rate: 0,
            total_reach: 0,
            total_impressions: 0,
            last_synced_at: null,
          },
          projects: Array.isArray(data?.projects) ? data.projects : [],
          pages: Array.isArray(data?.pages) ? data.pages : [],
          posts: Array.isArray(data?.posts) ? data.posts : [],
        }
        this.socialAnalytics = normalizedAnalytics
        if (normalizedAnalytics.summary?.last_synced_at) {
          this.socialLastSyncedAt = normalizedAnalytics.summary.last_synced_at
        }
        if (normalizedAnalytics.pages.length > 0 && Array.isArray(this.socialAccounts)) {
          let accountsUpdated = false
          this.socialAccounts = this.socialAccounts.map(acc => {
            const matchedPage = normalizedAnalytics.pages.find(
              pg => String(pg.account_id) === String(acc.account_id) && pg.platform === acc.platform
            )
            if (matchedPage && Number(matchedPage.followers_count) !== Number(acc.followers_count)) {
              accountsUpdated = true
              return { ...acc, followers_count: matchedPage.followers_count }
            }
            return acc
          })
          if (accountsUpdated) {
            this.saveSocialAccountsLocal()
          }
        }
        if (normalizedAnalytics.posts.length > 0) {
          // Merge updated analytics metrics into socialPosts without wiping scheduled/draft/other-platform posts
          const existingMap = new Map((this.socialPosts || []).map(p => [String(p.id), p]))
          for (const analyzedPost of normalizedAnalytics.posts) {
            const key = String(analyzedPost.id)
            if (existingMap.has(key)) {
              existingMap.set(key, {
                ...existingMap.get(key),
                ...analyzedPost,
                metrics: analyzedPost.metrics || existingMap.get(key).metrics
              })
            } else {
              existingMap.set(key, analyzedPost)
            }
          }
          this.socialPosts = Array.from(existingMap.values())
          this.saveSocialPostsLocal()
        }
        return normalizedAnalytics
      } else {
        const err = await res.json().catch(() => ({}))
        this.toastError(err.message || 'تعذر تحميل تحليلات السوشيال ميديا')
      }
    } catch (e) {
      console.error('فشل تحميل تحليلات السوشيال ميديا', e)
      this.toastError('تعذر الاتصال بالخادم أثناء تحميل التحليلات')
    }
    return null
  },

  async syncSocialPosts(options = {}) {
    if (!this.token) return false
    const platform = typeof options === 'string' ? options : (options?.platform || 'all')
    const accountId = typeof options === 'object' && options !== null ? (options.accountId || options.account_id || 'all') : 'all'
    const projectId = typeof options === 'object' && options !== null ? (options.projectId ?? options.project_id ?? null) : null
    const silentToast = typeof options === 'object' && options !== null ? Boolean(options.silentToast) : false
    const hasProjectScope = projectId !== null && projectId !== undefined && projectId !== '' && projectId !== 'all'
    const isUnscoped = (!platform || platform === 'all') && (!accountId || accountId === 'all') && !hasProjectScope

    try {
      const params = new URLSearchParams()
      if (platform && platform !== 'all') params.append('platform', platform)
      if (accountId && accountId !== 'all') params.append('account_id', accountId)
      if (hasProjectScope) params.append('project_id', String(projectId))
      const queryStr = params.toString() ? `?${params.toString()}` : ''

      const bodyPayload = {
        platform: platform || 'all',
        account_id: accountId || 'all',
      }
      if (hasProjectScope) {
        bodyPayload.project_id = projectId
      }

      const res = await fetch(`${this.apiBase}/social/sync-posts${queryStr}`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(bodyPayload)
      })
      if (res.ok) {
        const result = await res.json()
        this.socialLastSyncedAt = result.last_synced_at || new Date().toISOString()
        if (isUnscoped && Array.isArray(result.accounts)) {
          this.socialAccounts = result.accounts
          this.saveSocialAccountsLocal()
        }
        if (isUnscoped && Array.isArray(result.posts)) {
          this.socialPosts = result.posts
          this.saveSocialPostsLocal()
        }
        await this.loadSocialAccounts(true)
        await this.loadSocialPosts(true)
        await this.loadSocialSummary()
        await this.loadSocialAnalytics(platform || 'all', accountId !== 'all' ? accountId : null, hasProjectScope ? projectId : null)
        if (result.message) {
          this.addNotification('تحديث إحصائيات السوشيال ميديا', result.message)
          if (!silentToast && typeof this.toastSuccess === 'function') {
            this.toastSuccess(result.message)
          }
        }
        return result || true
      } else {
        const err = await res.json().catch(() => ({}))
        if (!silentToast && typeof this.toastError === 'function') {
          this.toastError(err.message || 'تعذر مزامنة المنشورات والإحصائيات من المنصة')
        }
        return false
      }
    } catch (e) {
      console.error('فشل مزامنة المنشورات الخارجية', e)
      if (!silentToast && typeof this.toastError === 'function') {
        this.toastError('تعذر تحديث الإحصائيات من المنصة حالياً')
      }
    }
    return false
  },

  async refreshSocialStats(options = {}) {
    return await this.syncSocialPosts(options)
  },

  async uploadSocialMedia(file, onProgress = null) {
    return new Promise((resolve, reject) => {
      const formData = new FormData()
      formData.append('file', file)

      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${this.apiBase}/social/upload-media`)

      if (this.token) {
        xhr.setRequestHeader('Authorization', `Bearer ${this.token}`)
      }
      const socketId = getSocketId()
      if (socketId) {
        xhr.setRequestHeader('X-Socket-ID', socketId)
      }
      xhr.setRequestHeader('Accept', 'application/json')

      if (onProgress && xhr.upload) {
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const percent = Math.round((e.loaded / e.total) * 100)
            onProgress(percent)
          }
        }
      }

      xhr.onload = () => {
        try {
          const res = JSON.parse(xhr.responseText || '{}')
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(res)
          } else {
            const msg = res.message || (res.errors && Object.values(res.errors).flat().join(', ')) || `فشل رفع الملف (${xhr.status})`
            reject(new Error(msg))
          }
        } catch (e) {
          if (xhr.status === 413) {
            reject(new Error('حجم الملف كبير جداً ويتجاوز الحد الأقصى المسموح في السيرفر'))
          } else {
            reject(new Error(`فشل رفع الملف (رمز الخطأ: ${xhr.status})`))
          }
        }
      }

      xhr.onerror = () => {
        reject(new Error('حدث خطأ في الاتصال أثناء رفع الملف، يرجى التحقق من اتصال الإنترنت'))
      }

      xhr.send(formData)
    })
  },

  async createSocialPost(postData) {
    const tempId = Date.now()
    const tempPost = {
      id: tempId,
      content: postData.content || '',
      media_urls: postData.media_urls || [],
      platforms: postData.platforms || [],
      account_ids: postData.account_ids || [],
      status: postData.status || 'draft',
      scheduled_at: postData.scheduled_at || null,
      published_at: postData.status === 'published' ? new Date().toISOString() : null,
      platform_post_ids: {},
      created_at: new Date().toISOString(),
    }

    this.socialPosts = [tempPost, ...(this.socialPosts || [])]
    this.saveSocialPostsLocal()
    this._socialPostsPending++

    try {
      const res = await fetch(`${this.apiBase}/social/posts`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(postData)
      })
      if (res.ok) {
        const saved = await res.json()
        const nextPosts = [...this.socialPosts]
        const idx = nextPosts.findIndex(p => p.id === tempId)
        if (idx !== -1) {
          nextPosts[idx] = saved
        } else {
          nextPosts.unshift(saved)
        }
        this.socialPosts = nextPosts
        this.saveSocialPostsLocal()

        if (saved?.status === 'failed') {
          this.toastError(saved.error_message || 'فشل نشر المنشور على المنصة')
          await this.loadSocialSummary()
          return saved
        }

        const actionText = saved.status === 'published' ? 'تم نشر المنشور' : (saved.status === 'scheduled' ? 'تمت جدولة المنشور' : 'تم حفظ المسودة')
        this.addNotification('إدارة السوشيال ميديا', actionText)
        await this.loadSocialSummary()
        return saved
      } else {
        this.socialPosts = (this.socialPosts || []).filter(p => p.id !== tempId)
        this.saveSocialPostsLocal()
        const err = await res.json().catch(() => ({}))
        const firstErr = err.errors ? Object.values(err.errors).flat()[0] : null
        this.toastError(firstErr || err.message || 'تعذر إنشاء المنشور، يرجى المحاولة مجدداً')
        return null
      }
    } catch (e) {
      this.socialPosts = (this.socialPosts || []).filter(p => p.id !== tempId)
      this.saveSocialPostsLocal()
      console.error('فشل إنشاء المنشور', e)
      this.toastError('تعذر الاتصال بالخادم أثناء إنشاء المنشور')
      return null
    } finally {
      this._socialPostsPending = Math.max(0, this._socialPostsPending - 1)
    }
  },

  async updateSocialPost(id, postData) {
    const prevPosts = (this.socialPosts || []).map(p => ({ ...p }))
    const idx = (this.socialPosts || []).findIndex(p => p.id === id)
    if (idx !== -1) {
      const next = [...this.socialPosts]
      next[idx] = { ...next[idx], ...postData }
      this.socialPosts = next
      this.saveSocialPostsLocal()
    }
    this._socialPostsPending++

    try {
      const res = await fetch(`${this.apiBase}/social/posts/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(postData)
      })
      if (res.ok) {
        const updated = await res.json()
        const freshIdx = (this.socialPosts || []).findIndex(p => p.id === id)
        if (freshIdx !== -1) {
          const next = [...this.socialPosts]
          next[freshIdx] = updated
          this.socialPosts = next
          this.saveSocialPostsLocal()
        }
        if (updated?.status === 'failed') {
          this.toastError(updated.error_message || 'فشل نشر المنشور على المنصة')
        }
        await this.loadSocialSummary()
        return updated
      } else {
        this.socialPosts = prevPosts
        this.saveSocialPostsLocal()
        const err = await res.json().catch(() => ({}))
        const firstErr = err.errors ? Object.values(err.errors).flat()[0] : null
        this.toastError(firstErr || err.message || 'تعذر تحديث المنشور')
        return null
      }
    } catch (e) {
      this.socialPosts = prevPosts
      this.saveSocialPostsLocal()
      console.error('فشل تحديث المنشور', e)
      this.toastError('تعذر الاتصال بالخادم أثناء تحديث المنشور')
      return null
    } finally {
      this._socialPostsPending = Math.max(0, this._socialPostsPending - 1)
    }
  },

  async publishSocialPostNow(id) {
    const prevPosts = (this.socialPosts || []).map(p => ({ ...p }))
    const idx = (this.socialPosts || []).findIndex(p => p.id === id)
    if (idx !== -1) {
      const next = [...this.socialPosts]
      next[idx] = { ...next[idx], status: 'published', published_at: new Date().toISOString() }
      this.socialPosts = next
      this.saveSocialPostsLocal()
    }
    this._socialPostsPending++

    try {
      const res = await fetch(`${this.apiBase}/social/posts/${id}/publish`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' })
      })
      const resp = await res.json().catch(() => ({}))
      if (res.ok) {
        const savedPost = resp?.post || resp
        const freshIdx = (this.socialPosts || []).findIndex(p => p.id === id)
        if (freshIdx !== -1 && savedPost && typeof savedPost === 'object' && savedPost.id) {
          const next = [...this.socialPosts]
          next[freshIdx] = savedPost
          this.socialPosts = next
          this.saveSocialPostsLocal()
        }
        if (savedPost?.status === 'failed') {
          this.toastError(savedPost.error_message || resp?.message || 'فشل نشر المنشور على المنصة')
          await this.loadSocialSummary()
          return savedPost
        }
        this.addNotification('نشر ناجح', 'تم نشر المنشور فوراً بنجاح!')
        await this.loadSocialSummary()
        return savedPost
      } else {
        if (resp?.post && typeof resp.post === 'object') {
          const freshIdx = (this.socialPosts || []).findIndex(p => p.id === id)
          if (freshIdx !== -1) {
            const next = [...this.socialPosts]
            next[freshIdx] = resp.post
            this.socialPosts = next
            this.saveSocialPostsLocal()
          }
          this.toastError(resp.post.error_message || resp.message || 'فشل نشر المنشور على المنصة')
          await this.loadSocialSummary()
          return resp.post
        }
        this.socialPosts = prevPosts
        this.saveSocialPostsLocal()
        this.toastError(resp?.message || 'تعذر نشر المنشور على المنصة')
        return null
      }
    } catch (e) {
      this.socialPosts = prevPosts
      this.saveSocialPostsLocal()
      console.error('فشل نشر المنشور', e)
      this.toastError('تعذر الاتصال بالخادم أثناء نشر المنشور')
      return null
    } finally {
      this._socialPostsPending = Math.max(0, this._socialPostsPending - 1)
    }
  },

  async deleteSocialPost(id) {
    const prev = [...(this.socialPosts || [])]
    this.socialPosts = this.socialPosts.filter(p => p.id !== id)
    this.saveSocialPostsLocal()
    this._socialPostsPending++

    try {
      const res = await fetch(`${this.apiBase}/social/posts/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (!res.ok) {
        this.socialPosts = prev
        this.saveSocialPostsLocal()
        const err = await res.json().catch(() => ({}))
        this.toastError(err.message || 'تعذر حذف المنشور')
        return false
      } else {
        this.addNotification('حذف منشور', 'تم حذف المنشور بنجاح.')
        await this.loadSocialSummary()
        return true
      }
    } catch (e) {
      this.socialPosts = prev
      this.saveSocialPostsLocal()
      console.error('فشل حذف المنشور', e)
      this.toastError('تعذر الاتصال بالخادم أثناء حذف المنشور')
      return false
    } finally {
      this._socialPostsPending = Math.max(0, this._socialPostsPending - 1)
    }
  },

  async loadSocialSettings(isSilent = false) {
    if (!this.token) return null
    try {
      const res = await fetch(`${this.apiBase}/social/settings`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const data = await res.json()
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          const next = { ...this.socialSettings }
          for (const p of ['facebook', 'instagram', 'youtube', 'linkedin']) {
            if (data[p]) {
              next[p] = this._normalizeSocialSetting(p, data[p])
            }
          }
          this.socialSettings = next
          this.saveSocialSettingsLocal()
          return this.socialSettings
        }
      } else if (!isSilent) {
        const err = await res.json().catch(() => ({}))
        this.toastError(err.message || 'تعذر تحميل إعدادات السوشيال ميديا')
      }
    } catch (e) {
      if (!isSilent) {
        console.error('فشل تحميل إعدادات السوشيال ميديا', e)
        this.toastError('تعذر الاتصال بالخادم أثناء تحميل الإعدادات')
      }
    }
    return null
  },

  async saveSocialSettings(platform, settingsData) {
    const prevSettings = { ...(this.socialSettings || {}) }
    const cleanInput = {}
    for (const [k, v] of Object.entries(settingsData || {})) {
      if (v !== undefined) {
        cleanInput[k] = typeof v === 'string' ? v : v
      }
    }

    try {
      this.socialSettings = {
        ...this.socialSettings,
        [platform]: this._normalizeSocialSetting(platform, cleanInput),
      }
      this.saveSocialSettingsLocal()

      const res = await fetch(`${this.apiBase}/social/settings`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          platform,
          ...cleanInput
        })
      })
      if (res.ok) {
        const resp = await res.json()
        if (resp.setting) {
          this.socialSettings = {
            ...this.socialSettings,
            [platform]: this._normalizeSocialSetting(platform, resp.setting),
          }
          this.saveSocialSettingsLocal()
        }
        this.addNotification('إعدادات المنصة', `تم حفظ إعدادات ${platform} بنجاح.`)
        return this.socialSettings[platform]
      } else {
        this.socialSettings = prevSettings
        this.saveSocialSettingsLocal()
        const err = await res.json().catch(() => ({}))
        const firstErr = err.errors ? Object.values(err.errors).flat()[0] : null
        this.toastError(firstErr || err.message || 'تعذر حفظ إعدادات المنصة')
        return null
      }
    } catch (e) {
      this.socialSettings = prevSettings
      this.saveSocialSettingsLocal()
      console.error('فشل حفظ إعدادات المنصة', e)
      this.toastError('تعذر الاتصال بالخادم أثناء حفظ الإعدادات')
      return null
    }
  },

  async loadSocialSummary(projectId = null) {
    if (!this.token) return null
    try {
      const hasProjectScope = projectId !== null && projectId !== undefined && projectId !== '' && projectId !== 'all'
      const params = new URLSearchParams()
      if (hasProjectScope) {
        params.append('project_id', String(projectId))
      }
      const queryStr = params.toString() ? `?${params.toString()}` : ''
      const res = await fetch(`${this.apiBase}/social/summary${queryStr}`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const data = await res.json()
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          const normalized = {
            total_accounts: Number(data.total_accounts || 0),
            total_posts: Number(data.total_posts || 0),
            published_posts: Number(data.published_posts || 0),
            scheduled_posts: Number(data.scheduled_posts || 0),
            draft_posts: Number(data.draft_posts || 0),
            failed_posts: Number(data.failed_posts || 0),
            by_project: Array.isArray(data.by_project) ? data.by_project : [],
          }
          if (!hasProjectScope) {
            this.socialSummary = normalized
          }
          return normalized
        }
      }
    } catch (e) {
      console.error('فشل تحميل ملخص السوشيال ميديا', e)
    }
    return null
  },

  // ============================================================================
  // Access Credentials Vault (خزنة بيانات الوصول)
  // ============================================================================
  _accessCredentialsPending: 0,

  _sortAccessCredentials(list) {
    return [...(list || [])].sort((a, b) => {
      const pinDiff = (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0)
      if (pinDiff !== 0) return pinDiff
      const orderDiff = Number(a.sort_order || 0) - Number(b.sort_order || 0)
      if (orderDiff !== 0) return orderDiff
      const timeA = a.updated_at ? new Date(a.updated_at).getTime() : 0
      const timeB = b.updated_at ? new Date(b.updated_at).getTime() : 0
      return timeB - timeA
    })
  },

  async loadAccessCredentials(isSilent = false) {
    if (!this.token) return this.accessCredentials
    if (this._accessCredentialsPending > 0 && isSilent) return this.accessCredentials

    if (!isSilent) this.accessCredentialsLoading = true
    try {
      const res = await fetch(`${this.apiBase}/access-credentials`, {
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data)) {
          this.accessCredentials = this._sortAccessCredentials(data)
          return this.accessCredentials
        }
      }
    } catch (e) {
      if (!isSilent) console.error('فشل تحميل بيانات الوصول', e)
    } finally {
      if (!isSilent) this.accessCredentialsLoading = false
    }
    return this.accessCredentials
  },

  async createAccessCredential(payload) {
    if (!payload || !payload.title?.trim()) return null

    const body = {
      title: payload.title.trim(),
      project_id: payload.project_id ? Number(payload.project_id) : null,
      category: payload.category || 'website',
      url: payload.url?.trim() || null,
      username: payload.username?.trim() || null,
      email: payload.email?.trim() || null,
      password: payload.password || null,
      notes: payload.notes?.trim() || null,
      is_pinned: Boolean(payload.is_pinned),
    }

    this._accessCredentialsPending++
    try {
      const res = await fetch(`${this.apiBase}/access-credentials`, {
        method: 'POST',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(body)
      })
      if (res.ok) {
        const created = await res.json()
        const next = [created, ...(this.accessCredentials || []).filter(c => Number(c.id) !== Number(created.id))]
        this.accessCredentials = this._sortAccessCredentials(next)
        if (typeof this.toastSuccess === 'function') {
          const projName = created.project?.name || (created.project_id ? this.projects.find(p => Number(p.id) === Number(created.project_id))?.name : null)
          this.toastSuccess(projName ? `تم حفظ بيانات الوصول وربطها بمشروع "${projName}"` : 'تم حفظ بيانات الوصول بنجاح')
        }
        return created
      }
      if (typeof this.toastError === 'function') {
        this.toastError('تعذر حفظ بيانات الوصول، يرجى المحاولة مرة أخرى')
      }
    } catch (e) {
      console.error('فشل إنشاء بيانات الوصول', e)
      if (typeof this.toastError === 'function') {
        this.toastError('حدث خطأ في الاتصال أثناء حفظ بيانات الوصول')
      }
    } finally {
      this._accessCredentialsPending = Math.max(0, this._accessCredentialsPending - 1)
    }
    return null
  },

  async updateAccessCredential(id, payload) {
    const numId = Number(id)
    const prevList = (this.accessCredentials || []).map(c => ({ ...c }))
    const idx = prevList.findIndex(c => Number(c.id) === numId)

    const body = {}
    if (payload.title !== undefined) body.title = payload.title.trim()
    if (payload.project_id !== undefined) body.project_id = payload.project_id ? Number(payload.project_id) : null
    if (payload.category !== undefined) body.category = payload.category
    if (payload.url !== undefined) body.url = payload.url?.trim() || null
    if (payload.username !== undefined) body.username = payload.username?.trim() || null
    if (payload.email !== undefined) body.email = payload.email?.trim() || null
    if (payload.password !== undefined) body.password = payload.password || null
    if (payload.notes !== undefined) body.notes = payload.notes?.trim() || null
    if (payload.is_pinned !== undefined) body.is_pinned = Boolean(payload.is_pinned)

    // Optimistic update so linked project views reflect immediately
    if (idx !== -1) {
      const next = [...this.accessCredentials]
      const targetProject = body.project_id !== undefined
        ? (body.project_id ? (this.projects || []).find(p => Number(p.id) === Number(body.project_id)) || null : null)
        : next[idx].project
      next[idx] = {
        ...next[idx],
        ...body,
        project: targetProject ? { id: targetProject.id, name: targetProject.name, icon: targetProject.icon, accent_color: targetProject.accentColor || targetProject.accent_color } : null,
      }
      this.accessCredentials = this._sortAccessCredentials(next)
    }

    this._accessCredentialsPending++
    try {
      const res = await fetch(`${this.apiBase}/access-credentials/${numId}`, {
        method: 'PUT',
        headers: this.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(body)
      })
      if (res.ok) {
        const updated = await res.json()
        const freshIdx = (this.accessCredentials || []).findIndex(c => Number(c.id) === numId)
        if (freshIdx !== -1) {
          const next = [...this.accessCredentials]
          next[freshIdx] = updated
          this.accessCredentials = this._sortAccessCredentials(next)
        } else {
          this.accessCredentials = this._sortAccessCredentials([updated, ...(this.accessCredentials || [])])
        }
        return updated
      }
      this.accessCredentials = prevList
      if (typeof this.toastError === 'function') {
        this.toastError('تعذر تحديث بيانات الوصول')
      }
    } catch (e) {
      console.error('فشل تحديث بيانات الوصول', e)
      this.accessCredentials = prevList
      if (typeof this.toastError === 'function') {
        this.toastError('حدث خطأ في الاتصال أثناء التحديث')
      }
    } finally {
      this._accessCredentialsPending = Math.max(0, this._accessCredentialsPending - 1)
    }
    return null
  },

  async assignAccessCredentialToProject(id, projectId) {
    const normalizedProjectId = projectId ? Number(projectId) : null
    const updated = await this.updateAccessCredential(id, { project_id: normalizedProjectId })
    if (updated && typeof this.toastSuccess === 'function') {
      const projName = updated.project?.name || (normalizedProjectId ? this.projects.find(p => Number(p.id) === normalizedProjectId)?.name : null)
      this.toastSuccess(projName ? `تم ربط الحساب بمشروع "${projName}" مباشرة` : 'تم فك ربط الحساب من المشروع')
    }
    return updated
  },

  async deleteAccessCredential(id) {
    const numId = Number(id)
    const prevList = [...(this.accessCredentials || [])]
    this.accessCredentials = prevList.filter(c => Number(c.id) !== numId)

    this._accessCredentialsPending++
    try {
      const res = await fetch(`${this.apiBase}/access-credentials/${numId}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      })
      if (res.ok) {
        if (typeof this.toastSuccess === 'function') {
          this.toastSuccess('تم حذف بيانات الوصول')
        }
        return true
      }
      this.accessCredentials = prevList
      if (typeof this.toastError === 'function') {
        this.toastError('تعذر حذف بيانات الوصول')
      }
    } catch (e) {
      console.error('فشل حذف بيانات الوصول', e)
      this.accessCredentials = prevList
    } finally {
      this._accessCredentialsPending = Math.max(0, this._accessCredentialsPending - 1)
    }
    return false
  },

  getProjectAccessCredentials(projectId) {
    if (projectId === null || projectId === undefined || projectId === 'unassigned') {
      return (this.accessCredentials || []).filter(c => c.project_id === null || c.project_id === undefined)
    }
    return (this.accessCredentials || []).filter(c => Number(c.project_id) === Number(projectId))
  }
})



// Auto init if token present
store.init()

watch(() => store.activeProjectId, (newVal) => {
  if (newVal) {
    // Reset dedup for project-scoped data so new project loads immediately
    delete _loadTimestamps['tasks']
    delete _loadTimestamps['folders']
    delete _loadTimestamps['projectFiles']
    delete _loadTimestamps['notes']
    store.loadTasks()
    store.loadFolders()
    store.loadProjectFiles()
    store.loadNotes()
    store.loadMessages()
    store.activeDocumentFolderId = null
  }
})
