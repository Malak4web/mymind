<script setup>
import { store } from '../store'
import { ref, onMounted, computed, watch, onUnmounted } from 'vue'

const users = ref([])
const roles = ref([])
const permissions = ref([])
const loadingUsers = ref(false)

// Active Tab State
const activeTab = ref(store.hasPermission('manage-users') ? 'users' : 'security') // 'users' | 'security' | 'proj-templates' | 'task-templates' | 'social-settings'

// Self-service password change states
const currentPassword = ref('')
const newPassword = ref('')
const confirmNewPassword = ref('')
const passwordSaving = ref(false)
const passwordError = ref('')
const passwordSuccess = ref('')

const handleChangePassword = async () => {
  passwordError.value = ''
  passwordSuccess.value = ''

  if (!currentPassword.value || !newPassword.value || !confirmNewPassword.value) {
    passwordError.value = 'يرجى ملء جميع حقول كلمة المرور.'
    return
  }
  if (newPassword.value.length < 8) {
    passwordError.value = 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.'
    return
  }
  if (newPassword.value !== confirmNewPassword.value) {
    passwordError.value = 'تأكيد كلمة المرور الجديدة غير متطابق.'
    return
  }

  passwordSaving.value = true
  try {
    const result = await store.changePassword(
      currentPassword.value,
      newPassword.value,
      confirmNewPassword.value
    )
    if (result.ok) {
      passwordSuccess.value = result.message
      currentPassword.value = ''
      newPassword.value = ''
      confirmNewPassword.value = ''
    } else {
      passwordError.value = result.message
    }
  } finally {
    passwordSaving.value = false
  }
}

// Social Media Settings states (Strictly User Scoped)
const activeSocialPlatform = ref('facebook') // 'facebook' | 'instagram' | 'youtube' | 'linkedin'
const socialSettingsForms = ref({
  facebook: { app_id: '', app_secret: '', is_active: true },
  instagram: { app_id: '', app_secret: '', is_active: true },
  youtube: { api_key: '', app_id: '', app_secret: '', is_active: true },
  linkedin: { app_id: '', app_secret: '', is_active: true },
})
const showSecrets = ref({
  facebook: false,
  instagram: false,
  youtube: false,
  linkedin: false,
})
const socialSaving = ref(false)
const socialSuccessMsg = ref('')
const socialErrorMsg = ref('')
const oauthAuthStatus = ref({
  facebook: null,
  instagram: null,
  youtube: null,
  linkedin: null,
})
let socialSuccessTimer = null
let oauthPopupRef = null
let oauthPopupCheckTimer = null

const clearOAuthPopupWatcher = () => {
  if (oauthPopupCheckTimer) {
    clearInterval(oauthPopupCheckTimer)
    oauthPopupCheckTimer = null
  }
  oauthPopupRef = null
}

const startPopupCloseWatcher = (win) => {
  clearOAuthPopupWatcher()
  if (!win) {
    isOAuthLoggingIn.value = false
    return
  }
  oauthPopupRef = win
  oauthPopupCheckTimer = setInterval(() => {
    try {
      if (!oauthPopupRef || oauthPopupRef.closed) {
        clearOAuthPopupWatcher()
        isOAuthLoggingIn.value = false
      }
    } catch (e) {
      clearOAuthPopupWatcher()
      isOAuthLoggingIn.value = false
    }
  }, 400)
}

const refreshSocialAuthStatus = async (platform) => {
  if (!store.token || typeof store.checkSocialAuthStatus !== 'function') return
  try {
    const status = await store.checkSocialAuthStatus(platform)
    if (status && typeof status === 'object') {
      oauthAuthStatus.value[platform] = status
    }
  } catch (e) {}
}

const isCurrentPlatformConnected = computed(() => {
  const p = activeSocialPlatform.value
  return Boolean(
    oauthAuthStatus.value[p]?.is_authenticated ||
    store.socialSettings?.[p]?.access_token
  )
})

const syncSocialSettingsFromStore = () => {
  if (store.socialSettings) {
    for (const p of ['facebook', 'instagram', 'youtube', 'linkedin']) {
      if (store.socialSettings[p]) {
        socialSettingsForms.value[p] = {
          app_id: store.socialSettings[p].app_id || '',
          app_secret: store.socialSettings[p].app_secret || '',
          api_key: store.socialSettings[p].api_key || '',
          is_active: store.socialSettings[p].is_active !== false,
        }
      }
    }
  }
}

watch(() => store.socialSettings, () => {
  syncSocialSettingsFromStore()
}, { deep: true, immediate: true })

const getPlatformName = (platform) => {
  switch (platform) {
    case 'facebook': return 'فيسبوك (Facebook)'
    case 'instagram': return 'انستجرام (Instagram)'
    case 'youtube': return 'يوتيوب (YouTube)'
    case 'linkedin': return 'لينكد إن (LinkedIn)'
    default: return platform
  }
}

const savePlatformSettings = async (platform) => {
  socialSaving.value = true
  socialSuccessMsg.value = ''
  socialErrorMsg.value = ''
  try {
    const form = socialSettingsForms.value[platform] || {}
    const payload = {
      app_id: form.app_id || '',
      app_secret: form.app_secret || '',
      is_active: form.is_active !== false,
    }
    if (platform === 'youtube') {
      payload.api_key = form.api_key || ''
    }
    const res = await store.saveSocialSettings(platform, payload)
    if (res) {
      socialSuccessMsg.value = `تم حفظ إعدادات ${getPlatformName(platform)} بنجاح!`
      if (socialSuccessTimer) clearTimeout(socialSuccessTimer)
      socialSuccessTimer = setTimeout(() => { socialSuccessMsg.value = '' }, 4000)
    } else {
      socialErrorMsg.value = 'تعذر حفظ الإعدادات، يرجى المحاولة لاحقاً'
    }
  } catch (e) {
    socialErrorMsg.value = 'حدث خطأ أثناء حفظ الإعدادات'
  } finally {
    socialSaving.value = false
  }
}

const isOAuthLoggingIn = ref(false)

const handleOAuthWindowMessage = async (event) => {
  if (!event?.data || event.data.type !== 'social_oauth_callback') return
  clearOAuthPopupWatcher()
  isOAuthLoggingIn.value = false
  const cbPlatform = event.data.platform || activeSocialPlatform.value

  if (event.data.success) {
    socialErrorMsg.value = ''
    oauthAuthStatus.value[cbPlatform] = {
      ...(oauthAuthStatus.value[cbPlatform] || {}),
      is_authenticated: true,
    }
    socialSuccessMsg.value = `تم ربط حساب ${getPlatformName(cbPlatform)} بنجاح!`
    if (socialSuccessTimer) clearTimeout(socialSuccessTimer)
    socialSuccessTimer = setTimeout(() => { socialSuccessMsg.value = '' }, 4000)
    if (store.token) {
      await store.loadSocialSettings(true)
      await refreshSocialAuthStatus(cbPlatform)
    }
  } else {
    socialErrorMsg.value = event.data.error || 'فشل تسجيل الدخول على المنصة'
  }
}

const startPlatformLogin = async (platform, forceDirect = false) => {
  clearOAuthPopupWatcher()
  isOAuthLoggingIn.value = true
  socialSuccessMsg.value = ''
  socialErrorMsg.value = ''

  let popup = null
  if (!forceDirect && typeof window !== 'undefined' && window.open) {
    const width = 600
    const height = 700
    const left = window.screen.width / 2 - width / 2
    const top = window.screen.height / 2 - height / 2
    try {
      popup = window.open('about:blank', `oauth_${platform}`, `width=${width},height=${height},top=${top},left=${left},scrollbars=yes,status=1`)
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
    } catch (e) {}
  }

  try {
    const res = await store.getSocialOAuthRedirectUrl(platform)
    if (res && res.redirect_url) {
      if (forceDirect) {
        window.location.href = res.redirect_url
        return
      }
      if (popup && !popup.closed) {
        popup.location.href = res.redirect_url
        startPopupCloseWatcher(popup)
      } else {
        const tab = window.open(res.redirect_url, '_blank')
        if (tab) {
          startPopupCloseWatcher(tab)
        } else {
          window.location.href = res.redirect_url
        }
      }
    } else {
      if (popup && !popup.closed) popup.close()
      clearOAuthPopupWatcher()
      isOAuthLoggingIn.value = false
      socialErrorMsg.value = res?.message || 'تعذر بدء تسجيل الدخول، تأكد من صحة Client ID & Secret'
    }
  } catch (e) {
    if (popup && !popup.closed) popup.close()
    clearOAuthPopupWatcher()
    isOAuthLoggingIn.value = false
    socialErrorMsg.value = 'حدث خطأ أثناء محاولة بدء تسجيل الدخول'
  }
}

// User Management states
const isEditing = ref(false)
const userIdToEdit = ref(null)
const userName = ref('')
const userEmail = ref('')
const userPassword = ref('')
const userRoleId = ref('')
const formError = ref('')
const formSuccess = ref('')

// Project Template CRUD states
const editingProjTemplateId = ref(null) 
const newProjTemplateName = ref('')
const newProjTemplateStatuses = ref('بانتظار البدء, قيد العمل, تحت المراجعة, مكتمل')
const newProjTemplateTaskIds = ref([]) 
const projTemplateError = ref('')
const projTemplateSuccess = ref('')

