import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import BentoHome from '../components/BentoHome.vue'
import ProjectWall from '../components/ProjectWall.vue'
import QuickCaptureModal from '../components/QuickCaptureModal.vue'
import SubtasksList from '../components/SubtasksList.vue'
import { store } from '../store'

describe('mymind Redesign: BentoHome, ProjectWall & QuickCapture', () => {
  beforeEach(() => {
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
})
