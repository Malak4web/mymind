<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { store } from '../store'
import MobileBottomSheet from './MobileBottomSheet.vue'

const props = defineProps({
  projectId: {
    type: [Number, String, null],
    default: null,
  },
})

// View & Filter States
const currentTab = ref('all') // 'all' | 'scheduled' | 'published' | 'draft' | 'analytics'
const selectedProjectFilter = ref('all') // 'all' | 'unassigned' | number
const selectedPlatformFilter = ref('all') // 'all' | 'facebook' | 'instagram' | 'youtube' | 'linkedin'
const selectedAccountId = ref('all') // 'all' | string account_id
const mediaFilter = ref('all') // 'all' | 'video' | 'image' | 'text'
const sortBy = ref('newest') // 'newest' | 'oldest' | 'engagement' | 'likes' | 'views'
const searchQuery = ref('')
const isSyncingPosts = ref(false)
const syncingAccountId = ref(null)
const assigningAccountId = ref(null)
const lastRefreshedTimestamp = ref(null)
const showMobileAccountCards = ref(false)
const selectedAnalyticsPlatform = ref('all') // 'all' | 'facebook' | 'instagram' | 'youtube' | 'linkedin'

// Modals
const isComposerOpen = ref(false)
const isConnectModalOpen = ref(false)
const isEditModalOpen = ref(false)
const editingPost = ref(null)

// Project Locking & Filtering Helpers
const isProjectLocked = computed(() =>
  props.projectId !== null && props.projectId !== undefined && props.projectId !== ''
)

const effectiveProjectFilter = computed(() => {
  if (isProjectLocked.value) {
    return Number(props.projectId)
  }
  return selectedProjectFilter.value
})

const activeProjects = computed(() =>
  (store.projects || []).filter(p => !p.isDeleted)
)

const getProjectById = (pid) => {
  if (pid === null || pid === undefined || pid === '') return null
  return activeProjects.value.find(p => Number(p.id) === Number(pid)) || null
}

const lockedProject = computed(() =>
  isProjectLocked.value ? getProjectById(props.projectId) : null
)

const getAccountProject = (acc) => {
  if (!acc) return null
  if (acc.project && acc.project.id) return acc.project
  return getProjectById(acc.project_id)
}

const getProjectChannelCount = (pid) =>
  (store.socialAccounts || []).filter(a => Number(a.project_id) === Number(pid)).length

const unassignedChannelsCount = computed(() =>
  (store.socialAccounts || []).filter(
    a => a.project_id === null || a.project_id === undefined || a.project_id === ''
  ).length
)

// Notifications & Confirmations (never browser alert/confirm)
const notifyError = (msg) => {
  if (typeof store.toastError === 'function') {
    store.toastError(msg)
  }
}

const notifySuccess = (msg) => {
  if (typeof store.toastSuccess === 'function') {
    store.toastSuccess(msg)
  }
}

const confirmAction = async (options) => {
  if (typeof store.askConfirm === 'function') {
    return await store.askConfirm(options)
  }
  return true
}

const isSafeExternalUrl = (url) => {
  if (!url || typeof url !== 'string') return false
  return /^https?:\/\//i.test(url.trim())
}

const handleImageError = (event) => {
  if (event && event.target) {
    event.target.style.display = 'none'
  }
}

// Composer Form State
const composerForm = ref({
  content: '',
  media_urls: [],
  platforms: ['facebook'],
  account_ids: [],
  publishMode: 'now', // 'now' | 'schedule' | 'draft'
  scheduled_at: '',
})
const tempMediaUrl = ref('')
const activePreviewPlatform = ref('facebook')
const isSubmitting = ref(false)

// Connect Account Form State
const connectProjectId = ref(null)
const connectForm = ref({
  platform: 'facebook',
  account_id: '',
  account_name: '',
  account_username: '',
  avatar_url: '',
  followers_count: 0,
})

