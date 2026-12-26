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
        category: 'website',
        url: 'https://hpanel.hostinger.com',
        username: 'alnoor_admin',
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
        category: 'website',
        url: 'https://dash.cloudflare.com',
        username: 'cf_master',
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

  it('renders global vault with zero dropdown selects, masks passwords, and supports 1-click open & copy', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      writable: true,
      configurable: true
    })

    const wrapper = mount(AccessCredentialsVault)

    // No <select> dropdowns anywhere
    expect(wrapper.findAll('select')).toHaveLength(0)

    expect(wrapper.text()).toContain('خزنة بيانات الوصول')
    expect(wrapper.text()).toContain('موقع شركة النور')
    expect(wrapper.text()).toContain('لوحة تحكم Hostinger')

    // Password masked by default
    expect(wrapper.text()).not.toContain('SuperSecretPassword!123')
    expect(wrapper.text()).toContain('••••••••••••')

    // 1-click link open
    const linkEl = wrapper.find('[data-test="credential-link-open"]')
    expect(linkEl.attributes('href')).toBe('https://hpanel.hostinger.com')
    expect(linkEl.attributes('target')).toBe('_blank')

    // 1-click copy for URL, Username, and Password
    await wrapper.find('[data-test="copy-url-btn"]').trigger('click')
    expect(writeText).toHaveBeenCalledWith('https://hpanel.hostinger.com')

    await wrapper.find('[data-test="copy-username-btn"]').trigger('click')
    expect(writeText).toHaveBeenCalledWith('alnoor_admin')

    await wrapper.find('[data-test="copy-password-btn"]').trigger('click')
    expect(writeText).toHaveBeenCalledWith('SuperSecretPassword!123')

    wrapper.unmount()
  })

  it('reveals and hides password on toggle', async () => {
    const wrapper = mount(AccessCredentialsVault)
    const revealBtn = wrapper.findAll('button').find(b => b.text().includes('إظهار'))
    expect(revealBtn).toBeTruthy()

    await revealBtn.trigger('click')
    expect(wrapper.text()).toContain('SuperSecretPassword!123')

    const hideBtn = wrapper.findAll('button').find(b => b.text().includes('إخفاء'))
    await hideBtn.trigger('click')
    expect(wrapper.text()).not.toContain('SuperSecretPassword!123')

    wrapper.unmount()
  })

  it('shows ready list of previous links in add modal and fills URL on 1 click, then syncs to ProjectWall', async () => {
    const createdCredential = {
      id: 99,
      user_id: 1,
      project_id: 2,
      title: 'لوحة تحكم Hostinger',
      category: 'website',
      url: 'https://hpanel.hostinger.com',
      username: 'ofoq_owner',
      password: 'OfoqStrong#Password1',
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

    // Still zero <select> dropdowns even with modal open
    expect(vaultWrapper.findAll('select')).toHaveLength(0)

    // Previous links list is rendered and clickable
    expect(vaultWrapper.find('[data-test="previous-links-list"]').exists()).toBe(true)
    const prevChips = vaultWrapper.findAll('[data-test="previous-link-chip"]')
    expect(prevChips.length).toBeGreaterThanOrEqual(2)

    await prevChips[0].trigger('click')
    expect(vaultWrapper.find('[data-test="credential-url-input"]').element.value).toBe('https://hpanel.hostinger.com')

    // Pick project 2 via chip (no dropdown)
    await vaultWrapper.find('[data-test="project-chip-2"]').trigger('click')
    await vaultWrapper.find('[data-test="credential-username-input"]').setValue('ofoq_owner')
    await vaultWrapper.find('[data-test="credential-password-input"]').setValue('OfoqStrong#Password1')
    await vaultWrapper.find('form').trigger('submit.prevent')
    await flushPromises()

    const proj2Creds = store.getProjectAccessCredentials(2)
    expect(proj2Creds).toHaveLength(1)
    expect(proj2Creds[0].url).toBe('https://hpanel.hostinger.com')

    store.activeProjectId = 2
    store.activeProjectSection = null
    const wallWrapper = mount(ProjectWall)
    expect(wallWrapper.text()).toContain('بيانات الوصول')
    expect(wallWrapper.text()).toContain('1 حساب وبيانات دخول محفوظة')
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

    expect(wrapper.text()).toContain('لوحة تحكم Hostinger')
    expect(wrapper.text()).not.toContain('حساب Cloudflare العام')

    const linkerToggle = wrapper.findAll('button').find(b => b.text().includes('ربط من الخارج'))
    expect(linkerToggle).toBeTruthy()
    await linkerToggle.trigger('click')
    expect(wrapper.text()).toContain('حساب Cloudflare العام')

    const linkBtn = wrapper.findAll('button').find(b => b.text().includes('ربط بالمشروع'))
    await linkBtn.trigger('click')
    await flushPromises()

    expect(store.getProjectAccessCredentials(1).map(c => c.id)).toContain(11)
    wrapper.unmount()
  })

  it('sends Content-Type application/json when creating/updating credentials and allows managing members in ProjectWall', async () => {
    const fetchSpy = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/access-credentials')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 120, title: 'Instagram', url: 'https://instagram.com', username: 'midad', project_id: 1 })
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
    })
    global.fetch = fetchSpy

    await store.createAccessCredential({ title: 'Instagram', url: 'https://instagram.com', username: 'midad', project_id: 1 })
    const postCall = fetchSpy.mock.calls.find(c => String(c[0]).includes('/access-credentials') && c[1]?.method === 'POST')
    expect(postCall).toBeTruthy()
    expect(postCall[1].headers['Content-Type']).toBe('application/json')

    // Test ProjectWall Members button & modal
    store.users = [
      { id: 1, name: 'أحمد علي', email: 'ahmed@test.com' },
      { id: 2, name: 'سارة محمد', email: 'sara@test.com' }
    ]
    store.projects[0].memberIds = [1]
    store.activeProjectId = 1
    store.activeProjectSection = null
    const updateProjSpy = vi.spyOn(store, 'updateProject').mockResolvedValue(true)

    const wallWrapper = mount(ProjectWall)
    await wallWrapper.find('[data-test="project-members-btn"]').trigger('click')
    expect(wallWrapper.text()).toContain('سارة محمد')

    await wallWrapper.find('[data-test="toggle-member-2"]').trigger('click')
    expect(store.projects[0].memberIds).toContain(2)
    expect(updateProjSpy).toHaveBeenCalled()
    wallWrapper.unmount()
  })
})
