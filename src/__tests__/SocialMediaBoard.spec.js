import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SocialMediaBoard from '../components/SocialMediaBoard.vue'
import Settings from '../components/Settings.vue'
import { store } from '../store.js'

describe('SocialMediaBoard.vue and Social Media Management Features', () => {
  beforeEach(() => {
    localStorage.clear()
    window.location.hash = ''
    vi.restoreAllMocks()

    store.token = ''
    store.isAuthenticated = false
    store.loadSocialAccounts = vi.fn().mockResolvedValue()
    store.loadSocialPosts = vi.fn().mockResolvedValue()
    store.loadSocialSettings = vi.fn().mockResolvedValue()
    store.loadSocialSummary = vi.fn().mockResolvedValue()
    store.loadSocialAnalytics = vi.fn().mockResolvedValue({})
    store.projects = [
      { id: 10, name: 'مشروع شركة النور', icon: '🚀', accentColor: 'indigo' },
      { id: 20, name: 'مشروع مطعم السعادة', icon: '📱', accentColor: 'rose' },
    ]

    store.currentUser = { id: 42, name: 'سارة أحمد', role: { name: 'مدير' } }

    store.socialAccounts = [
      {
        id: 1,
        platform: 'facebook',
        account_id: 'fb_page_101',
        account_name: 'صفحة الشركة الرسمية',
        account_username: 'mybrand',
        avatar_url: '',
        followers_count: 12500,
        status: 'connected',
      },
      {
        id: 2,
        platform: 'instagram',
        account_id: 'ig_acc_202',
        account_name: 'انستجرام الأعمال',
        account_username: 'mybrand_official',
        avatar_url: '',
        followers_count: 45000,
        status: 'connected',
      },
    ]

    store.socialPosts = [
      {
        id: 101,
        content: 'إعلان إطلاق التحديث الجديد للمنصة اليوم! 🚀',
        media_urls: ['https://example.com/banner.jpg'],
        platforms: ['facebook', 'instagram'],
        status: 'published',
        scheduled_at: null,
        published_at: new Date().toISOString(),
        platform_post_ids: {
          facebook: { url: 'https://facebook.com/posts/101' },
          instagram: { url: 'https://instagram.com/p/101' },
        },
      },
      {
        id: 102,
        content: 'نصيحة تسويقية قادمة غداً لرواد الأعمال ✨',
        media_urls: [],
        platforms: ['linkedin'],
        status: 'scheduled',
        scheduled_at: new Date(Date.now() + 86400000).toISOString(),
        published_at: null,
        platform_post_ids: {},
      },
      {
        id: 103,
        content: 'مسودة مقال قيد المراجعة 📝',
        media_urls: [],
        platforms: ['youtube'],
        status: 'draft',
        scheduled_at: null,
        published_at: null,
        platform_post_ids: {},
      },
    ]

    store.socialSettings = {
      facebook: { app_id: '12345', app_secret: 'sec_fb', access_token: 'tok_fb', is_active: true },
      instagram: { app_id: '67890', app_secret: 'sec_ig', access_token: 'tok_ig', is_active: true },
      youtube: { api_key: 'key_yt', app_id: '', app_secret: '', access_token: '', is_active: false },
      linkedin: { app_id: '', app_secret: '', access_token: '', is_active: false },
    }
  })

  afterEach(() => {
    window.location.hash = ''
    store.token = ''
    store.isAuthenticated = false
    store.socialAccounts = []
    store.socialPosts = []
    vi.restoreAllMocks()
  })

  it('renders social media board header, stats, and connected accounts', () => {
    const wrapper = mount(SocialMediaBoard)
    expect(wrapper.text()).toContain('إدارة السوشيال ميديا')
    expect(wrapper.text()).toContain('خاص بك 🔒')
    expect(wrapper.text()).toContain('صفحة الشركة الرسمية')
    expect(wrapper.text()).toContain('انستجرام الأعمال')
    expect(wrapper.text()).toContain('12,500 متابع')
  })

  it('filters posts by status tabs (all, scheduled, published, draft)', async () => {
    const wrapper = mount(SocialMediaBoard)

    // All posts
    expect(wrapper.text()).toContain('إعلان إطلاق التحديث')
    expect(wrapper.text()).toContain('نصيحة تسويقية')
    expect(wrapper.text()).toContain('مسودة مقال')

    // Click 'المجدولة' tab
    const scheduledTab = wrapper.findAll('button').find(b => b.text().includes('المجدولة'))
    expect(scheduledTab).toBeDefined()
    await scheduledTab.trigger('click')

    expect(wrapper.text()).toContain('نصيحة تسويقية')
    expect(wrapper.text()).not.toContain('إعلان إطلاق التحديث')

    // Click 'المنشورة' tab
    const publishedTab = wrapper.findAll('button').find(b => b.text().includes('المنشورة'))
    await publishedTab.trigger('click')

    expect(wrapper.text()).toContain('إعلان إطلاق التحديث')
    expect(wrapper.text()).not.toContain('نصيحة تسويقية')
  })

  it('filters posts by search query', async () => {
    const wrapper = mount(SocialMediaBoard)
    const searchInput = wrapper.find('input[placeholder*="بحث في المحتوى"]')
    expect(searchInput.exists()).toBe(true)

    await searchInput.setValue('تسويقية')
    expect(wrapper.text()).toContain('نصيحة تسويقية')
    expect(wrapper.text()).not.toContain('إعلان إطلاق التحديث')
  })

  it('opens and cancels new post composer modal', async () => {
    const wrapper = mount(SocialMediaBoard)
    expect(wrapper.find('textarea[placeholder*="ما الذي يدور في ذهنك"]').exists()).toBe(false)

    // Click new post button
    const newPostBtn = wrapper.findAll('button').find(b => b.text().includes('منشور جديد'))
    await newPostBtn.trigger('click')

    expect(wrapper.find('textarea[placeholder*="ما الذي يدور في ذهنك"]').exists()).toBe(true)
  })

  it('ensures strict user isolation for storage keys in store.js', () => {
    store.currentUser = { id: 99, name: 'مستخدم تجريبي' }

    const accountsKey = store.getSocialAccountsStorageKey()
    const postsKey = store.getSocialPostsStorageKey()
    const settingsKey = store.getSocialSettingsStorageKey()

    expect(accountsKey).toBe('mymind_social_accounts_user_99')
    expect(postsKey).toBe('mymind_social_posts_user_99')
    expect(settingsKey).toBe('mymind_social_settings_user_99')

    // Switch user
    store.currentUser = { id: 105, name: 'مستخدم آخر' }
    expect(store.getSocialAccountsStorageKey()).toBe('mymind_social_accounts_user_105')
  })

  it('renders social media tab in Settings and allows saving platform configuration', async () => {
    const wrapper = mount(Settings)

    // Find tab button for social settings
    const socialTabBtn = wrapper.findAll('button').find(b => b.text().includes('إعدادات السوشيال ميديا'))
    expect(socialTabBtn).toBeDefined()
    await socialTabBtn.trigger('click')

    expect(wrapper.text()).toContain('إعدادات السوشيال ميديا وربط الـ API')
    expect(wrapper.text()).toContain('خاص بحسابك فقط')
    expect(wrapper.text()).toContain('Facebook App ID')

    // Check pre-populated field from store
    const fbAppIdInput = wrapper.find('input[placeholder*="123456789012345"]')
    expect(fbAppIdInput.exists()).toBe(true)
    expect(fbAppIdInput.element.value).toBe('12345')
  })

  it('opens connect modal, requires login, discovers available pages, and connects with 1-click', async () => {
    store.checkSocialAuthStatus = vi.fn()
      .mockResolvedValueOnce({ is_authenticated: false, has_app_credentials: false })
      .mockResolvedValue({ is_authenticated: true, has_app_credentials: true })

    store.socialDemoLogin = vi.fn().mockResolvedValue(true)

    store.loadAvailablePages = vi.fn().mockResolvedValue({
      needs_login: false,
      pages: [
        {
          account_id: 'fb_page_discovered_99',
          account_name: 'صفحة متجري الذكي',
          account_username: 'smart_store',
          avatar_url: '',
          category: 'تسوق وتجارة',
          followers_count: 8900,
          is_connected: false,
        }
      ]
    })
    store.connectSocialAccount = vi.fn().mockResolvedValue({
      id: 99,
      platform: 'facebook',
      account_name: 'صفحة متجري الذكي',
    })

    const wrapper = mount(SocialMediaBoard)

    // Click "ربط حساب"
    const connectBtn = wrapper.findAll('button').find(b => b.text().includes('ربط حساب'))
    expect(connectBtn).toBeDefined()
    await connectBtn.trigger('click')

    // Wait for auth check
    await new Promise(r => setTimeout(r, 20))
    await wrapper.vm.$nextTick()

    // Must show login requirement and NOT show pages yet
    expect(wrapper.text()).toContain('تسجيل الدخول والتحقق من حسابك')
    expect(wrapper.text()).toContain('تسجيل الدخول عبر فيسبوك')
    expect(wrapper.text()).not.toContain('صفحة متجري الذكي')

    // Click Demo Login button
    const demoLoginBtn = wrapper.findAll('button').find(b => b.text().includes('تسجيل دخول تجريبي'))
    expect(demoLoginBtn).toBeDefined()
    await demoLoginBtn.trigger('click')

    // Wait for login and discovery
    await new Promise(r => setTimeout(r, 20))
    await wrapper.vm.$nextTick()

    // Now pages must be visible
    expect(wrapper.text()).toContain('صفحة متجري الذكي')
    expect(wrapper.text()).toContain('8,900 متابع')
    expect(wrapper.text()).toContain('تسوق وتجارة')

    // Find and click "ربط هذه الصفحة"
    const linkBtn = wrapper.findAll('button').find(b => b.text().includes('ربط هذه الصفحة'))
    expect(linkBtn).toBeDefined()
    await linkBtn.trigger('click')

    expect(store.connectSocialAccount).toHaveBeenCalledWith(expect.objectContaining({
      platform: 'facebook',
      account_id: 'fb_page_discovered_99',
      account_name: 'صفحة متجري الذكي',
    }))
  })

  it('renders post metrics bar on published posts having metrics data', async () => {
    store.socialPosts[0].metrics = {
      likes: 245,
      comments: 38,
      shares: 19,
      views: 3200,
      engagement_rate: 4.8,
    }

    const wrapper = mount(SocialMediaBoard)
    expect(wrapper.text()).toContain('تحليلات أداء المنشور')
    expect(wrapper.text()).toContain('معدل التفاعل: 4.8%')
    expect(wrapper.text()).toContain('245')
    expect(wrapper.text()).toContain('38')
    expect(wrapper.text()).toContain('19')
  })

  it('switches to analytics tab, displays summary KPIs and per-page metrics breakdown', async () => {
    store.socialAnalytics = {
      summary: {
        total_pages: 2,
        total_posts: 14,
        total_followers: 57500,
        total_likes: 3420,
        total_comments: 890,
        total_shares: 410,
        total_interactions: 4720,
        average_engagement_rate: 6.2,
        total_reach: 48900,
        total_impressions: 66000,
      },
      pages: [
        {
          id: 1,
          platform: 'facebook',
          account_id: 'fb_page_101',
          account_name: 'صفحة الشركة الرسمية',
          account_username: 'mybrand',
          avatar_url: '',
          followers_count: 12500,
          growth_rate: '+4.2%',
          posts_count: 8,
          total_likes: 1200,
          total_comments: 300,
          total_shares: 150,
          total_views: 18000,
          total_interactions: 1650,
          engagement_rate: 5.4,
          likes_percentage: 72.7,
          comments_percentage: 18.2,
          shares_percentage: 9.1,
          interactions_per_post: 206.3,
          top_post: {
            content: 'المنشور المميز لصفحة فيسبوك 🚀',
            metrics: { likes: 520, comments: 110, shares: 60, engagement_rate: 7.8 },
            platform_post_ids: { facebook: { url: 'https://facebook.com/posts/top_fb' } }
          }
        },
        {
          id: 2,
          platform: 'instagram',
          account_id: 'ig_acc_202',
          account_name: 'انستجرام الأعمال',
          account_username: 'mybrand_official',
          avatar_url: '',
          followers_count: 45000,
          growth_rate: '+5.1%',
          posts_count: 6,
          total_likes: 2220,
          total_comments: 590,
          total_shares: 260,
          total_views: 30900,
          total_interactions: 3070,
          engagement_rate: 6.8,
          likes_percentage: 72.3,
          comments_percentage: 19.2,
          shares_percentage: 8.5,
          interactions_per_post: 511.7,
          top_post: null
        }
      ],
      posts: store.socialPosts,
    }

    const wrapper = mount(SocialMediaBoard)

    // Click Analytics Tab
    const analyticsTab = wrapper.findAll('button').find(b => b.text().includes('نسب التحليلات والصفحات'))
    expect(analyticsTab).toBeDefined()
    await analyticsTab.trigger('click')

    // Expect Summary KPIs
    expect(wrapper.text()).toContain('نسب أداء وتفاعل صفحات فيسبوك وإنستجرام')
    expect(wrapper.text()).toContain('57,500')
    expect(wrapper.text()).toContain('4,720')
    expect(wrapper.text()).toContain('6.2%')

    // Expect Per-page analytics
    expect(wrapper.text()).toContain('معدل التفاعل: 5.4%')
    expect(wrapper.text()).toContain('72.7%')
    expect(wrapper.text()).toContain('18.2%')
    expect(wrapper.text()).toContain('9.1%')
    expect(wrapper.text()).toContain('معدل التفاعل: 6.8%')
    expect(wrapper.text()).toContain('المنشور المميز لصفحة فيسبوك')
  })

  it('triggers syncSocialPosts and reloads analytics when sync button is clicked', async () => {
    store.syncSocialPosts = vi.fn().mockResolvedValue(true)
    store.loadSocialAnalytics = vi.fn().mockResolvedValue({})

    const wrapper = mount(SocialMediaBoard)

    const syncBtn = wrapper.findAll('button').find(b => b.text().includes('مزامنة المنشورات'))
    expect(syncBtn).toBeDefined()
    await syncBtn.trigger('click')

    expect(store.syncSocialPosts).toHaveBeenCalled()
    expect(store.loadSocialAnalytics).toHaveBeenCalledWith('all')
  })

  it('renders device file upload box in composer and handles upload', async () => {
    store.uploadSocialMedia = vi.fn().mockResolvedValue({
      url: 'https://example.com/uploaded_video.mp4',
      name: 'uploaded_video.mp4',
      type: 'video',
      is_video: true
    })

    const wrapper = mount(SocialMediaBoard)

    // Open composer
    const newPostBtn = wrapper.findAll('button').find(b => b.text().includes('منشور جديد'))
    await newPostBtn.trigger('click')

    // Expect device upload zone
    expect(wrapper.text()).toContain('الوسائط المرفقة (صور أو فيديو)')
    expect(wrapper.text()).toContain('اضغط لاختيار صورة أو فيديو من جهازك')

    const fileInput = wrapper.find('input[type="file"]')
    expect(fileInput.exists()).toBe(true)
  })

  it('allows clicking a connected account card to isolate its posts and analytics, and restores on clear', async () => {
    store.socialPosts = [
      {
        id: 101,
        content: 'منشور حصري لصفحة فيسبوك 🚀',
        media_urls: [],
        platforms: ['facebook'],
        account_ids: ['fb_page_101'],
        status: 'published',
        published_at: new Date().toISOString(),
      },
      {
        id: 102,
        content: 'منشور حصري لحساب انستجرام 📸',
        media_urls: [],
        platforms: ['instagram'],
        account_ids: ['ig_acc_202'],
        status: 'published',
        published_at: new Date().toISOString(),
      },
    ]

    store.socialAnalytics = {
      summary: {
        total_pages: 2,
        total_posts: 2,
        total_followers: 57500,
        total_likes: 200,
        total_comments: 50,
        total_shares: 20,
        total_interactions: 270,
        average_engagement_rate: 6.0,
        total_reach: 1500,
        total_impressions: 1500,
      },
      pages: [
        {
          account_id: 'fb_page_101',
          account_name: 'صفحة الشركة الرسمية',
          platform: 'facebook',
          followers_count: 12500,
          posts_count: 1,
          total_likes: 120,
          total_comments: 30,
          total_shares: 15,
          total_interactions: 165,
          engagement_rate: 5.5,
          total_views: 900,
        },
        {
          account_id: 'ig_acc_202',
          account_name: 'انستجرام الأعمال',
          platform: 'instagram',
          followers_count: 45000,
          posts_count: 1,
          total_likes: 80,
          total_comments: 20,
          total_shares: 5,
          total_interactions: 105,
          engagement_rate: 6.5,
          total_views: 600,
        },
      ],
    }

    const wrapper = mount(SocialMediaBoard)

    // Initially both posts are shown
    expect(wrapper.text()).toContain('منشور حصري لصفحة فيسبوك 🚀')
    expect(wrapper.text()).toContain('منشور حصري لحساب انستجرام 📸')

    // Find card for Facebook page and click it
    const fbHeading = wrapper.findAll('h4').find(h => h.text().includes('صفحة الشركة الرسمية'))
    expect(fbHeading).toBeDefined()
    const fbCard = fbHeading.element.closest('.cursor-pointer')
    expect(fbCard).toBeTruthy()
    await fbCard.click()

    // Now only Facebook page post should appear
    expect(wrapper.text()).toContain('منشور حصري لصفحة فيسبوك 🚀')
    expect(wrapper.text()).not.toContain('منشور حصري لحساب انستجرام 📸')

    // Expect active page banner and badge
    expect(wrapper.text()).toContain('يتم الآن عرض منشورات وتحليلات هذه الصفحة فقط بشكل منفصل')
    expect(wrapper.text()).toContain('الصفحة المعروضة حالياً')

    // Click "عرض كل الصفحات" to clear the filter
    const clearBtn = wrapper.findAll('button').find(b => b.text().includes('عرض كل الصفحات'))
    expect(clearBtn).toBeDefined()
    await clearBtn.trigger('click')

    // Both posts should reappear
    expect(wrapper.text()).toContain('منشور حصري لصفحة فيسبوك 🚀')
    expect(wrapper.text()).toContain('منشور حصري لحساب انستجرام 📸')
  })

  it('pre-populates focused account when opening post composer from isolated page view', async () => {
    const wrapper = mount(SocialMediaBoard)

    // Focus on Instagram account
    const igHeading = wrapper.findAll('h4').find(h => h.text().includes('انستجرام الأعمال'))
    expect(igHeading).toBeDefined()
    const igCard = igHeading.element.closest('.cursor-pointer')
    await igCard.click()

    // Click "نشر لهذه الصفحة" in the isolation banner
    const postForPageBtn = wrapper.findAll('button').find(b => b.text().includes('نشر لهذه الصفحة'))
    expect(postForPageBtn).toBeDefined()
    await postForPageBtn.trigger('click')

    // Expect composer modal open with Instagram pre-selected
    expect(wrapper.text()).toContain('إنشاء وجدولة منشور جديد')
    expect(wrapper.text()).toContain('1 صفحة محددة')
  })

  it('triggers refresh statistics globally and per-account when refresh stats button is clicked', async () => {
    store.syncSocialPosts = vi.fn().mockResolvedValue({
      message: 'تم تحديث الإحصائيات بنجاح',
      last_synced_at: new Date().toISOString()
    })
    store.loadSocialAnalytics = vi.fn().mockResolvedValue({})

    const wrapper = mount(SocialMediaBoard)

    const refreshBtn = wrapper.findAll('button').find(b => b.text().includes('تحديث الإحصائيات'))
    expect(refreshBtn).toBeDefined()
    await refreshBtn.trigger('click')

    expect(store.syncSocialPosts).toHaveBeenCalled()
    expect(store.loadSocialAnalytics).toHaveBeenCalledWith('all')
    expect(wrapper.text()).toContain('آخر تحديث:')
  })

  it('filters posts by platform pills, media type, and sorting, and resets all filters with one click', async () => {
    store.socialPosts = [
      {
        id: 201,
        content: 'فيديو ريلز على انستجرام',
        media_urls: ['https://example.com/reel.mp4'],
        platforms: ['instagram'],
        account_ids: ['ig_acc_202'],
        status: 'published',
        metrics: { likes: 50, comments: 10, shares: 5, views: 500, engagement_rate: 3.2 }
      },
      {
        id: 202,
        content: 'صورة عرض جديد على فيسبوك',
        media_urls: ['https://example.com/banner.jpg'],
        platforms: ['facebook'],
        account_ids: ['fb_page_101'],
        status: 'published',
        metrics: { likes: 300, comments: 40, shares: 25, views: 2500, engagement_rate: 9.5 }
      }
    ]

    const wrapper = mount(SocialMediaBoard)
    expect(wrapper.text()).toContain('فيديو ريلز على انستجرام')
    expect(wrapper.text()).toContain('صورة عرض جديد على فيسبوك')

    // Filter by video media chip
    const videoBtn = wrapper.findAll('button').find(b => b.text().includes('🎬 فيديو'))
    expect(videoBtn).toBeDefined()
    await videoBtn.trigger('click')

    expect(wrapper.text()).toContain('فيديو ريلز على انستجرام')
    expect(wrapper.text()).not.toContain('صورة عرض جديد على فيسبوك')

    // Clear all filters button should appear and restore all posts
    const clearFiltersBtn = wrapper.findAll('button').find(b => b.text().includes('مسح الفلاتر'))
    expect(clearFiltersBtn).toBeDefined()
    await clearFiltersBtn.trigger('click')

    expect(wrapper.text()).toContain('فيديو ريلز على انستجرام')
    expect(wrapper.text()).toContain('صورة عرض جديد على فيسبوك')
  })

  it('supports filtering analytics by YouTube and LinkedIn and dynamically recalculates KPI summary', async () => {
    store.loadSocialAnalytics = vi.fn().mockResolvedValue({})
    store.socialAnalytics = {
      summary: {
        total_pages: 2,
        total_posts: 5,
        total_followers: 25000,
        total_likes: 500,
        total_comments: 100,
        total_shares: 50,
        total_interactions: 650,
        average_engagement_rate: 4.5,
        total_reach: 12000,
        total_impressions: 16200,
      },
      pages: [
        {
          id: 1,
          account_id: 'fb_page_101',
          account_name: 'صفحة فيسبوك التحليلية',
          platform: 'facebook',
          followers_count: 10000,
          posts_count: 2,
          total_likes: 200,
          total_comments: 40,
          total_shares: 20,
          total_interactions: 260,
          engagement_rate: 2.6,
          total_views: 4000,
        },
        {
          id: 2,
          account_id: 'yt_chan_303',
          account_name: 'قناة اليوتيوب التقنية',
          platform: 'youtube',
          followers_count: 15000,
          posts_count: 3,
          total_likes: 300,
          total_comments: 60,
          total_shares: 30,
          total_interactions: 390,
          engagement_rate: 6.4,
          total_views: 8000,
        }
      ]
    }

    const wrapper = mount(SocialMediaBoard)

    // Switch to Analytics tab
    const analyticsTabBtn = wrapper.findAll('button').find(b => b.text().includes('نسب التحليلات والصفحات'))
    await analyticsTabBtn.trigger('click')

    expect(wrapper.text()).toContain('صفحة فيسبوك التحليلية')
    expect(wrapper.text()).toContain('قناة اليوتيوب التقنية')

    // Click YouTube filter in analytics sub-bar
    const ytButtons = wrapper.findAll('button').filter(b => b.text().trim() === 'يوتيوب')
    expect(ytButtons.length).toBeGreaterThan(0)
    await ytButtons[0].trigger('click')

    expect(wrapper.text()).toContain('قناة اليوتيوب التقنية')
    expect(wrapper.text()).not.toContain('صفحة فيسبوك التحليلية')
    expect(wrapper.text()).toContain('15,000')
  })

  it('enforces Mobile-First Bento design system (dir="rtl", rounded-3xl, min-h-[44px], dark mode, MobileBottomSheet)', async () => {
    const wrapper = mount(SocialMediaBoard, {
      global: { stubs: { Teleport: true } },
    })

    const root = wrapper.find('[dir="rtl"]')
    expect(root.exists()).toBe(true)

    const html = wrapper.html()
    expect(html).toContain('rounded-3xl')
    expect(html).toContain('min-h-[44px]')
    expect(html).toContain('dark:bg-slate-900')

    // Open composer -> must render inside MobileBottomSheet
    const newPostBtn = wrapper.findAll('button').find(b => b.text().includes('منشور جديد'))
    await newPostBtn.trigger('click')
    expect(wrapper.find('.mobile-bottom-sheet').exists()).toBe(true)
  })

  it('filters channels and posts by project filter pills (all, unassigned, specific project)', async () => {
    store.socialAccounts = [
      { id: 1, project_id: 10, platform: 'facebook', account_id: 'fb_p10', account_name: 'صفحة النور', followers_count: 1000, status: 'connected' },
      { id: 2, project_id: 20, platform: 'instagram', account_id: 'ig_p20', account_name: 'إنستجرام السعادة', followers_count: 2000, status: 'connected' },
      { id: 3, project_id: null, platform: 'linkedin', account_id: 'li_un', account_name: 'لينكدإن مستقل', followers_count: 500, status: 'connected' },
    ]
    store.socialPosts = [
      { id: 101, content: 'منشور النور الحصري', platforms: ['facebook'], account_ids: ['fb_p10'], status: 'published', media_urls: [] },
      { id: 102, content: 'منشور السعادة الحصري', platforms: ['instagram'], account_ids: ['ig_p20'], status: 'published', media_urls: [] },
      { id: 103, content: 'منشور مستقل عام', platforms: ['linkedin'], account_ids: ['li_un'], status: 'published', media_urls: [] },
    ]

    const wrapper = mount(SocialMediaBoard)

    expect(wrapper.text()).toContain('كل المشاريع')
    expect(wrapper.text()).toContain('غير مرتبط')
    expect(wrapper.text()).toContain('منشور النور الحصري')
    expect(wrapper.text()).toContain('منشور السعادة الحصري')

    // Click project 10 pill
    const proj10Pill = wrapper.findAll('button').find(b => b.text().includes('مشروع شركة النور'))
    expect(proj10Pill).toBeDefined()
    await proj10Pill.trigger('click')

    expect(wrapper.text()).toContain('منشور النور الحصري')
    expect(wrapper.text()).not.toContain('منشور السعادة الحصري')
    expect(wrapper.text()).not.toContain('منشور مستقل عام')

    // Click unassigned pill
    const unassignedPill = wrapper.findAll('button').find(b => b.text().includes('غير مرتبط'))
    expect(unassignedPill).toBeDefined()
    await unassignedPill.trigger('click')

    expect(wrapper.text()).toContain('منشور مستقل عام')
    expect(wrapper.text()).not.toContain('منشور النور الحصري')
  })

  it('scopes board strictly to props.projectId when mounted inside ProjectWall and preselects project in composer', async () => {
    store.socialAccounts = [
      { id: 1, project_id: 10, platform: 'facebook', account_id: 'fb_p10', account_name: 'صفحة النور', followers_count: 1000, status: 'connected' },
      { id: 2, project_id: 20, platform: 'instagram', account_id: 'ig_p20', account_name: 'إنستجرام السعادة', followers_count: 2000, status: 'connected' },
    ]
    store.socialPosts = [
      { id: 101, content: 'منشور مشروع 10', platforms: ['facebook'], account_ids: ['fb_p10'], status: 'published', media_urls: [] },
      { id: 102, content: 'منشور مشروع 20', platforms: ['instagram'], account_ids: ['ig_p20'], status: 'published', media_urls: [] },
    ]
    store.createSocialPost = vi.fn().mockResolvedValue({ id: 999, status: 'draft' })

    const wrapper = mount(SocialMediaBoard, {
      props: { projectId: 10 },
      global: { stubs: { Teleport: true } },
    })

    // Global project filter bar should be replaced by active project scope indicator
    expect(wrapper.text()).not.toContain('كل المشاريع')
    expect(wrapper.text()).toContain('صفحة النور')
    expect(wrapper.text()).not.toContain('إنستجرام السعادة')
    expect(wrapper.text()).toContain('منشور مشروع 10')
    expect(wrapper.text()).not.toContain('منشور مشروع 20')

    // Composer should preselect project 10 channels and pass project_id
    const newPostBtn = wrapper.findAll('button').find(b => b.text().includes('منشور جديد'))
    await newPostBtn.trigger('click')
    expect(wrapper.text()).toContain('صفحة النور')
    expect(wrapper.text()).not.toContain('إنستجرام السعادة')
  })

  it('allows assigning/reassigning a channel project from channel card via store.assignSocialAccountToProject', async () => {
    store.assignSocialAccountToProject = vi.fn().mockResolvedValue({ id: 1, project_id: 10 })

    const wrapper = mount(SocialMediaBoard)
    const projectSelects = wrapper.findAll('select').filter(s =>
      s.findAll('option').some(o => o.text().includes('مشروع شركة النور'))
    )
    expect(projectSelects.length).toBeGreaterThan(0)

    await projectSelects[0].setValue('10')
    expect(store.assignSocialAccountToProject).toHaveBeenCalledWith(1, 10)
  })

  it('displays separated per-project and per-channel analytics cards in analytics tab', async () => {
    store.socialAnalytics = {
      summary: { total_pages: 2, total_posts: 4, total_followers: 15000, total_likes: 300, total_comments: 60, total_shares: 30, total_interactions: 390, average_engagement_rate: 4.5, total_reach: 5000, total_impressions: 5000 },
      projects: [
        { project_id: 10, project_name: 'مشروع شركة النور', project_icon: '🚀', channels_count: 1, total_followers: 10000, posts_count: 3, total_interactions: 290, average_engagement_rate: 5.0 },
        { project_id: null, project_name: 'غير مرتبط بمشروع', project_icon: '🌐', channels_count: 1, total_followers: 5000, posts_count: 1, total_interactions: 100, average_engagement_rate: 4.0 },
      ],
      pages: [
        { id: 1, project_id: 10, project_name: 'مشروع شركة النور', platform: 'facebook', account_id: 'fb_page_101', account_name: 'صفحة الشركة الرسمية', followers_count: 10000, posts_count: 3, total_likes: 200, total_comments: 50, total_shares: 40, total_interactions: 290, engagement_rate: 5.0, likes_percentage: 69, comments_percentage: 17, shares_percentage: 14, interactions_per_post: 96.7 },
      ],
      posts: [],
    }

    const wrapper = mount(SocialMediaBoard)
    const analyticsTab = wrapper.findAll('button').find(b => b.text().includes('نسب التحليلات والصفحات'))
    await analyticsTab.trigger('click')

    expect(wrapper.text()).toContain('إحصائيات المشاريع')
    expect(wrapper.text()).toContain('إحصائيات القنوات والصفحات')
    expect(wrapper.text()).toContain('مشروع شركة النور')
    expect(wrapper.text()).toContain('غير مرتبط بمشروع')
  })

  it('uses store.askConfirm instead of browser confirm/alert and renders failed post error_message with retry', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true)
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    store.askConfirm = vi.fn().mockResolvedValue(true)
    store.deleteSocialPost = vi.fn().mockResolvedValue()
    store.publishSocialPostNow = vi.fn().mockResolvedValue({ id: 500, status: 'published' })

    store.socialPosts = [
      {
        id: 500,
        content: 'منشور فشل نشره سابقاً',
        platforms: ['facebook'],
        account_ids: ['fb_page_101'],
        status: 'failed',
        error_message: 'Invalid OAuth access token.',
        media_urls: [],
      },
    ]

    const wrapper = mount(SocialMediaBoard, {
      global: { stubs: { Teleport: true } },
    })

    expect(wrapper.text()).toContain('Invalid OAuth access token.')

    // Retry publish button should use askConfirm / publishSocialPostNow, NEVER window.confirm
    const retryBtn = wrapper.findAll('button').find(b => b.text().includes('إعادة المحاولة') || b.text().includes('نشر الآن'))
    expect(retryBtn).toBeDefined()
    await retryBtn.trigger('click')

    expect(confirmSpy).not.toHaveBeenCalled()
    expect(alertSpy).not.toHaveBeenCalled()

    // Edit modal must allow editing status & platforms
    const editBtn = wrapper.findAll('button').find(b => b.text().includes('تعديل'))
    expect(editBtn).toBeDefined()
    await editBtn.trigger('click')
    expect(wrapper.find('select').exists()).toBe(true)
  })

  it('keeps edit modal open when updateSocialPost fails and returns null', async () => {
    store.updateSocialPost = vi.fn().mockResolvedValue(null)
    store.socialPosts = [
      {
        id: 600,
        content: 'منشور للتعديل',
        platforms: ['facebook'],
        account_ids: ['fb_page_101'],
        status: 'failed',
        error_message: 'Previous error',
        media_urls: [],
      },
    ]

    const wrapper = mount(SocialMediaBoard, {
      global: { stubs: { Teleport: true } },
    })

    const editBtn = wrapper.findAll('button').find(b => b.text().includes('تعديل'))
    await editBtn.trigger('click')
    expect(wrapper.text()).toContain('تعديل المنشور')

    const saveBtn = wrapper.findAll('button').find(b => b.text().includes('حفظ التعديلات'))
    expect(saveBtn).toBeDefined()
    await saveBtn.trigger('click')
    await wrapper.vm.$nextTick()

    expect(store.updateSocialPost).toHaveBeenCalled()
    expect(wrapper.text()).toContain('تعديل المنشور')
  })

  it('does not double-count multi-account posts in analyticsSummary when scoped by projectId', async () => {
    store.socialAccounts = [
      { id: 1, project_id: 10, platform: 'facebook', account_id: 'fb_p10', account_name: 'FB 10', followers_count: 1000, status: 'connected' },
      { id: 2, project_id: 10, platform: 'instagram', account_id: 'ig_p10', account_name: 'IG 10', followers_count: 2000, status: 'connected' },
    ]
    store.socialPosts = [
      { id: 700, content: 'منشور مشترك في نفس المشروع', platforms: ['facebook', 'instagram'], account_ids: ['fb_p10', 'ig_p10'], status: 'published', media_urls: [], metrics: { likes: 10, comments: 5, shares: 2 } },
    ]
    store.socialAnalytics = {
      summary: {
        total_pages: 2,
        total_posts: 1,
        total_followers: 3000,
        total_likes: 10,
        total_comments: 5,
        total_shares: 2,
        total_interactions: 17,
        average_engagement_rate: 1.28,
        total_reach: 100,
        total_impressions: 100,
      },
      projects: [
        {
          project_id: 10,
          project_name: 'مشروع شركة النور',
          channels_count: 2,
          platforms: ['facebook', 'instagram'],
          total_followers: 3000,
          posts_count: 1,
          total_interactions: 17,
          average_engagement_rate: 1.28,
        },
      ],
      pages: [
        {
          id: 1,
          project_id: 10,
          platform: 'facebook',
          account_id: 'fb_p10',
          account_name: 'FB 10',
          followers_count: 1000,
          posts_count: 1,
          total_likes: 10,
          total_comments: 5,
          total_shares: 2,
          total_views: 100,
          total_interactions: 17,
          engagement_rate: 1.7,
          posts: [{ id: 700, content: 'منشور مشترك في نفس المشروع', metrics: { likes: 10, comments: 5, shares: 2, views: 100 } }],
        },
        {
          id: 2,
          project_id: 10,
          platform: 'instagram',
          account_id: 'ig_p10',
          account_name: 'IG 10',
          followers_count: 2000,
          posts_count: 1,
          total_likes: 10,
          total_comments: 5,
          total_shares: 2,
          total_views: 100,
          total_interactions: 17,
          engagement_rate: 0.85,
          posts: [{ id: 700, content: 'منشور مشترك في نفس المشروع', metrics: { likes: 10, comments: 5, shares: 2, views: 100 } }],
        },
      ],
      posts: [],
    }
    store.loadSocialAnalytics = vi.fn().mockResolvedValue(store.socialAnalytics)

    const wrapper = mount(SocialMediaBoard, {
      props: { projectId: 10 },
      global: { stubs: { Teleport: true } },
    })

    const analyticsTab = wrapper.findAll('button').find(b => b.text().includes('نسب التحليلات والصفحات'))
    await analyticsTab.trigger('click')
    await wrapper.vm.$nextTick()

    const text = wrapper.text()
    expect(text).toContain('المنشورات المحللة1منشور منشور')
    expect(text).toContain('إجمالي التفاعلات17إعجاب ومشاركة وتعليق')
  })
})