// Task Template CRUD states (Fully Dynamic Builder)
const editingTaskTemplateId = ref(null) 
const newTaskTemplateName = ref('')
const newTaskTemplateFields = ref([]) // array of { name, type, value, width }

const newTaskTemplateTitleVal = ref('')
const taskTemplateError = ref('')
const taskTemplateSuccess = ref('')

// Drag and Drop ordering for template fields list
const dragSrcIndex = ref(null)

const handleDragStart = (idx) => {
  dragSrcIndex.value = idx
}

const handleDrop = (targetIdx) => {
  if (dragSrcIndex.value === null || dragSrcIndex.value === targetIdx) return
  const items = [...newTaskTemplateFields.value]
  const [movedItem] = items.splice(dragSrcIndex.value, 1)
  items.splice(targetIdx, 0, movedItem)
  newTaskTemplateFields.value = items
}

const handleDragEnd = () => {
  dragSrcIndex.value = null
}

// Dynamic Field Form builder temporary states
const tempFieldType = ref('title')
const tempFieldName = ref('عنوان المهمة')
const tempFieldValue = ref('')
const tempFieldWidth = ref('full') // 'full' (100%) or 'half' (50%)

// Auto-fill field name based on selected type
watch(tempFieldType, (newType) => {
  if (newType === 'title') tempFieldName.value = 'عنوان المهمة'
  else if (newType === 'description') tempFieldName.value = 'وصف المهمة'
  else if (newType === 'status') tempFieldName.value = 'حالة المهمة'
  else if (newType === 'priority') {
    tempFieldName.value = 'الأولوية'
    tempFieldValue.value = 'متوسط'
  }
  else if (newType === 'date_start_offset') {
    tempFieldName.value = 'تاريخ البدء (إزاحة باليوم)'
    tempFieldValue.value = '0'
  }
  else if (newType === 'date_due_offset') {
    tempFieldName.value = 'تاريخ الاستحقاق (إزاحة باليوم)'
    tempFieldValue.value = '5'
  }
  else if (newType === 'attachment') tempFieldName.value = 'ملف مرفق تلقائي'
  else if (newType === 'text') tempFieldName.value = 'حقل نص مخصص'
  else if (newType === 'number') tempFieldName.value = 'حقل رقم مخصص'
  else if (newType === 'link') tempFieldName.value = 'حقل رابط مخصص'
})

const addFieldToTaskTemplate = () => {
  if (!tempFieldName.value.trim()) return
  newTaskTemplateFields.value.push({
    name: tempFieldName.value.trim(),
    type: tempFieldType.value,
    value: tempFieldValue.value !== null ? String(tempFieldValue.value).trim() : '',
    width: tempFieldWidth.value
  })
  // reset temporary field value
  tempFieldValue.value = ''
  tempFieldWidth.value = 'full'
}

const removeFieldFromTaskTemplate = (idx) => {
  newTaskTemplateFields.value.splice(idx, 1)
}

const fetchUsersAndRoles = async () => {
  if (!store.hasPermission('manage-users')) return

  loadingUsers.value = true
  try {
    const usersRes = await fetch(`${store.apiBase}/users`, {
      headers: { 'Authorization': `Bearer ${store.token}` }
    })
    if (usersRes.ok) {
      users.value = await usersRes.json()
    }

    const rolesRes = await fetch(`${store.apiBase}/roles`, {
      headers: { 'Authorization': `Bearer ${store.token}` }
    })
    if (rolesRes.ok) {
      roles.value = await rolesRes.json()
    }

    const permissionsRes = await fetch(`${store.apiBase}/permissions`, {
      headers: { 'Authorization': `Bearer ${store.token}` }
    })
    if (permissionsRes.ok) {
      permissions.value = await permissionsRes.json()
    }
  } catch (e) {
    console.error("فشل تحميل إعدادات المستخدمين والأدوار", e)
  } finally {
    loadingUsers.value = false
  }
}

// Permalink Router Hash Syncing
const updateHashFromTab = (tab) => {
  let hash = '#settings-users'
  if (tab === 'users') hash = '#settings-users'
  if (tab === 'security') hash = '#settings-security'
  if (tab === 'proj-templates') hash = '#settings-proj-templates'
  if (tab === 'task-templates') hash = '#settings-task-templates'
  if (tab === 'social-settings') hash = '#settings-social'
  if (window.location.hash !== hash) {
    window.location.hash = hash
  }
}

watch(activeTab, (newTab) => {
  updateHashFromTab(newTab)
  if (newTab === 'social-settings' && store.token) {
    refreshSocialAuthStatus(activeSocialPlatform.value)
  }
})

watch(activeSocialPlatform, (newPlat) => {
  if (activeTab.value === 'social-settings' && store.token) {
    refreshSocialAuthStatus(newPlat)
  }
})

const handleHashChange = () => {
  const hash = window.location.hash
  if (hash.startsWith('#settings-')) {
    store.activeView = 'settings'
    const sub = hash.replace('#settings-', '')
    if (sub === 'users' || sub === 'db') activeTab.value = 'users'
    else if (sub === 'security' || sub === 'password') activeTab.value = 'security'
    else if (sub === 'proj-templates') activeTab.value = 'proj-templates'
    else if (sub === 'task-templates') activeTab.value = 'task-templates'
    else if (sub === 'social' || sub === 'social-settings') activeTab.value = 'social-settings'
  }
}

onMounted(() => {
  window.addEventListener('hashchange', handleHashChange)
  window.addEventListener('message', handleOAuthWindowMessage)
  handleHashChange()
  fetchUsersAndRoles()
  if (activeTab.value === 'social-settings' && store.token) {
    refreshSocialAuthStatus(activeSocialPlatform.value)
  }
})

onUnmounted(() => {
  window.removeEventListener('hashchange', handleHashChange)
  window.removeEventListener('message', handleOAuthWindowMessage)
  clearOAuthPopupWatcher()
  if (socialSuccessTimer) {
    clearTimeout(socialSuccessTimer)
    socialSuccessTimer = null
  }
})

