import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { store } from '../store.js'
import Settings from '../components/Settings.vue'

describe('Social Media Store Actions & Settings OAuth Listener', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve([]) })

    store.token = 'test-jwt-token'
    store.isAuthenticated = true
    store.currentUser = { id: 10, name: 'محمد علي', role: { name: 'مدير', permissions: [] } }
    store.projects = [
      { id: 1, name: 'مشروع ألف', icon: '🚀', accentColor: 'indigo' },
      { id: 2, name: 'مشروع باء', icon: '📱', accentColor: 'rose' },
    ]
    store.socialAccounts = []
    store.socialPosts = []
    store.socialSettings = {
      facebook: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', webhook_verify_token: '', is_active: false },
      instagram: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', webhook_verify_token: '', is_active: false },
      youtube: { api_key: '', app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', is_active: false },
      linkedin: { app_id: '', app_secret: '', access_token: '', page_or_channel_id: '', is_active: false },
    }
    store.socialSummary = {
      total_accounts: 0,
      total_posts: 0,
      published_posts: 0,
      scheduled_posts: 0,
      draft_posts: 0,
      failed_posts: 0,
      by_project: [],
    }
    store.socialAnalytics = {
      summary: { total_pages: 0, total_posts: 0, total_followers: 0, total_likes: 0, total_comments: 0, total_shares: 0, total_interactions: 0, average_engagement_rate: 0, total_reach: 0, total_impressions: 0, last_synced_at: null },
      projects: [],
      pages: [],
      posts: [],
    }
    store.socialLastSyncedAt = null
    store.activeSocialProjectFilter = 'all'
    store._socialAccountsPending = 0
    store._socialPostsPending = 0
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('init() loads socialSummary and invokes migrateLegacyProjectSocialMeta()', async () => {
    const summarySpy = vi.spyOn(store, 'loadSocialSummary').mockResolvedValue({})
    const migrateSpy = vi.spyOn(store, 'migrateLegacyProjectSocialMeta').mockResolvedValue()

    global.fetch = vi.fn((url) => {
      if (url.endsWith('/profile')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 10, name: 'محمد علي', role: { name: 'مدير', permissions: [] } }) })
      }
      if (url.includes('/social/settings')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
    })

    await store.init()

    expect(summarySpy).toHaveBeenCalled()
    expect(migrateSpy).toHaveBeenCalled()
  })

  it('_handleRealtimeEvent refreshes loadSocialSummary alongside socialAccounts/socialPosts', async () => {
    const accSpy = vi.spyOn(store, 'loadSocialAccounts').mockResolvedValue([])
    const postSpy = vi.spyOn(store, 'loadSocialPosts').mockResolvedValue([])
    const summarySpy = vi.spyOn(store, 'loadSocialSummary').mockResolvedValue({})

    await store._handleRealtimeEvent({ type: 'social_accounts' })
    expect(accSpy).toHaveBeenCalledWith(true)
    expect(summarySpy).toHaveBeenCalled()

    summarySpy.mockClear()
    await store._handleRealtimeEvent({ type: 'social_posts' })
    expect(postSpy).toHaveBeenCalledWith(true)
    expect(summarySpy).toHaveBeenCalled()
  })

  it('assignSocialAccountToProject optimistically updates, refreshes summary/analytics, and rolls back on !res.ok', async () => {
    store.socialAccounts = [
      { id: 55, platform: 'facebook', account_id: 'fb_55', account_name: 'صفحة 55', project_id: null, followers_count: 1000 },
    ]
    const summarySpy = vi.spyOn(store, 'loadSocialSummary').mockResolvedValue({})
    const analyticsSpy = vi.spyOn(store, 'loadSocialAnalytics').mockResolvedValue({})
    const toastSuccessSpy = vi.spyOn(store, 'toastSuccess').mockImplementation(() => {})
    const toastErrorSpy = vi.spyOn(store, 'toastError').mockImplementation(() => {})

    // Success case
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        id: 55,
        platform: 'facebook',
        account_id: 'fb_55',
        account_name: 'صفحة 55',
        project_id: 1,
        project: { id: 1, name: 'مشروع ألف' },
      }),
    })

    const updated = await store.assignSocialAccountToProject(55, 1)
    expect(global.fetch).toHaveBeenCalledWith(
      `${store.apiBase}/social/accounts/55`,
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ project_id: 1 }),
      })
    )
    expect(updated.project_id).toBe(1)
    expect(store.socialAccounts[0].project_id).toBe(1)
    expect(summarySpy).toHaveBeenCalled()
    expect(analyticsSpy).toHaveBeenCalled()
    expect(toastSuccessSpy).toHaveBeenCalled()

    // Failure case -> rollback to project_id = 1
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: () => Promise.resolve({ message: 'غير مصرح' }),
    })

    const failed = await store.assignSocialAccountToProject(55, 2)
    expect(failed).toBeNull()
    expect(store.socialAccounts[0].project_id).toBe(1)
    expect(toastErrorSpy).toHaveBeenCalled()
  })

  it('loadSocialAccounts and loadSocialPosts with specific project_id do not clobber global caches', async () => {
    const globalAccounts = [
      { id: 1, platform: 'facebook', account_id: 'fb_1', project_id: 1 },
      { id: 2, platform: 'instagram', account_id: 'ig_2', project_id: 2 },
    ]
    const globalPosts = [
      { id: 10, content: 'بوست 1', account_ids: ['fb_1'] },
      { id: 20, content: 'بوست 2', account_ids: ['ig_2'] },
    ]
    store.socialAccounts = [...globalAccounts]
    store.socialPosts = [...globalPosts]
    store.saveSocialAccountsLocal()
    store.saveSocialPostsLocal()

    global.fetch = vi.fn((url) => {
      if (url.includes('/social/accounts?project_id=1')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([globalAccounts[0]]) })
      }
      if (url.includes('/social/posts') && url.includes('project_id=1')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([globalPosts[0]]) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
    })

    const filteredAccounts = await store.loadSocialAccounts(false, 1)
    expect(filteredAccounts).toHaveLength(1)
    expect(store.socialAccounts).toHaveLength(2)

    const filteredPosts = await store.loadSocialPosts(false, { project_id: 1 })
    expect(filteredPosts).toHaveLength(1)
    expect(store.socialPosts).toHaveLength(2)
  })

  it('getProjectSocialAccounts and getProjectSocialStats deduplicate multi-channel posts and sum followers', () => {
    store.socialAccounts = [
      { id: 1, project_id: 1, platform: 'facebook', account_id: 'fb_1', followers_count: 1000 },
      { id: 2, project_id: 1, platform: 'instagram', account_id: 'ig_1', followers_count: 2500 },
      { id: 3, project_id: 2, platform: 'facebook', account_id: 'fb_2', followers_count: 9000 },
    ]
    store.socialPosts = [
      // Shared across two channels in project 1 -> counted once!
      { id: 101, status: 'published', account_ids: ['fb_1', 'ig_1'], metrics: { likes: 10, comments: 5, shares: 2 } },
      { id: 102, status: 'scheduled', account_ids: ['fb_1'], metrics: {} },
      { id: 103, status: 'draft', account_ids: ['ig_1'], metrics: {} },
      { id: 104, status: 'published', account_ids: ['fb_2'], metrics: { likes: 100, comments: 20, shares: 5 } },
    ]

    const projAccounts = store.getProjectSocialAccounts(1)
    expect(projAccounts.map(a => a.id)).toEqual([1, 2])

    const stats = store.getProjectSocialStats(1)
    expect(stats.channelsCount).toBe(2)
    expect(stats.totalFollowers).toBe(3500)
    expect(stats.totalPosts).toBe(3)
    expect(stats.publishedPosts).toBe(1)
    expect(stats.scheduledPosts).toBe(1)
    expect(stats.draftPosts).toBe(1)
    expect(stats.totalInteractions).toBe(17)
  })

  it('migrateLegacyProjectSocialMeta migrates only unassigned channels and removes legacy localStorage key', async () => {
    store.socialAccounts = [
      { id: 11, project_id: null, platform: 'facebook', account_id: 'fb_11' },
      { id: 12, project_id: 2, platform: 'instagram', account_id: 'ig_12' }, // already assigned to proj 2 -> do not steal!
    ]
    localStorage.setItem('mymind_proj_meta_1', JSON.stringify({
      socialAccountIds: [11, 12],
      accentColor: 'indigo',
    }))

    const assignSpy = vi.spyOn(store, 'assignSocialAccountToProject').mockResolvedValue({ id: 11, project_id: 1 })

    await store.migrateLegacyProjectSocialMeta()

    expect(assignSpy).toHaveBeenCalledTimes(1)
    expect(assignSpy).toHaveBeenCalledWith(11, 1)

    const updatedMeta = JSON.parse(localStorage.getItem('mymind_proj_meta_1'))
    expect(updatedMeta.socialAccountIds).toBeUndefined()
    expect(updatedMeta.accentColor).toBe('indigo')
  })

  it('handles !res.ok rollbacks and failed post status cleanly across social mutations', async () => {
    const toastErrorSpy = vi.spyOn(store, 'toastError').mockImplementation(() => {})
    const addNotifSpy = vi.spyOn(store, 'addNotification').mockImplementation(() => {})
    vi.spyOn(store, 'loadSocialSummary').mockResolvedValue({})

    // 1. connectSocialAccount returns null/undefined and calls toastError on !res.ok
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: () => Promise.resolve({ message: 'بيانات غير صالحة' }),
    })
    const connectRes = await store.connectSocialAccount({ platform: 'facebook', account_id: 'x', account_name: 'x' })
    expect(connectRes).toBeFalsy()
    expect(toastErrorSpy).toHaveBeenCalled()

    // 2. createSocialPost rolls back tempPost on !res.ok
    store.socialPosts = []
    const failedCreate = await store.createSocialPost({ content: 'فاشل', platforms: ['facebook'], status: 'published' })
    expect(failedCreate).toBeNull()
    expect(store.socialPosts).toHaveLength(0)

    // 3. createSocialPost with status === 'failed' keeps saved failed post and does NOT show success notification
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        id: 77,
        content: 'فشل النشر من المنصة',
        platforms: ['facebook'],
        status: 'failed',
        error_message: 'Invalid token',
      }),
    })
    addNotifSpy.mockClear()
    toastErrorSpy.mockClear()
    const failedSaved = await store.createSocialPost({ content: 'فشل النشر من المنصة', platforms: ['facebook'], status: 'published' })
    expect(failedSaved.status).toBe('failed')
    expect(toastErrorSpy).toHaveBeenCalled()
    expect(addNotifSpy).not.toHaveBeenCalledWith('إدارة السوشيال ميديا', 'تم نشر المنشور')

    // 4. publishSocialPostNow rolls back status when backend returns 422 with failed post
    store.socialPosts = [{ id: 88, content: 'منشور', status: 'draft', published_at: null }]
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: () => Promise.resolve({
        message: 'فشل النشر',
        post: { id: 88, content: 'منشور', status: 'failed', error_message: 'Graph API 400' },
      }),
    })
    toastErrorSpy.mockClear()
    const pubFail = await store.publishSocialPostNow(88)
    expect(pubFail?.status).toBe('failed')
    expect(store.socialPosts[0].status).toBe('failed')
    expect(toastErrorSpy).toHaveBeenCalled()

    // 5. updateSocialPost rolls back on !res.ok
    store.socialPosts = [{ id: 99, content: 'النص الأصلي', status: 'draft' }]
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: () => Promise.resolve({ message: 'خطأ تحديث' }),
    })
    const updFail = await store.updateSocialPost(99, { content: 'نص مرفوض' })
    expect(updFail).toBeNull()
    expect(store.socialPosts[0].content).toBe('النص الأصلي')
  })

  it('loadSocialAnalytics supports projectId filter and does not trigger unawaited loadSocialPosts race', async () => {
    const loadPostsSpy = vi.spyOn(store, 'loadSocialPosts').mockResolvedValue([])
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        summary: { total_pages: 1, total_posts: 2, last_synced_at: '2026-12-21T10:00:00Z' },
        projects: [{ project_id: 1, project_name: 'مشروع ألف', channels_count: 1 }],
        pages: [],
        posts: [],
      }),
    })

    const data = await store.loadSocialAnalytics('all', null, 1)
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('project_id=1'),
      expect.any(Object)
    )
    expect(data.projects).toHaveLength(1)
    expect(loadPostsSpy).not.toHaveBeenCalled()
  })

  it('logout() resets socialAnalytics, socialLastSyncedAt, socialSummary, and activeSocialProjectFilter', () => {
    store.socialAccounts = [{ id: 1 }]
    store.socialPosts = [{ id: 2 }]
    store.socialLastSyncedAt = '2026-12-21T10:00:00Z'
    store.activeSocialProjectFilter = 1
    store.socialAnalytics = { summary: { total_pages: 3 }, projects: [{ project_id: 1 }], pages: [{ id: 1 }], posts: [{ id: 2 }] }
    store.socialSummary = { total_accounts: 3, total_posts: 5, published_posts: 2, scheduled_posts: 2, draft_posts: 1, failed_posts: 0, by_project: [{ project_id: 1 }] }

    store.logout()

    expect(store.socialAccounts).toEqual([])
    expect(store.socialPosts).toEqual([])
    expect(store.socialLastSyncedAt).toBeNull()
    expect(store.activeSocialProjectFilter).toBe('all')
    expect(store.socialAnalytics.pages).toEqual([])
    expect(store.socialAnalytics.projects).toEqual([])
    expect(store.socialSummary.by_project).toEqual([])
  })

  it('Settings.vue handles social_oauth_callback postMessage and refreshes social settings', async () => {
    store.loadSocialSettings = vi.fn().mockResolvedValue()
    const wrapper = mount(Settings)

    // Switch to social-settings tab
    const socialTabBtn = wrapper.findAll('button').find(b => b.text().includes('إعدادات السوشيال ميديا'))
    await socialTabBtn.trigger('click')

    window.dispatchEvent(new MessageEvent('message', {
      data: {
        type: 'social_oauth_callback',
        success: true,
        platform: 'facebook',
      },
    }))

    await new Promise(r => setTimeout(r, 15))
    await wrapper.vm.$nextTick()

    expect(store.loadSocialSettings).toHaveBeenCalled()
    expect(wrapper.text()).toContain('تم ربط')

    // Error callback
    window.dispatchEvent(new MessageEvent('message', {
      data: {
        type: 'social_oauth_callback',
        success: false,
        platform: 'facebook',
        error: 'تم رفض التصريح',
      },
    }))

    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('تم رفض التصريح')
  })
})