// Quick schedule helpers
const formatForDateTimeInput = (d) => {
  if (!d || isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const toIsoStringFromLocalInput = (localStr) => {
  if (!localStr) return null
  const parsed = new Date(localStr)
  if (isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

const setScheduleOffset = (hours) => {
  const target = new Date(Date.now() + hours * 3600 * 1000)
  composerForm.value.scheduled_at = formatForDateTimeInput(target)
  composerForm.value.publishMode = 'schedule'
}

const setScheduleTomorrow = (hour) => {
  const target = new Date()
  target.setDate(target.getDate() + 1)
  target.setHours(hour, 0, 0, 0)
  composerForm.value.scheduled_at = formatForDateTimeInput(target)
  composerForm.value.publishMode = 'schedule'
}

// Media handlers & Device Upload
const isUploadingMedia = ref(false)
const uploadProgress = ref(0)
const uploadingFileName = ref('')
const uploadError = ref('')
const fileInputRef = ref(null)
const editFileInputRef = ref(null)
const isDraggingFile = ref(false)

const isVideoUrl = (url) => {
  if (!url) return false
  return /\.(mp4|mov|webm|mkv|avi)(\?.*)?$/i.test(url) || url.includes('/videos/') || url.includes('/reel/')
}

const isVideoPost = (post) => {
  if (!post) return false
  if (Array.isArray(post.media_urls) && post.media_urls.some(u => isVideoUrl(u))) return true
  if (Array.isArray(post.platforms) && post.platforms.includes('youtube')) return true
  const postIds = post.platform_post_ids || {}
  return Object.values(postIds).some(info => {
    const u = info?.url || ''
    return u.includes('/reel/') || u.includes('/videos/') || u.includes('youtube.com/watch') || u.includes('youtu.be/')
  })
}

const triggerFileInput = () => {
  if (fileInputRef.value) {
    fileInputRef.value.click()
  }
}

const triggerEditFileInput = () => {
  if (editFileInputRef.value) {
    editFileInputRef.value.click()
  }
}

const handleFileUpload = async (event) => {
  const files = event.target?.files || event.dataTransfer?.files
  if (!files || !files.length) return

  isUploadingMedia.value = true
  uploadError.value = ''
  uploadProgress.value = 0

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      uploadingFileName.value = file.name
      uploadProgress.value = 0

      if (file.size > 250 * 1024 * 1024) {
        uploadError.value = `الملف "${file.name}" أكبر من الحد الأقصى المسموح (250 ميجابايت)`
        notifyError(uploadError.value)
        continue
      }
      const res = await store.uploadSocialMedia(file, (p) => {
        uploadProgress.value = p
      })
      if (res && res.url) {
        if (!composerForm.value.media_urls.includes(res.url)) {
          composerForm.value.media_urls.push(res.url)
        }
      }
    }
  } catch (e) {
    console.error('فشل رفع الملف', e)
    uploadError.value = e.message || 'حدث خطأ أثناء رفع الملف، يرجى المحاولة مرة أخرى'
    notifyError(`تنبيه: ${uploadError.value}`)
  } finally {
    isUploadingMedia.value = false
    uploadProgress.value = 0
    uploadingFileName.value = ''
    if (fileInputRef.value) {
      fileInputRef.value.value = ''
    }
  }
}

const onDrop = (event) => {
  isDraggingFile.value = false
  handleFileUpload(event)
}

const handleEditFileUpload = async (event) => {
  const files = event.target?.files || event.dataTransfer?.files
  if (!files || !files.length || !editingPost.value) return

  isUploadingMedia.value = true
  uploadError.value = ''
  uploadProgress.value = 0

  try {
    if (!Array.isArray(editingPost.value.media_urls)) {
      editingPost.value.media_urls = []
    }
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      uploadingFileName.value = file.name
      uploadProgress.value = 0

      if (file.size > 250 * 1024 * 1024) {
        uploadError.value = `الملف "${file.name}" أكبر من الحد الأقصى المسموح (250 ميجابايت)`
        notifyError(uploadError.value)
        continue
      }
      const res = await store.uploadSocialMedia(file, (p) => {
        uploadProgress.value = p
      })
      if (res && res.url) {
        editingPost.value.media_urls.push(res.url)
      }
    }
  } catch (e) {
    uploadError.value = e.message || 'حدث خطأ أثناء رفع الملف'
    notifyError(`تنبيه: ${uploadError.value}`)
  } finally {
    isUploadingMedia.value = false
    uploadProgress.value = 0
    uploadingFileName.value = ''
    if (editFileInputRef.value) {
      editFileInputRef.value.value = ''
    }
  }
}

const addMediaUrl = () => {
  const url = tempMediaUrl.value.trim()
  if (!url) return
  if (!composerForm.value.media_urls.includes(url)) {
    composerForm.value.media_urls.push(url)
  }
  tempMediaUrl.value = ''
}

const removeMediaUrl = (idx) => {
  composerForm.value.media_urls.splice(idx, 1)
}

const removeEditMediaUrl = (idx) => {
  if (editingPost.value && Array.isArray(editingPost.value.media_urls)) {
    editingPost.value.media_urls.splice(idx, 1)
  }
}

const togglePlatform = (p) => {
  const idx = composerForm.value.platforms.indexOf(p)
  if (idx === -1) {
    composerForm.value.platforms.push(p)
  } else {
    if (composerForm.value.platforms.length > 1) {
      composerForm.value.platforms.splice(idx, 1)
    }
  }
  if (!composerForm.value.platforms.includes(activePreviewPlatform.value)) {
    activePreviewPlatform.value = composerForm.value.platforms[0] || 'facebook'
  }
}

const toggleEditPlatform = (p) => {
  if (!editingPost.value) return
  if (!Array.isArray(editingPost.value.platforms)) {
    editingPost.value.platforms = []
  }
  const idx = editingPost.value.platforms.indexOf(p)
  if (idx === -1) {
    editingPost.value.platforms.push(p)
  } else if (editingPost.value.platforms.length > 1) {
    editingPost.value.platforms.splice(idx, 1)
  }
}

const toggleEditAccount = (acc) => {
  if (!editingPost.value || !acc) return
  if (!Array.isArray(editingPost.value.account_ids)) {
    editingPost.value.account_ids = []
  }
  const idStr = String(acc.account_id)
  const idx = editingPost.value.account_ids.map(String).indexOf(idStr)
  if (idx === -1) {
    editingPost.value.account_ids.push(acc.account_id)
    if (!editingPost.value.platforms.includes(acc.platform)) {
      editingPost.value.platforms.push(acc.platform)
    }
  } else {
    editingPost.value.account_ids.splice(idx, 1)
  }
}

// Add emoji to post
const addEmoji = (emoji) => {
  composerForm.value.content += emoji
}

// Add hashtag to post
const addHashtag = (tag) => {
  if (composerForm.value.content && !composerForm.value.content.endsWith(' ')) {
    composerForm.value.content += ' '
  }
  composerForm.value.content += tag + ' '
}

// Scoped Accounts & Posts by Active Project Filter
const projectScopedAccounts = computed(() => {
  const list = store.socialAccounts || []
  const scope = effectiveProjectFilter.value
  if (scope === 'all') return list
  if (scope === 'unassigned') {
    return list.filter(a => a.project_id === null || a.project_id === undefined || a.project_id === '')
  }
  return list.filter(a => Number(a.project_id) === Number(scope))
})

const projectScopedPosts = computed(() => {
  const posts = store.socialPosts || []
  const scope = effectiveProjectFilter.value
  if (scope === 'all') return posts

  if (scope === 'unassigned') {
    const unassignedAccIds = new Set(
      (store.socialAccounts || [])
        .filter(a => a.project_id === null || a.project_id === undefined || a.project_id === '')
        .map(a => String(a.account_id))
    )
    return posts.filter(p => {
      const accIds = Array.isArray(p.account_ids) ? p.account_ids.map(String) : []
      if (accIds.length === 0) return true
      return accIds.some(id => unassignedAccIds.has(id))
    })
  }

  const projectAccIds = new Set(projectScopedAccounts.value.map(a => String(a.account_id)))
  if (projectAccIds.size === 0) return []
  return posts.filter(p => {
    const accIds = Array.isArray(p.account_ids) ? p.account_ids.map(String) : []
    return accIds.some(id => projectAccIds.has(id))
  })
})

const composerEligibleAccounts = computed(() => {
  const scope = effectiveProjectFilter.value
  if (scope === 'all') return store.socialAccounts || []
  return projectScopedAccounts.value
})

// Reload analytics preserving exact 1-arg call when unfiltered for backward compatibility
const reloadScopedAnalytics = async (platformOverride = null, accountOverride = undefined) => {
  if (typeof store.loadSocialAnalytics !== 'function') return
  const plat = platformOverride ?? selectedAnalyticsPlatform.value ?? 'all'
  const accId = accountOverride !== undefined ? accountOverride : selectedAccountId.value
  const scope = effectiveProjectFilter.value

  if (scope === 'all') {
    if (accId && accId !== 'all') {
      await store.loadSocialAnalytics(plat, accId)
    } else {
      await store.loadSocialAnalytics(plat)
    }
  } else {
    await store.loadSocialAnalytics(plat, accId && accId !== 'all' ? accId : null, scope)
  }
}

// Active Account Selection & Project Filter Switching
const selectedAccount = computed(() => {
  if (!selectedAccountId.value || selectedAccountId.value === 'all') return null
  return projectScopedAccounts.value.find(a => String(a.account_id) === String(selectedAccountId.value)) || null
})

const selectProjectFilter = async (scope) => {
  if (isProjectLocked.value) return
  selectedProjectFilter.value = scope
  if ('activeSocialProjectFilter' in store) {
    store.activeSocialProjectFilter = scope
  }
  if (selectedAccountId.value !== 'all') {
    const stillVisible = projectScopedAccounts.value.some(
      a => String(a.account_id) === String(selectedAccountId.value)
    )
    if (!stillVisible) {
      selectedAccountId.value = 'all'
    }
  }
  await reloadScopedAnalytics()
}

const handleSelectAccount = async (acc) => {
  if (!acc) return
  const idStr = String(acc.account_id)
  if (String(selectedAccountId.value) === idStr) {
    selectedAccountId.value = 'all'
  } else {
    selectedAccountId.value = idStr
    if (selectedPlatformFilter.value !== 'all' && selectedPlatformFilter.value !== acc.platform) {
      selectedPlatformFilter.value = 'all'
    }
    if (selectedAnalyticsPlatform.value !== 'all' && selectedAnalyticsPlatform.value !== acc.platform) {
      selectedAnalyticsPlatform.value = 'all'
    }
  }
  if (currentTab.value === 'analytics') {
    await reloadScopedAnalytics()
  }
}

const handleClearAccountFilter = async () => {
  selectedAccountId.value = 'all'
  if (currentTab.value === 'analytics') {
    await reloadScopedAnalytics()
  }
}

const selectPlatformFilter = async (platform) => {
  selectedPlatformFilter.value = platform
  selectedAnalyticsPlatform.value = platform
  if (selectedAccount.value && platform !== 'all' && selectedAccount.value.platform !== platform) {
    selectedAccountId.value = 'all'
  }
  if (currentTab.value === 'analytics') {
    await handleFilterAnalyticsPlatform(platform)
  }
}

const switchTab = async (tab) => {
  currentTab.value = tab
  if (tab === 'analytics') {
    await reloadScopedAnalytics(selectedAnalyticsPlatform.value, selectedAccountId.value)
  }
}

const hasActiveFilters = computed(() => {
  const activePlat = currentTab.value === 'analytics' ? selectedAnalyticsPlatform.value : selectedPlatformFilter.value
  return (
    (!isProjectLocked.value && selectedProjectFilter.value !== 'all') ||
    selectedAccountId.value !== 'all' ||
    activePlat !== 'all' ||
    mediaFilter.value !== 'all' ||
    sortBy.value !== 'newest' ||
    Boolean(searchQuery.value.trim())
  )
})

const resetAllFilters = async () => {
  if (!isProjectLocked.value) {
    selectedProjectFilter.value = 'all'
    if ('activeSocialProjectFilter' in store) {
      store.activeSocialProjectFilter = 'all'
    }
  }
  selectedAccountId.value = 'all'
  selectedPlatformFilter.value = 'all'
  selectedAnalyticsPlatform.value = 'all'
  mediaFilter.value = 'all'
  sortBy.value = 'newest'
  searchQuery.value = ''
  if (currentTab.value === 'analytics') {
    await reloadScopedAnalytics('all', 'all')
  }
}

const getAccountForPost = (post) => {
  if (post && post.account_ids && Array.isArray(post.account_ids) && post.account_ids.length > 0) {
    const accId = String(post.account_ids[0])
    return (store.socialAccounts || []).find(a => String(a.account_id) === accId) || null
  }
  return null
}

const toggleComposerAccount = (acc) => {
  if (!acc) return
  const idStr = String(acc.account_id)
  const idx = composerForm.value.account_ids.map(String).indexOf(idStr)
  if (idx === -1) {
    composerForm.value.account_ids.push(acc.account_id)
    if (!composerForm.value.platforms.includes(acc.platform)) {
      composerForm.value.platforms.push(acc.platform)
    }
  } else {
    composerForm.value.account_ids.splice(idx, 1)
  }
}

// Channel <-> Project assignment
const handleAssignAccountProject = async (acc, rawProjectId) => {
  if (!acc || assigningAccountId.value === acc.id) return
  const targetId = rawProjectId === '' || rawProjectId === null || rawProjectId === undefined
    ? null
    : Number(rawProjectId)

  assigningAccountId.value = acc.id
  try {
    if (typeof store.assignSocialAccountToProject === 'function') {
      await store.assignSocialAccountToProject(acc.id, targetId)
      await reloadScopedAnalytics()
    }
  } finally {
    assigningAccountId.value = null
  }
}

// Open Composer
const openComposer = (preselectedAccountId = null) => {
  const targetAccId = (typeof preselectedAccountId === 'string' && preselectedAccountId)
    ? preselectedAccountId
    : (selectedAccountId.value !== 'all' ? selectedAccountId.value : null)
  let initialPlatforms = ['facebook']
  let initialAccountIds = []

  if (targetAccId) {
    const acc = (store.socialAccounts || []).find(a => String(a.account_id) === String(targetAccId))
    if (acc) {
      initialPlatforms = [acc.platform]
      initialAccountIds = [acc.account_id]
      activePreviewPlatform.value = acc.platform
    }
  } else if (typeof effectiveProjectFilter.value === 'number') {
    const eligible = composerEligibleAccounts.value
    if (eligible.length > 0) {
      initialAccountIds = eligible.map(a => a.account_id)
      initialPlatforms = [...new Set(eligible.map(a => a.platform))]
      activePreviewPlatform.value = initialPlatforms[0] || 'facebook'
    }
  }

  composerForm.value = {
    content: '',
    media_urls: [],
    platforms: initialPlatforms,
    account_ids: initialAccountIds,
    publishMode: 'now',
    scheduled_at: '',
  }
  tempMediaUrl.value = ''
  uploadError.value = ''
  isComposerOpen.value = true
}

// Interactive Discovery & OAuth Connect States
const selectedConnectPlatform = ref('facebook')
const availablePages = ref([])
const authUser = ref(null)
const isLoadingPages = ref(false)
const isPlatformAuthenticated = ref(false)
const isLoggingIn = ref(false)
const authCredentialsMissing = ref(false)
const authMissingMessage = ref('')
const connectingPageId = ref(null)
const isManualEntryOpen = ref(false)
const connectSuccessPageName = ref('')
const connectErrorMsg = ref('')

let oauthPopupPollTimer = null
const clearOAuthPopupPoll = () => {
  if (oauthPopupPollTimer) {
    clearInterval(oauthPopupPollTimer)
    oauthPopupPollTimer = null
  }
}

// Expand / collapse page posts in Analytics
const expandedPagePosts = ref({})
const togglePagePosts = (pageId) => {
  expandedPagePosts.value[pageId] = !expandedPagePosts.value[pageId]
}

// OAuth popup message listener (receives message when OAuth completes)
const handleOAuthWindowMessage = async (event) => {
  if (event.data && event.data.type === 'social_oauth_callback') {
    clearOAuthPopupPoll()
    isLoggingIn.value = false
    const targetPlatform = event.data.platform || selectedConnectPlatform.value
    selectedConnectPlatform.value = targetPlatform
    if (event.data.success) {
      isPlatformAuthenticated.value = true
      authCredentialsMissing.value = false
      connectErrorMsg.value = ''
      await fetchAvailablePages(targetPlatform)
    } else {
      connectErrorMsg.value = event.data.error || 'فشل تسجيل الدخول على المنصة'
    }
  }
}

// Fetch available pages (Strictly requires authentication first)
const fetchAvailablePages = async (platform) => {
  selectedConnectPlatform.value = platform
  connectForm.value.platform = platform
  isLoadingPages.value = true
  connectErrorMsg.value = ''
  authCredentialsMissing.value = false

  try {
    const status = await store.checkSocialAuthStatus(platform)
    isPlatformAuthenticated.value = status.is_authenticated

    if (!status.is_authenticated) {
      availablePages.value = []
      authUser.value = null
      isLoadingPages.value = false
      return
    }

    const res = await store.loadAvailablePages(platform)
    if (res && res.needs_login) {
      isPlatformAuthenticated.value = false
      availablePages.value = []
      authUser.value = null
    } else if (res && Array.isArray(res.pages)) {
      availablePages.value = res.pages
      isPlatformAuthenticated.value = true
      authUser.value = res.auth_user || null
    } else if (Array.isArray(res)) {
      availablePages.value = res
      isPlatformAuthenticated.value = true
      authUser.value = null
    } else {
      availablePages.value = []
      authUser.value = null
    }
  } catch (e) {
    console.error('فشل جلب الصفحات', e)
    availablePages.value = []
    authUser.value = null
    connectErrorMsg.value = 'تعذر الاتصال بالمنصة، يرجى المحاولة مجدداً'
  } finally {
    isLoadingPages.value = false
  }
}

// Trigger official OAuth Login popup
const handleLoginPlatform = async (platform, forceDirect = false) => {
  clearOAuthPopupPoll()
  isLoggingIn.value = true
  connectErrorMsg.value = ''
  authCredentialsMissing.value = false
  authMissingMessage.value = ''

  let popup = null
  if (!forceDirect && typeof window !== 'undefined' && window.open) {
    const width = 600
    const height = 700
    const left = window.screen.width / 2 - width / 2
    const top = window.screen.height / 2 - height / 2
    try {
      popup = window.open(
        'about:blank',
        `oauth_${platform}`,
        `width=${width},height=${height},top=${top},left=${left},scrollbars=yes,status=1`
      )
      if (popup && popup.document) {
        popup.document.write(`
          <!DOCTYPE html>
          <html dir="rtl" lang="ar">
          <head>
            <meta charset="utf-8">
            <title>جارِ التحويل...</title>
            <style>
              body { background: #0f172a; color: #f8fafc; font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; text-align: center; }
              .box { padding: 2rem; background: #1e293b; border-radius: 1.25rem; border: 1px solid #334155; }
              .spinner { width: 32px; height: 32px; border: 3px solid #8b5cf6; border-top-color: transparent; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 1rem; }
              @keyframes spin { to { transform: rotate(360deg); } }
            </style>
          </head>
          <body>
            <div class="box">
              <div class="spinner"></div>
              <div style="font-weight: 800; font-size: 14px;">جارِ الاتصال بالمنصة والانتقال لصفحة تسجيل الدخول...</div>
            </div>
          </body>
          </html>
        `)
      }
    } catch (e) {
      console.warn('Popup blocked synchronously:', e)
    }
  }

  let waitingForPopup = false
  try {
    const res = await store.getSocialOAuthRedirectUrl(platform)
    if (res && res.redirect_url) {
      if (forceDirect) {
        window.location.href = res.redirect_url
        return
      }
      if (popup && !popup.closed) {
        popup.location.href = res.redirect_url
        waitingForPopup = true
        oauthPopupPollTimer = setInterval(() => {
          if (!popup || popup.closed) {
            clearOAuthPopupPoll()
            isLoggingIn.value = false
          }
        }, 500)
      } else {
        const tab = window.open(res.redirect_url, '_blank')
        if (!tab) {
          window.location.href = res.redirect_url
        }
      }
    } else if (res && res.error === 'missing_credentials') {
      if (popup && !popup.closed) popup.close()
      authCredentialsMissing.value = true
      authMissingMessage.value = res.message || 'يلزم إدخال App ID و App Secret في إعدادات المنصة أولاً'
    } else {
      if (popup && !popup.closed) popup.close()
      connectErrorMsg.value = res?.message || 'تعذر بدء تسجيل الدخول'
    }
  } catch (e) {
    if (popup && !popup.closed) popup.close()
    connectErrorMsg.value = 'حدث خطأ أثناء محاولة بدء تسجيل الدخول'
  } finally {
    if (!waitingForPopup) {
      isLoggingIn.value = false
    }
  }
}

// Fast demo login fallback
const handleDemoLogin = async (platform) => {
  isLoggingIn.value = true
  connectErrorMsg.value = ''
  authCredentialsMissing.value = false
  try {
    const ok = await store.socialDemoLogin(platform)
    if (ok) {
      isPlatformAuthenticated.value = true
      await fetchAvailablePages(platform)
    } else {
      connectErrorMsg.value = 'فشل تسجيل الدخول التجريبي'
    }
  } finally {
    isLoggingIn.value = false
  }
}

// Logout from platform
const handlePlatformLogout = async (platform) => {
  const confirmed = await confirmAction({
    title: 'تسجيل الخروج من المنصة',
    message: `هل أنت متأكد من تسجيل الخروج من ${getPlatformMeta(platform).name}؟`,
    confirmText: 'تسجيل الخروج',
    cancelText: 'إلغاء',
    variant: 'danger',
  })
  if (confirmed) {
    await store.socialLogout(platform)
    isPlatformAuthenticated.value = false
    availablePages.value = []
  }
}

// Connect Discovered Page with 1-click
const handleConnectDiscoveredPage = async (page) => {
  connectingPageId.value = page.account_id
  connectErrorMsg.value = ''
  try {
    const targetProjectId = isProjectLocked.value
      ? Number(props.projectId)
      : (connectProjectId.value ? Number(connectProjectId.value) : null)

    const payload = {
      platform: selectedConnectPlatform.value,
      account_id: page.account_id,
      account_name: page.account_name,
      account_username: page.account_username || '',
      avatar_url: page.avatar_url || null,
      followers_count: Number(page.followers_count) || 0,
      access_token: page.page_access_token || null,
      metadata: {
        category: page.category || '',
        ...(page.page_id ? { page_id: page.page_id } : {})
      }
    }
    if (targetProjectId) {
      payload.project_id = targetProjectId
    }

    const saved = await store.connectSocialAccount(payload)
    if (!saved) {
      connectErrorMsg.value = 'فشل ربط الصفحة، يرجى المحاولة مرة أخرى'
      notifyError(connectErrorMsg.value)
      return
    }
    page.is_connected = true
    connectSuccessPageName.value = page.account_name
    setTimeout(() => {
      if (connectSuccessPageName.value === page.account_name) {
        connectSuccessPageName.value = ''
      }
    }, 4000)
    await reloadScopedAnalytics()
    await store.loadSocialPosts(true)
  } catch (e) {
    connectErrorMsg.value = 'فشل ربط الصفحة، يرجى المحاولة مرة أخرى'
    notifyError(connectErrorMsg.value)
  } finally {
    connectingPageId.value = null
  }
}

// Disconnect Page from modal
const handleDisconnectFromModal = async (page) => {
  const existing = (store.socialAccounts || []).find(
    a => a.platform === selectedConnectPlatform.value && a.account_id === page.account_id
  )
  if (existing) {
    const confirmed = await confirmAction({
      title: 'إلغاء ربط الصفحة',
      message: `هل أنت متأكد من إلغاء ربط "${page.account_name}"؟`,
      confirmText: 'إلغاء الربط',
      cancelText: 'تراجع',
      variant: 'danger',
    })
    if (confirmed) {
      if (String(selectedAccountId.value) === String(page.account_id)) {
        selectedAccountId.value = 'all'
      }
      await store.disconnectSocialAccount(existing.id)
      page.is_connected = false
    }
  }
}

// Open Connect Modal
const openConnectModal = (preferredPlatform = 'facebook') => {
  selectedConnectPlatform.value = preferredPlatform
  connectProjectId.value = typeof effectiveProjectFilter.value === 'number'
    ? effectiveProjectFilter.value
    : null
  connectForm.value = {
    platform: preferredPlatform,
    account_id: '',
    account_name: '',
    account_username: '',
    avatar_url: '',
    followers_count: 0,
  }
  isManualEntryOpen.value = false
  connectSuccessPageName.value = ''
  connectErrorMsg.value = ''
  authCredentialsMissing.value = false
  authMissingMessage.value = ''
  isPlatformAuthenticated.value = false
  availablePages.value = []
  isConnectModalOpen.value = true
  fetchAvailablePages(preferredPlatform)
}

// Submit Connect Account (Manual entry fallback)
const handleConnectAccount = async () => {
  if (!connectForm.value.account_name.trim() || !connectForm.value.account_id.trim()) {
    notifyError('يرجى كتابة اسم ومعرّف الحساب أو الصفحة')
    return
  }

  isSubmitting.value = true
  try {
    const targetProjectId = isProjectLocked.value
      ? Number(props.projectId)
      : (connectProjectId.value ? Number(connectProjectId.value) : null)

    const payload = {
      platform: connectForm.value.platform,
      account_id: connectForm.value.account_id.trim(),
      account_name: connectForm.value.account_name.trim(),
      account_username: connectForm.value.account_username.trim(),
      avatar_url: connectForm.value.avatar_url.trim() || null,
      followers_count: Number(connectForm.value.followers_count) || 0,
    }
    if (targetProjectId) {
      payload.project_id = targetProjectId
    }

    const saved = await store.connectSocialAccount(payload)
    if (!saved) {
      connectErrorMsg.value = 'تعذر حفظ الحساب، يرجى التحقق من البيانات والمحاولة مرة أخرى'
      notifyError(connectErrorMsg.value)
      return
    }
    connectSuccessPageName.value = connectForm.value.account_name
    await fetchAvailablePages(connectForm.value.platform)
    isManualEntryOpen.value = false
  } finally {
    isSubmitting.value = false
  }
}

// Disconnect Account
const handleDisconnect = async (account) => {
  const confirmed = await confirmAction({
    title: 'فصل الحساب',
    message: `هل أنت متأكد من فصل الحساب "${account.account_name}"؟`,
    confirmText: 'فصل الحساب',
    cancelText: 'إلغاء',
    variant: 'danger',
  })
  if (confirmed) {
    if (String(selectedAccountId.value) === String(account.account_id)) {
      selectedAccountId.value = 'all'
    }
    await store.disconnectSocialAccount(account.id)
  }
}

// Submit Create Post
const handleSavePost = async () => {
  if (isUploadingMedia.value) {
    notifyError('يرجى الانتظار حتى يكتمل رفع ملف الفيديو / الصورة بالكامل أولاً.')
    return
  }

  if (uploadError.value) {
    const proceed = await confirmAction({
      title: 'تعذر رفع الوسائط',
      message: `حدث خطأ أثناء رفع الوسائط (${uploadError.value}). هل ترغب بنشر المنشور كنص فقط بدون وسائط؟`,
      confirmText: 'نشر كنص فقط',
      cancelText: 'العودة للتعديل',
      variant: 'warning',
    })
    if (!proceed) return
  }

  if (!composerForm.value.content.trim()) {
    notifyError('يرجى كتابة نص المنشور')
    return
  }
  if (!composerForm.value.platforms.length) {
    notifyError('يرجى اختيار منصة واحدة على الأقل للنشر')
    return
  }

  let status = 'draft'
  let scheduledIso = null
  if (composerForm.value.publishMode === 'now') {
    status = 'published'
  } else if (composerForm.value.publishMode === 'schedule') {
    if (!composerForm.value.scheduled_at) {
      notifyError('يرجى تحديد وقت وتاريخ الجدولة')
      return
    }
    scheduledIso = toIsoStringFromLocalInput(composerForm.value.scheduled_at)
    if (!scheduledIso) {
      notifyError('صيغة وقت الجدولة غير صالحة')
      return
    }
    status = 'scheduled'
  }

  const payload = {
    content: composerForm.value.content.trim(),
    media_urls: composerForm.value.media_urls,
    platforms: composerForm.value.platforms,
    account_ids: composerForm.value.account_ids,
    status,
    scheduled_at: scheduledIso,
  }
  if (typeof effectiveProjectFilter.value === 'number') {
    payload.project_id = Number(effectiveProjectFilter.value)
  }

  isSubmitting.value = true
  try {
    const saved = await store.createSocialPost(payload)
    if (saved) {
      isComposerOpen.value = false
    }
  } finally {
    isSubmitting.value = false
  }
}

// Open Edit Post Modal
const openEditModal = (post) => {
  editingPost.value = {
    id: post.id,
    content: post.content,
    media_urls: Array.isArray(post.media_urls) ? [...post.media_urls] : [],
    platforms: Array.isArray(post.platforms) && post.platforms.length ? [...post.platforms] : ['facebook'],
    account_ids: Array.isArray(post.account_ids) ? [...post.account_ids] : [],
    status: post.status || 'draft',
    error_message: post.error_message || null,
    scheduled_at: post.scheduled_at ? formatForDateTimeInput(new Date(post.scheduled_at)) : '',
  }
  uploadError.value = ''
  isEditModalOpen.value = true
}

// Save Edited Post
const handleUpdatePost = async () => {
  if (!editingPost.value) return
  if (!editingPost.value.content || !editingPost.value.content.trim()) {
    notifyError('يرجى كتابة نص المنشور')
    return
  }
  if (!Array.isArray(editingPost.value.platforms) || !editingPost.value.platforms.length) {
    notifyError('يرجى اختيار منصة واحدة على الأقل')
    return
  }
  let scheduledIso = null
  if (editingPost.value.status === 'scheduled') {
    if (!editingPost.value.scheduled_at) {
      notifyError('يرجى تحديد موعد الجدولة')
      return
    }
    scheduledIso = toIsoStringFromLocalInput(editingPost.value.scheduled_at)
    if (!scheduledIso) {
      notifyError('صيغة موعد الجدولة غير صالحة')
      return
    }
  }

  isSubmitting.value = true
  try {
    const updated = await store.updateSocialPost(editingPost.value.id, {
      content: editingPost.value.content.trim(),
      media_urls: editingPost.value.media_urls,
      platforms: editingPost.value.platforms,
      account_ids: editingPost.value.account_ids,
      status: editingPost.value.status,
      scheduled_at: scheduledIso,
    })
    if (updated) {
      isEditModalOpen.value = false
      editingPost.value = null
    }
  } finally {
    isSubmitting.value = false
  }
}

// Publish / Retry Post Now
const handlePublishNow = async (post) => {
  const isRetry = post.status === 'failed'
  const confirmed = await confirmAction({
    title: isRetry ? 'إعادة محاولة النشر' : 'نشر المنشور الآن',
    message: isRetry ? 'هل ترغب في إعادة محاولة نشر هذا المنشور الآن؟' : 'هل ترغب في نشر هذا المنشور فوراً الآن؟',
    confirmText: isRetry ? 'إعادة المحاولة' : 'نشر الآن',
    cancelText: 'إلغاء',
    variant: 'primary',
  })
  if (confirmed) {
    await store.publishSocialPostNow(post.id)
  }
}

const handleRetryFromEditModal = async () => {
  if (!editingPost.value) return
  const res = await store.publishSocialPostNow(editingPost.value.id)
  if (res && res.status !== 'failed') {
    isEditModalOpen.value = false
    editingPost.value = null
  } else if (res && res.error_message) {
    editingPost.value.error_message = res.error_message
  }
}

// Delete Post
const handleDeletePost = async (post) => {
  const confirmed = await confirmAction({
    title: 'حذف المنشور',
    message: 'هل أنت متأكد من حذف هذا المنشور؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    variant: 'danger',
  })
  if (confirmed) {
    await store.deleteSocialPost(post.id)
  }
}

// Navigate to Settings
const goToSocialSettings = () => {
  window.location.hash = '#settings-social'
  store.activeView = 'settings'
}

// Analytics Data & Computed Helpers (Per-Project & Per-Channel Separated)
const resolvePageProjectId = (page) => {
  if (page && page.project_id !== undefined) {
    return page.project_id === null || page.project_id === '' ? null : Number(page.project_id)
  }
  const matched = (store.socialAccounts || []).find(a => String(a.account_id) === String(page?.account_id))
  if (!matched || matched.project_id === null || matched.project_id === undefined || matched.project_id === '') {
    return null
  }
  return Number(matched.project_id)
}

const resolvePageProjectMeta = (page) => {
  const pid = resolvePageProjectId(page)
  if (pid === null) {
    return { project_id: null, project_name: 'غير مرتبط بمشروع', project_icon: '🔗' }
  }
  const proj = getProjectById(pid)
  return {
    project_id: pid,
    project_name: page.project_name || proj?.name || `مشروع #${pid}`,
    project_icon: page.project_icon || proj?.icon || '📁',
  }
}

const analyticsPages = computed(() => {
  let pages = store.socialAnalytics?.pages || []
  const scope = effectiveProjectFilter.value

  if (scope === 'unassigned') {
    pages = pages.filter(p => resolvePageProjectId(p) === null)
  } else if (typeof scope === 'number') {
    pages = pages.filter(p => resolvePageProjectId(p) === scope)
  }

  if (selectedAccountId.value && selectedAccountId.value !== 'all') {
    pages = pages.filter(p => String(p.account_id) === String(selectedAccountId.value))
  } else if (selectedAnalyticsPlatform.value !== 'all') {
    pages = pages.filter(p => p.platform === selectedAnalyticsPlatform.value)
  }

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.trim().toLowerCase()
    pages = pages.filter(p =>
      (p.account_name && p.account_name.toLowerCase().includes(q)) ||
      (p.account_username && p.account_username.toLowerCase().includes(q)) ||
      (p.platform && p.platform.toLowerCase().includes(q)) ||
      (resolvePageProjectMeta(p).project_name.toLowerCase().includes(q)) ||
      (Array.isArray(p.posts) && p.posts.some(post => post.content && post.content.toLowerCase().includes(q)))
    )
  }
  return pages
})

