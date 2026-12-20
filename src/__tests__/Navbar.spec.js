import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import MobileBottomNav from '../components/MobileBottomNav.vue'
import { store } from '../store.js'

describe('Navbar and Navigation Component Tests', () => {
  beforeEach(() => {
    store.activeView = 'home'
    store.notifications = []
  })

  it('renders streamlined mobile-first navigation tabs for MobileBottomNav', () => {
    const wrapper = mount(MobileBottomNav, {
      props: { showProjectsSheet: false, showMoreSheet: false }
    })
    expect(wrapper.text()).toContain('المشاريع')
    expect(wrapper.text()).toContain('يومياتي')
    expect(wrapper.text()).toContain('التقويم')
    expect(wrapper.text()).toContain('المزيد')
    expect(wrapper.find('button[aria-label="إضافة سريعة لمهمة"]').exists()).toBe(true)
  })

  it('emits set-view event when clicking navigation tabs', async () => {
    const wrapper = mount(MobileBottomNav, {
      props: { showProjectsSheet: false, showMoreSheet: false }
    })

    const routinesTab = wrapper.findAll('button').find(b => b.text().includes('يومياتي'))
    expect(routinesTab).toBeTruthy()
    await routinesTab.trigger('click')

    expect(wrapper.emitted('set-view')).toBeTruthy()
    expect(wrapper.emitted('set-view')[0]).toEqual(['routines'])
  })

  it('emits set-view home when clicking projects tab and opens more sheet on more button', async () => {
    const wrapper = mount(MobileBottomNav, {
      props: { showProjectsSheet: false, showMoreSheet: false }
    })

    const projectsBtn = wrapper.findAll('button').find(b => b.text().includes('المشاريع'))
    await projectsBtn.trigger('click')
    expect(wrapper.emitted('set-view')[0]).toEqual(['home'])

    const moreBtn = wrapper.findAll('button').find(b => b.text().includes('المزيد'))
    await moreBtn.trigger('click')
    const moreEmits = wrapper.emitted('update:showMoreSheet')
    expect(moreEmits).toBeTruthy()
    expect(moreEmits[moreEmits.length - 1]).toEqual([true])
  })
})
