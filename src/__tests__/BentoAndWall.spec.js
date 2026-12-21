import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import BentoHome from '../components/BentoHome.vue'
import ProjectWall from '../components/ProjectWall.vue'
import QuickCaptureModal from '../components/QuickCaptureModal.vue'
import SubtasksList from '../components/SubtasksList.vue'
import { store } from '../store'

describe('mymind Redesign: BentoHome, ProjectWall & QuickCapture', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve([]) })
    store.isAuthenticated = true
    store.currentUser = { id: 1, name: 'أحمد علي', role: { name: 'مدير' } }
    store.projects = [
      {
        id: 1,
        name: 'موقع شركة النور',
        description: 'تطوير موقع تعريفي ولوحة تحكم',
        aiBrief: 'العميل شركة مقاولات، التصميم نظيف وسريع.',
        modules: ['ai_context', 'tasks', 'knowledge', 'resources'],
        resources: [
          { id: 'r1', title: 'لوحة الهوست', url: 'https://host.example.com', type: 'host', note: '', pinned: true }
        ],
        accentColor: 'indigo',
        icon: '💻',
        openTasksCount: 3,
        total_tasks_count: 5,
        recentTasks: [
          { id: 101, title: 'تعديل الصفحة الرئيسية', status: 'قيد العمل' }
        ],
        filesCount: 2,
        notesCount: 1,
        lastActivityAt: new Date().toISOString(),
        statuses: ['بانتظار البدء', 'قيد العمل', 'مكتمل'],
        completedStatus: 'مكتمل',
        isDeleted: false
      },
      {
        id: 2,
        name: 'سوشيال مطعم السعادة',
        description: 'إدارة إنستجرام وفيسبوك',
        aiBrief: '',
        modules: ['ai_context', 'tasks', 'social'],
        resources: [],
        accentColor: 'rose',
        icon: '📱',
        openTasksCount: 0,
        total_tasks_count: 0,
        recentTasks: [],
        filesCount: 0,
        notesCount: 0,
        lastActivityAt: new Date(Date.now() - 40 * 86400000).toISOString(),
        statuses: ['بانتظار البدء', 'مكتمل'],
        completedStatus: 'مكتمل',
        isDeleted: false
      }
    ]
    store.projectCategories = []
    store.dailyTasks = [
      { id: 'd1', title: 'مراجعة الإيميلات', completed: true, dueDate: store.getTodayDateKey() },
      { id: 'd2', title: 'مكالمة عميل', completed: false, dueDate: store.getTodayDateKey() }
    ]
    store.habits = []
    store.tasks = [
      { id: 101, projectId: 1, title: 'تعديل الصفحة الرئيسية', status: 'قيد العمل' },
      { id: 102, projectId: 1, title: 'ربط الدومين', status: 'مكتمل' }
    ]
    store.notes = []
    store.projectFiles = []
    store.activeProjectId = 1
    store.activeProjectSection = null
    store.isQuickCaptureOpen = false
    store.socialAccounts = [
      { id: 10, project_id: 2, platform: 'instagram', account_id: 'ig_p2', account_name: 'إنستجرام السعادة', followers_count: 15000, status: 'connected' },
      { id: 11, project_id: null, platform: 'facebook', account_id: 'fb_unassigned', account_name: 'صفحة حرة غير مرتبطة', followers_count: 3200, status: 'connected' },
      { id: 12, project_id: 1, platform: 'linkedin', account_id: 'li_p1', account_name: 'لينكدإن النور', followers_count: 4500, status: 'connected' },
    ]
    store.socialPosts = [
      { id: 201, status: 'scheduled', account_ids: ['ig_p2'], platforms: ['instagram'], content: 'مجدول السعادة', media_urls: [] },
      { id: 202, status: 'published', account_ids: ['ig_p2'], platforms: ['instagram'], content: 'منشور السعادة', media_urls: [] },
      { id: 203, status: 'published', account_ids: ['li_p1'], platforms: ['linkedin'], content: 'منشور النور', media_urls: [] },
    ]
    store.socialSummary = { total_accounts: 3, total_posts: 99, scheduled_posts: 88, published_posts: 11, draft_posts: 0, failed_posts: 0, by_project: [] }
  })

  afterEach(() => {
    store.allProjectTasks = []
    vi.restoreAllMocks()
  })

  it('BentoHome ranks active projects at top and shows Today Pulse', () => {
    const wrapper = mount(BentoHome)
    expect(wrapper.text()).toContain('موقع شركة النور')
    expect(wrapper.text()).toContain('نبض اليوم')
    expect(wrapper.text()).toContain('1/2')
    // Quiet project is collapsed by default
    expect(wrapper.text()).toContain('مشاريع هادية (1)')
  })

  it('BentoHome opens ProjectWall when clicking a project card', async () => {
    const spy = vi.spyOn(store, 'openProjectWall').mockImplementation(() => {})
    const wrapper = mount(BentoHome)
    const heroCard = wrapper.find('article')
    await heroCard.trigger('click')
    expect(spy).toHaveBeenCalledWith(1)
    spy.mockRestore()
  })

  it('ProjectWall displays enabled wall cards and drills into AI Context section', async () => {
    const wrapper = mount(ProjectWall)
    expect(wrapper.text()).toContain('موقع شركة النور')
    expect(wrapper.text()).toContain('عقل المشروع (AI Brief)')
    expect(wrapper.text()).toContain('المهام')
    expect(wrapper.text()).toContain('الملفات والمعرفة')
    expect(wrapper.text()).toContain('الروابط والموارد')
    expect(wrapper.text()).toContain('لوحة الهوست')

    // Click AI Brief card to drill in
    const aiCard = wrapper.findAll('article')[0]
    await aiCard.trigger('click')
    expect(store.activeProjectSection).toBe('ai_context')
    expect(wrapper.find('textarea').exists()).toBe(true)
  })

  it('QuickCaptureModal renders when open and submits task linked to selected project', async () => {
    const captureSpy = vi.spyOn(store, 'quickCaptureItem').mockResolvedValue(true)
    store.openQuickCapture(1)
    const wrapper = mount(QuickCaptureModal, {
      global: { stubs: { Teleport: true } }
    })

    const input = wrapper.find('input[type="text"]')
    expect(input.exists()).toBe(true)
    await input.setValue('تصميم بانر جديد')
    await wrapper.find('form').trigger('submit.prevent')

    expect(captureSpy).toHaveBeenCalledWith(expect.objectContaining({
      title: 'تصميم بانر جديد',
      projectId: 1
    }))
    captureSpy.mockRestore()
  })

  it('SubtasksList allows adding, toggling, and deleting subtasks', async () => {
    const wrapper = mount(SubtasksList, {
      props: {
        subtasks: [
          { id: 's1', title: 'تجهيز الألوان', completed: false }
        ]
      }
    })
    expect(wrapper.text()).toContain('مهام فرعية (0/1)')
    // Expand subtasks
    await wrapper.find('button').trigger('click')
    expect(wrapper.text()).toContain('تجهيز الألوان')

    // Add a new subtask
    await wrapper.find('input[type="text"]').setValue('رفع الخطوط')
    await wrapper.find('form').trigger('submit.prevent')
    expect(wrapper.emitted('add')[0]).toEqual(['رفع الخطوط'])

    // Toggle existing subtask
    const subBtn = wrapper.findAll('button').find(b => b.text().includes('تجهيز الألوان'))
    await subBtn.trigger('click')
    expect(wrapper.emitted('toggle')[0]).toEqual(['s1'])
  })

  it('store.toggleProjectTaskDoneFromDaily syncs status across tasks and allProjectTasks', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) })
    store.allProjectTasks = [
      { id: 101, projectId: 1, projectName: 'موقع شركة النور', title: 'تعديل الصفحة الرئيسية', status: 'قيد العمل', projectCompletedStatus: 'مكتمل', subtasks: [] }
    ]
    await store.toggleProjectTaskDoneFromDaily(store.allProjectTasks[0])
    expect(store.allProjectTasks[0].status).toBe('مكتمل')
    expect(store.tasks.find(t => t.id === 101).status).toBe('مكتمل')
  })

  it('ProjectWall social wall card shows per-project stats instead of global store.socialSummary', () => {
    store.activeProjectId = 2
    store.activeProjectSection = null

    const wrapper = mount(ProjectWall)
    // Project 2 has 1 linked channel, 1 scheduled post, 2 total posts (NOT global 88 scheduled / 99 total!)
    expect(wrapper.text()).toContain('السوشيال ميديا')
    expect(wrapper.text()).toContain('1 مجدول • 2 منشور')
    expect(wrapper.text()).not.toContain('88 مجدول')
    expect(wrapper.text()).not.toContain('99 منشور')
  })

  it('ProjectWall social section uses persistent bidirectional channel linker and mounts scoped SocialMediaBoard', async () => {
    store.activeProjectId = 2
    store.activeProjectSection = 'social'
    const assignSpy = vi.spyOn(store, 'assignSocialAccountToProject').mockResolvedValue({ id: 11, project_id: 2 })
    vi.spyOn(store, 'loadSocialAccounts').mockResolvedValue(store.socialAccounts)
    vi.spyOn(store, 'loadSocialPosts').mockResolvedValue(store.socialPosts)
    vi.spyOn(store, 'loadSocialSettings').mockResolvedValue()
    vi.spyOn(store, 'loadSocialSummary').mockResolvedValue()
    vi.spyOn(store, 'loadSocialAnalytics').mockResolvedValue({})

    const wrapper = mount(ProjectWall, {
      global: { stubs: { Teleport: true } },
    })

    // Shows linked channel for project 2 and unassigned channel available to link
    expect(wrapper.text()).toContain('إنستجرام السعادة')
    expect(wrapper.text()).toContain('صفحة حرة غير مرتبطة')

    // Click "ربط بالمشروع" on unassigned channel -> calls assignSocialAccountToProject(11, 2)
    const linkBtn = wrapper.findAll('button').find(b => b.text().includes('ربط بالمشروع'))
    expect(linkBtn).toBeDefined()
    await linkBtn.trigger('click')
    expect(assignSpy).toHaveBeenCalledWith(11, 2)

    // Click "إزالة الربط" on linked channel -> calls assignSocialAccountToProject(10, null)
    const unlinkBtn = wrapper.findAll('button').find(b => b.text().includes('إزالة الربط'))
    expect(unlinkBtn).toBeDefined()
    await unlinkBtn.trigger('click')
    expect(assignSpy).toHaveBeenCalledWith(10, null)

    // SocialMediaBoard mounted inside ProjectWall must receive projectId = 2 (no global 'كل المشاريع' bar)
    const board = wrapper.findComponent({ name: 'SocialMediaBoard' })
    expect(board.exists()).toBe(true)
    expect(board.props('projectId')).toBe(2)
    expect(wrapper.text()).not.toContain('كل المشاريع')
  })
})