const analyticsProjects = computed(() => {
  const backendProjects = store.socialAnalytics?.projects
  const scope = effectiveProjectFilter.value
  const plat = selectedAnalyticsPlatform.value

  if (Array.isArray(backendProjects) && backendProjects.length > 0 && !searchQuery.value.trim() && (!selectedAccountId.value || selectedAccountId.value === 'all')) {
    return backendProjects.filter(proj => {
      if (scope === 'unassigned' && proj.project_id !== null && proj.project_id !== undefined) return false
      if (typeof scope === 'number' && Number(proj.project_id) !== scope) return false
      if (plat !== 'all' && Array.isArray(proj.platforms) && !proj.platforms.includes(plat)) return false
      return true
    })
  }

  // Reactive client-side grouping from analyticsPages (deduplicates multi-account posts by post.id)
  const map = new Map()
  for (const page of analyticsPages.value) {
    const meta = resolvePageProjectMeta(page)
    const key = meta.project_id === null ? 'unassigned' : String(meta.project_id)
    if (!map.has(key)) {
      map.set(key, {
        project_id: meta.project_id,
        project_name: meta.project_name,
        project_icon: meta.project_icon,
        channels_count: 0,
        platforms: [],
        total_followers: 0,
        _seenPosts: new Map(),
        _fallbackPostsCount: 0,
        _fallbackLikes: 0,
        _fallbackComments: 0,
        _fallbackShares: 0,
        _fallbackViews: 0,
        _fallbackInteractions: 0,
        _engSum: 0,
      })
    }
    const group = map.get(key)
    group.channels_count += 1
    if (page.platform && !group.platforms.includes(page.platform)) {
      group.platforms.push(page.platform)
    }
    group.total_followers += Number(page.followers_count || 0)
    group._engSum += Number(page.engagement_rate || 0)

    if (Array.isArray(page.posts) && page.posts.length > 0) {
      for (const post of page.posts) {
        if (post && post.id !== undefined && post.id !== null) {
          const postKey = String(post.id)
          if (!group._seenPosts.has(postKey)) {
            group._seenPosts.set(postKey, post)
          }
        }
      }
    } else if (Number(page.posts_count || 0) > 0) {
      group._fallbackPostsCount += Number(page.posts_count || 0)
      group._fallbackLikes += Number(page.total_likes || 0)
      group._fallbackComments += Number(page.total_comments || 0)
      group._fallbackShares += Number(page.total_shares || 0)
      group._fallbackViews += Number(page.total_views || 0)
      group._fallbackInteractions += Number(page.total_interactions || 0)
    }
  }

  return Array.from(map.values()).map(g => {
    const dedupPosts = Array.from(g._seenPosts.values())
    let postsLikes = 0
    let postsComments = 0
    let postsShares = 0
    let postsViews = 0
    let postsInteractions = 0
    for (const p of dedupPosts) {
      const m = p.metrics || {}
      const l = Number(m.likes || 0)
      const c = Number(m.comments || 0)
      const s = Number(m.shares || 0)
      const v = Number(m.views || m.impressions || 0)
      postsLikes += l
      postsComments += c
      postsShares += s
      postsViews += v
      postsInteractions += (l + c + s)
    }
    return {
      project_id: g.project_id,
      project_name: g.project_name,
      project_icon: g.project_icon,
      channels_count: g.channels_count,
      platforms: g.platforms,
      total_followers: g.total_followers,
      posts_count: dedupPosts.length + g._fallbackPostsCount,
      total_likes: postsLikes + g._fallbackLikes,
      total_comments: postsComments + g._fallbackComments,
      total_shares: postsShares + g._fallbackShares,
      total_views: postsViews + g._fallbackViews,
      total_interactions: postsInteractions + g._fallbackInteractions,
      average_engagement_rate: g.channels_count > 0 ? Number((g._engSum / g.channels_count).toFixed(2)) : 0,
    }
  })
})

const analyticsSummary = computed(() => {
  const isFiltered =
    effectiveProjectFilter.value !== 'all' ||
    (selectedAccountId.value && selectedAccountId.value !== 'all') ||
    selectedAnalyticsPlatform.value !== 'all' ||
    Boolean(searchQuery.value.trim())

  if (isFiltered) {
    const pages = analyticsPages.value
    const totalFollowers = pages.reduce((sum, p) => sum + Number(p.followers_count || 0), 0)
    const avgEng = pages.length > 0
      ? Number((pages.reduce((sum, p) => sum + Number(p.engagement_rate || 0), 0) / pages.length).toFixed(2))
      : 0

    // Deduplicate multi-account posts across filtered pages by post.id
    const seenPosts = new Map()
    let fallbackPosts = 0
    let fallbackLikes = 0
    let fallbackComments = 0
    let fallbackShares = 0
    let fallbackInteractions = 0
    let fallbackReach = 0

    for (const page of pages) {
      if (Array.isArray(page.posts) && page.posts.length > 0) {
        for (const post of page.posts) {
          if (post && post.id !== undefined && post.id !== null) {
            const pk = String(post.id)
            if (!seenPosts.has(pk)) {
              seenPosts.set(pk, post)
            }
          }
        }
      } else if (Number(page.posts_count || 0) > 0) {
        fallbackPosts += Number(page.posts_count || 0)
        fallbackLikes += Number(page.total_likes || 0)
        fallbackComments += Number(page.total_comments || 0)
        fallbackShares += Number(page.total_shares || 0)
        fallbackInteractions += Number(page.total_interactions || 0)
        fallbackReach += Number(page.total_views || 0)
      }
    }

    let dedupLikes = 0
    let dedupComments = 0
    let dedupShares = 0
    let dedupInteractions = 0
    let dedupReach = 0
    for (const post of seenPosts.values()) {
      const m = post.metrics || {}
      const l = Number(m.likes || 0)
      const c = Number(m.comments || 0)
      const s = Number(m.shares || 0)
      const v = Number(m.views || m.impressions || 0)
      dedupLikes += l
      dedupComments += c
      dedupShares += s
      dedupInteractions += (l + c + s)
      dedupReach += v
    }

    const totalPosts = seenPosts.size + fallbackPosts
    const totalLikes = dedupLikes + fallbackLikes
    const totalComments = dedupComments + fallbackComments
    const totalShares = dedupShares + fallbackShares
    const totalInteractions = dedupInteractions + fallbackInteractions
    const totalReach = dedupReach + fallbackReach

    const onlyProjectFiltered =
      effectiveProjectFilter.value !== 'all' &&
      (!selectedAccountId.value || selectedAccountId.value === 'all') &&
      selectedAnalyticsPlatform.value === 'all' &&
      !searchQuery.value.trim()

    if (onlyProjectFiltered && Array.isArray(store.socialAnalytics?.projects)) {
      const scope = effectiveProjectFilter.value
      const projectRow = store.socialAnalytics.projects.find(pr =>
        scope === 'unassigned'
          ? (pr.project_id === null || pr.project_id === undefined)
          : Number(pr.project_id) === Number(scope)
      )
      if (projectRow) {
        const reach = projectRow.total_views !== undefined ? Number(projectRow.total_views) : totalReach
        return {
          total_pages: Number(projectRow.channels_count ?? pages.length),
          total_posts: Number(projectRow.posts_count ?? totalPosts),
          total_followers: Number(projectRow.total_followers ?? totalFollowers),
          total_likes: projectRow.total_likes !== undefined ? Number(projectRow.total_likes) : totalLikes,
          total_comments: projectRow.total_comments !== undefined ? Number(projectRow.total_comments) : totalComments,
          total_shares: projectRow.total_shares !== undefined ? Number(projectRow.total_shares) : totalShares,
          total_interactions: Number(projectRow.total_interactions ?? totalInteractions),
          average_engagement_rate: Number(projectRow.average_engagement_rate ?? avgEng),
          total_reach: reach,
          total_impressions: reach,
        }
      }
    }

    return {
      total_pages: pages.length,
      total_posts: totalPosts,
      total_followers: totalFollowers,
      total_likes: totalLikes,
      total_comments: totalComments,
      total_shares: totalShares,
      total_interactions: totalInteractions,
      average_engagement_rate: avgEng,
      total_reach: totalReach,
      total_impressions: totalReach,
    }
  }

  return store.socialAnalytics?.summary || {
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
  }
})

