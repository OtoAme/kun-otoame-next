import React, { act } from 'react'
import type { Root } from 'react-dom/client'
import { JSDOM } from 'jsdom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.React = React

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  push: vi.fn(),
  params: new URLSearchParams()
}))
vi.mock('~/utils/kunFetch', () => ({ kunFetchGet: mocks.get }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/resource',
  useSearchParams: () => mocks.params,
  useRouter: () => ({ push: mocks.push })
}))

import {
  RESOURCE_LIST_CONFIG,
  ResourceToolbar
} from '~/components/dashboard/resource/resourceFilters'
import { useSearchableList } from '~/hooks/dashboard/useSearchableList'

function ResourceProbe() {
  const list = useSearchableList(RESOURCE_LIST_CONFIG)
  return (
    <ResourceToolbar
      searchType={list.query.searchType}
      filters={list.query.filters}
      setFilters={list.setFilters}
      clearFilters={list.clearFilters}
    />
  )
}

const preset =
  'status=0&publisher=user&staffMaintained=false&storage=user&hasStaffBackup=false'

describe('pending community backup preset', () => {
  let dom: JSDOM
  let root: Root
  let container: HTMLElement

  beforeEach(async () => {
    vi.clearAllMocks()
    mocks.get.mockResolvedValue({ resources: [], total: 0 })
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost/dashboard/resource'
    })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('HTMLFormElement', dom.window.HTMLFormElement)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const { createRoot } = await import('react-dom/client')
    container = dom.window.document.getElementById('root')!
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  })

  const mount = async (query: string) => {
    mocks.params = new URLSearchParams(query)
    await act(async () => root.render(<ResourceProbe />))
    return [...container.querySelectorAll('button')].find(
      (button) => button.textContent === '待备份社区资源'
    )!
  }

  const pushedQuery = () =>
    new URL(mocks.push.mock.calls.at(-1)![0], 'http://localhost').searchParams

  it('applies the preset in one update, clears conflicts and preserves search, scope, section and rating', async () => {
    const button = await mount(
      'page=4&id=9&search=测试&searchField=game&section=patch&rating=nsfw&userId=8&userName=作者&type=pc&language=ja&platform=windows&health=broken&from=2026-10-01&to=2026-10-31&sort=download_desc&status=1&publisher=official&staffMaintained=true&storage=s3&hasStaffBackup=true'
    )
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.type).toBe('button')
    await act(async () => button.click())
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const next = pushedQuery()
    expect(Object.fromEntries(next)).toEqual({
      page: '1',
      limit: '30',
      searchType: 'content',
      search: '测试',
      searchField: 'game',
      section: 'patch',
      rating: 'nsfw',
      status: '0',
      publisher: 'user',
      staffMaintained: 'false',
      storage: 'user',
      hasStaffBackup: 'false'
    })
    const active = await mount(next.toString())
    expect(active.getAttribute('aria-pressed')).toBe('true')
    expect(active.dataset.variant).toBe('secondary')
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/admin/resource',
      expect.objectContaining({
        storage: 'user',
        rating: 'nsfw',
        search: '测试'
      })
    )
    await act(async () => active.click())
    expect(Object.fromEntries(pushedQuery())).toEqual({
      page: '1',
      limit: '30',
      searchType: 'content',
      search: '测试',
      searchField: 'game',
      section: 'patch',
      rating: 'nsfw'
    })
    const inactive = await mount(pushedQuery().toString())
    expect(inactive.getAttribute('aria-pressed')).toBe('false')
  })

  it.each(['', '&sort=created_desc'])(
    'recognizes the default sort %j',
    async (sort) => {
      const button = await mount(
        preset + sort + '&section=galgame&rating=sfw&searchField=link'
      )
      expect(button.getAttribute('aria-pressed')).toBe('true')
      await act(async () => button.click())
      expect(Object.fromEntries(pushedQuery())).toEqual({
        page: '1',
        limit: '30',
        searchType: 'content',
        section: 'galgame',
        rating: 'sfw',
        searchField: 'link'
      })
    }
  )

  it.each([
    'userId=8',
    'type=pc',
    'language=ja',
    'platform=windows',
    'health=broken',
    'from=2026-10-01',
    'to=2026-10-31',
    'sort=download_desc',
    'status=0,1',
    'publisher=official',
    'staffMaintained=true',
    'storage=user,s3',
    'hasStaffBackup=true'
  ])('does not mark the preset active with %s', async (conflict) => {
    const query = new URLSearchParams(preset)
    const [key, value] = conflict.split('=')
    query.set(key, value)
    const button = await mount(query.toString())
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.dataset.variant).toBe('outline')
  })
})
