import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AccessCredentialsVault from '../components/AccessCredentialsVault.vue'
import ProjectWall from '../components/ProjectWall.vue'
import { store } from '../store'

describe('AccessCredentialsVault & ProjectWall Access Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    store.token = 'test-token'
    store.isAuthenticated = true
    store.currentUser = { id: 1, name: 'أحمد علي', role: { name: 'مدير' } }
    store.projects = [
      {
        id: 1,
        name: 'موقع شركة النور',
        description: 'تطوير موقع تعريفي',
        aiBrief: '',
        modules: ['ai_context', 'tasks', 'knowledge', 'resources', 'access'],
        resources: [],
        icon: '💻',
        statuses: ['بانتظار البدء', 'مكتمل'],
        completedStatus: 'مكتمل',
        isDeleted: false
      },
      {
        id: 2,
        name: 'متجر الأفق',
        description: 'متجر إلكتروني',
        aiBrief: '',
        modules: ['ai_context', 'tasks', 'access'],
        resources: [],
        icon: '🛒',
        statuses: ['بانتظار البدء', 'مكتمل'],
        completedStatus: 'مكتمل',
        isDeleted: false
      }
    ]
    store.tasks = []
    store.notes = []
    store.projectFiles = []
    store.activeProjectId = 1
    store.activeProjectSection = null
    store.accessCredentials = [
      {
        id: 10,
        user_id: 1,
        project_id: 1,
        title: 'لوحة تحكم Hostinger',
        category: 'hosting',
        url: 'https://hpanel.hostinger.com',
        username: 'alnoor_admin',
        email: 'admin@alnoor.com',
        password: 'SuperSecretPassword!123',
        notes: 'SSH port 65002',
        is_pinned: true,
        project: { id: 1, name: 'موقع شركة النور', icon: '💻' }
      },
      {
        id: 11,
        user_id: 1,
        project_id: null,
        title: 'حساب Cloudflare العام',
        category: 'domain',
        url: 'https://dash.cloudflare.com',
        username: 'cf_master',
        email: 'ops@agency.com',
        password: 'CfSecretValue#99',
        notes: '',
        is_pinned: false,
        project: null
      }
    ]
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders global vault grouped by project and masks passwords by default', () => {
    const wrapper = mount(AccessCredentialsVault)

    expect(wrapper.text()).toContain('خزنة بيانات الوصول')
    expect(wrapper.text()).toContain('موقع شركة النور')
    expect(wrapper.text()).toContain('لوحة تحكم Hostinger')
    expect(wrapper.text()).toContain('حساب Cloudflare العام')

    // Password must be masked by default
    expect(wrapper.text()).not.toContain('SuperSecretPassword!123')
    expect(wrapper.text()).toContain('••••••••••••')
  })

  it('reveals password when clicking the reveal toggle button', async () => {
    const wrapper = mount(AccessCredentialsVault)
    const revealBtn = wrapper.findAll('button').find(b => b.text().includes('إظهار'))
    expect(revealBtn).toBeTruthy()

    await revealBtn.trigger('click')
    expect(wrapper.text()).toContain('SuperSecretPassword!123')

    const hideBtn = wrapper.findAll('button').find(b => b.text().includes('إخفاء'))
    await hideBtn.trigger('click')
    expect(wrapper.text()).not.toContain('SuperSecretPassword!123')
  })

  it('creates a credential from outside vault linked to a project and immediately reflects inside ProjectWall', async () => {
    const createdCredential = {
      id: 99,
      user_id: 1,
      project_id: 2,
      title: 'لوحة تحكم WordPress',
      category: 'website',
      url: 'https://ofoq.shop/wp-admin',
      username: 'wp_owner',
      email: 'owner@ofoq.shop',
      password: 'WpStrong#Password1',
      notes: '',
      is_pinned: false,
      project: { id: 2, name: 'متجر الأفق', icon: '🛒' }
    }

    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/access-credentials')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(createdCredential) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
    })

    const vaultWrapper = mount(AccessCredentialsVault)
    await vaultWrapper.find('[data-test="add-credential-btn"]').trigger('click')

    await vaultWrapper.find('[data-test="credential-project-select"]').setValue('2')
    await vaultWrapper.find('[data-test="credential-title-input"]').setValue('لوحة تحكم WordPress')
    await vaultWrapper.find('form').trigger('submit.prevent')
    await flushPromises()

    // Store immediately reflects the new credential for project 2
    const proj2Creds = store.getProjectAccessCredentials(2)
    expect(proj2Creds).toHaveLength(1)
    expect(proj2Creds[0].title).toBe('لوحة تحكم WordPress')

    // Switching to Project 2's ProjectWall immediately displays the new credential
    store.activeProjectId = 2
    store.activeProjectSection = null
    const wallWrapper = mount(ProjectWall)
    expect(wallWrapper.text()).toContain('بيانات الوصول')
    expect(wallWrapper.text()).toContain('1 حساب وبيانات دخول محفوظة')
    expect(wallWrapper.text()).toContain('لوحة تحكم WordPress')
    wallWrapper.unmount()
    vaultWrapper.unmount()
  })

  it('scopes AccessCredentialsVault to a single project and allows linking unassigned credentials', async () => {
    const linkedCredential = {
      ...store.accessCredentials[1],
      project_id: 1,
      project: { id: 1, name: 'موقع شركة النور', icon: '💻' }
    }
    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/access-credentials')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(linkedCredential) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
    })

    const wrapper = mount(AccessCredentialsVault, {
      props: { projectId: 1 }
    })

    // Only project 1 credentials are shown in the main grid initially
    expect(wrapper.text()).toContain('لوحة تحكم Hostinger')
    expect(wrapper.text()).not.toContain('حساب Cloudflare العام')

    // Open external unassigned linker and link credential #11 to project 1
    const linkerToggle = wrapper.findAll('button').find(b => b.text().includes('ربط من الخارج'))
    expect(linkerToggle).toBeTruthy()
    await linkerToggle.trigger('click')
    expect(wrapper.text()).toContain('حساب Cloudflare العام')

    const linkBtn = wrapper.findAll('button').find(b => b.text().includes('ربط بالمشروع'))
    await linkBtn.trigger('click')
    await flushPromises()

    expect(store.getProjectAccessCredentials(1).map(c => c.id)).toContain(11)
  })
})