const lastSyncedLabel = computed(() => {
  let raw = lastRefreshedTimestamp.value || store.socialLastSyncedAt || store.socialAnalytics?.summary?.last_synced_at
  if (!raw && Array.isArray(store.socialAccounts)) {
    const timestamps = store.socialAccounts
      .map(a => a.metadata?.last_synced_at || a.updated_at)
      .filter(Boolean)
      .sort()
      .reverse()
    raw = timestamps[0] || null
  }
  if (!raw) return ''
  try {
    const d = new Date(raw)
    if (isNaN(d.getTime())) return ''
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000)
    if (diffSec < 60) return 'منذ لحظات'
    if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)} د`
    return new Intl.DateTimeFormat('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      month: 'short',
      day: 'numeric'
    }).format(d)
  } catch (e) {
    return ''
  }
})

const handleSyncExternalPosts = async (customOptions = null) => {
  isSyncingPosts.value = true
  const isObj = customOptions && typeof customOptions === 'object' && !(customOptions instanceof Event)
  const hasCustom = isObj && (customOptions.platform || customOptions.accountId || customOptions.projectId)
  if (hasCustom && customOptions.accountId) {
    syncingAccountId.value = String(customOptions.accountId)
  }
  try {
    let ok
    if (hasCustom) {
      ok = await store.syncSocialPosts({
        ...customOptions,
        ...(effectiveProjectFilter.value !== 'all' && !customOptions.projectId ? { projectId: effectiveProjectFilter.value } : {})
      })
    } else if (effectiveProjectFilter.value !== 'all') {
      ok = await store.syncSocialPosts({ projectId: effectiveProjectFilter.value })
    } else {
      ok = await store.syncSocialPosts()
    }
    if (ok) {
      lastRefreshedTimestamp.value = new Date().toISOString()
      await reloadScopedAnalytics()
    }
  } catch (e) {
    console.error('فشل مزامنة المنشورات', e)
  } finally {
    isSyncingPosts.value = false
    syncingAccountId.value = null
  }
}

const handleRefreshStats = async (options = null) => {
  await handleSyncExternalPosts(options)
}

const handleFilterAnalyticsPlatform = async (p) => {
  selectedAnalyticsPlatform.value = p
  selectedPlatformFilter.value = p
  if (selectedAccount.value && p !== 'all' && selectedAccount.value.platform !== p) {
    selectedAccountId.value = 'all'
  }
  await reloadScopedAnalytics(p)
}

// Filtered base posts by selected account (starting from projectScopedPosts)
const accountFilteredBasePosts = computed(() => {
  let list = projectScopedPosts.value
  if (selectedAccountId.value && selectedAccountId.value !== 'all') {
    list = list.filter(p => {
      const accIds = p.account_ids || []
      if (Array.isArray(accIds) && accIds.length > 0) {
        return accIds.map(String).includes(String(selectedAccountId.value))
      }
      if (selectedAccount.value) {
        return Array.isArray(p.platforms) && p.platforms.includes(selectedAccount.value.platform)
      }
      return false
    })
  }
  return list
})

// Platform counts for filter pills
const platformCounts = computed(() => {
  const base = accountFilteredBasePosts.value
  return {
    all: base.length,
    facebook: base.filter(p => Array.isArray(p.platforms) && p.platforms.includes('facebook')).length,
    instagram: base.filter(p => Array.isArray(p.platforms) && p.platforms.includes('instagram')).length,
    youtube: base.filter(p => Array.isArray(p.platforms) && p.platforms.includes('youtube')).length,
    linkedin: base.filter(p => Array.isArray(p.platforms) && p.platforms.includes('linkedin')).length,
  }
})

// Posts filtered by project + account + platform + media type + search
const platformFilteredBasePosts = computed(() => {
  let list = accountFilteredBasePosts.value

  if (selectedPlatformFilter.value !== 'all') {
    list = list.filter(p => Array.isArray(p.platforms) && p.platforms.includes(selectedPlatformFilter.value))
  }

  if (mediaFilter.value === 'video') {
    list = list.filter(p => isVideoPost(p))
  } else if (mediaFilter.value === 'image') {
    list = list.filter(p => Array.isArray(p.media_urls) && p.media_urls.length > 0 && !isVideoPost(p))
  } else if (mediaFilter.value === 'text') {
    list = list.filter(p => !p.media_urls || p.media_urls.length === 0)
  }

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.trim().toLowerCase()
    list = list.filter(p => {
      const contentMatch = p.content && p.content.toLowerCase().includes(q)
      const acc = getAccountForPost(p)
      const accMatch = acc && (
        (acc.account_name && acc.account_name.toLowerCase().includes(q)) ||
        (acc.account_username && acc.account_username.toLowerCase().includes(q))
      )
      const platMatch = Array.isArray(p.platforms) && p.platforms.some(pl =>
        pl.toLowerCase().includes(q) || getPlatformMeta(pl).name.includes(q)
      )
      return contentMatch || accMatch || platMatch
    })
  }

  return list
})

// Computed Posts List with Tab & Sorting Filters
const filteredPosts = computed(() => {
  if (currentTab.value === 'analytics') {
    return []
  }

  let list = platformFilteredBasePosts.value

  if (currentTab.value === 'scheduled') {
    list = list.filter(p => p.status === 'scheduled')
  } else if (currentTab.value === 'published') {
    list = list.filter(p => p.status === 'published')
  } else if (currentTab.value === 'draft') {
    list = list.filter(p => p.status === 'draft')
  }

  list = [...list].sort((a, b) => {
    if (sortBy.value === 'newest') {
      const da = new Date(a.scheduled_at || a.published_at || a.created_at || 0).getTime()
      const db = new Date(b.scheduled_at || b.published_at || b.created_at || 0).getTime()
      return db - da
    }
    if (sortBy.value === 'oldest') {
      const da = new Date(a.published_at || a.scheduled_at || a.created_at || 0).getTime()
      const db = new Date(b.published_at || b.scheduled_at || b.created_at || 0).getTime()
      return da - db
    }
    if (sortBy.value === 'engagement') {
      return Number(b.metrics?.engagement_rate || 0) - Number(a.metrics?.engagement_rate || 0)
    }
    if (sortBy.value === 'likes') {
      return Number(b.metrics?.likes || 0) - Number(a.metrics?.likes || 0)
    }
    if (sortBy.value === 'views') {
      const va = Number(a.metrics?.views || a.metrics?.impressions || 0)
      const vb = Number(b.metrics?.views || b.metrics?.impressions || 0)
      return vb - va
    }
    return 0
  })

  return list
})

// Scoped Counts
const counts = computed(() => {
  const posts = platformFilteredBasePosts.value
  return {
    all: posts.length,
    scheduled: posts.filter(p => p.status === 'scheduled').length,
    published: posts.filter(p => p.status === 'published').length,
    draft: posts.filter(p => p.status === 'draft').length,
    analytics: analyticsPages.value.length,
    accounts: projectScopedAccounts.value.length,
  }
})

// Platform metadata helper
const getPlatformMeta = (platform) => {
  switch (platform) {
    case 'facebook':
      return {
        name: 'فيسبوك',
        icon: 'f',
        color: 'bg-blue-600',
        textColor: 'text-blue-600',
        borderColor: 'border-blue-500/30',
        bgLight: 'bg-blue-500/10',
      }
    case 'instagram':
      return {
        name: 'انستجرام',
        icon: '📸',
        color: 'bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500',
        textColor: 'text-rose-600',
        borderColor: 'border-rose-500/30',
        bgLight: 'bg-rose-500/10',
      }
    case 'youtube':
      return {
        name: 'يوتيوب',
        icon: '▶',
        color: 'bg-red-600',
        textColor: 'text-red-600',
        borderColor: 'border-red-500/30',
        bgLight: 'bg-red-500/10',
      }
    case 'linkedin':
      return {
        name: 'لينكد إن',
        icon: 'in',
        color: 'bg-sky-700',
        textColor: 'text-sky-700',
        borderColor: 'border-sky-600/30',
        bgLight: 'bg-sky-600/10',
      }
    default:
      return {
        name: platform,
        icon: '🌐',
        color: 'bg-slate-600',
        textColor: 'text-slate-600',
        borderColor: 'border-slate-500/30',
        bgLight: 'bg-slate-500/10',
      }
  }
}

// Date formatter
const formatDate = (dateStr) => {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d)
  } catch (e) {
    return dateStr
  }
}

const handleExternalOpenComposer = () => {
  openComposer()
}

watch(() => props.projectId, () => {
  selectedAccountId.value = 'all'
  if (store.token) {
    reloadScopedAnalytics()
  }
})

onMounted(() => {
  window.addEventListener('message', handleOAuthWindowMessage)
  window.addEventListener('open-social-composer', handleExternalOpenComposer)
  if (!isProjectLocked.value && 'activeSocialProjectFilter' in store && store.activeSocialProjectFilter !== undefined) {
    selectedProjectFilter.value = store.activeSocialProjectFilter
  }
  if (store.token) {
    store.loadSocialAccounts(true)
    store.loadSocialPosts(true)
    reloadScopedAnalytics('all', 'all')
  }
})

onUnmounted(() => {
  clearOAuthPopupPoll()
  window.removeEventListener('message', handleOAuthWindowMessage)
  window.removeEventListener('open-social-composer', handleExternalOpenComposer)
})
</script>

<template>
  <div class="space-y-4 sm:space-y-6 text-right pb-24 sm:pb-8" dir="rtl">

    <!-- Top Bento Header & Global Actions -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
      <div class="w-full lg:w-auto space-y-1">
        <div class="flex items-center justify-between sm:justify-start gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            <span class="w-10 h-10 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center text-xl shrink-0">🚀</span>
            <h2 class="text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100">
              إدارة السوشيال ميديا
            </h2>
            <span class="px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20">
              خاص بك 🔒
            </span>
          </div>

          <span
            v-if="lastSyncedLabel"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
            title="وقت آخر تحديث للإحصائيات من المنصات"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>آخر تحديث: {{ lastSyncedLabel }}</span>
          </span>
        </div>
        <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          ربط صفحات وحسابات التواصل الاجتماعي بالمشاريع، ونشر وجدولة المحتوى بسهولة مع عزل تام للبيانات
        </p>
      </div>

      <div class="flex items-center gap-2 flex-wrap w-full lg:w-auto">
        <button
          type="button"
          @click="openComposer()"
          class="flex-1 sm:flex-initial min-h-[44px] justify-center px-4 py-2 rounded-2xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white font-extrabold text-xs shadow-md shadow-violet-500/20 hover:opacity-95 active:scale-95 transition cursor-pointer flex items-center gap-1.5"
        >
          <span>✍️</span>
          <span>منشور جديد</span>
        </button>

        <button
          type="button"
          @click="handleRefreshStats()"
          :disabled="isSyncingPosts"
          class="flex-1 sm:flex-initial min-h-[44px] justify-center px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm shadow-emerald-500/20 active:scale-95 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          title="تحديث الإحصائيات الحية (المتابعين، الإعجابات، المشاهدات، ونسب التفاعل) من المنصة"
        >
          <span :class="{ 'animate-spin inline-block': isSyncingPosts }">🔄</span>
          <span>{{ isSyncingPosts ? 'جارِ التحديث...' : 'تحديث الإحصائيات' }}</span>
        </button>

        <button
          type="button"
          @click="handleSyncExternalPosts()"
          :disabled="isSyncingPosts"
          class="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          title="مزامنة منشورات فيسبوك وإنستجرام وتحديث نسب الأداء"
        >
          <span :class="{ 'animate-spin inline-block': isSyncingPosts }">🔄</span>
          <span>{{ isSyncingPosts ? 'جارِ المزامنة...' : 'مزامنة المنشورات' }}</span>
        </button>

        <button
          type="button"
          @click="openConnectModal('facebook')"
          class="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer flex items-center gap-1.5"
        >
          <span>🔗</span>
          <span>ربط حساب</span>
        </button>

        <button
          type="button"
          @click="goToSocialSettings"
          class="min-h-[44px] min-w-[44px] p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer flex items-center justify-center"
          title="إعدادات الـ API"
          aria-label="إعدادات الـ API"
        >
          ⚙️
        </button>
      </div>
    </div>

    <!-- Project Filter Pill Bar (Global) OR Locked Project Context Pill (Inside ProjectWall) -->
    <div v-if="isProjectLocked" class="flex items-center justify-between gap-2 flex-wrap">
      <div class="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl bg-rose-500/10 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 text-xs font-extrabold text-rose-700 dark:text-rose-300">
        <span>{{ lockedProject?.icon || '📁' }}</span>
        <span>مشروع: {{ lockedProject?.name || `#${props.projectId}` }}</span>
        <span class="px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/80 text-[10px] font-black text-rose-600 dark:text-rose-400">
          {{ projectScopedAccounts.length }} قناة
        </span>
      </div>
    </div>

    <div
      v-else
      class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-2.5 sm:p-3 shadow-sm"
    >
      <div class="flex items-center gap-2 overflow-x-auto scrollbar-hide">
        <button
          type="button"
          @click="selectProjectFilter('all')"
          :class="[
            'min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border',
            effectiveProjectFilter === 'all'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-sm'
              : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
          ]"
        >
          <span>🌐 كل المشاريع</span>
          <span class="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-black/10 dark:bg-white/15">
            {{ (store.socialAccounts || []).length }}
          </span>
        </button>

        <button
          type="button"
          @click="selectProjectFilter('unassigned')"
          :class="[
            'min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border',
            effectiveProjectFilter === 'unassigned'
              ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
              : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
          ]"
        >
          <span>🔗 غير مرتبط</span>
          <span class="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-black/10 dark:bg-white/15">
            {{ unassignedChannelsCount }}
          </span>
        </button>

        <button
          v-for="proj in activeProjects"
          :key="'proj-pill-' + proj.id"
          type="button"
          @click="selectProjectFilter(proj.id)"
          :class="[
            'min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 border',
            Number(effectiveProjectFilter) === Number(proj.id)
              ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
              : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:border-violet-400'
          ]"
        >
          <span>{{ proj.icon || '📁' }}</span>
          <span class="max-w-[140px] truncate">{{ proj.name }}</span>
          <span class="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-black/10 dark:bg-white/15">
            {{ getProjectChannelCount(proj.id) }}
          </span>
        </button>
      </div>
    </div>

    <!-- Top KPI Bento Grid (Reflects Active Scope) -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
      <button
        type="button"
        @click="currentTab = 'all'; showMobileAccountCards = !showMobileAccountCards"
        class="min-h-[44px] text-right bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-violet-500/40 rounded-3xl p-3.5 sm:p-4 shadow-sm flex items-center gap-3 cursor-pointer active:scale-[0.98] transition"
      >
        <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center text-lg sm:text-xl shrink-0">
          🔗
        </div>
        <div class="min-w-0">
          <span class="block text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 leading-tight">
            {{ counts.accounts }}
          </span>
          <span class="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-bold truncate block">الحسابات المتصلة</span>
        </div>
      </button>

      <button
        type="button"
        @click="currentTab = currentTab === 'scheduled' ? 'all' : 'scheduled'"
        :class="[
          'min-h-[44px] text-right bg-white dark:bg-slate-900 border rounded-3xl p-3.5 sm:p-4 shadow-sm flex items-center gap-3 cursor-pointer active:scale-[0.98] transition',
          currentTab === 'scheduled' ? 'border-amber-500 ring-2 ring-amber-500/20' : 'border-slate-200/80 dark:border-slate-800 hover:border-amber-500/40'
        ]"
      >
        <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center text-lg sm:text-xl shrink-0">
          ⏰
        </div>
        <div class="min-w-0">
          <span class="block text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 leading-tight">
            {{ counts.scheduled }}
          </span>
          <span class="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-bold truncate block">منشورات مجدولة</span>
        </div>
      </button>

      <button
        type="button"
        @click="currentTab = currentTab === 'published' ? 'all' : 'published'"
        :class="[
          'min-h-[44px] text-right bg-white dark:bg-slate-900 border rounded-3xl p-3.5 sm:p-4 shadow-sm flex items-center gap-3 cursor-pointer active:scale-[0.98] transition',
          currentTab === 'published' ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/40'
        ]"
      >
        <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-lg sm:text-xl shrink-0">
          ✅
        </div>
        <div class="min-w-0">
          <span class="block text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 leading-tight">
            {{ counts.published }}
          </span>
          <span class="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-bold truncate block">منشورات تم نشرها</span>
        </div>
      </button>

      <button
        type="button"
        @click="currentTab = currentTab === 'draft' ? 'all' : 'draft'"
        :class="[
          'min-h-[44px] text-right bg-white dark:bg-slate-900 border rounded-3xl p-3.5 sm:p-4 shadow-sm flex items-center gap-3 cursor-pointer active:scale-[0.98] transition',
          currentTab === 'draft' ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/80 dark:border-slate-800 hover:border-blue-500/40'
        ]"
      >
        <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center text-lg sm:text-xl shrink-0">
          📝
        </div>
        <div class="min-w-0">
          <span class="block text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 leading-tight">
            {{ counts.draft }}
          </span>
          <span class="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-bold truncate block">مسودات المنشورات</span>
        </div>
      </button>
    </div>

    <!-- Connected Accounts Section -->
    <div class="space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <div class="flex items-center gap-2">
          <h3 class="text-sm font-black text-slate-800 dark:text-slate-200">
            الحسابات والصفحات المربوطة
          </h3>
          <span class="text-xs text-slate-400">
            ({{ projectScopedAccounts.length }} صفحة/حساب)
          </span>
          <span v-if="selectedAccount" class="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 dark:text-violet-400">
            • تم تحديد: {{ selectedAccount.account_name }}
          </span>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            @click="showMobileAccountCards = !showMobileAccountCards"
            class="sm:hidden min-h-[44px] px-3 py-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
          >
            {{ showMobileAccountCards ? 'إخفاء البطاقات ▲' : 'إدارة البطاقات ▼' }}
          </button>

          <button
            v-if="selectedAccountId !== 'all'"
            type="button"
            @click="handleClearAccountFilter"
            class="min-h-[44px] px-3.5 py-1.5 rounded-2xl bg-violet-100 dark:bg-violet-950/60 hover:bg-violet-200 dark:hover:bg-violet-900/60 text-violet-700 dark:text-violet-300 font-extrabold text-xs transition cursor-pointer flex items-center gap-1.5"
            title="إلغاء التصفية وعرض كل الصفحات"
          >
            <span>✕</span>
            <span>عرض كل الصفحات معاً</span>
          </button>
          <span v-else class="text-[11px] text-slate-400 hidden sm:inline">
            اضغط على أي صفحة لعزل منشوراتها وإحصائياتها
          </span>
        </div>
      </div>

      <!-- Mobile Stories-Style Horizontal Account Strip -->
      <div class="sm:hidden flex items-start gap-3 overflow-x-auto scrollbar-hide py-1.5 px-0.5 -mx-1">
        <button
          type="button"
          @click="handleClearAccountFilter"
          class="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer group"
        >
          <div
            :class="[
              'w-14 h-14 rounded-2xl flex items-center justify-center text-base font-black transition shadow-sm',
              selectedAccountId === 'all'
                ? 'bg-gradient-to-tr from-violet-600 to-indigo-600 text-white ring-2 ring-violet-500 ring-offset-2 dark:ring-offset-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800'
            ]"
          >
            الكل
          </div>
          <span class="text-[10px] font-bold text-slate-700 dark:text-slate-300 truncate w-full text-center">
            كل الصفحات
          </span>
        </button>

        <button
          v-for="acc in projectScopedAccounts"
          :key="'story-' + acc.id"
          type="button"
          @click="handleSelectAccount(acc)"
          class="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer group relative"
        >
          <div
            :class="[
              'relative w-14 h-14 rounded-2xl p-0.5 transition',
              String(selectedAccountId) === String(acc.account_id)
                ? 'bg-gradient-to-tr from-violet-600 via-pink-500 to-amber-500 ring-2 ring-violet-500/40 shadow-md'
                : 'bg-slate-200 dark:bg-slate-800'
            ]"
          >
            <div
              v-if="acc.avatar_url"
              class="w-full h-full rounded-xl bg-cover bg-center bg-white dark:bg-slate-900"
              :style="{ backgroundImage: `url(${acc.avatar_url})` }"
            ></div>
            <div
              v-else
              :class="[
                'w-full h-full rounded-xl flex items-center justify-center font-black text-white text-base',
                getPlatformMeta(acc.platform).color
              ]"
            >
              {{ getPlatformMeta(acc.platform).icon }}
            </div>

            <span
              :class="[
                'absolute -bottom-1 -left-1 w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white ring-2 ring-white dark:ring-slate-950 shadow',
                getPlatformMeta(acc.platform).color
              ]"
            >
              {{ getPlatformMeta(acc.platform).icon }}
            </span>
          </div>
          <span
            :class="[
              'text-[10px] truncate w-full text-center',
              String(selectedAccountId) === String(acc.account_id)
                ? 'font-black text-violet-600 dark:text-violet-400'
                : 'font-bold text-slate-600 dark:text-slate-400'
            ]"
          >
            {{ acc.account_name }}
          </span>
        </button>

        <button
          type="button"
          @click="openConnectModal('facebook')"
          class="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer"
        >
          <div class="w-14 h-14 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-violet-500 flex items-center justify-center text-violet-600 dark:text-violet-400 font-black text-xl bg-slate-50/60 dark:bg-slate-900/40">
            +
          </div>
          <span class="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate w-full text-center">
            ربط جديد
          </span>
        </button>
      </div>

      <!-- Bento Accounts Grid -->
      <div :class="[showMobileAccountCards ? 'grid' : 'hidden sm:grid', 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3']">
        <div
          v-for="acc in projectScopedAccounts"
          :key="acc.id"
          @click="handleSelectAccount(acc)"
          :class="[
            'rounded-3xl p-4 shadow-sm relative group transition cursor-pointer select-none flex flex-col justify-between gap-3',
            String(selectedAccountId) === String(acc.account_id)
              ? 'border-2 border-violet-600 bg-violet-50/80 dark:bg-violet-950/50 ring-4 ring-violet-500/20 shadow-md shadow-violet-500/10'
              : (selectedPlatformFilter !== 'all' && acc.platform !== selectedPlatformFilter
                  ? 'bg-white/60 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 opacity-60 hover:opacity-100'
                  : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-violet-500/50 hover:shadow-md')
          ]"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div
                v-if="acc.avatar_url"
                class="w-10 h-10 rounded-2xl bg-cover bg-center border border-slate-200 dark:border-slate-700 shrink-0"
                :style="{ backgroundImage: `url(${acc.avatar_url})` }"
              ></div>
              <div
                v-else
                :class="[
                  'w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-white text-sm shrink-0 shadow-sm',
                  getPlatformMeta(acc.platform).color
                ]"
              >
                {{ getPlatformMeta(acc.platform).icon }}
              </div>

              <div class="truncate">
                <h4 class="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                  {{ acc.account_name }}
                </h4>
                <p class="text-[11px] text-slate-400 truncate">
                  {{ acc.account_username ? '@' + acc.account_username : getPlatformMeta(acc.platform).name }}
                </p>
              </div>
            </div>

            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                @click.stop="handleRefreshStats({ accountId: acc.account_id, platform: acc.platform })"
                :disabled="isSyncingPosts"
                class="min-h-[44px] min-w-[44px] text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl transition text-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
                title="تحديث إحصائيات هذه الصفحة من المنصة"
              >
                <span :class="{ 'animate-spin inline-block': isSyncingPosts && (syncingAccountId === String(acc.account_id) || !syncingAccountId) }">🔄</span>
              </button>

              <button
                type="button"
                @click.stop="handleDisconnect(acc)"
                class="min-h-[44px] min-w-[44px] sm:opacity-0 sm:group-hover:opacity-100 text-rose-500 hover:text-rose-700 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 transition text-xs cursor-pointer flex items-center justify-center"
                title="فصل الحساب"
              >
                ✕
              </button>
            </div>
          </div>

          <!-- Project Link Badge + Interactive Picker -->
          <div class="space-y-1.5" @click.stop>
            <div class="flex items-center justify-between gap-1.5 text-[10px]">
              <span
                v-if="getAccountProject(acc)"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-700 dark:text-violet-300 font-bold truncate max-w-full"
              >
                <span>{{ getAccountProject(acc).icon || '📁' }}</span>
                <span class="truncate">{{ getAccountProject(acc).name }}</span>
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold"
              >
                🔗 غير مرتبط بمشروع
              </span>
            </div>

            <select
              :value="acc.project_id ?? ''"
              :disabled="assigningAccountId === acc.id"
              @change="handleAssignAccountProject(acc, $event.target.value)"
              aria-label="ربط القناة بمشروع"
              class="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500/40 cursor-pointer disabled:opacity-50"
            >
              <option value="">🔗 غير مرتبط بمشروع</option>
              <option v-for="proj in activeProjects" :key="'opt-' + acc.id + '-' + proj.id" :value="proj.id">
                {{ proj.icon || '📁' }} {{ proj.name }}
              </option>
            </select>
          </div>

          <div class="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
            <span
              v-if="String(selectedAccountId) === String(acc.account_id)"
              class="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 font-black"
            >
              <span class="w-2 h-2 rounded-full bg-violet-600 animate-pulse"></span>
              الصفحة المعروضة حالياً
            </span>
            <span
              v-else
              class="inline-flex items-center gap-1 text-slate-400 group-hover:text-violet-600 font-bold transition"
            >
              <span>عرض هذه الصفحة</span>
              <span>←</span>
            </span>

            <span v-if="acc.followers_count" class="text-slate-500 dark:text-slate-400 font-bold">
              {{ Number(acc.followers_count).toLocaleString() }} متابع
            </span>
          </div>

          <div
            v-if="acc.metadata && acc.metadata.sync_warnings && Object.keys(acc.metadata.sync_warnings).length"
            class="pt-2 border-t border-amber-200/70 dark:border-amber-800/40 flex items-center justify-between gap-2 text-[10px] text-amber-700 dark:text-amber-300"
          >
            <span class="truncate" :title="Object.values(acc.metadata.sync_warnings)[0]">
              ⚠️ {{ Object.values(acc.metadata.sync_warnings)[0] }}
            </span>
            <button
              type="button"
              @click.stop="openConnectModal(acc.platform)"
              class="shrink-0 min-h-[44px] px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 font-black cursor-pointer"
            >
              إعادة الربط
            </button>
          </div>
        </div>

        <!-- Add Account Card -->
        <button
          type="button"
          @click="openConnectModal('facebook')"
          class="min-h-[120px] border-2 border-dashed border-slate-200/80 dark:border-slate-800 hover:border-violet-500 rounded-3xl p-4 flex flex-col items-center justify-center gap-2 text-slate-500 hover:text-violet-600 dark:hover:text-violet-400 transition cursor-pointer group bg-slate-50/50 dark:bg-slate-900/30"
        >
          <div class="w-9 h-9 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center font-bold text-base group-hover:scale-110 transition">
            +
          </div>
          <span class="text-xs font-bold">ربط حساب / صفحة جديدة</span>
        </button>
      </div>
    </div>

    <!-- Active Isolated Page Banner -->
    <div
      v-if="selectedAccount"
      class="bg-gradient-to-l from-violet-600/15 via-indigo-600/10 to-transparent border-2 border-violet-500/50 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm"
    >
      <div class="flex items-center gap-3.5 min-w-0">
        <div
          v-if="selectedAccount.avatar_url"
          class="w-12 h-12 rounded-2xl bg-cover bg-center border-2 border-violet-500 shrink-0 shadow-sm"
          :style="{ backgroundImage: `url(${selectedAccount.avatar_url})` }"
        ></div>
        <div
          v-else
          :class="[
            'w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-white text-base shrink-0 shadow-sm',
            getPlatformMeta(selectedAccount.platform).color
          ]"
        >
          {{ getPlatformMeta(selectedAccount.platform).icon }}
        </div>

        <div class="truncate">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-violet-600 text-white">
              ✓ صفحة محددة
            </span>
            <span
              :class="[
                'px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white',
                getPlatformMeta(selectedAccount.platform).color
              ]"
            >
              {{ getPlatformMeta(selectedAccount.platform).name }}
            </span>
            <span v-if="selectedAccount.followers_count" class="text-xs text-slate-500 dark:text-slate-400 font-bold">
              • {{ Number(selectedAccount.followers_count).toLocaleString() }} متابع
            </span>
          </div>
          <h3 class="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 truncate mt-1">
            {{ selectedAccount.account_name }}
          </h3>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            يتم الآن عرض منشورات وتحليلات هذه الصفحة فقط بشكل منفصل بدون دمج مع باقي الصفحات
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
        <button
          type="button"
          @click="openComposer(selectedAccount.account_id)"
          class="min-h-[44px] px-4 py-2 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs shadow-sm transition cursor-pointer flex items-center gap-1.5"
        >
          <span>✍️</span>
          <span>نشر لهذه الصفحة</span>
        </button>

        <button
          type="button"
          @click="handleClearAccountFilter"
          class="min-h-[44px] px-4 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition cursor-pointer flex items-center gap-1.5"
          title="عرض كل الصفحات معاً"
        >
          <span>✕</span>
          <span>عرض كل الصفحات</span>
        </button>
      </div>
    </div>

    <!-- Posts Management & Analytics Section -->
    <div class="space-y-4">
      <!-- Filter Bar (Sticky Bento Bar) -->
      <div class="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 rounded-3xl p-3 sm:p-4 shadow-sm space-y-3">
        <!-- Row 1: Status Tabs + Search & Controls -->
        <div class="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          <div class="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5 md:pb-0">
            <button
              type="button"
              @click="switchTab('all')"
              :class="[
                'min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold transition cursor-pointer whitespace-nowrap',
                currentTab === 'all'
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              ]"
            >
              الكل ({{ counts.all }})
            </button>

            <button
              type="button"
              @click="switchTab('scheduled')"
              :class="[
                'min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold transition cursor-pointer whitespace-nowrap',
                currentTab === 'scheduled'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              ]"
            >
              ⏰ المجدولة ({{ counts.scheduled }})
            </button>

            <button
              type="button"
              @click="switchTab('published')"
              :class="[
                'min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold transition cursor-pointer whitespace-nowrap',
                currentTab === 'published'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              ]"
            >
              ✅ المنشورة ({{ counts.published }})
            </button>

            <button
              type="button"
              @click="switchTab('draft')"
              :class="[
                'min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold transition cursor-pointer whitespace-nowrap',
                currentTab === 'draft'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              ]"
            >
              📝 المسودات ({{ counts.draft }})
            </button>

            <button
              type="button"
              @click="switchTab('analytics')"
              :class="[
                'min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold transition cursor-pointer whitespace-nowrap flex items-center gap-1.5',
                currentTab === 'analytics'
                  ? 'bg-gradient-to-l from-violet-600 to-indigo-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              ]"
            >
              <span>📊</span>
              <span>نسب التحليلات والصفحات ({{ counts.analytics }})</span>
            </button>
          </div>

          <!-- Search, Select & Refresh Stats Controls -->
          <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <select
              v-if="currentTab !== 'analytics'"
              v-model="selectedPlatformFilter"
              @change="selectPlatformFilter(selectedPlatformFilter)"
              class="min-h-[44px] bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl px-3 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
            >
              <option value="all">جميع المنصات</option>
              <option value="facebook">فيسبوك</option>
              <option value="instagram">انستجرام</option>
              <option value="youtube">يوتيوب</option>
              <option value="linkedin">لينكد إن</option>
            </select>

            <select
              v-if="currentTab !== 'analytics'"
              v-model="sortBy"
              class="min-h-[44px] bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl px-3 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
              title="ترتيب المنشورات"
            >
              <option value="newest">الأحدث أولاً</option>
              <option value="oldest">الأقدم أولاً</option>
              <option value="engagement">الأعلى تفاعلاً 🔥</option>
              <option value="likes">الأكثر إعجاباً 👍</option>
              <option value="views">الأكثر مشاهدة 👁️</option>
            </select>

            <div class="relative flex-1 sm:w-48 min-w-[140px]">
              <input
                v-model="searchQuery"
                type="text"
                placeholder="بحث في المحتوى أو الصفحة..."
                class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl px-3.5 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-violet-500"
              />
              <button
                v-if="searchQuery"
                type="button"
                @click="searchQuery = ''"
                class="absolute left-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <button
              type="button"
              @click="handleRefreshStats()"
              :disabled="isSyncingPosts"
              class="min-h-[44px] px-3.5 py-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 font-bold text-xs hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50 shrink-0"
              title="تحديث الإحصائيات ومزامنة الصفحات من المنصة"
            >
              <span :class="{ 'animate-spin inline-block': isSyncingPosts }">🔄</span>
              <span class="hidden sm:inline">{{ isSyncingPosts ? 'جارِ التحديث...' : 'تحديث الإحصائيات' }}</span>
            </button>
          </div>
        </div>

        <!-- Row 2: Interactive Platform Pills + Media Type Chips + Clear Filters -->
        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 overflow-x-auto scrollbar-hide">
          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              @click="selectPlatformFilter('all')"
              :class="[
                'min-h-[44px] px-3 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap',
                (currentTab === 'analytics' ? selectedAnalyticsPlatform : selectedPlatformFilter) === 'all'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              ]"
            >
              <span>🌐 كل المنصات</span>
              <span class="opacity-75">({{ platformCounts.all }})</span>
            </button>

            <button
              v-for="p in ['facebook', 'instagram', 'youtube', 'linkedin']"
              :key="'pill-' + p"
              type="button"
              @click="selectPlatformFilter(p)"
              :class="[
                'min-h-[44px] px-3 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap',
                (currentTab === 'analytics' ? selectedAnalyticsPlatform : selectedPlatformFilter) === p
                  ? `${getPlatformMeta(p).color} text-white shadow-xs`
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              ]"
            >
              <span>{{ getPlatformMeta(p).icon }}</span>
              <span>{{ getPlatformMeta(p).name }}</span>
              <span class="opacity-80">({{ platformCounts[p] || 0 }})</span>
            </button>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <template v-if="currentTab !== 'analytics'">
              <button
                v-for="m in [
                  { id: 'all', label: 'كل الوسائط' },
                  { id: 'video', label: '🎬 فيديو' },
                  { id: 'image', label: '🖼️ صور' },
                  { id: 'text', label: '📝 نص' }
                ]"
                :key="'media-' + m.id"
                type="button"
                @click="mediaFilter = m.id"
                :class="[
                  'min-h-[44px] px-3 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer whitespace-nowrap',
                  mediaFilter === m.id
                    ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                ]"
              >
                {{ m.label }}
              </button>
            </template>

            <button
              v-if="hasActiveFilters"
              type="button"
              @click="resetAllFilters"
              class="min-h-[44px] px-3 py-1.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-extrabold transition cursor-pointer whitespace-nowrap flex items-center gap-1"
              title="إلغاء جميع الفلاتر النشطة"
            >
              <span>✕</span>
              <span>مسح الفلاتر</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Posts Feed View -->
      <div v-if="currentTab !== 'analytics'" class="space-y-4">
        <div
          v-if="!filteredPosts.length"
          class="text-center py-12 bg-white dark:bg-slate-900 border border-dashed border-slate-200/80 dark:border-slate-800 rounded-3xl p-6"
        >
          <div class="w-14 h-14 mx-auto mb-3 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center text-2xl">
            📱
          </div>
          <h4 class="text-sm font-bold text-slate-800 dark:text-slate-200">لا توجد منشورات في هذا القسم</h4>
          <p class="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            {{ hasActiveFilters ? 'لا توجد منشورات تطابق الفلاتر المحددة حالياً. يمكنك مسح الفلاتر أو إنشاء منشور جديد.' : 'يمكنك البدء بكتابة محتوى جديد وجدولته أو نشره فوراً إلى جميع صفحاتك وحساباتك بضغطة واحدة.' }}
          </p>
          <div class="mt-4 flex items-center justify-center gap-2 flex-wrap">
            <button
              v-if="hasActiveFilters"
              type="button"
              @click="resetAllFilters"
              class="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 transition cursor-pointer"
            >
              ✕ مسح كل الفلاتر
            </button>
            <button
              type="button"
              @click="openComposer()"
              class="min-h-[44px] px-4 py-2 rounded-2xl bg-violet-600 text-white font-bold text-xs shadow-sm hover:bg-violet-700 transition cursor-pointer"
            >
              إنشاء أول منشور الآن
            </button>
          </div>
        </div>

        <!-- Posts Cards Grid -->
        <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div
            v-for="post in filteredPosts"
            :key="post.id"
            class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-sm flex flex-col justify-between space-y-4 hover:border-violet-500/30 transition group"
          >
            <div>
              <!-- Post Header: Platforms, Target Page & Status -->
              <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/80">
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                  <span
                    v-for="p in post.platforms"
                    :key="p"
                    :class="[
                      'w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold text-white shadow-xs shrink-0',
                      getPlatformMeta(p).color
                    ]"
                    :title="getPlatformMeta(p).name"
                  >
                    {{ getPlatformMeta(p).icon }}
                  </span>

                  <div
                    v-if="getAccountForPost(post)"
                    class="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 truncate max-w-[150px]"
                    :title="getAccountForPost(post).account_name"
                  >
                    <img
                      v-if="getAccountForPost(post).avatar_url"
                      :src="getAccountForPost(post).avatar_url"
                      alt=""
                      @error="handleImageError"
                      class="w-3.5 h-3.5 rounded-full object-cover shrink-0"
                    />
                    <span class="truncate">{{ getAccountForPost(post).account_name }}</span>
                  </div>
                </div>

                <div class="shrink-0">
                  <span
                    v-if="post.status === 'published'"
                    class="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                  >
                    ✓ تم النشر
                  </span>
                  <span
                    v-else-if="post.status === 'scheduled'"
                    class="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                  >
                    ⏰ مجدول
                  </span>
                  <span
                    v-else-if="post.status === 'failed'"
                    class="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                  >
                    ⚠️ فشل النشر
                  </span>
                  <span
                    v-else
                    class="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20"
                  >
                    📝 مسودة
                  </span>
                </div>
              </div>

              <!-- Failed Post Error Banner -->
              <div
                v-if="post.status === 'failed' && post.error_message"
                class="mt-3 p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-[11px] font-bold text-rose-700 dark:text-rose-300"
              >
                ⚠️ {{ post.error_message }}
              </div>

              <!-- Post Content -->
              <div class="mt-3">
                <p class="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line line-clamp-4">
                  {{ post.content }}
                </p>
              </div>

              <!-- Media Previews -->
              <div
                v-if="post.media_urls && post.media_urls.length"
                class="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl overflow-hidden max-h-36"
              >
                <template v-for="(media, idx) in post.media_urls.slice(0, 2)" :key="idx">
                  <div class="relative w-full h-24 rounded-xl overflow-hidden bg-slate-900">
                    <video
                      v-if="isVideoUrl(media)"
                      :src="media"
                      controls
                      class="w-full h-full object-cover"
                    ></video>
                    <img
                      v-else
                      :src="media"
                      alt="Media"
                      class="w-full h-full object-cover"
                      @error="handleImageError"
                    />
                    <div
                      v-if="isVideoUrl(media)"
                      class="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-white pointer-events-none"
                    >
                      🎬 فيديو
                    </div>
                  </div>
                </template>
              </div>

              <!-- Post Interaction & Analytics Metrics Bar -->
              <div
                v-if="post.metrics"
                class="mt-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-2.5 border border-slate-100 dark:border-slate-800 text-[11px] space-y-1.5"
              >
                <div class="flex items-center justify-between text-slate-500 dark:text-slate-400 gap-1">
                  <span class="font-bold flex items-center gap-1 text-[10px]">
                    <span>📊</span>
                    <span>تحليلات أداء المنشور</span>
                  </span>
                  <div class="flex items-center gap-1">
                    <span
                      v-if="post.metrics.engagement_rate !== undefined"
                      class="px-2 py-0.5 rounded-full font-black text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                    >
                      معدل التفاعل: {{ post.metrics.engagement_rate }}%
                    </span>
                    <button
                      type="button"
                      @click.stop="handleRefreshStats({ accountId: (post.account_ids && post.account_ids[0]) || 'all', platform: (post.platforms && post.platforms[0]) || 'all' })"
                      :disabled="isSyncingPosts"
                      class="min-h-[44px] min-w-[44px] px-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-violet-600 dark:text-violet-400 hover:bg-violet-50 transition cursor-pointer disabled:opacity-50 flex items-center justify-center"
                      title="تحديث إحصائيات هذا المنشور من المنصة"
                    >
                      <span :class="{ 'animate-spin inline-block': isSyncingPosts }">🔄</span>
                    </button>
                  </div>
                </div>

                <div class="grid grid-cols-4 gap-1 text-center pt-0.5">
                  <div class="bg-white dark:bg-slate-900 rounded-xl py-1 px-1 border border-slate-100 dark:border-slate-800">
                    <span class="block text-[9px] text-slate-400 font-bold">👍 إعجابات</span>
                    <span class="font-black text-slate-800 dark:text-slate-200 text-xs">
                      {{ (post.metrics.likes || 0).toLocaleString() }}
                    </span>
                  </div>

                  <div class="bg-white dark:bg-slate-900 rounded-xl py-1 px-1 border border-slate-100 dark:border-slate-800">
                    <span class="block text-[9px] text-slate-400 font-bold">💬 تعليقات</span>
                    <span class="font-black text-slate-800 dark:text-slate-200 text-xs">
                      {{ (post.metrics.comments || 0).toLocaleString() }}
                    </span>
                  </div>

                  <div class="bg-white dark:bg-slate-900 rounded-xl py-1 px-1 border border-slate-100 dark:border-slate-800">
                    <span class="block text-[9px] text-slate-400 font-bold">🔄 مشاركات</span>
                    <span class="font-black text-slate-800 dark:text-slate-200 text-xs">
                      {{ (post.metrics.shares || 0).toLocaleString() }}
                    </span>
                  </div>

                  <div class="bg-white dark:bg-slate-900 rounded-xl py-1 px-1 border border-slate-100 dark:border-slate-800">
                    <span class="block text-[9px] text-slate-400 font-bold">👁️ مشاهدات</span>
                    <span class="font-black text-slate-800 dark:text-slate-200 text-xs">
                      {{ Number(post.metrics?.views || post.metrics?.impressions || 0).toLocaleString() }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Post Footer & Timestamps -->
            <div class="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
              <div class="flex items-center justify-between text-[11px] text-slate-400 font-medium">
                <span v-if="post.status === 'scheduled' && post.scheduled_at">
                  موعد النشر: {{ formatDate(post.scheduled_at) }}
                </span>
                <span v-else-if="post.status === 'published' && post.published_at">
                  نُشر: {{ formatDate(post.published_at) }}
                </span>
                <span v-else>
                  أُنشئ: {{ formatDate(post.created_at) }}
                </span>
              </div>

              <!-- Published Platform Links (safe external check) -->
              <div
                v-if="post.platform_post_ids && Object.keys(post.platform_post_ids).length"
                class="flex items-center gap-1.5 flex-wrap pt-1"
              >
                <span class="text-[10px] text-slate-400">مشاهدة على:</span>
                <template v-for="(info, p) in post.platform_post_ids" :key="p">
                  <a
                    v-if="isSafeExternalUrl(info?.url)"
                    :href="info.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-[10px] font-bold text-violet-600 dark:text-violet-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    {{ getPlatformMeta(p).name }} ↗
                  </a>
                </template>
              </div>

              <!-- Actions Bar -->
              <div class="flex items-center justify-between pt-1">
                <div class="flex items-center gap-1.5">
                  <button
                    v-if="post.status !== 'published'"
                    type="button"
                    @click="handlePublishNow(post)"
                    class="min-h-[44px] px-3 py-1.5 rounded-2xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 transition cursor-pointer"
                    :title="post.status === 'failed' ? 'إعادة محاولة النشر' : 'نشر الآن فوراً'"
                  >
                    {{ post.status === 'failed' ? '🔄 إعادة المحاولة' : '🚀 نشر الآن' }}
                  </button>

                  <button
                    type="button"
                    @click="openEditModal(post)"
                    class="min-h-[44px] px-3 rounded-2xl text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer flex items-center gap-1"
                    title="تعديل"
                  >
                    <span>✏️</span>
                    <span>تعديل</span>
                  </button>
                </div>

                <button
                  type="button"
                  @click="handleDeletePost(post)"
                  class="min-h-[44px] min-w-[44px] rounded-2xl text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold cursor-pointer flex items-center justify-center"
                  title="حذف المنشور"
                >
                  🗑️
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Tab View 2: Separated Per-Project & Per-Channel Analytics -->
      <div v-else class="space-y-6">
        <!-- Analytics Header Banner -->
        <div class="bg-gradient-to-r from-violet-600 via-indigo-600 to-purple-700 rounded-3xl p-5 sm:p-6 text-white shadow-lg relative overflow-hidden">
          <div class="absolute -left-10 -bottom-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>
          <div class="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div class="flex items-center gap-2 flex-wrap mb-2">
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-white/20 text-white backdrop-blur-md">
                  <span>📊</span>
                  <span>تحليلات وإحصائيات دقيقة</span>
                </span>
                <span v-if="lastSyncedLabel" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-400/20 text-emerald-100 backdrop-blur-md">
                  <span>✓ آخر تحديث: {{ lastSyncedLabel }}</span>
                </span>
              </div>
              <h3 class="text-xl sm:text-2xl font-black">
                نسب أداء وتفاعل صفحات فيسبوك وإنستجرام ويوتيوب
              </h3>
              <p class="text-xs sm:text-sm text-violet-100 mt-1 max-w-xl">
                رصد شامل لنسب التفاعل، وتفصيل منفصل لإحصائيات كل مشروع وكل قناة وحساب مربوط بدون تداخل.
              </p>
            </div>

            <div class="flex items-center gap-2 flex-wrap w-full md:w-auto">
              <button
                type="button"
                @click="handleRefreshStats()"
                :disabled="isSyncingPosts"
                class="min-h-[44px] flex-1 md:flex-initial justify-center px-4 py-2.5 rounded-2xl bg-white text-violet-900 font-extrabold text-xs shadow-md hover:bg-violet-50 active:scale-95 transition cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                <span :class="{ 'animate-spin inline-block': isSyncingPosts }">🔄</span>
                <span>{{ isSyncingPosts ? 'جارِ تحديث الإحصائيات...' : 'مزامنة وتحديث البيانات الآن' }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 1. Scoped Global / Active-Scope KPI Summary -->
        <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-sm text-center">
            <span class="text-xs text-slate-400 font-bold block mb-1">الصفحات المربوطة</span>
            <span class="text-2xl font-black text-slate-900 dark:text-slate-100">
              {{ analyticsSummary.total_pages }}
            </span>
            <span class="text-[11px] text-violet-600 dark:text-violet-400 font-semibold block mt-1">صفحة نشطة</span>
          </div>

          <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-sm text-center">
            <span class="text-xs text-slate-400 font-bold block mb-1">إجمالي المتابعين</span>
            <span class="text-2xl font-black text-slate-900 dark:text-slate-100">
              {{ Number(analyticsSummary.total_followers || 0).toLocaleString() }}
            </span>
            <span class="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold block mt-1">متابع للصفحات</span>
          </div>

          <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-sm text-center">
            <span class="text-xs text-slate-400 font-bold block mb-1">المنشورات المحللة</span>
            <span class="text-2xl font-black text-slate-900 dark:text-slate-100">
              {{ analyticsSummary.total_posts }}
            </span>
            <span class="text-[11px] text-blue-600 dark:text-blue-400 font-semibold block mt-1">منشور منشور</span>
          </div>

          <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-sm text-center">
            <span class="text-xs text-slate-400 font-bold block mb-1">إجمالي التفاعلات</span>
            <span class="text-2xl font-black text-slate-900 dark:text-slate-100">
              {{ Number(analyticsSummary.total_interactions || 0).toLocaleString() }}
            </span>
            <span class="text-[11px] text-amber-600 dark:text-amber-400 font-semibold block mt-1">إعجاب ومشاركة وتعليق</span>
          </div>

          <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-sm text-center">
            <span class="text-xs text-slate-400 font-bold block mb-1">متوسط نسبة التفاعل</span>
            <span class="text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {{ analyticsSummary.average_engagement_rate }}%
            </span>
            <span class="text-[11px] text-slate-400 font-semibold block mt-1">معدل صحي وقوي</span>
          </div>

          <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-sm text-center">
            <span class="text-xs text-slate-400 font-bold block mb-1">إجمالي الوصول</span>
            <span class="text-2xl font-black text-slate-900 dark:text-slate-100">
              {{ Number(analyticsSummary.total_reach || 0).toLocaleString() }}
            </span>
            <span class="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold block mt-1">مشاهدة وظهور</span>
          </div>
        </div>

        <!-- 2. Separated Per-Project Analytics Bento Section -->
        <div v-if="analyticsProjects.length > 0" class="space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h4 class="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>📁</span>
              <span>إحصائيات المشاريع</span>
            </h4>
            <span class="text-xs text-slate-400 font-bold">{{ analyticsProjects.length }} مجموعة</span>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <button
              v-for="projStat in analyticsProjects"
              :key="'proj-stat-' + (projStat.project_id ?? 'unassigned')"
              type="button"
              :disabled="isProjectLocked"
              @click="!isProjectLocked && selectProjectFilter(projStat.project_id === null ? 'unassigned' : projStat.project_id)"
              :class="[
                'text-right bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-sm space-y-3 transition',
                !isProjectLocked ? 'hover:border-violet-500/50 hover:shadow-md cursor-pointer active:scale-[0.99]' : 'cursor-default'
              ]"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="w-10 h-10 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center text-lg shrink-0">
                    {{ projStat.project_icon || '📁' }}
                  </span>
                  <div class="min-w-0">
                    <div class="text-sm font-black text-slate-900 dark:text-white truncate">
                      {{ projStat.project_name }}
                    </div>
                    <div class="text-[11px] text-slate-400 font-bold">
                      {{ projStat.channels_count }} قناة • {{ projStat.posts_count }} منشور
                    </div>
                  </div>
                </div>
                <span class="px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                  {{ projStat.average_engagement_rate }}%
                </span>
              </div>

              <div class="grid grid-cols-2 gap-2 text-center">
                <div class="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2">
                  <span class="block text-[10px] text-slate-400 font-bold">المتابعون</span>
                  <span class="text-sm font-black text-slate-900 dark:text-white">
                    {{ Number(projStat.total_followers || 0).toLocaleString() }}
                  </span>
                </div>
                <div class="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2">
                  <span class="block text-[10px] text-slate-400 font-bold">التفاعلات</span>
                  <span class="text-sm font-black text-slate-900 dark:text-white">
                    {{ Number(projStat.total_interactions || 0).toLocaleString() }}
                  </span>
                </div>
              </div>
            </button>
          </div>
        </div>

        <!-- Analytics Filter Sub-bar -->
        <div class="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 overflow-x-auto scrollbar-hide">
          <div class="flex items-center gap-2 shrink-0">
            <span class="text-xs font-black text-slate-700 dark:text-slate-300">إحصائيات القنوات والصفحات:</span>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                @click="handleFilterAnalyticsPlatform('all')"
                :class="[
                  'min-h-[44px] px-3.5 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer whitespace-nowrap',
                  selectedAnalyticsPlatform === 'all'
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                ]"
              >
                جميع المنصات
              </button>
              <button
                type="button"
                @click="handleFilterAnalyticsPlatform('facebook')"
                :class="[
                  'min-h-[44px] px-3.5 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap',
                  selectedAnalyticsPlatform === 'facebook'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                ]"
              >
                <span>فيسبوك</span>
              </button>
              <button
                type="button"
                @click="handleFilterAnalyticsPlatform('instagram')"
                :class="[
                  'min-h-[44px] px-3.5 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap',
                  selectedAnalyticsPlatform === 'instagram'
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                ]"
              >
                <span>إنستجرام</span>
              </button>
              <button
                type="button"
                @click="handleFilterAnalyticsPlatform('youtube')"
                :class="[
                  'min-h-[44px] px-3.5 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap',
                  selectedAnalyticsPlatform === 'youtube'
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                ]"
              >يوتيوب</button>
              <button
                type="button"
                @click="handleFilterAnalyticsPlatform('linkedin')"
                :class="[
                  'min-h-[44px] px-3.5 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap',
                  selectedAnalyticsPlatform === 'linkedin'
                    ? 'bg-sky-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                ]"
              >
                <span>لينكد إن</span>
              </button>
            </div>
          </div>

          <span class="text-xs text-slate-400 shrink-0">
            {{ analyticsPages.length }} صفحة وحساب
          </span>
        </div>

        <!-- Empty State for Pages Analytics -->
        <div
          v-if="!analyticsPages.length"
          class="text-center py-12 bg-white dark:bg-slate-900 border border-dashed border-slate-200/80 dark:border-slate-800 rounded-3xl p-6"
        >
          <div class="w-14 h-14 mx-auto mb-3 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center text-2xl">
            📊
          </div>
          <h4 class="text-sm font-bold text-slate-800 dark:text-slate-200">لا توجد صفحات مربوطة أو بيانات تحليلات حالياً</h4>
          <p class="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            قم بربط صفحة فيسبوك أو حساب أعمال إنستجرام لمشاهدة جميع منشوراتها ونسب التفاعل ومعدلات الوصول بشكل فوري.
          </p>
          <div class="mt-4 flex items-center justify-center gap-2 flex-wrap">
            <button
              v-if="hasActiveFilters"
              type="button"
              @click="resetAllFilters"
              class="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 transition cursor-pointer"
            >
              ✕ مسح الفلاتر
            </button>
            <button
              type="button"
              @click="openConnectModal('facebook')"
              class="min-h-[44px] px-4 py-2 rounded-2xl bg-blue-600 text-white font-bold text-xs shadow-sm hover:bg-blue-700 transition cursor-pointer"
            >
              ربط صفحة فيسبوك
            </button>
            <button
              type="button"
              @click="openConnectModal('instagram')"
              class="min-h-[44px] px-4 py-2 rounded-2xl bg-gradient-to-r from-pink-600 to-rose-600 text-white font-bold text-xs shadow-sm hover:opacity-90 transition cursor-pointer"
            >
              ربط حساب إنستجرام
            </button>
          </div>
        </div>

        <!-- 3. Separated Per-Channel Analytics Bento Grid -->
        <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div
            v-for="page in analyticsPages"
            :key="page.id || page.account_id"
            class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-sm space-y-5 hover:border-violet-500/40 transition flex flex-col justify-between"
          >
            <div>
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <div
                    v-if="page.avatar_url"
                    class="w-12 h-12 rounded-2xl bg-cover bg-center border border-slate-200 dark:border-slate-700 shrink-0"
                    :style="{ backgroundImage: `url(${page.avatar_url})` }"
                  ></div>
                  <div
                    v-else
                    :class="[
                      'w-12 h-12 rounded-2xl flex items-center justify-center font-black text-white text-base shrink-0 shadow-sm',
                      getPlatformMeta(page.platform).color
                    ]"
                  >
                    {{ getPlatformMeta(page.platform).icon }}
                  </div>

                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <h4 class="text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                        {{ page.account_name }}
                      </h4>
                      <span
                        :class="[
                          'px-2 py-0.5 rounded-full text-[10px] font-bold text-white',
                          getPlatformMeta(page.platform).color
                        ]"
                      >
                        {{ getPlatformMeta(page.platform).name }}
                      </span>
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {{ resolvePageProjectMeta(page).project_icon }} {{ resolvePageProjectMeta(page).project_name }}
                      </span>
                    </div>
                    <p class="text-xs text-slate-400 mt-0.5 truncate">
                      {{ page.account_username ? '@' + page.account_username : page.account_id }}
                    </p>
                  </div>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    @click="handleRefreshStats({ accountId: page.account_id, platform: page.platform })"
                    :disabled="isSyncingPosts"
                    class="min-h-[44px] px-3 py-1.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] hover:bg-emerald-100 transition cursor-pointer flex items-center gap-1 disabled:opacity-50"
                    title="تحديث إحصائيات هذه الصفحة من المنصة"
                  >
                    <span :class="{ 'animate-spin inline-block': isSyncingPosts && (syncingAccountId === String(page.account_id) || !syncingAccountId) }">🔄</span>
                    <span class="hidden sm:inline">تحديث</span>
                  </button>

                  <div class="text-left">
                    <span class="block text-sm font-black text-slate-900 dark:text-slate-100">
                      {{ Number(page.followers_count || 0).toLocaleString() }}
                    </span>
                    <div class="flex items-center gap-1 justify-end text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                      <span>{{ page.growth_rate || '0%' }}</span>
                      <span>📈</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-bold text-slate-700 dark:text-slate-300">
                    نسب ومعدلات أداء الصفحة
                  </span>
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    معدل التفاعل: {{ page.engagement_rate }}%
                  </span>
                </div>

                <!-- Interaction Distribution Bars -->
                <div class="space-y-2.5 bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800/60">
                  <div>
                    <div class="flex items-center justify-between text-xs mb-1">
                      <span class="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <span>👍</span>
                        <span>نسبة الإعجابات</span>
                      </span>
                      <div class="flex items-center gap-2">
                        <span class="text-slate-400 text-[11px]">({{ Number(page.total_likes || 0).toLocaleString() }})</span>
                        <span class="font-black text-blue-600 dark:text-blue-400">{{ page.likes_percentage }}%</span>
                      </div>
                    </div>
                    <div class="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        class="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full transition-all duration-500"
                        :style="{ width: `${Math.min(100, page.likes_percentage || 0)}%` }"
                      ></div>
                    </div>
                  </div>

                  <div>
                    <div class="flex items-center justify-between text-xs mb-1">
                      <span class="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <span>💬</span>
                        <span>نسبة التعليقات</span>
                      </span>
                      <div class="flex items-center gap-2">
                        <span class="text-slate-400 text-[11px]">({{ Number(page.total_comments || 0).toLocaleString() }})</span>
                        <span class="font-black text-emerald-600 dark:text-emerald-400">{{ page.comments_percentage }}%</span>
                      </div>
                    </div>
                    <div class="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        class="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-500"
                        :style="{ width: `${Math.min(100, page.comments_percentage || 0)}%` }"
                      ></div>
                    </div>
                  </div>

                  <div>
                    <div class="flex items-center justify-between text-xs mb-1">
                      <span class="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <span>🔄</span>
                        <span>نسبة المشاركات</span>
                      </span>
                      <div class="flex items-center gap-2">
                        <span class="text-slate-400 text-[11px]">({{ Number(page.total_shares || 0).toLocaleString() }})</span>
                        <span class="font-black text-purple-600 dark:text-purple-400">{{ page.shares_percentage }}%</span>
                      </div>
                    </div>
                    <div class="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        class="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full transition-all duration-500"
                        :style="{ width: `${Math.min(100, page.shares_percentage || 0)}%` }"
                      ></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- No posts empty state for this page -->
            <div
              v-if="page.posts_count === 0"
              class="pt-3 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-800/30 p-3.5 rounded-2xl border border-slate-200/60 dark:border-slate-700/50 text-center space-y-1.5"
            >
              <div class="text-xs font-bold text-slate-700 dark:text-slate-300">
                لا توجد منشورات منشورة على هذه الصفحة حالياً
              </div>
              <p class="text-[11px] text-slate-400 max-w-sm mx-auto">
                لم يتم العثور على منشورات في صفحة "{{ page.account_name }}". عند نشر أي منشور جديد سيظهر هنا تلقائياً مع تحليلاته ونسبه الحقيقية.
              </p>
              <button
                type="button"
                @click="handleSyncExternalPosts({ accountId: page.account_id, platform: page.platform })"
                :disabled="isSyncingPosts"
                class="min-h-[44px] mt-1 px-3.5 py-1.5 rounded-2xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 font-bold text-xs hover:bg-violet-100 transition inline-flex items-center gap-1 cursor-pointer"
              >
                <span>🔄</span>
                <span>فحص ومزامنة المنشورات الآن</span>
              </button>
            </div>

            <!-- Top Post Spotlight for this Page -->
            <div
              v-else-if="page.top_post"
              class="pt-3 border-t border-slate-100 dark:border-slate-800/80 bg-violet-500/5 dark:bg-violet-950/20 p-3 rounded-2xl border border-violet-500/10 space-y-1.5"
            >
              <div class="flex items-center justify-between text-[11px]">
                <span class="font-extrabold text-violet-700 dark:text-violet-300 flex items-center gap-1">
                  <span>⭐</span>
                  <span>المنشور الأكثر تفاعلاً في الصفحة:</span>
                </span>
                <span
                  v-if="page.top_post.metrics?.engagement_rate"
                  class="font-black text-[10px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full"
                >
                  {{ page.top_post.metrics.engagement_rate }}% تفاعل
                </span>
              </div>

              <p class="text-xs text-slate-700 dark:text-slate-300 line-clamp-2 leading-relaxed">
                {{ page.top_post.content }}
              </p>

              <div class="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                <div class="flex items-center gap-3 flex-wrap">
                  <span>👍 {{ Number(page.top_post.metrics?.likes || 0).toLocaleString() }}</span>
                  <span>💬 {{ Number(page.top_post.metrics?.comments || 0).toLocaleString() }}</span>
                  <span>🔄 {{ Number(page.top_post.metrics?.shares || 0).toLocaleString() }}</span>
                  <span>👁️ {{ Number(page.top_post.metrics?.views || page.top_post.metrics?.impressions || 0).toLocaleString() }}</span>
                </div>

                <a
                  v-if="isSafeExternalUrl(page.top_post.platform_post_ids?.[page.platform]?.url)"
                  :href="page.top_post.platform_post_ids[page.platform].url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-violet-600 dark:text-violet-400 font-bold hover:underline"
                >
                  مشاهدة المنشور الأصلي ↗
                </a>
              </div>
            </div>

            <!-- View All Posts of This Page Accordion -->
            <div v-if="page.posts && page.posts.length > 0" class="pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <button
                type="button"
                @click="togglePagePosts(page.id)"
                class="w-full min-h-[44px] flex items-center justify-between px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 transition cursor-pointer"
              >
                <span class="flex items-center gap-1.5">
                  <span>📑</span>
                  <span>عرض جميع منشورات الصفحة ({{ page.posts.length }})</span>
                </span>
                <span class="text-slate-400 text-xs transition-transform duration-200" :class="{ 'rotate-180': expandedPagePosts[page.id] }">
                  ▼
                </span>
              </button>

              <div v-if="expandedPagePosts[page.id]" class="mt-2 space-y-2 max-h-80 overflow-y-auto pr-1">
                <div
                  v-for="post in page.posts"
                  :key="post.id"
                  class="p-2.5 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2"
                >
                  <div class="flex items-start gap-2">
                    <img
                      v-if="post.media_urls && post.media_urls.length"
                      :src="post.media_urls[0]"
                      alt="post media"
                      @error="handleImageError"
                      class="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                    <div class="flex-1 min-w-0">
                      <p class="text-xs text-slate-800 dark:text-slate-200 line-clamp-2 leading-snug">
                        {{ post.content }}
                      </p>
                      <span class="text-[10px] text-slate-400 block mt-1">
                        {{ formatDate(post.published_at || post.created_at) }}
                      </span>
                    </div>
                  </div>

                  <div class="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 dark:border-slate-700/60">
                    <div class="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 text-[10px] flex-wrap">
                      <span>👍 {{ Number(post.metrics?.likes || 0).toLocaleString() }}</span>
                      <span>💬 {{ Number(post.metrics?.comments || 0).toLocaleString() }}</span>
                      <span>🔄 {{ Number(post.metrics?.shares || 0).toLocaleString() }}</span>
                      <span>👁️ {{ Number(post.metrics?.views || post.metrics?.impressions || 0).toLocaleString() }}</span>
                      <span v-if="post.metrics?.engagement_rate !== undefined" class="text-emerald-600 dark:text-emerald-400 font-bold">
                        {{ post.metrics.engagement_rate }}% تفاعل
                      </span>
                    </div>

                    <a
                      v-if="isSafeExternalUrl(post.platform_post_ids?.[page.platform]?.url)"
                      :href="post.platform_post_ids[page.platform].url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-[10px] text-violet-600 dark:text-violet-400 font-bold hover:underline"
                    >
                      عرض على {{ getPlatformMeta(page.platform).name }} ↗
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================== -->
    <!-- MODAL 1: Composer via MobileBottomSheet    -->
    <!-- ========================================== -->
    <MobileBottomSheet
      :is-open="isComposerOpen"
      title="إنشاء وجدولة منشور جديد"
      icon="✍️"
      max-width="max-w-2xl"
      @close="isComposerOpen = false"
    >
      <div class="space-y-5">
        <div
          v-if="typeof effectiveProjectFilter === 'number'"
          class="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-violet-500/10 text-violet-700 dark:text-violet-300 text-xs font-extrabold"
        >
          <span>{{ getProjectById(effectiveProjectFilter)?.icon || '📁' }}</span>
          <span>نشر ضمن مشروع: {{ getProjectById(effectiveProjectFilter)?.name || `#${effectiveProjectFilter}` }}</span>
        </div>

        <!-- Target Platforms Checkboxes -->
        <div class="space-y-1.5">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
            النشر إلى المنصات المحددة:
          </label>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              v-for="p in ['facebook', 'instagram', 'youtube', 'linkedin']"
              :key="p"
              type="button"
              @click="togglePlatform(p)"
              :class="[
                'min-h-[44px] p-2.5 rounded-2xl border transition flex items-center gap-2 cursor-pointer text-xs font-bold',
                composerForm.platforms.includes(p)
                  ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500 opacity-60'
              ]"
            >
              <span
                :class="[
                  'w-5 h-5 rounded-lg flex items-center justify-center text-[10px] font-bold text-white',
                  getPlatformMeta(p).color
                ]"
              >
                {{ getPlatformMeta(p).icon }}
              </span>
              <span>{{ getPlatformMeta(p).name }}</span>
            </button>
          </div>
        </div>

        <!-- Target Connected Pages & Accounts (Project-scoped when active) -->
        <div v-if="composerEligibleAccounts.length" class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
              الصفحات المستهدفة للنشر:
            </label>
            <span class="text-[11px] text-slate-400">
              {{ composerForm.account_ids.length ? `${composerForm.account_ids.length} صفحة محددة` : 'النشر لكافة صفحات المنصات المختارة' }}
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-1.5 border border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50/50 dark:bg-slate-950/40">
            <button
              v-for="acc in composerEligibleAccounts"
              :key="acc.id"
              type="button"
              @click="toggleComposerAccount(acc)"
              :class="[
                'min-h-[44px] p-2.5 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer text-xs text-right select-none',
                composerForm.account_ids.map(String).includes(String(acc.account_id))
                  ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 font-bold shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-violet-300'
              ]"
            >
              <div class="flex items-center gap-2 truncate">
                <img
                  v-if="acc.avatar_url"
                  :src="acc.avatar_url"
                  alt=""
                  @error="handleImageError"
                  class="w-6 h-6 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <span
                  v-else
                  :class="[
                    'w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-bold text-white shrink-0',
                    getPlatformMeta(acc.platform).color
                  ]"
                >
                  {{ getPlatformMeta(acc.platform).icon }}
                </span>
                <span class="truncate text-xs">{{ acc.account_name }}</span>
              </div>
              <span class="text-xs font-bold shrink-0">
                {{ composerForm.account_ids.map(String).includes(String(acc.account_id)) ? '✓' : '＋' }}
              </span>
            </button>
          </div>
        </div>

        <div
          v-else-if="typeof effectiveProjectFilter === 'number'"
          class="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-xs font-bold text-amber-800 dark:text-amber-300"
        >
          لا توجد قنوات سوشيال مرتبطة بهذا المشروع حالياً. يمكنك ربط قناة بالمشروع من بطاقات الحسابات.
        </div>

        <!-- Post Content Textarea -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">نص المنشور:</label>
            <span class="text-[11px] text-slate-400 font-medium">
              {{ composerForm.content.length }} حرف
            </span>
          </div>

          <textarea
            v-model="composerForm.content"
            rows="5"
            placeholder="ما الذي يدور في ذهنك؟ شارك تحديثاً، خبراً، أو فكرة جديدة مع جمهورك..."
            class="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs sm:text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 transition resize-none"
          ></textarea>

          <div class="flex items-center justify-between flex-wrap gap-2 pt-1 text-xs">
            <div class="flex items-center gap-1 text-base">
              <button
                v-for="em in ['🚀', '💡', '🔥', '✨', '🎯', '📊', '🤝', '🎉']"
                :key="em"
                type="button"
                @click="addEmoji(em)"
                class="min-h-[44px] min-w-[44px] flex items-center justify-center hover:scale-125 transition cursor-pointer"
              >
                {{ em }}
              </button>
            </div>

            <div class="flex items-center gap-1 flex-wrap">
              <button
                v-for="tag in ['#أعمال', '#ريادة_أعمال', '#تسويق', '#تقنية']"
                :key="tag"
                type="button"
                @click="addHashtag(tag)"
                class="min-h-[44px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-400 hover:text-violet-600 font-bold transition cursor-pointer"
              >
                {{ tag }}
              </button>
            </div>
          </div>
        </div>

        <!-- Media Upload & Attachment Section -->
        <div class="space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
              الوسائط المرفقة (صور أو فيديو):
            </label>
            <span class="text-[11px] text-slate-400">
              يدعم JPG, PNG, WEBP, MP4, MOV, MKV, AVI (حتى 250 ميجابايت)
            </span>
          </div>

          <input
            ref="fileInputRef"
            type="file"
            accept="image/*,video/mp4,video/quicktime,video/webm,.mkv,.avi"
            multiple
            @change="handleFileUpload"
            class="hidden"
          />

          <div
            @dragover.prevent="isDraggingFile = true"
            @dragleave.prevent="isDraggingFile = false"
            @drop.prevent="onDrop"
            @click="triggerFileInput"
            :class="[
              'border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition flex flex-col items-center justify-center gap-2 group',
              isDraggingFile
                ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/40 scale-[1.01]'
                : 'border-slate-200 dark:border-slate-800 hover:border-violet-500/60 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            ]"
          >
            <div class="w-11 h-11 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center text-xl group-hover:scale-110 transition shadow-sm">
              <span v-if="isUploadingMedia">⏳</span>
              <span v-else>📷 / 🎬</span>
            </div>

            <div v-if="isUploadingMedia" class="space-y-1.5 w-full max-w-xs mx-auto">
              <p class="text-xs font-bold text-violet-600 dark:text-violet-400">
                جاري رفع {{ uploadingFileName ? `"${uploadingFileName}"` : 'الملف' }} ({{ uploadProgress }}%)...
              </p>
              <div class="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                <div
                  class="bg-gradient-to-r from-violet-600 to-indigo-600 h-full rounded-full transition-all duration-200"
                  :style="{ width: `${uploadProgress}%` }"
                ></div>
              </div>
              <span class="text-[10px] text-slate-400 block">يرجى عدم إغلاق النافذة حتى يكتمل الرفع</span>
            </div>
            <div v-else class="space-y-1">
              <p class="text-xs font-bold text-slate-800 dark:text-slate-200">
                <span class="text-violet-600 dark:text-violet-400 underline font-black">اضغط لاختيار صورة أو فيديو من جهازك</span> أو اسحب الملف وأفلته هنا
              </p>
              <p class="text-[10px] text-slate-400">
                يمكنك رفع صور عالية الدقة أو مقاطع فيديو كاملة وريلز وسيتم حفظها ونشرها مباشرة
              </p>
            </div>
          </div>

          <div v-if="uploadError" class="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-between">
            <span>⚠️ {{ uploadError }}</span>
            <button type="button" @click="uploadError = ''" class="min-h-[44px] min-w-[44px] text-rose-400 hover:text-rose-600 cursor-pointer flex items-center justify-center">✕</button>
          </div>

          <div v-if="composerForm.media_urls.length" class="space-y-1.5">
            <span class="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">
              الوسائط المرفقة للمنشور ({{ composerForm.media_urls.length }}):
            </span>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div
                v-for="(url, idx) in composerForm.media_urls"
                :key="idx"
                class="relative rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-900 group aspect-video"
              >
                <video
                  v-if="isVideoUrl(url)"
                  :src="url"
                  controls
                  class="w-full h-full object-cover"
                ></video>
                <img
                  v-else
                  :src="url"
                  alt="Media preview"
                  @error="handleImageError"
                  class="w-full h-full object-cover"
                />

                <div class="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[10px] font-bold text-white pointer-events-none">
                  {{ isVideoUrl(url) ? '🎬 فيديو' : '📷 صورة' }}
                </div>

                <button
                  type="button"
                  @click="removeMediaUrl(idx)"
                  class="absolute top-0.5 left-0.5 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer group/del"
                  title="حذف هذا الملف"
                >
                  <span class="w-7 h-7 rounded-full bg-rose-600/90 text-white flex items-center justify-center text-xs font-bold group-hover/del:bg-rose-700 transition shadow-md">✕</span>
                </button>
              </div>
            </div>
          </div>

          <details class="text-xs text-slate-500">
            <summary class="cursor-pointer hover:text-violet-600 font-bold select-none py-1">
              🔗 أو إضافة رابط صورة/فيديو مباشر من الإنترنت
            </summary>
            <div class="flex items-center gap-2 mt-2">
              <input
                v-model="tempMediaUrl"
                type="url"
                placeholder="https://example.com/video.mp4 أو رابط صورة"
                class="flex-1 min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
                dir="ltr"
                @keydown.enter.prevent="addMediaUrl"
              />
              <button
                type="button"
                @click="addMediaUrl"
                class="min-h-[44px] px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-xl text-xs font-bold cursor-pointer text-slate-700 dark:text-slate-300"
              >
                + إضافة
              </button>
            </div>
          </details>
        </div>

        <!-- Publishing Mode Selector -->
        <div class="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
            خيارات الإرسال والنشر:
          </label>
          <div class="grid grid-cols-3 gap-2">
            <button
              type="button"
              @click="composerForm.publishMode = 'now'"
              :class="[
                'min-h-[44px] p-2.5 rounded-2xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer',
                composerForm.publishMode === 'now'
                  ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500'
              ]"
            >
              <span>🚀</span>
              <span>نشر فوري الآن</span>
            </button>

            <button
              type="button"
              @click="composerForm.publishMode = 'schedule'"
              :class="[
                'min-h-[44px] p-2.5 rounded-2xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer',
                composerForm.publishMode === 'schedule'
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500'
              ]"
            >
              <span>⏰</span>
              <span>جدولة للنشر لاحقاً</span>
            </button>

            <button
              type="button"
              @click="composerForm.publishMode = 'draft'"
              :class="[
                'min-h-[44px] p-2.5 rounded-2xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer',
                composerForm.publishMode === 'draft'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500'
              ]"
            >
              <span>💾</span>
              <span>حفظ كمسودة</span>
            </button>
          </div>

          <div
            v-if="composerForm.publishMode === 'schedule'"
            class="bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl p-3.5 space-y-2 mt-2"
          >
            <div class="flex items-center justify-between flex-wrap gap-2">
              <label class="text-xs font-bold text-amber-900 dark:text-amber-200">
                تحديد تاريخ ووقت النشر:
              </label>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  @click="setScheduleOffset(1)"
                  class="min-h-[44px] px-2.5 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-xs text-amber-800 dark:text-amber-200 font-bold hover:bg-amber-200 cursor-pointer"
                >
                  بعد ساعة
                </button>
                <button
                  type="button"
                  @click="setScheduleTomorrow(10)"
                  class="min-h-[44px] px-2.5 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-xs text-amber-800 dark:text-amber-200 font-bold hover:bg-amber-200 cursor-pointer"
                >
                  غداً 10 ص
                </button>
                <button
                  type="button"
                  @click="setScheduleTomorrow(18)"
                  class="min-h-[44px] px-2.5 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-xs text-amber-800 dark:text-amber-200 font-bold hover:bg-amber-200 cursor-pointer"
                >
                  غداً 6 م
                </button>
              </div>
            </div>

            <input
              v-model="composerForm.scheduled_at"
              type="datetime-local"
              class="w-full min-h-[44px] bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            @click="isComposerOpen = false"
            class="min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            إلغاء
          </button>

          <button
            type="button"
            @click="handleSavePost"
            :disabled="isSubmitting || isUploadingMedia"
            class="min-h-[44px] px-6 py-2.5 rounded-2xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white font-black text-xs shadow-md shadow-violet-500/20 hover:opacity-95 active:scale-95 transition cursor-pointer flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span v-if="isSubmitting || isUploadingMedia" class="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
            <span v-if="isUploadingMedia">
              ⏳ جاري رفع الوسائط ({{ uploadProgress }}%)...
            </span>
            <span v-else>
              {{ composerForm.publishMode === 'now' ? '🚀 نشر المنشور الآن' : (composerForm.publishMode === 'schedule' ? '⏰ جدولة المنشور' : '💾 حفظ كمسودة') }}
            </span>
          </button>
        </div>
      </template>
    </MobileBottomSheet>

    <!-- ========================================== -->
    <!-- MODAL 2: Connect Account via MobileBottomSheet -->
    <!-- ========================================== -->
    <MobileBottomSheet
      :is-open="isConnectModalOpen"
      title="ربط صفحة أو حساب سوشيال ميديا"
      icon="🔗"
      max-width="max-w-xl"
      @close="isConnectModalOpen = false"
    >
      <div class="space-y-4">
        <p class="text-xs text-slate-500 dark:text-slate-400">
          اختر المنصة لاستعراض صفحاتك وقنواتك وربطها بنقرة واحدة
        </p>

        <!-- Optional / Locked Project Assignment when connecting -->
        <div
          v-if="isProjectLocked"
          class="p-3 rounded-2xl bg-rose-500/10 border border-rose-200/80 dark:border-rose-800/60 text-xs font-extrabold text-rose-700 dark:text-rose-300 flex items-center gap-2"
        >
          <span>{{ lockedProject?.icon || '📁' }}</span>
          <span>سيتم ربط القناة تلقائياً بمشروع: {{ lockedProject?.name || `#${props.projectId}` }}</span>
        </div>
        <div v-else-if="activeProjects.length > 0" class="space-y-1.5">
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300">
            ربط الحساب بمشروع (اختياري):
          </label>
          <select
            v-model="connectProjectId"
            class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option :value="null">🔗 غير مرتبط بمشروع</option>
            <option v-for="proj in activeProjects" :key="'conn-proj-' + proj.id" :value="proj.id">
              {{ proj.icon || '📁' }} {{ proj.name }}
            </option>
          </select>
        </div>

        <div
          v-if="connectSuccessPageName"
          class="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300"
        >
          <span>🎉</span>
          <span>تم ربط "{{ connectSuccessPageName }}" بنجاح وجاهزة للنشر والجدولة!</span>
        </div>

        <div
          v-if="connectErrorMsg"
          class="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300"
        >
          <span>⚠️</span>
          <span>{{ connectErrorMsg }}</span>
        </div>

        <!-- Platform Selection Cards -->
        <div class="space-y-1.5">
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300">
            1. اختر المنصة التي تريد ربط صفحاتها:
          </label>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              v-for="p in ['facebook', 'instagram', 'youtube', 'linkedin']"
              :key="p"
              type="button"
              @click="fetchAvailablePages(p)"
              :class="[
                'min-h-[44px] p-3 rounded-2xl border text-xs font-bold flex flex-col items-center gap-2 cursor-pointer transition text-center',
                selectedConnectPlatform === p
                  ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 ring-2 ring-violet-500/20 shadow-sm'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              ]"
            >
              <span
                :class="[
                  'w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black text-white shadow-sm',
                  getPlatformMeta(p).color
                ]"
              >
                {{ getPlatformMeta(p).icon }}
              </span>
              <span class="font-extrabold">{{ getPlatformMeta(p).name }}</span>
            </button>
          </div>
        </div>

        <!-- Step 2: Login to Platform -->
        <div v-if="!isPlatformAuthenticated" class="space-y-3 pt-2">
          <label class="block text-xs font-extrabold text-slate-700 dark:text-slate-300">
            2. تسجيل الدخول والتحقق من حسابك:
          </label>

          <div class="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col items-center justify-center text-center space-y-3">
            <div
              :class="[
                'w-12 h-12 rounded-2xl flex items-center justify-center text-xl font-black text-white shadow-md',
                getPlatformMeta(selectedConnectPlatform).color
              ]"
            >
              {{ getPlatformMeta(selectedConnectPlatform).icon }}
            </div>

            <div class="space-y-1">
              <h4 class="text-sm font-extrabold text-slate-800 dark:text-slate-200">
                تسجيل الدخول بحساب {{ getPlatformMeta(selectedConnectPlatform).name }}
              </h4>
              <p class="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                سجّل الدخول بحسابك لمنح الإذن وعرض الصفحات والقنوات التي تمتلك صلاحية إدارتها لربطها فوراً.
              </p>
            </div>

            <div
              v-if="authCredentialsMissing"
              class="w-full max-w-md p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-right space-y-2 text-xs text-amber-800 dark:text-amber-200"
            >
              <div class="flex items-center gap-1.5 font-bold">
                <span>⚠️</span>
                <span>{{ authMissingMessage }}</span>
              </div>
              <p class="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                لاستخدام تسجيل الدخول الرسمي عبر نافذة المنصة، يلزم توفير مفاتيح تطبيق المطور (App ID & Secret). كما يمكنك تجربة تسجيل الدخول السريع (Demo Login) لمعاينة التجربة فوراً.
              </p>
              <div class="flex items-center gap-2 pt-1 flex-wrap">
                <button
                  type="button"
                  @click="isConnectModalOpen = false; goToSocialSettings()"
                  class="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition cursor-pointer"
                >
                  ⚙️ إدخال المفاتيح في الإعدادات
                </button>
                <button
                  type="button"
                  @click="handleDemoLogin(selectedConnectPlatform)"
                  class="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 text-slate-800 dark:text-slate-200 font-bold text-xs transition cursor-pointer"
                >
                  🚀 تجربة تسجيل الدخول السريع
                </button>
              </div>
            </div>

            <div class="flex flex-col sm:flex-row items-center gap-2 pt-2">
              <button
                type="button"
                @click="handleLoginPlatform(selectedConnectPlatform)"
                :disabled="isLoggingIn"
                :class="[
                  'min-h-[44px] px-6 py-2.5 rounded-2xl text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center gap-2 disabled:opacity-50 hover:opacity-95 active:scale-95',
                  getPlatformMeta(selectedConnectPlatform).color
                ]"
              >
                <span v-if="isLoggingIn" class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                <span v-else>🔑</span>
                <span>تسجيل الدخول عبر {{ getPlatformMeta(selectedConnectPlatform).name }}</span>
              </button>

              <button
                v-if="!authCredentialsMissing"
                type="button"
                @click="handleDemoLogin(selectedConnectPlatform)"
                :disabled="isLoggingIn"
                class="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition cursor-pointer"
              >
                تسجيل دخول تجريبي سريع
              </button>
            </div>

            <div class="pt-1.5 text-center">
              <button
                type="button"
                @click="handleLoginPlatform(selectedConnectPlatform, true)"
                class="min-h-[44px] px-2 text-xs text-violet-600 dark:text-violet-400 font-bold hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <span>🔗</span>
                <span>إذا لم تفتح نافذة المتصفح، اضغط هنا لفتح صفحة تسجيل دخول {{ getPlatformMeta(selectedConnectPlatform).name }} مباشرة</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Step 2 (Authenticated): Connected Info & Discovered Pages -->
        <div v-else class="space-y-3 pt-2">
          <div class="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3 flex-wrap">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                ✓
              </div>
              <div class="text-right">
                <span class="block text-xs font-black text-emerald-800 dark:text-emerald-200">
                  <span v-if="authUser && authUser.name">أنت مسجل الدخول بحساب: {{ authUser.name }}</span>
                  <span v-else>أنت مسجل الدخول حالياً بحسابك في {{ getPlatformMeta(selectedConnectPlatform).name }}</span>
                </span>
                <span class="text-[11px] text-emerald-600 dark:text-emerald-400">
                  تم التحقق من الحساب والاتصال بالـ API بنجاح
                </span>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="fetchAvailablePages(selectedConnectPlatform)"
                :disabled="isLoadingPages"
                class="min-h-[44px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 cursor-pointer flex items-center gap-1 transition"
              >
                <span :class="{ 'animate-spin': isLoadingPages }">🔄</span>
                <span>تحديث الصفحات</span>
              </button>
              <button
                type="button"
                @click="handlePlatformLogout(selectedConnectPlatform)"
                class="min-h-[44px] px-3 text-xs font-bold text-rose-500 hover:text-rose-700 hover:underline cursor-pointer"
              >
                تسجيل الخروج
              </button>
            </div>
          </div>

          <div class="space-y-2.5 pt-2">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  3. الصفحات والقنوات التابعة لحسابك ({{ availablePages.length }}):
                </span>
                <span
                  v-if="!isLoadingPages && availablePages.length"
                  class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300"
                >
                  {{ availablePages.length }} متاحة
                </span>
              </div>
            </div>

            <div
              v-if="isLoadingPages"
              class="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-3 text-center"
            >
              <div class="w-7 h-7 border-2 border-violet-600 border-t-transparent rounded-full animate-spin"></div>
              <div class="text-xs font-bold text-slate-600 dark:text-slate-400">
                جاري استعراض الصفحات والقنوات المتاحة في {{ getPlatformMeta(selectedConnectPlatform).name }}...
              </div>
            </div>

            <div
              v-else-if="availablePages.length > 0"
              class="space-y-2 max-h-64 overflow-y-auto pr-0.5"
            >
              <div
                v-for="page in availablePages"
                :key="page.account_id"
                class="p-3.5 rounded-2xl border transition flex items-center justify-between gap-3 bg-white dark:bg-slate-950"
                :class="page.is_connected ? 'border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-950/10' : 'border-slate-200 dark:border-slate-800 hover:border-violet-300'"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <div class="relative shrink-0">
                    <img
                      v-if="page.avatar_url"
                      :src="page.avatar_url"
                      :alt="page.account_name"
                      @error="handleImageError"
                      class="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-800"
                    />
                    <div
                      v-else
                      :class="[
                        'w-10 h-10 rounded-xl flex items-center justify-center font-black text-white text-sm',
                        getPlatformMeta(selectedConnectPlatform).color
                      ]"
                    >
                      {{ getPlatformMeta(selectedConnectPlatform).icon }}
                    </div>
                    <span
                      :class="[
                        'absolute -bottom-1 -left-1 w-4 h-4 rounded-full text-[8px] flex items-center justify-center text-white font-bold ring-2 ring-white dark:ring-slate-900',
                        getPlatformMeta(selectedConnectPlatform).color
                      ]"
                    >
                      {{ getPlatformMeta(selectedConnectPlatform).icon }}
                    </span>
                  </div>

                  <div class="min-w-0 text-right">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-black text-slate-900 dark:text-slate-100 truncate block">
                        {{ page.account_name }}
                      </span>
                      <span
                        v-if="page.category"
                        class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
                      >
                        {{ page.category }}
                      </span>
                    </div>
                    <div class="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                      <span v-if="page.account_username">@{{ page.account_username }}</span>
                      <span>•</span>
                      <span>{{ Number(page.followers_count).toLocaleString() }} متابع</span>
                    </div>
                  </div>
                </div>

                <div class="shrink-0">
                  <div v-if="page.is_connected" class="flex items-center gap-2">
                    <span class="px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 font-extrabold text-[11px] flex items-center gap-1">
                      <span>✓</span>
                      <span>مربوطة</span>
                    </span>
                    <button
                      type="button"
                      @click="handleDisconnectFromModal(page)"
                      class="min-h-[44px] px-2 text-xs text-rose-500 hover:text-rose-700 hover:underline cursor-pointer"
                    >
                      فصل
                    </button>
                  </div>

                  <button
                    v-else
                    type="button"
                    @click="handleConnectDiscoveredPage(page)"
                    :disabled="connectingPageId === page.account_id"
                    class="min-h-[44px] px-4 py-2 rounded-2xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white font-extrabold text-xs shadow-sm hover:opacity-95 active:scale-95 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <span
                      v-if="connectingPageId === page.account_id"
                      class="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"
                    ></span>
                    <span v-else>🔗</span>
                    <span>ربط هذه الصفحة</span>
                  </button>
                </div>
              </div>
            </div>

            <div
              v-else
              class="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-right text-xs space-y-3"
            >
              <div class="flex items-center gap-2 font-black text-amber-800 dark:text-amber-200 text-sm">
                <span>⚠️</span>
                <span>لم يتم العثور على صفحات أو قنوات مدارة بهذا الحساب</span>
              </div>
              <p class="text-amber-700 dark:text-amber-300 text-[11px] leading-relaxed">
                المنصة أعادت (0) صفحة. تأكد من تحديد الصفحات أثناء شاشة الأذونات أو أضف معرف الصفحة يدوياً.
              </p>
              <div class="pt-1 flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  @click="handleLoginPlatform(selectedConnectPlatform)"
                  class="min-h-[44px] px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-extrabold text-xs cursor-pointer transition flex items-center gap-1.5"
                >
                  <span>🔄</span>
                  <span>إعادة تسجيل الدخول واختيار الصفحات</span>
                </button>
                <button
                  type="button"
                  @click="isManualEntryOpen = true"
                  class="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer hover:bg-slate-50 transition"
                >
                  ✏️ إدخال معرف الصفحة يدوياً (Page ID)
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Manual Entry Accordion -->
        <div class="border-t border-slate-100 dark:border-slate-800 pt-3">
          <button
            type="button"
            @click="isManualEntryOpen = !isManualEntryOpen"
            class="w-full min-h-[44px] flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition py-1 cursor-pointer"
          >
            <span class="flex items-center gap-1.5">
              <span>✏️</span>
              <span>أو إدخال بيانات ومعرّف الصفحة يدوياً (Manual Connect)</span>
            </span>
            <span>{{ isManualEntryOpen ? '▲ إخفاء' : '▼ فتح' }}</span>
          </button>

          <div v-if="isManualEntryOpen" class="space-y-3 pt-3">
            <div class="space-y-1 text-right">
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
                اسم الصفحة أو القناة:
              </label>
              <input
                v-model="connectForm.account_name"
                type="text"
                placeholder="مثال: صفحتي الرسمية / قناتي في اليوتيوب"
                class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
              />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div class="space-y-1 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  معرّف الصفحة أو القناة (ID):
                </label>
                <input
                  v-model="connectForm.account_id"
                  type="text"
                  placeholder="مثال: 10482910398 أو UC..."
                  class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
                  dir="ltr"
                />
              </div>

              <div class="space-y-1 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  اليوزر نيم / المعرّف (Handle):
                </label>
                <input
                  v-model="connectForm.account_username"
                  type="text"
                  placeholder="مثال: mypage (بدون @)"
                  class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
                  dir="ltr"
                />
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div class="space-y-1 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  عدد المتابعين / المشتركين:
                </label>
                <input
                  v-model.number="connectForm.followers_count"
                  type="number"
                  placeholder="0"
                  class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
                />
              </div>

              <div class="space-y-1 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  رابط صورة اللوجو (اختياري):
                </label>
                <input
                  v-model="connectForm.avatar_url"
                  type="url"
                  placeholder="https://..."
                  class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
                  dir="ltr"
                />
              </div>
            </div>

            <div class="pt-2 flex justify-end">
              <button
                type="button"
                @click="handleConnectAccount"
                :disabled="isSubmitting"
                class="min-h-[44px] px-5 py-2 rounded-2xl bg-slate-800 dark:bg-slate-700 text-white font-bold text-xs hover:bg-slate-900 transition cursor-pointer flex items-center gap-1.5"
              >
                <span v-if="isSubmitting" class="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                <span>حفظ وربط يدوياً</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex items-center justify-between flex-row-reverse gap-2">
          <button
            type="button"
            @click="isConnectModalOpen = false"
            class="min-h-[44px] px-5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 font-extrabold text-xs transition cursor-pointer"
          >
            إغلاق
          </button>

          <button
            type="button"
            @click="isConnectModalOpen = false; goToSocialSettings()"
            class="min-h-[44px] px-2 text-xs font-bold text-violet-600 hover:text-violet-700 dark:text-violet-400 hover:underline cursor-pointer flex items-center gap-1"
          >
            <span>⚙️ إعداد مفاتيح التطبيق المخصصة (App ID / Secret)</span>
          </button>
        </div>
      </template>
    </MobileBottomSheet>

    <!-- ========================================== -->
    <!-- MODAL 3: Edit Post via MobileBottomSheet   -->
    <!-- ========================================== -->
    <MobileBottomSheet
      :is-open="isEditModalOpen && Boolean(editingPost)"
      title="تعديل المنشور"
      icon="✏️"
      max-width="max-w-lg"
      @close="isEditModalOpen = false"
    >
      <div v-if="editingPost" class="space-y-4">
        <!-- Failed Post Error + Retry inside Edit Modal -->
        <div
          v-if="editingPost.status === 'failed' || editingPost.error_message"
          class="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-2"
        >
          <div class="text-xs font-extrabold text-rose-700 dark:text-rose-300">
            ⚠️ {{ editingPost.error_message || 'فشل نشر هذا المنشور' }}
          </div>
          <button
            type="button"
            @click="handleRetryFromEditModal"
            class="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition cursor-pointer"
          >
            🔄 إعادة محاولة النشر الآن
          </button>
        </div>

        <div class="space-y-1.5">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">محتوى المنشور:</label>
          <textarea
            v-model="editingPost.content"
            rows="4"
            class="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
          ></textarea>
        </div>

        <!-- Edit Platforms -->
        <div class="space-y-1.5">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">المنصات:</label>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              v-for="p in ['facebook', 'instagram', 'youtube', 'linkedin']"
              :key="'edit-p-' + p"
              type="button"
              @click="toggleEditPlatform(p)"
              :class="[
                'min-h-[44px] p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition',
                editingPost.platforms?.includes(p)
                  ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500 opacity-60'
              ]"
            >
              <span>{{ getPlatformMeta(p).icon }}</span>
              <span>{{ getPlatformMeta(p).name }}</span>
            </button>
          </div>
        </div>

        <!-- Edit Target Accounts -->
        <div v-if="composerEligibleAccounts.length > 0" class="space-y-1.5">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">القنوات المستهدفة:</label>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-1.5 border border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50/50 dark:bg-slate-950/40">
            <button
              v-for="acc in composerEligibleAccounts"
              :key="'edit-acc-' + acc.id"
              type="button"
              @click="toggleEditAccount(acc)"
              :class="[
                'min-h-[44px] p-2 rounded-xl border flex items-center justify-between gap-2 text-xs text-right cursor-pointer transition',
                (editingPost.account_ids || []).map(String).includes(String(acc.account_id))
                  ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 font-bold'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              ]"
            >
              <span class="truncate">{{ acc.account_name }}</span>
              <span>{{ (editingPost.account_ids || []).map(String).includes(String(acc.account_id)) ? '✓' : '＋' }}</span>
            </button>
          </div>
        </div>

        <!-- Edit Status -->
        <div class="space-y-1.5">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">حالة المنشور:</label>
          <select
            v-model="editingPost.status"
            class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="draft">📝 مسودة</option>
            <option value="scheduled">⏰ مجدول</option>
            <option v-if="editingPost.status === 'failed'" value="failed">⚠️ فشل النشر</option>
            <option v-if="editingPost.status === 'published'" value="published">✅ منشور</option>
          </select>
        </div>

        <div v-if="editingPost.status === 'scheduled'" class="space-y-1.5">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">موعد الجدولة:</label>
          <input
            v-model="editingPost.scheduled_at"
            type="datetime-local"
            class="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
          />
        </div>

        <!-- Edit Post Media Section -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">
              الوسائط المرفقة (صور أو فيديو):
            </label>
            <button
              type="button"
              @click="triggerEditFileInput"
              class="min-h-[44px] px-3 py-1.5 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400 hover:bg-violet-500/20 text-xs font-bold transition cursor-pointer flex items-center gap-1"
            >
              <span>+ إضافة من الجهاز</span>
            </button>
          </div>

          <input
            ref="editFileInputRef"
            type="file"
            accept="image/*,video/mp4,video/quicktime,video/webm,.mkv,.avi"
            multiple
            @change="handleEditFileUpload"
            class="hidden"
          />

          <div v-if="editingPost.media_urls && editingPost.media_urls.length" class="grid grid-cols-3 gap-2">
            <div
              v-for="(url, idx) in editingPost.media_urls"
              :key="idx"
              class="relative rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-900 aspect-video group"
            >
              <video
                v-if="isVideoUrl(url)"
                :src="url"
                controls
                class="w-full h-full object-cover"
              ></video>
              <img
                v-else
                :src="url"
                alt="Media"
                @error="handleImageError"
                class="w-full h-full object-cover"
              />
              <button
                type="button"
                @click="removeEditMediaUrl(idx)"
                class="absolute top-0 left-0 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer group/del"
                title="حذف"
              >
                <span class="w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] font-bold group-hover/del:bg-rose-700 shadow">✕</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            @click="isEditModalOpen = false"
            class="min-h-[44px] px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
          >
            إلغاء
          </button>

          <button
            type="button"
            @click="handleUpdatePost"
            :disabled="isSubmitting"
            class="min-h-[44px] px-6 py-2.5 rounded-2xl bg-violet-600 text-white font-bold text-xs shadow-md shadow-violet-500/20 hover:opacity-95 transition cursor-pointer disabled:opacity-50"
          >
            حفظ التعديلات
          </button>
        </div>
      </template>
    </MobileBottomSheet>

    <!-- Mobile App Floating Action Bar -->
    <div class="sm:hidden fixed above-nav left-4 z-30 flex items-center gap-2">
      <button
        type="button"
        @click="openComposer()"
        class="min-h-[44px] h-12 px-4 rounded-2xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white font-black text-xs shadow-xl shadow-violet-600/35 flex items-center gap-2 active:scale-95 transition cursor-pointer"
        aria-label="إنشاء منشور جديد"
      >
        <span class="text-base">✍️</span>
        <span>منشور جديد</span>
      </button>

      <button
        type="button"
        @click="handleRefreshStats()"
        :disabled="isSyncingPosts"
        class="min-h-[44px] w-12 h-12 rounded-2xl bg-emerald-600 text-white font-black text-sm shadow-xl shadow-emerald-600/30 flex items-center justify-center active:scale-95 transition cursor-pointer disabled:opacity-50"
        title="تحديث الإحصائيات من المنصة"
      >
        <span :class="{ 'animate-spin inline-block': isSyncingPosts }">🔄</span>
      </button>
    </div>

  </div>
</template>