const handleSaveUser = async () => {
  formError.value = ''
  formSuccess.value = ''

  if (!userName.value.trim() || !userEmail.value.trim() || !userRoleId.value) {
    formError.value = 'يرجى ملء جميع الحقول المطلوبة.'
    return
  }

  const endpoint = isEditing.value 
    ? `${store.apiBase}/users/${userIdToEdit.value}` 
    : `${store.apiBase}/users`
  
  const method = isEditing.value ? 'PUT' : 'POST'

  const bodyData = {
    name: userName.value.trim(),
    email: userEmail.value.trim(),
    role_id: userRoleId.value
  }

  if (!isEditing.value) {
    if (!userPassword.value.trim()) {
      formError.value = 'كلمة المرور مطلوبة لإنشاء مستخدم جديد.'
      return
    }
    bodyData.password = userPassword.value.trim()
  } else if (userPassword.value.trim()) {
    bodyData.password = userPassword.value.trim()
  }

  try {
    const res = await fetch(endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${store.token}`
      },
      body: JSON.stringify(bodyData)
    })

    const data = await res.json()

    if (res.ok) {
      formSuccess.value = isEditing.value 
        ? 'تم تحديث بيانات المستخدم بنجاح.' 
        : 'تم إنشاء المستخدم الجديد بنجاح.'
      resetForm()
      fetchUsersAndRoles()
    } else {
      const firstValidationErr = data.errors ? Object.values(data.errors).flat()[0] : null
      formError.value = firstValidationErr || data.error || data.message || 'فشل حفظ بيانات المستخدم.'
    }
  } catch (e) {
    formError.value = 'حدث خطأ في الاتصال بالخادم.'
  }
}

const editUser = (user) => {
  isEditing.value = true
  userIdToEdit.value = user.id
  userName.value = user.name
  userEmail.value = user.email
  userRoleId.value = user.role_id
  userPassword.value = ''
  formError.value = ''
  formSuccess.value = ''
}

const deleteUser = async (user) => {
  if (user.id === store.currentUser.id) {
    store.toastError("لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول.")
    return
  }

  const confirmed = await store.askConfirm({
    title: 'حذف مستخدم',
    message: `هل أنت متأكد من حذف المستخدم "${user.name}" نهائياً؟`,
    confirmText: 'حذف نهائي',
    variant: 'danger'
  })
  if (!confirmed) return

  try {
    const res = await fetch(`${store.apiBase}/users/${user.id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${store.token}` }
    })

    if (res.ok) {
      store.toastSuccess('تم حذف المستخدم بنجاح.')
      fetchUsersAndRoles()
    } else {
      const data = await res.json()
      store.toastError(data.error || 'فشل حذف المستخدم.')
    }
  } catch (e) {
    store.toastError('حدث خطأ في الاتصال بالخادم.')
  }
}

const handleImpersonate = async (user) => {
  if (user.id === store.currentUser?.id) return
  const confirmed = await store.askConfirm({
    title: 'محاكاة تسجيل الدخول',
    message: `هل ترغب في تسجيل الدخول بصفة "${user.name}"؟`,
    confirmText: 'دخول كـ المستخدم',
    variant: 'primary'
  })
  if (confirmed) {
    const success = await store.impersonateUser(user.id)
    if (success) {
      window.location.hash = '#project-' + (store.activeProjectId || '')
    }
  }
}

const resetForm = () => {
  isEditing.value = false
  userIdToEdit.value = null
  userName.value = ''
  userEmail.value = ''
  userPassword.value = ''
  userRoleId.value = ''
}

// Project Template CRUD
const startEditProjTemplate = (tpl) => {
  editingProjTemplateId.value = tpl.id
  newProjTemplateName.value = tpl.name
  newProjTemplateStatuses.value = tpl.statuses?.join(', ') || ''
  newProjTemplateTaskIds.value = tpl.task_template_ids || []
  projTemplateError.value = ''
  projTemplateSuccess.value = ''
}

const resetProjTemplateForm = () => {
  editingProjTemplateId.value = null
  newProjTemplateName.value = ''
  newProjTemplateStatuses.value = 'بانتظار البدء, قيد العمل, تحت المراجعة, مكتمل'
  newProjTemplateTaskIds.value = []
  projTemplateError.value = ''
  projTemplateSuccess.value = ''
}

const handleSaveProjTemplate = async () => {
  projTemplateError.value = ''
  projTemplateSuccess.value = ''

  if (!newProjTemplateName.value.trim()) {
    projTemplateError.value = 'اسم قالب المشروع مطلوب.'
    return
  }

  const statusList = newProjTemplateStatuses.value
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)

  if (statusList.length === 0) {
    projTemplateError.value = 'يرجى كتابة حالة واحدة على الأغل.'
    return
  }

  try {
    if (editingProjTemplateId.value) {
      await store.updateProjectTemplate(
        editingProjTemplateId.value,
        newProjTemplateName.value.trim(),
        false, 
        statusList,
        newProjTemplateTaskIds.value
      )
      projTemplateSuccess.value = 'تم تحديث قالب المشروع بنجاح.'
    } else {
      await store.createProjectTemplate(
        newProjTemplateName.value.trim(),
        false, 
        statusList,
        newProjTemplateTaskIds.value
      )
      projTemplateSuccess.value = 'تم إنشاء قالب المشروع الجديد بنجاح.'
    }
    resetProjTemplateForm()
  } catch (e) {
    projTemplateError.value = 'فشل حفظ قالب المشروع.'
  }
}

// Task Template CRUD (Dynamic Fields)
const startEditTaskTemplate = (tpl) => {
  editingTaskTemplateId.value = tpl.id
  newTaskTemplateName.value = tpl.name
  newTaskTemplateFields.value = Array.isArray(tpl.custom_fields_values) ? [...tpl.custom_fields_values] : []
  
  const titleField = newTaskTemplateFields.value.find(f => f.type === 'title')
  newTaskTemplateTitleVal.value = titleField ? titleField.value : ''

  taskTemplateError.value = ''
  taskTemplateSuccess.value = ''
}

const resetTaskTemplateForm = () => {
  editingTaskTemplateId.value = null
  newTaskTemplateName.value = ''
  newTaskTemplateFields.value = []
  newTaskTemplateTitleVal.value = ''
  tempFieldType.value = 'short_text'
  tempFieldName.value = 'حقل جديد'
  tempFieldValue.value = ''
  tempFieldWidth.value = 'full'
  taskTemplateError.value = ''
  taskTemplateSuccess.value = ''
}

const handleSaveTaskTemplate = async () => {
  taskTemplateError.value = ''
  taskTemplateSuccess.value = ''

  if (!newTaskTemplateName.value.trim()) {
    taskTemplateError.value = 'اسم قالب المهمة مطلوب.'
    return
  }

  // Ensure title field is synced in newTaskTemplateFields array
  const titleIdx = newTaskTemplateFields.value.findIndex(f => f.type === 'title')
  if (titleIdx > -1) {
    newTaskTemplateFields.value[titleIdx].value = newTaskTemplateTitleVal.value.trim()
  } else {
    newTaskTemplateFields.value.unshift({
      name: 'عنوان المهمة',
      type: 'title',
      value: newTaskTemplateTitleVal.value.trim(),
      width: 'full'
    })
  }

  try {
    if (editingTaskTemplateId.value) {
      await store.updateTaskTemplate(
        editingTaskTemplateId.value,
        newTaskTemplateName.value.trim(),
        false,
        '', // title empty (deprecated)
        '', // description empty (deprecated)
        '', // status empty (deprecated)
        newTaskTemplateFields.value, // Pass all fields inside custom_fields_values
        '', // priority empty (deprecated)
        null, // start_date_offset empty (deprecated)
        null, // due_date_offset empty (deprecated)
        [] // attachments empty (deprecated)
      )
      taskTemplateSuccess.value = 'تم تحديث قالب المهمة بنجاح.'
    } else {
      await store.createTaskTemplate(
        newTaskTemplateName.value.trim(),
        false,
        '',
        '',
        '',
        newTaskTemplateFields.value,
        '',
        null,
        null,
        []
      )
      taskTemplateSuccess.value = 'تم إنشاء قالب المهمة الجديد بنجاح.'
    }
    resetTaskTemplateForm()
  } catch (e) {
    taskTemplateError.value = 'فشل حفظ قالب المهمة.'
  }
}
</script>

<template>
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-right font-sans" dir="rtl">
    
    <!-- Right Sidebar Settings list (Horizontal scrollable on mobile) -->
    <div class="lg:col-span-3 bg-slate-50/50 dark:bg-slate-950/20 border border-slate-200/60 dark:border-slate-800 p-2.5 rounded-3xl text-right flex flex-row overflow-x-auto lg:flex-col gap-2 scrollbar-hide shrink-0">
      <span class="hidden lg:block text-[10px] font-bold text-slate-400 px-4 py-2 text-right">أقسام تهيئة النظام</span>

      
 
      <button 
        @click="activeTab = 'users'"
        :class="[
          'w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs font-bold transition duration-200 cursor-pointer text-right justify-start',
          activeTab === 'users' 
            ? 'bg-gradient-to-l from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/20' 
            : 'text-slate-700 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-950/30'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        <span>المستخدمين والصلاحيات</span>
      </button>

      <button 
        @click="activeTab = 'security'"
        :class="[
          'w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs font-bold transition duration-200 cursor-pointer text-right justify-start',
          activeTab === 'security' 
            ? 'bg-gradient-to-l from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/20' 
            : 'text-slate-700 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-950/30'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
        <span>كلمة المرور والأمان</span>
      </button>
 
      <button 
        @click="activeTab = 'proj-templates'"
        :class="[
          'w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs font-bold transition duration-200 cursor-pointer text-right justify-start',
          activeTab === 'proj-templates' 
            ? 'bg-gradient-to-l from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/20' 
            : 'text-slate-700 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-950/30'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
        </svg>
        <span>قوالب المشاريع</span>
      </button>
 
      <button 
        @click="activeTab = 'task-templates'"
        :class="[
          'w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs font-bold transition duration-200 cursor-pointer text-right justify-start',
          activeTab === 'task-templates' 
            ? 'bg-gradient-to-l from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/20' 
            : 'text-slate-700 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-950/30'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
        <span>قوالب المهام</span>
      </button>

      <button 
        @click="activeTab = 'social-settings'"
        :class="[
          'w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs font-bold transition duration-200 cursor-pointer text-right justify-start',
          activeTab === 'social-settings' 
            ? 'bg-gradient-to-l from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/20' 
            : 'text-slate-700 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-950/30'
        ]"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>
        <span>إعدادات السوشيال ميديا</span>
      </button>
    </div>

    <!-- Left Container Panel: Dynamic Tab View Stage (9 cols in RTL) -->
    <div class="lg:col-span-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80 rounded-3xl p-6 shadow-sm min-h-[480px]">
      
      <!-- Tab 2: Users & Permissions -->
      <div v-if="activeTab === 'users'" class="space-y-6">
        <div class="border-b border-slate-100 dark:border-slate-800 pb-3">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-slate-100">المستخدمين وإدارة الصلاحيات (RBAC)</h3>
          <p class="text-xs text-slate-400 font-semibold mt-1">إضافة أعضاء فريق عملك وتحديد أدوارهم وصلاحياتهم الوظيفية.</p>
        </div>

        <div v-if="store.hasPermission('manage-users')" class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <!-- Users Table -->
          <div class="xl:col-span-8 space-y-3">
            <span class="text-xs font-extrabold text-slate-500 block">المستخدمين المسجلين</span>
            <div class="border border-slate-200/60 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-950">
              <!-- Desktop Table View (hidden sm:block) -->
              <div class="hidden sm:block">
                <table class="w-full text-right border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr class="bg-slate-50/50 dark:bg-slate-950/20 border-b border-slate-100 dark:border-slate-800 text-xs font-extrabold text-slate-500">
                      <th class="py-3 px-4">الاسم</th>
                      <th class="py-3 px-4">الدور</th>
                      <th class="py-3 px-4 text-left">التحكم</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-900">
                    <tr v-for="u in users" :key="u.id" class="hover:bg-slate-50/30 dark:hover:bg-slate-950/10 transition">
                      <td class="py-3 px-4 font-bold">
                        {{ u.name }}
                        <span class="block text-[10px] text-slate-400 font-mono font-medium">{{ u.email }}</span>
                      </td>
                      <td class="py-3 px-4">
                        <span class="inline-flex px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border border-rose-200/20">
                          {{ u.role ? u.role.name : 'بدون دور' }}
                        </span>
                      </td>
                      <td class="py-3 px-4 text-left space-x-2">
                        <button 
                          v-if="u.id !== store.currentUser?.id"
                          @click="handleImpersonate(u)"
                          title="تسجيل الدخول كـ هذا المستخدم" aria-label="تسجيل الدخول كـ هذا المستخدم"
                          class="px-2.5 py-1 text-xs bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 font-bold rounded-xl transition cursor-pointer min-h-[44px] inline-flex items-center gap-1 border border-indigo-200/50 dark:border-indigo-800/50"
                        >
                          <span>🔑</span>
                          <span>دخول كـ</span>
                        </button>
                        <button @click="editUser(u)" class="px-3 py-2 text-xs text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/30 rounded-xl font-bold transition cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center">تعديل</button>
                        <button @click="deleteUser(u)" :disabled="u.id === store.currentUser.id" class="px-3 py-2 text-xs text-rose-500 font-bold transition disabled:opacity-40 cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center">حذف</button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <!-- Mobile Cards View (block sm:hidden) -->
              <div class="block sm:hidden divide-y divide-slate-100 dark:divide-slate-900">
                <div v-for="u in users" :key="'mob-user-' + u.id" class="p-3.5 space-y-2.5 hover:bg-slate-50/30 dark:hover:bg-slate-950/10 transition text-right">
                  <div class="flex items-center justify-between gap-2">
                    <div class="font-bold text-xs">
                      {{ u.name }}
                      <span class="block text-[10px] text-slate-400 font-mono font-medium">{{ u.email }}</span>
                    </div>
                    <span class="inline-flex px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border border-rose-200/20 shrink-0">
                      {{ u.role ? u.role.name : 'بدون دور' }}
                    </span>
                  </div>
                  <div class="flex items-center justify-end gap-2 pt-1 border-t border-slate-100/60 dark:border-slate-800/40">
                    <button 
                      v-if="u.id !== store.currentUser?.id"
                      @click="handleImpersonate(u)"
                      title="تسجيل الدخول كـ هذا المستخدم" aria-label="تسجيل الدخول كـ هذا المستخدم"
                      class="px-2.5 py-1 text-xs bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 font-bold rounded-xl transition cursor-pointer min-h-[44px] flex items-center gap-1 border border-indigo-200/50 dark:border-indigo-800/50"
                    >
                      <span>🔑</span>
                      <span>دخول كـ</span>
                    </button>
                    <button @click="editUser(u)" class="px-3 py-2 text-xs text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/30 rounded-xl font-bold transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center">تعديل</button>
                    <button @click="deleteUser(u)" :disabled="u.id === store.currentUser.id" class="px-3 py-2 text-xs text-rose-500 font-bold transition disabled:opacity-40 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center">حذف</button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Create User Form -->
          <div class="xl:col-span-4 bg-slate-50/50 dark:bg-slate-950/10 border border-slate-200/60 dark:border-slate-800 p-4 rounded-2xl space-y-3">
            <div class="flex items-center justify-between flex-row-reverse mb-2">
              <span class="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                {{ isEditing ? 'تعديل بيانات العضو' : 'إضافة عضو جديد' }}
              </span>
              <button 
                v-if="isEditing" 
                @click.prevent="resetForm" 
                class="text-[10px] font-bold text-rose-600 bg-rose-50 dark:bg-rose-950 px-2 py-0.5 rounded border border-rose-100 transition cursor-pointer"
              >
                + جديد
              </button>
            </div>

            <form @submit.prevent="handleSaveUser" class="space-y-3">
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-1">الاسم الكامل *</label>
                <input v-model="userName" type="text" placeholder="الاسم..." class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none" />
              </div>
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-1">البريد الإلكتروني *</label>
                <input v-model="userEmail" type="email" placeholder="mail@..." class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none" />
              </div>
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-1">{{ isEditing ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور *' }}</label>
                <input v-model="userPassword" type="password" placeholder="******" class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none" />
              </div>
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-1">الدور الوظيفي *</label>
                <select v-model="userRoleId" class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none cursor-pointer">
                  <option value="" disabled>اختر دور العضو...</option>
                  <option v-for="r in roles" :key="r.id" :value="r.id">{{ r.name }}</option>
                </select>
              </div>

              <div v-if="formError" class="text-[10px] text-rose-500 font-bold">{{ formError }}</div>
              <div v-if="formSuccess" class="text-[10px] text-emerald-500 font-bold">{{ formSuccess }}</div>

              <div class="flex space-x-1.5 pt-1">
                <button type="submit" class="flex-1 bg-gradient-to-l from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-bold py-2.5 rounded-xl text-xs transition cursor-pointer shadow-md shadow-violet-500/15">{{ isEditing ? 'حفظ التعديل' : 'إضافة عضو' }}</button>
              </div>
            </form>
          </div>
        </div>

        <div v-else class="text-xs text-rose-600 italic bg-rose-500/5 p-4 rounded-xl border border-rose-200/20 text-center font-bold">
          غير مصرح لحسابك الجاري بإدارة أعضاء الفريق ومستخدمي النظام.
        </div>

        <!-- Role descriptions matrix -->
        <div class="pt-4 border-t border-slate-100 dark:border-slate-800">
          <span class="text-xs font-extrabold text-slate-500 block mb-3">تفصيل مصفوفة الصلاحيات</span>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div class="border border-slate-100 dark:border-slate-800 rounded-xl p-3.5 space-y-1">
              <span class="text-xs font-extrabold text-rose-600 block">مدير (Admin)</span>
              <p class="text-[11px] text-slate-500 leading-normal">إشراف كلي على المشاريع والمهام وإضافة وحذف الأعضاء وإعداد القوالب العامة.</p>
            </div>
            <div class="border border-slate-100 dark:border-slate-800 rounded-xl p-3.5 space-y-1">
              <span class="text-xs font-extrabold text-rose-600 block">عضو (Member)</span>
              <p class="text-[11px] text-slate-500 leading-normal">تخطيط وإنشاء المهام، سحب وإفلات العناصر، المساهمة في محادثات المشروع ورفع الملفات.</p>
            </div>
            <div class="border border-slate-100 dark:border-slate-800 rounded-xl p-3.5 space-y-1">
              <span class="text-xs font-extrabold text-slate-500 block">مشاهد (Viewer)</span>
              <p class="text-[11px] text-slate-500 leading-normal">عرض ومراقبة لوحات العمل وسير العمل في وضع القراءة فقط دون تعديل أو مشاركة في الشات.</p>
            </div>
          </div>
        </div>
      </div>

      <!-- Tab: Security & Password Change -->
      <div v-if="activeTab === 'security'" class="space-y-6">
        <div class="border-b border-slate-100 dark:border-slate-800 pb-3">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-slate-100">تغيير كلمة المرور وأمان الحساب</h3>
          <p class="text-xs text-slate-400 font-semibold mt-1">عند تغيير كلمة المرور، سيتم تسجيل الخروج تلقائياً من جميع الأجهزة الأخرى.</p>
        </div>

        <form @submit.prevent="handleChangePassword" class="max-w-md space-y-4 bg-slate-50/50 dark:bg-slate-950/20 border border-slate-200/60 dark:border-slate-800 p-5 rounded-2xl">
          <div>
            <label class="block text-xs font-bold text-slate-500 mb-1.5">كلمة المرور الحالية *</label>
            <input v-model="currentPassword" type="password" autocomplete="current-password" required placeholder="••••••••" class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-violet-500" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-500 mb-1.5">كلمة المرور الجديدة (8 أحرف على الأقل) *</label>
            <input v-model="newPassword" type="password" autocomplete="new-password" required minlength="8" placeholder="••••••••" class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-violet-500" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-500 mb-1.5">تأكيد كلمة المرور الجديدة *</label>
            <input v-model="confirmNewPassword" type="password" autocomplete="new-password" required minlength="8" placeholder="••••••••" class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-violet-500" />
          </div>

          <div v-if="passwordError" class="text-xs text-rose-500 font-bold">{{ passwordError }}</div>
          <div v-if="passwordSuccess" class="text-xs text-emerald-500 font-bold">{{ passwordSuccess }}</div>

          <button type="submit" :disabled="passwordSaving" class="w-full bg-gradient-to-l from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-xs transition cursor-pointer shadow-md shadow-violet-500/15">
            {{ passwordSaving ? 'جاري الحفظ...' : 'تحديث كلمة المرور' }}
          </button>
        </form>
      </div>

      <!-- Tab 3: Project Templates -->
      <div v-if="activeTab === 'proj-templates'" class="space-y-6 animate-fade-in">
        <div class="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center justify-between flex-row-reverse">
          <div class="text-right">
            <h3 class="text-sm font-extrabold text-slate-900 dark:text-slate-100 font-extrabold">قوالب المشاريع</h3>
            <p class="text-xs text-slate-400 font-semibold mt-1">تحديد الحالات والربط التلقائي بقوالب المهام.</p>
          </div>
          <button 
            v-if="store.hasPermission('manage-projects')"
            @click="resetProjTemplateForm"
            class="text-[10px] font-bold text-violet-600 hover:text-violet-700 bg-violet-50 dark:bg-violet-950/20 px-3 py-1.5 rounded-xl border border-violet-100 dark:border-violet-800/30 transition cursor-pointer"
          >
            + قالب جديد
          </button>
        </div>

        <div v-if="!store.hasPermission('manage-projects')" class="text-xs text-rose-600 italic bg-rose-500/5 p-4 rounded-xl border border-rose-200/20 text-center font-bold">
          غير مصرح لحسابك بإدارة قوالب المشاريع (وضع القراءة فقط).
        </div>

        <div v-else class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          
          <!-- Templates List -->
          <div class="xl:col-span-7 space-y-3">
            <span class="text-xs font-extrabold text-slate-500 block">مكتبة قوالب المشاريع</span>
            
            <div v-if="store.projectTemplates.length === 0" class="text-xs text-slate-400 italic py-4 text-center">لا توجد قوالب مشاريع مسجلة حالياً.</div>
            <div 
              v-for="tpl in store.projectTemplates" 
              :key="tpl.id"
              class="p-3.5 bg-slate-50/50 dark:bg-slate-950/20 border border-slate-200/60 dark:border-slate-800 rounded-2xl flex flex-col justify-between gap-3 text-right"
            >
              <div class="space-y-1.5">
                <div class="flex items-center gap-2 justify-start flex-row-reverse">
                  <span v-if="tpl.is_default" class="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200/20 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md">
                    القالب الافتراضي
                  </span>
                  <h4 class="text-xs font-extrabold text-slate-900 dark:text-slate-100">{{ tpl.name }}</h4>
                </div>
                <div class="text-[10px] text-slate-500 leading-relaxed">
                  <span><b>الحالات:</b> {{ tpl.statuses?.join(' | ') }}</span><br/>
                  <span v-if="tpl.task_template_ids && tpl.task_template_ids.length > 0">
                    <b>المهام المربوطة:</b>
                    {{ tpl.task_template_ids.map(id => store.taskTemplates.find(t => t.id === id)?.name || id).join('، ') }}
                  </span>
                  <span v-else>بدون مهام تلقائية</span>
                </div>
              </div>

              <div class="flex space-x-2 justify-start border-t border-slate-200 dark:border-slate-800 pt-2 flex-row-reverse">
                <button @click="startEditProjTemplate(tpl)" class="text-[10px] font-extrabold text-violet-600 bg-violet-50 dark:bg-violet-950/20 px-2.5 py-1 rounded-lg border border-violet-100 dark:border-violet-800/30 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center">تعديل</button>
                <button v-if="!tpl.is_default" @click="store.setProjectTemplateDefault(tpl.id)" class="text-[10px] font-extrabold text-slate-600 hover:text-slate-800 bg-white dark:bg-slate-950 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center">تعيين كافتراضي</button>
                <button @click="store.deleteProjectTemplate(tpl.id)" class="text-[10px] font-extrabold text-rose-500 hover:text-rose-700 bg-white dark:bg-slate-950 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center">حذف</button>
              </div>
            </div>
          </div>

          <!-- Create/Edit Form -->
          <div class="xl:col-span-5 bg-slate-50/50 dark:bg-slate-950/10 border border-slate-200/60 dark:border-slate-800 p-4 rounded-2xl space-y-4">
            <span class="text-xs font-extrabold text-slate-700 dark:text-slate-200 block">
              {{ editingProjTemplateId ? 'تعديل قالب مشروع' : 'إنشاء قالب مشروع جديد' }}
            </span>
            
            <div class="space-y-3">
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-1">اسم قالب المشروع *</label>
                <input v-model="newProjTemplateName" type="text" placeholder="مثال: قالب التطوير..." class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none" />
              </div>
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-1">الحالات للمشروع (مفصولة بفاصلة) *</label>
                <input v-model="newProjTemplateStatuses" type="text" placeholder="بانتظار البدء, قيد العمل..." class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none" />
              </div>

              <!-- Linked task templates checklist selector -->
              <div class="space-y-2">
                <label class="block text-[10px] font-bold text-slate-500 mb-1.5">اربط قوالب المهام التلقائية بهذا المشروع</label>
                <div v-if="store.taskTemplates.length === 0" class="text-[10px] text-slate-400 italic">لا توجد قوالب مهام متاحة للربط. قم بإنشائها أولاً.</div>
                <div v-else class="space-y-2 max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-3 bg-white dark:bg-slate-950">
                  <div v-for="t in store.taskTemplates" :key="t.id" class="flex items-center justify-between flex-row-reverse gap-2">
                    <label :for="'lnk-task-' + t.id" class="text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                      {{ t.name }}
                    </label>
                    <input 
                      :id="'lnk-task-' + t.id"
                      type="checkbox" 
                      :value="t.id" 
                      v-model="newProjTemplateTaskIds"
                      class="text-rose-600 focus:ring-rose-500 rounded cursor-pointer min-h-[44px] min-w-[44px]"
                    />
                  </div>
                </div>
              </div>

              <div v-if="projTemplateError" class="text-[10px] text-rose-500 font-bold">{{ projTemplateError }}</div>
              <div v-if="projTemplateSuccess" class="text-[10px] text-emerald-500 font-bold">{{ projTemplateSuccess }}</div>

              <div class="pt-2">
                <button @click="handleSaveProjTemplate" class="w-full bg-violet-600 hover:bg-violet-700 text-white font-extrabold py-2.5 rounded-xl text-xs transition cursor-pointer shadow-lg shadow-violet-500/10 min-h-[44px]">
                  {{ editingProjTemplateId ? 'حفظ قالب المشروع المحدث' : 'حفظ وإنشاء قالب مشروع جديد' }}
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>

      <!-- Tab 4: Task Templates (Fully Dynamic Field Builder & Live Form Preview) -->
      <div v-if="activeTab === 'task-templates'" class="space-y-8 animate-fade-in">
        
        <!-- Header Section -->
        <div class="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center justify-between flex-row-reverse">
          <div class="text-right">
            <h3 class="text-sm font-extrabold text-slate-900 dark:text-slate-100">قوالب المهام الديناميكية</h3>
            <p class="text-xs text-slate-400 font-semibold mt-1">تجهيز قوالب فارغة وبناء شكل وتنسيق حقول نموذج المهام حقل حقل.</p>
          </div>
          <button 
            v-if="store.hasPermission('manage-tasks')"
            @click="resetTaskTemplateForm"
            class="text-[10px] font-bold text-violet-600 hover:text-violet-700 bg-violet-50 dark:bg-violet-950/20 px-3 py-1.5 rounded-xl border border-violet-100 dark:border-violet-800/30 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            + قالب جديد
          </button>
        </div>

        <div v-if="!store.hasPermission('manage-tasks')" class="text-xs text-rose-600 italic bg-rose-500/5 p-4 rounded-xl border border-rose-200/20 text-center font-bold">
          غير مصرح لحسابك بإدارة قوالب المهام (وضع القراءة فقط).
        </div>

        <template v-else>
        <!-- Library of Task Templates list (Horizontal Cards grid for selection) -->
        <div class="space-y-2">
          <span class="text-xs font-extrabold text-slate-500 block">مكتبة قوالب المهام المتوفرة</span>
          <div v-if="store.taskTemplates.length === 0" class="text-xs text-slate-400 italic">لا توجد قوالب مهام مسجلة. قم بإنشاء أول قالب أدناه.</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <div 
              v-for="tpl in store.taskTemplates" 
              :key="tpl.id"
              class="p-3 bg-slate-50/50 dark:bg-slate-950/20 border border-slate-200/60 dark:border-slate-800 rounded-2xl flex flex-col justify-between gap-3 text-right"
            >
              <div>
                <h4 class="text-xs font-extrabold text-slate-900 dark:text-slate-100">{{ tpl.name }}</h4>
                <span class="text-[10px] text-slate-400 font-medium block mt-1">
                  يحتوي على: {{ tpl.custom_fields_values?.length || 0 }} حقول
                </span>
              </div>
              <div class="flex space-x-1.5 border-t border-slate-200 dark:border-slate-800 pt-2 flex-row-reverse">
                <button @click="startEditTaskTemplate(tpl)" class="text-[10px] font-extrabold text-violet-600 bg-violet-50 dark:bg-violet-950/20 px-2 py-0.5 rounded-lg border border-violet-100 dark:border-violet-800/30 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center">تعديل</button>
                <button @click="store.deleteTaskTemplate(tpl.id)" class="text-[10px] font-extrabold text-rose-500 hover:text-rose-700 bg-white dark:bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-800 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center">حذف</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Top Section: Editor Pane -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start border-t border-slate-100 dark:border-slate-800 pt-6">
          
          <!-- RIGHT PANEL: Field Configurations & Spawner (7 cols) -->
          <div class="lg:col-span-7 bg-slate-50/[0.02] border border-slate-200/60 dark:border-slate-800 p-5 rounded-2xl space-y-4">
            <span class="text-xs font-extrabold text-slate-700 dark:text-slate-200 block">تخصيص القالب والاسم الرئيسي</span>
            
            <div class="space-y-4">
              <!-- Template Name -->
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-1">اسم قالب المهمة *</label>
                <input v-model="newTaskTemplateName" type="text" placeholder="مثال: قالب التصاميم الهندسية..." class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-xl px-2.5 py-2 text-xs focus:outline-none" />
              </div>

              <!-- Spawner: Add fields one-by-one -->
              <div class="bg-rose-500/[0.02] border border-rose-500/10 rounded-xl p-3.5 space-y-3">
                <span class="text-[10px] font-bold text-rose-600 dark:text-rose-400 block">إضافة حقل جديد للقالب</span>
                
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-[10px] font-bold text-slate-400 mb-1">نوع الحقل</label>
                    <select v-model="tempFieldType" class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none cursor-pointer">
                      <option value="short_text">نص قصير (Short Text / Input)</option>
                      <option value="long_text">نص طويل (Long Text / Textarea)</option>
                      <option value="number">رقم (Number)</option>
                      <option value="url">رابط (URL)</option>
                      <option value="dropdown">قائمة منسدلة (Dropdown / Select)</option>
                      <option value="multi_select">اختيار متعدد (Multi-Select)</option>
                      <option value="checkbox">مربع اختيار (Checkbox)</option>
                      <option value="radio">زر اختيار (Radio Button)</option>
                      <option value="date">تاريخ (Date Picker)</option>
                      <option value="date_time">تاريخ ووقت (Date & Time Picker)</option>
                      <option value="user_picker">اختيار مستخدم (User/Member Picker)</option>
                      <option value="file_upload">رفع ملفات (File Upload)</option>
                      <option value="divider">فاصل بصري (Divider / Section)</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-[10px] font-bold text-slate-400 mb-1">اسم الحقل *</label>
                    <input v-model="tempFieldName" type="text" placeholder="اسم الحقل..." class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none" />
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-[10px] font-bold text-slate-400 mb-1">عرض الحقل في نموذج المهمة</label>
                    <select v-model="tempFieldWidth" class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none cursor-pointer">
                      <option value="full">100% (عرض كامل)</option>
                      <option value="half">50% (نصف عرض)</option>
                      <option value="thirty">30% (عرض 30%)</option>
                      <option value="quarter">25% (ربع عرض)</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-[10px] font-bold text-slate-400 mb-1">قيمة الحقل الافتراضية</label>
                    
                    <select 
                      v-if="tempFieldType === 'checkbox'"
                      v-model="tempFieldValue" 
                      class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none cursor-pointer"
                    >
                      <option value="">غير محدد</option>
                      <option value="true">محدد (نعم)</option>
                      <option value="false">غير محدد (لا)</option>
                    </select>

                    <textarea
                      v-else-if="tempFieldType === 'long_text'"
                      v-model="tempFieldValue"
                      rows="2"
                      placeholder="اكتب القيمة الافتراضية الطويلة..."
                      class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1 text-xs focus:outline-none resize-none"
                    ></textarea>

                    <input 
                      v-else-if="tempFieldType === 'dropdown' || tempFieldType === 'radio' || tempFieldType === 'multi_select'"
                      v-model="tempFieldValue"
                      type="text"
                      placeholder="اكتب الخيارات مفصولة بفاصلة (مثال: عاجل, متوسط, منخفض)..."
                      class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                    />

                    <input 
                      v-else-if="tempFieldType === 'number'"
                      v-model="tempFieldValue"
                      type="number"
                      placeholder="مثال: 15"
                      class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                    />

                    <input 
                      v-else-if="tempFieldType === 'date'"
                      v-model="tempFieldValue"
                      type="date"
                      class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none cursor-pointer"
                    />

                    <input 
                      v-else-if="tempFieldType === 'date_time'"
                      v-model="tempFieldValue"
                      type="datetime-local"
                      class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none cursor-pointer"
                    />

                    <input 
                      v-else-if="tempFieldType === 'divider' || tempFieldType === 'file_upload' || tempFieldType === 'user_picker'"
                      disabled
                      placeholder="لا توجد قيمة افتراضية لهذا النوع"
                      class="w-full bg-slate-100 dark:bg-slate-800 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 focus:outline-none cursor-not-allowed"
                    />

                    <input 
                      v-else 
                      v-model="tempFieldValue"
                      type="text"
                      placeholder="القيمة الافتراضية..."
                      class="w-full bg-white dark:bg-slate-950 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                    />
                  </div>
                </div>

                <button @click="addFieldToTaskTemplate" class="bg-violet-50 hover:bg-violet-100 text-violet-600 dark:bg-violet-950/20 dark:text-violet-400 font-bold px-3 py-1.5 rounded-lg text-[10px] transition cursor-pointer">
                  + ربط وإضافة الحقل للقالب
                </button>
              </div>

              <!-- Save Actions -->
              <div v-if="taskTemplateError" class="text-[10px] text-rose-500 font-bold">{{ taskTemplateError }}</div>
              <div v-if="taskTemplateSuccess" class="text-[10px] text-emerald-500 font-bold">{{ taskTemplateSuccess }}</div>

              <div class="pt-2">
                <button @click="handleSaveTaskTemplate" class="w-full bg-violet-600 hover:bg-violet-700 text-white font-extrabold py-3 rounded-xl text-xs transition cursor-pointer shadow-lg shadow-violet-500/10">
                  {{ editingTaskTemplateId ? 'حفظ قالب المهمة المحدث' : 'حفظ وإنشاء قالب مهمة جديد' }}
                </button>
              </div>
            </div>
          </div>

          <!-- LEFT PANEL: Draggable List of Fields (5 cols) -->
          <div class="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-5 rounded-2xl space-y-3">
            <div class="flex items-center justify-between flex-row-reverse pb-1.5 border-b border-slate-100 dark:border-slate-800">
              <span class="text-xs font-extrabold text-slate-700">ترتيب حقول القالب</span>
              <span class="text-[10px] font-bold text-slate-400">اسحب الحقل للترتيب (⋮⋮)</span>
            </div>

            <div v-if="newTaskTemplateFields.length === 0" class="text-xs text-slate-400 italic text-center py-12">
              لم تقم بإضافة حقول للقالب بعد.
            </div>

            <div class="space-y-1.5 max-h-[380px] overflow-y-auto">
              <div 
                v-for="(f, idx) in newTaskTemplateFields" 
                :key="idx" 
                draggable="true"
                @dragstart="handleDragStart(idx)"
                @dragover.prevent
                @drop="handleDrop(idx)"
                @dragend="handleDragEnd"
                :class="[
                  'flex items-center justify-between p-2.5 rounded-xl bg-slate-50/50 dark:bg-slate-950/10 border border-slate-200/60 dark:border-slate-800 text-xs flex-row-reverse transition duration-200 cursor-grab active:cursor-grabbing select-none',
                  dragSrcIndex === idx ? 'opacity-40 border-rose-500 border-dashed bg-rose-500/[0.02]' : 'hover:border-slate-300 dark:hover:border-slate-800'
                ]"
              >
                <div class="flex items-center gap-2 flex-row-reverse">
                  <!-- Drag Handle -->
                  <span class="text-slate-400 dark:text-slate-600 font-mono text-sm leading-none cursor-grab active:cursor-grabbing">⋮⋮</span>
                  <div class="text-right">
                    <span class="font-extrabold text-slate-800 dark:text-slate-200 block text-xs">{{ f.name }}</span>
                    <span class="text-[10px] text-slate-400 font-semibold">
                      النوع: {{ f.type }} | العرض: {{ f.width === 'quarter' ? '25%' : f.width === 'thirty' ? '30%' : f.width === 'half' ? '50%' : '100%' }}
                    </span>
                  </div>
                </div>
                
                <button 
                  @click.stop="removeFieldFromTaskTemplate(idx)" 
                  class="text-rose-500 hover:text-rose-700 font-extrabold px-2 py-0.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/20 transition cursor-pointer"
                >
                  حذف
                </button>
              </div>
            </div>
          </div>

        </div>

        <!-- Bottom Section: Live Form Preview (Full Size max-w-2xl Modal replication) -->
        <div class="border-t border-slate-100 dark:border-slate-800 pt-8 mt-8 space-y-4">
          <div class="text-center space-y-1">
            <h4 class="text-sm font-extrabold text-slate-800 dark:text-slate-100">المعاينة الحية لنموذج المهمة (بالحجم الكامل)</h4>
            <p class="text-xs text-slate-400 font-semibold">تعرض هذه اللوحة شكل نموذج المهمة الفعلي بالمقاسات والاصطفافات الحقيقية.</p>
          </div>

          <!-- Mock Modal Container -->
          <div class="max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden text-right" dir="rtl">
            
            <!-- Mock Header -->
            <div class="bg-slate-50/50 dark:bg-slate-950/20 px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between flex-row-reverse">
              <span class="text-xs font-extrabold text-slate-800 dark:text-slate-100">إضافة مهمة جديدة</span>
              <div class="h-6 w-6 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-500 font-bold select-none cursor-not-allowed">X</div>
            </div>

            <!-- Mock Body -->
            <div class="p-6 space-y-6">
              
              <!-- Mock Template Selection Info -->
              <div class="bg-violet-500/[0.02] border border-violet-500/10 rounded-xl p-3.5 flex items-center justify-between flex-row-reverse">
                <span class="text-xs font-bold text-violet-600 dark:text-violet-400">قالب المهام النشط: {{ newTaskTemplateName || 'قالب جديد' }}</span>
                <span class="text-[10px] bg-violet-500/10 text-violet-600 px-2 py-0.5 rounded font-extrabold">وضع المعاينة</span>
              </div>

              <!-- Mock Title field (Editable, binds to newTaskTemplateTitleVal) -->
              <div class="w-full space-y-1.5">
                <label class="block text-xs font-bold text-slate-500 dark:text-slate-400">عنوان المهمة *</label>
                <input 
                  type="text" 
                  v-model="newTaskTemplateTitleVal" 
                  placeholder="اكتب عنوان المهمة الافتراضي لهذا القالب..." 
                  class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 font-bold focus:outline-none focus:border-violet-500"
                />
              </div>

              <!-- Additional Dynamic Fields -->
              <div class="space-y-4">
                <div v-if="newTaskTemplateFields.length === 0" class="text-xs text-slate-400 italic text-center py-10 border border-dashed border-slate-200/60 dark:border-slate-800 rounded-xl">
                  لا توجد حقول إضافية مخصصة في هذا القالب. أضف حقولاً من لوحة التخصيص أعلاه.
                </div>
                
                <div v-else class="flex flex-wrap gap-4 text-right">
                  <div 
                    v-for="(f, idx) in newTaskTemplateFields" 
                    :key="idx"
                    :class="[
                      f.type === 'divider' ? 'w-full' :
                      f.width === 'quarter' ? 'w-[calc(25%-12px)]' :
                      f.width === 'thirty' ? 'w-[calc(30%-12px)]' :
                      f.width === 'half' ? 'w-[calc(50%-12px)]' : 'w-full'
                    ]"
                    class="space-y-1.5"
                  >
                    <!-- Divider type renders section header -->
                    <div v-if="f.type === 'divider'" class="w-full border-t border-slate-200 dark:border-slate-800 my-4 pt-2 flex items-center justify-between">
                      <span class="text-xs font-extrabold text-slate-500 dark:text-slate-400">{{ f.name }}</span>
                    </div>

                    <div v-else class="w-full space-y-1.5">
                      <label class="block text-xs font-bold text-slate-500 dark:text-slate-400">{{ f.name }}</label>
                      
                      <!-- Long Text -->
                      <textarea 
                        v-if="f.type === 'long_text'" 
                        disabled 
                        class="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-500 resize-none h-16" 
                        :placeholder="f.value || 'اكتب التفاصيل...'"
                      ></textarea>

                      <!-- Dropdown -->
                      <select 
                        v-else-if="f.type === 'dropdown'" 
                        disabled 
                        class="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-500 focus:outline-none"
                      >
                        <option v-for="opt in (f.value || '').split(',').map(o => o.trim()).filter(Boolean)" :key="opt">{{ opt }}</option>
                      </select>

                      <!-- Multi-Select -->
                      <div v-else-if="f.type === 'multi_select'" class="flex flex-wrap gap-2 pt-1">
                        <label v-for="opt in (f.value || '').split(',').map(o => o.trim()).filter(Boolean)" :key="opt" class="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-[10px] text-slate-500">
                          <input type="checkbox" disabled class="rounded text-violet-600" />
                          <span>{{ opt }}</span>
                        </label>
                      </div>

                      <!-- Checkbox -->
                      <div v-else-if="f.type === 'checkbox'" class="flex items-center gap-2 pt-2">
                        <input type="checkbox" disabled :checked="f.value === 'true'" class="rounded text-violet-600 h-4 w-4" />
                        <span class="text-xs text-slate-500">تفعيل هذا الخيار</span>
                      </div>

                      <!-- Radio -->
                      <div v-else-if="f.type === 'radio'" class="flex flex-wrap gap-3 pt-1">
                        <label v-for="opt in (f.value || '').split(',').map(o => o.trim()).filter(Boolean)" :key="opt" class="flex items-center gap-1.5 text-xs text-slate-500">
                          <input type="radio" disabled class="text-violet-600" />
                          <span>{{ opt }}</span>
                        </label>
                      </div>

                      <!-- User Picker -->
                      <select v-else-if="f.type === 'user_picker'" disabled class="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-500">
                        <option>اختر مستخدماً من المشروع...</option>
                      </select>

                      <!-- File Upload -->
                      <div v-else-if="f.type === 'file_upload'" class="w-full border border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-3 text-center text-xs text-slate-400 bg-slate-50/[0.03]">
                        📥 اسحب الملفات أو انقر هنا للرفع
                      </div>

                      <!-- Date Picker -->
                      <input v-else-if="f.type === 'date'" type="date" disabled :value="f.value" class="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-500" />

                      <!-- Date & Time Picker -->
                      <input v-else-if="f.type === 'date_time'" type="datetime-local" disabled :value="f.value" class="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-500" />

                      <!-- Short Text / Number / URL -->
                      <input 
                        v-else 
                        :type="f.type === 'number' ? 'number' : f.type === 'url' ? 'url' : 'text'" 
                        disabled 
                        :value="f.value" 
                        class="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-500" 
                      />
                    </div>
                  </div>
                </div>
              </div>

            </div>

            <!-- Mock Footer -->
            <div class="bg-slate-50/30 dark:bg-slate-950/10 px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-start space-x-2 flex-row-reverse">
              <button disabled class="bg-violet-600/40 text-white font-bold py-2 px-4 rounded-xl text-xs cursor-not-allowed">إنشاء المهمة</button>
              <button disabled class="bg-slate-100 dark:bg-slate-800 text-slate-500 py-2 px-4 rounded-xl text-xs cursor-not-allowed">إلغاء</button>
            </div>

          </div>
        </div>
        </template>

      </div>

      <!-- Tab 4: Social Media Settings (Strictly User-Scoped) -->
      <div v-if="activeTab === 'social-settings'" class="space-y-6 animate-fade-in">
        
        <!-- Header Section -->
        <div class="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center justify-between flex-row-reverse">
          <div class="text-right">
            <h3 class="text-sm font-extrabold text-slate-900 dark:text-slate-100">إعدادات السوشيال ميديا وربط الـ API</h3>
            <p class="text-xs text-slate-400 font-semibold mt-1">تهيئة مفاتيح الربط وتطبيقات المطورين لمنصات التواصل الاجتماعي</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              خاص بحسابك فقط
            </span>
          </div>
        </div>

        <!-- Privacy & Security Notice -->
        <div class="bg-gradient-to-r from-violet-500/10 via-indigo-500/10 to-transparent p-4 rounded-2xl border border-violet-500/20 flex items-start gap-3 flex-row-reverse">
          <div class="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm text-sm">
            🔒
          </div>
          <div class="text-right flex-1">
            <h4 class="text-xs font-black text-slate-800 dark:text-slate-200">عزل كامل وأمان للبيانات</h4>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              جميع مفاتيح الـ API ورموز الوصول المدخلة هنا مرتبطة مباشرة بحسابك الشخصي فقط، ولا يمكن لأي مستخدم أو عضو آخر في النظام الاطلاع عليها أو استخدامها.
            </p>
          </div>
        </div>

        <!-- Page Connection Banner -->
        <div class="bg-gradient-to-l from-violet-500/10 via-indigo-500/10 to-transparent border border-violet-500/20 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-right">
          <div class="space-y-1">
            <h4 class="text-xs font-black text-violet-700 dark:text-violet-300 flex items-center gap-1.5 flex-row-reverse justify-end">
              <span>🔗 ربط وتحديد الصفحات والقنوات يتم من لوحة السوشيال ميديا</span>
            </h4>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              لربط صفحات فيسبوك، حسابات أعمال إنستجرام، قنوات يوتيوب، أو صفحات لينكد إن، توجه إلى قسم <strong>إدارة السوشيال ميديا</strong> واضغط <strong>ربط حساب</strong> لتسجيل الدخول واختيار صفحاتك وربطها بنقرة واحدة.
            </p>
          </div>
          <button
            type="button"
            @click="store.activeView = 'social'"
            class="px-4 py-2.5 rounded-xl bg-gradient-to-l from-violet-600 to-indigo-600 hover:opacity-95 text-white text-xs font-bold shrink-0 transition shadow-sm cursor-pointer flex items-center gap-1.5"
          >
            <span>انتقل لربط الصفحات</span>
            <span>←</span>
          </button>
        </div>

        <!-- Success & Error Banners -->
        <div v-if="socialSuccessMsg" class="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 px-4 py-3 rounded-2xl text-xs font-bold flex items-center gap-2 flex-row-reverse">
          <span>✓</span>
          <span>{{ socialSuccessMsg }}</span>
        </div>
        <div v-if="socialErrorMsg" class="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-4 py-3 rounded-2xl text-xs font-bold flex items-center gap-2 flex-row-reverse">
          <span>⚠️</span>
          <span>{{ socialErrorMsg }}</span>
        </div>

        <!-- Platform Tabs Bar -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <!-- Facebook Tab -->
          <button
            type="button"
            @click="activeSocialPlatform = 'facebook'"
            :class="[
              'p-3 rounded-2xl border transition-all duration-200 flex items-center gap-2.5 cursor-pointer text-right flex-row-reverse',
              activeSocialPlatform === 'facebook'
                ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/20'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            ]"
          >
            <div class="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-bold text-sm shrink-0">
              f
            </div>
            <div class="truncate">
              <span class="block text-xs font-black">فيسبوك</span>
              <span class="text-[10px] opacity-75 block">Facebook API</span>
            </div>
          </button>

          <!-- Instagram Tab -->
          <button
            type="button"
            @click="activeSocialPlatform = 'instagram'"
            :class="[
              'p-3 rounded-2xl border transition-all duration-200 flex items-center gap-2.5 cursor-pointer text-right flex-row-reverse',
              activeSocialPlatform === 'instagram'
                ? 'bg-gradient-to-r from-pink-600 via-rose-500 to-amber-500 text-white border-rose-500 shadow-md shadow-rose-500/20'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            ]"
          >
            <div class="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-bold text-sm shrink-0">
              📸
            </div>
            <div class="truncate">
              <span class="block text-xs font-black">انستجرام</span>
              <span class="text-[10px] opacity-75 block">Meta Graph API</span>
            </div>
          </button>

          <!-- YouTube Tab -->
          <button
            type="button"
            @click="activeSocialPlatform = 'youtube'"
            :class="[
              'p-3 rounded-2xl border transition-all duration-200 flex items-center gap-2.5 cursor-pointer text-right flex-row-reverse',
              activeSocialPlatform === 'youtube'
                ? 'bg-red-600 text-white border-red-600 shadow-md shadow-red-500/20'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            ]"
          >
            <div class="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-bold text-sm shrink-0">
              ▶
            </div>
            <div class="truncate">
              <span class="block text-xs font-black">يوتيوب</span>
              <span class="text-[10px] opacity-75 block">Google Cloud API</span>
            </div>
          </button>

          <!-- LinkedIn Tab -->
          <button
            type="button"
            @click="activeSocialPlatform = 'linkedin'"
            :class="[
              'p-3 rounded-2xl border transition-all duration-200 flex items-center gap-2.5 cursor-pointer text-right flex-row-reverse',
              activeSocialPlatform === 'linkedin'
                ? 'bg-sky-700 text-white border-sky-700 shadow-md shadow-sky-600/20'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            ]"
          >
            <div class="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-bold text-sm shrink-0">
              in
            </div>
            <div class="truncate">
              <span class="block text-xs font-black">لينكد إن</span>
              <span class="text-[10px] opacity-75 block">LinkedIn Developer</span>
            </div>
          </button>
        </div>

        <!-- Platform Specific Settings Form Container -->
        <div class="bg-slate-50/70 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-5">
          
          <!-- Platform Title Bar & Active Switch -->
          <div class="flex items-center justify-between flex-row-reverse pb-4 border-b border-slate-200/80 dark:border-slate-800">
            <div class="text-right">
              <div class="flex items-center gap-2 flex-wrap justify-end">
                <span
                  v-if="isCurrentPlatformConnected"
                  class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                >
                  ✓ متصل بالحساب
                </span>
                <h4 class="text-sm font-black text-slate-900 dark:text-slate-100">
                  إعدادات وتطبيق {{ getPlatformName(activeSocialPlatform) }}
                </h4>
              </div>
              <p class="text-[11px] text-slate-400 mt-0.5">
                مفاتيح تطبيق المطور (App ID & Secret) لاستخدام تطبيقك الخاص للنشر والجدولة
              </p>
            </div>

            <label class="flex items-center gap-2.5 cursor-pointer flex-row-reverse select-none">
              <span class="text-xs font-bold text-slate-600 dark:text-slate-300">تفعيل المنصة</span>
              <input
                type="checkbox"
                v-model="socialSettingsForms[activeSocialPlatform].is_active"
                class="sr-only peer"
              />
              <div class="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-800 peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-violet-600"></div>
            </label>
          </div>

          <!-- Form Fields Grid -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            <!-- Facebook Specific Fields -->
            <template v-if="activeSocialPlatform === 'facebook'">
              <div class="space-y-1.5 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Facebook App ID (معرّف التطبيق)</label>
                <input
                  v-model="socialSettingsForms.facebook.app_id"
                  type="text"
                  placeholder="مثال: 123456789012345"
                  class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                  dir="ltr"
                />
              </div>

              <div class="space-y-1.5 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Facebook App Secret (المفتاح السري)</label>
                <div class="relative">
                  <input
                    v-model="socialSettingsForms.facebook.app_secret"
                    :type="showSecrets.facebook ? 'text' : 'password'"
                    placeholder="المفتاح السري للتطبيق"
                    class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition pl-10"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    @click="showSecrets.facebook = !showSecrets.facebook"
                    class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
                  >
                    {{ showSecrets.facebook ? 'إخفاء' : 'عرض' }}
                  </button>
                </div>
              </div>
            </template>

            <!-- Instagram Specific Fields -->
            <template v-if="activeSocialPlatform === 'instagram'">
              <div class="space-y-1.5 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Meta App ID (معرّف التطبيق)</label>
                <input
                  v-model="socialSettingsForms.instagram.app_id"
                  type="text"
                  placeholder="مثال: 987654321098"
                  class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition"
                  dir="ltr"
                />
              </div>

              <div class="space-y-1.5 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Meta App Secret (المفتاح السري)</label>
                <div class="relative">
                  <input
                    v-model="socialSettingsForms.instagram.app_secret"
                    :type="showSecrets.instagram ? 'text' : 'password'"
                    placeholder="المفتاح السري لتطبيق إنستجرام"
                    class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition pl-10"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    @click="showSecrets.instagram = !showSecrets.instagram"
                    class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
                  >
                    {{ showSecrets.instagram ? 'إخفاء' : 'عرض' }}
                  </button>
                </div>
              </div>
            </template>

            <!-- YouTube Specific Fields -->
            <template v-if="activeSocialPlatform === 'youtube'">
              <div class="space-y-1.5 text-right md:col-span-2">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Google API Key (مفتاح API الخاص بجوجل)</label>
                <input
                  v-model="socialSettingsForms.youtube.api_key"
                  type="text"
                  placeholder="AIzaSy..."
                  class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition"
                  dir="ltr"
                />
              </div>

              <div class="space-y-1.5 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">OAuth Client ID (معرّف العميل)</label>
                <input
                  v-model="socialSettingsForms.youtube.app_id"
                  type="text"
                  placeholder="مثال: ...apps.googleusercontent.com"
                  class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition"
                  dir="ltr"
                />
              </div>

              <div class="space-y-1.5 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">OAuth Client Secret (السر الخاص بالعميل)</label>
                <div class="relative">
                  <input
                    v-model="socialSettingsForms.youtube.app_secret"
                    :type="showSecrets.youtube ? 'text' : 'password'"
                    placeholder="Client Secret"
                    class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition pl-10"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    @click="showSecrets.youtube = !showSecrets.youtube"
                    class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
                  >
                    {{ showSecrets.youtube ? 'إخفاء' : 'عرض' }}
                  </button>
                </div>
              </div>
            </template>

            <!-- LinkedIn Specific Fields -->
            <template v-if="activeSocialPlatform === 'linkedin'">
              <div class="space-y-1.5 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">LinkedIn Client ID (معرّف العميل)</label>
                <input
                  v-model="socialSettingsForms.linkedin.app_id"
                  type="text"
                  placeholder="مثال: 78abcdef123456"
                  class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600 transition"
                  dir="ltr"
                />
              </div>

              <div class="space-y-1.5 text-right">
                <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">LinkedIn Client Secret (السر الخاص بالعميل)</label>
                <div class="relative">
                  <input
                    v-model="socialSettingsForms.linkedin.app_secret"
                    :type="showSecrets.linkedin ? 'text' : 'password'"
                    placeholder="Client Secret"
                    class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600 transition pl-10"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    @click="showSecrets.linkedin = !showSecrets.linkedin"
                    class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
                  >
                    {{ showSecrets.linkedin ? 'إخفاء' : 'عرض' }}
                  </button>
                </div>
              </div>
            </template>

          </div>

          <!-- Bottom Action Buttons & Quick Help -->
          <div class="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between flex-row-reverse flex-wrap gap-3">
            <div class="flex items-center gap-2 flex-wrap flex-row-reverse">
              <button
                type="button"
                @click="savePlatformSettings(activeSocialPlatform)"
                :disabled="socialSaving"
                class="px-6 py-2.5 rounded-2xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white font-extrabold text-xs shadow-md shadow-violet-500/20 hover:opacity-95 active:scale-95 transition cursor-pointer flex items-center gap-2"
              >
                <span v-if="socialSaving" class="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                <span>{{ socialSaving ? 'جاري الحفظ...' : 'حفظ إعدادات المنصة' }}</span>
              </button>

              <button
                v-if="socialSettingsForms[activeSocialPlatform]?.app_id && socialSettingsForms[activeSocialPlatform]?.app_secret"
                type="button"
                @click="startPlatformLogin(activeSocialPlatform)"
                :disabled="isOAuthLoggingIn"
                class="px-5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-extrabold text-xs shadow-sm transition cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                <span v-if="isOAuthLoggingIn" class="inline-block w-3.5 h-3.5 border-2 border-slate-700 border-t-transparent rounded-full animate-spin"></span>
                <span v-else>🔑</span>
                <span>تسجيل الدخول وربط {{ getPlatformName(activeSocialPlatform) }} الآن</span>
              </button>
            </div>

            <div class="text-[11px] text-slate-400">
              💡 يمكنك الحصول على بيانات الـ App ID و Secret من لوحة تحكم المطورين لكل منصة.
            </div>
          </div>

        </div>

      </div>

    </div>

  </div>
</template>
