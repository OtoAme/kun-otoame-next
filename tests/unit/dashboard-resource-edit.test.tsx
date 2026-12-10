import React, { act } from 'react'
import { JSDOM } from 'jsdom'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminResource } from '~/types/api/admin'

const mocks = vi.hoisted(() => ({
  put: vi.fn(),
  toast: vi.fn(),
  success: vi.fn(),
  error: vi.fn()
}))
vi.mock('~/utils/kunFetch', () => ({
  kunFetchPut: mocks.put,
  kunFetchGet: vi.fn(),
  kunFetchPost: vi.fn()
}))
vi.mock('react-hot-toast', () => ({
  default: Object.assign(mocks.toast, {
    success: mocks.success,
    error: mocks.error
  })
}))
// Plain inputs stand in for the Radix controls; the form logic is under test.
vi.mock('~/components/dashboard/ui/input', () => ({
  Input: ({ onChange, ...props }: React.ComponentProps<'input'>) => (
    <input
      {...props}
      onInput={onChange as React.FormEventHandler<HTMLInputElement>}
    />
  )
}))
vi.mock('~/components/dashboard/ui/textarea', () => ({
  Textarea: ({ onChange, ...props }: React.ComponentProps<'textarea'>) => (
    <textarea
      {...props}
      onInput={onChange as React.FormEventHandler<HTMLTextAreaElement>}
    />
  )
}))
vi.mock('~/components/dashboard/workspace/WorkspaceMultiSelect', () => ({
  WorkspaceMultiSelect: ({ label }: { label: string }) => <span>{label}</span>
}))

import { ResourceEditForm } from '~/components/dashboard/inbox/ResourceEditForm'
import { resourceChanges } from '~/components/dashboard/inbox/resourceChanges'

const resource = (): AdminResource => ({
  id: 5,
  name: '原名称',
  section: 'galgame',
  uniqueId: 'game0001',
  patchName: '游戏',
  type: ['pc', 'row'],
  language: ['ja'],
  platform: ['windows'],
  note: '原备注',
  baseLinks: [{ id: 11, version: 3 }],
  links: [
    {
      id: 11,
      storage: 'user',
      size: '1 GB',
      hash: '',
      sortOrder: 0,
      download: 0,
      content: 'https://example.test/a',
      code: 'abcd',
      password: ''
    }
  ],
  likeCount: 0,
  download: 0,
  isLike: false,
  status: 2,
  userId: 7,
  patchId: 8,
  created: '2026-09-01T00:00:00Z',
  user: { id: 7, name: '发布者', avatar: '', role: 2, patchCount: 1 }
})

describe('resource change list', () => {
  it('lists changed fields with display labels and matches links by ID', () => {
    const before = resource()
    const after = resource()
    after.name = '新名称'
    after.language = ['zh-Hans']
    after.links = [
      { ...before.links[0], code: 'efgh' },
      { ...before.links[0], id: 12, content: 'https://example.test/b' }
    ]
    expect(resourceChanges(before, after)).toEqual([
      { label: '名称', before: '原名称', after: '新名称' },
      { label: '语言', before: '日本語', after: '简体中文' },
      { label: '链接 #1 提取码', before: 'abcd', after: 'efgh' },
      { label: '链接 #2', before: '无', after: '新增（自定义链接下载）' }
    ])
  })

  it('reports removed links and nothing for an unchanged resource', () => {
    const before = resource()
    expect(resourceChanges(before, resource())).toEqual([])
    const after = { ...resource(), links: [] }
    expect(resourceChanges(before, after)).toEqual([
      {
        label: '链接',
        before: '自定义链接下载：https://example.test/a',
        after: '已移除'
      }
    ])
  })
})

describe('in-console resource editor', () => {
  let dom: JSDOM
  let root: Root
  let createRootFn: typeof import('react-dom/client').createRoot
  let container: HTMLDivElement
  const saved = vi.fn()
  const cancelled = vi.fn()

  beforeEach(async () => {
    vi.clearAllMocks()
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost/dashboard'
    })
    vi.stubGlobal('React', React)
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('self', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('navigator', dom.window.navigator)
    vi.stubGlobal('HTMLFormElement', dom.window.HTMLFormElement)
    vi.stubGlobal('HTMLElement', dom.window.HTMLElement)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const { createRoot } = await import('react-dom/client')
    createRootFn = createRoot
    container = dom.window.document.getElementById('root') as HTMLDivElement
    root = createRootFn(container)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  })

  const render = async (
    props: Partial<React.ComponentProps<typeof ResourceEditForm>> = {}
  ) =>
    act(async () =>
      root.render(
        <ResourceEditForm
          resource={resource()}
          reviewerId={34}
          reviewerRole={3}
          onSaved={saved}
          onCancel={cancelled}
          {...props}
        />
      )
    )
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find(
      (item) => item.textContent === label
    ) as HTMLButtonElement
  const type = async (selector: string, value: string) => {
    const field = container.querySelector(selector) as HTMLInputElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(field),
        'value'
      )!.set!
      setter.call(field, value)
      field.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
  }

  it('keeps save disabled until something changes', async () => {
    await render()
    expect(button('保存修改').disabled).toBe(true)
    await type('[aria-label="资源名称"]', '新名称')
    expect(button('保存修改').disabled).toBe(false)
  })

  it('fills otoame for the selected link, enables saving and respects the form lock', async () => {
    const item = resource()
    item.baseLinks = [
      { id: 11, version: 3 },
      { id: 12, version: 4 }
    ]
    item.links.push({
      ...item.links[0],
      id: 12,
      sortOrder: 1,
      content: 'https://example.test/b'
    })
    let finish!: (value: unknown) => void
    mocks.put.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    await render({ resource: item, disabled: true })
    const password = container.querySelector(
      '#workspace-link-1-password'
    ) as HTMLInputElement
    const fillButtons = [...container.querySelectorAll('button')].filter(
      (item) => item.textContent === 'otoame'
    )
    expect(fillButtons).toHaveLength(2)
    expect(fillButtons[1].disabled).toBe(true)
    await act(async () => fillButtons[1].click())
    expect(password.value).toBe('')
    expect(button('保存修改').disabled).toBe(true)
    expect(mocks.put).not.toHaveBeenCalled()

    await render({ resource: item, disabled: false })
    expect(fillButtons[1].disabled).toBe(false)
    await act(async () => fillButtons[1].click())
    expect(password.value).toBe('otoame')
    expect(
      (container.querySelector('#workspace-link-0-password') as HTMLInputElement)
        .value
    ).toBe('')
    expect(button('保存修改').disabled).toBe(false)
    expect(mocks.put).not.toHaveBeenCalled()
    await act(async () => button('保存修改').click())
    expect(mocks.put).toHaveBeenCalledTimes(1)
    expect(mocks.put).toHaveBeenCalledWith(
      '/admin/resource',
      expect.objectContaining({
        resourceId: 5,
        links: [
          expect.objectContaining({ id: 11, password: '' }),
          expect.objectContaining({ id: 12, password: 'otoame' })
        ]
      })
    )
    expect(fillButtons.every((item) => item.disabled)).toBe(true)
    await act(async () => finish({ id: 5, links: [], linkChecks: [] }))
    expect(saved).toHaveBeenCalledOnce()
  })

  it('focuses the requested link and explains saving without review wording', async () => {
    await render({
      focusLinkId: 11,
      saveHint: '保存后返回资源盘链接失效列表'
    })
    expect(document.activeElement?.getAttribute('aria-label')).toBe('链接 #1')
    expect(container.textContent).toContain('保存后返回资源盘链接失效列表')
    expect(container.textContent).not.toContain('保存后仍待审核')
    expect(
      (
        container.querySelector(
          '[aria-label="移除链接 #1"]'
        ) as HTMLButtonElement
      ).disabled
    ).toBe(true)
  })

  it('saves through the admin resource route with the captured link versions', async () => {
    mocks.put.mockResolvedValue({ id: 5, links: [], linkChecks: [] })
    await render()
    await type('[aria-label="资源名称"]', '新名称')
    await act(async () => button('保存修改').click())
    expect(mocks.put).toHaveBeenCalledWith('/admin/resource', {
      resourceId: 5,
      patchId: 8,
      baseLinks: [{ id: 11, version: 3 }],
      name: '新名称',
      section: 'galgame',
      note: '原备注',
      type: ['pc', 'row'],
      language: ['ja'],
      platform: ['windows'],
      links: [
        {
          id: 11,
          storage: 'user',
          content: 'https://example.test/a',
          code: 'abcd',
          password: '',
          hash: '',
          size: '1 GB'
        }
      ]
    })
    expect(saved).toHaveBeenCalledTimes(1)
  })

  it('keeps the draft and shows the server message on a conflict', async () => {
    mocks.put.mockResolvedValue('链接已被修改，请刷新后重试')
    await render()
    await type('[aria-label="资源名称"]', '新名称')
    await act(async () => button('保存修改').click())
    expect(saved).not.toHaveBeenCalled()
    expect(container.textContent).toContain('链接已被修改，请刷新后重试')
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('新名称')
  })

  it('does not report success for an unrecognized response', async () => {
    mocks.put.mockResolvedValue({})
    await render()
    await type('[aria-label="资源名称"]', '新名称')
    await act(async () => button('保存修改').click())
    expect(saved).not.toHaveBeenCalled()
    expect(container.textContent).toContain('没有确认这次保存是否已经写入')
  })

  it('asks once before discarding edits', async () => {
    await render()
    await act(async () => button('取消').click())
    expect(cancelled).toHaveBeenCalledTimes(1)
    await type('[aria-label="资源名称"]', '新名称')
    await act(async () => button('取消').click())
    expect(cancelled).toHaveBeenCalledTimes(1)
    await act(async () => button('确认放弃修改').click())
    expect(cancelled).toHaveBeenCalledTimes(2)
  })

  it('prevents duplicate submissions and disables inputs while a save is in flight', async () => {
    let finish!: (value: unknown) => void
    mocks.put.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    await render()
    await type('[aria-label="资源名称"]', '并发测试')
    const saveButton = button('保存修改')
    await act(async () => {
      saveButton.click()
      saveButton.click()
    })
    expect(mocks.put).toHaveBeenCalledTimes(1)
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .disabled
    ).toBe(true)
    expect(
      (
        container.querySelector(
          '[aria-label="资源备注"]'
        ) as HTMLTextAreaElement
      ).disabled
    ).toBe(true)
    await act(async () => {
      finish({ id: 5, links: [], linkChecks: [], cacheRefreshed: true })
    })
    expect(saved).toHaveBeenCalledTimes(1)
  })

  it('locks upload and link controls while a replacement snapshot is being read', async () => {
    const item = resource()
    item.links[0].storage = 's3'
    await render({ resource: item, disabled: true })
    const file = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement
    expect(file).not.toBeNull()
    expect(file.disabled).toBe(true)
    expect(button('添加链接').disabled).toBe(true)
    expect(button('保存修改').disabled).toBe(true)
    expect(
      (container.querySelector('[aria-label="存储类型"]') as HTMLButtonElement)
        .disabled
    ).toBe(true)
    await act(async () => button('保存修改').click())
    expect(mocks.put).not.toHaveBeenCalled()
    await act(async () => button('取消').click())
    expect(cancelled).toHaveBeenCalledOnce()
  })

  it('reports post-commit cache refresh failures truthfully without asking to re-save', async () => {
    mocks.put.mockResolvedValue({
      id: 5,
      links: [],
      linkChecks: [],
      cacheRefreshed: false
    })
    await render()
    await type('[aria-label="资源名称"]', '缓存失败测试')
    await act(async () => button('保存修改').click())
    expect(saved).toHaveBeenCalledTimes(1)
    expect(mocks.success).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.stringContaining('页面缓存刷新失败')
    )
  })

  it('keeps draft and warns of unknown result on network failure', async () => {
    mocks.put.mockRejectedValue(new Error('timeout'))
    await render()
    await type('[aria-label="资源名称"]', '断网草稿')
    await act(async () => button('保存修改').click())
    expect(saved).not.toHaveBeenCalled()
    expect(container.textContent).toContain('保存结果未知')
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('断网草稿')
  })

  it('supports adding and removing links while preserving existing IDs and last-link floor', async () => {
    mocks.put.mockResolvedValue({ id: 5, links: [], linkChecks: [] })
    const multi = resource()
    multi.baseLinks = [
      { id: 11, version: 3 },
      { id: 12, version: 5 }
    ]
    multi.links = [
      multi.links[0],
      {
        ...multi.links[0],
        id: 12,
        sortOrder: 1,
        content: 'https://example.test/b',
        code: 'wxyz'
      }
    ]
    await render({ resource: multi })
    // Add a 3rd link
    await act(async () => button('添加链接').click())
    expect(
      container.querySelectorAll('section[aria-label^="链接 #"]')
    ).toHaveLength(3)
    const link3Content = container.querySelector(
      '#workspace-link-2-content'
    ) as HTMLInputElement
    const link3Size = container.querySelector(
      '#workspace-link-2-size'
    ) as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype,
        'value'
      )!.set!.call(link3Content, 'https://example.test/c')
      link3Content.dispatchEvent(
        new dom.window.Event('input', { bubbles: true })
      )
      Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype,
        'value'
      )!.set!.call(link3Size, '500 MB')
      link3Size.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    // Remove link #1 (id 11), keeping id 12 and new link
    await act(async () => {
      ;(
        container.querySelector(
          '[aria-label="移除链接 #1"]'
        ) as HTMLButtonElement
      ).click()
    })
    expect(
      container.querySelectorAll('section[aria-label^="链接 #"]')
    ).toHaveLength(2)
    await act(async () => button('保存修改').click())
    expect(mocks.put).toHaveBeenCalledWith(
      '/admin/resource',
      expect.objectContaining({
        baseLinks: [
          { id: 11, version: 3 },
          { id: 12, version: 5 }
        ],
        links: [
          expect.objectContaining({
            id: 12,
            content: 'https://example.test/b'
          }),
          expect.objectContaining({
            content: 'https://example.test/c',
            size: '500 MB'
          })
        ]
      })
    )
    expect(mocks.put.mock.calls[0][1].links[1].id).toBeUndefined()
  })

  it('ignores a late save response after unmount', async () => {
    let finish!: (value: unknown) => void
    mocks.put.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    await render()
    await type('[aria-label="资源名称"]', '卸载前提交')
    await act(async () => button('保存修改').click())
    await act(async () => root.unmount())
    await act(async () => {
      finish({ id: 5, links: [], linkChecks: [] })
    })
    expect(saved).not.toHaveBeenCalled()
  })

  it('auto-fetches file size on blur for empty touchgal pan.otoame.top links and clears size errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ size: 1024 ** 3 * 1.5 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const item = resource()
    item.links = [
      {
        ...item.links[0],
        storage: 'touchgal',
        content: '',
        size: ''
      }
    ]
    await render({ resource: item, reviewerRole: 4 })

    // Trigger validation error on size first
    await type('#workspace-link-0-content', 'https://pan.otoame.top/s/abc123')
    await act(async () => button('保存修改').click())
    expect(container.textContent).toContain('请填写 MB 或 GB 格式的资源大小')

    const contentInput = container.querySelector(
      '#workspace-link-0-content'
    ) as HTMLInputElement
    await act(async () => {
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
      await Promise.resolve()
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/cloudreve/share-size?key=abc123'
    )
    expect(
      (container.querySelector('#workspace-link-0-size') as HTMLInputElement)
        .value
    ).toBe('1.5 GB')
    expect(container.textContent).not.toContain('请填写 MB 或 GB 格式的资源大小')
    expect(mocks.toast).toHaveBeenCalledWith(
      '正在尝试从 OtoAme 官方盘获取文件大小'
    )
    expect(mocks.success).toHaveBeenCalledWith('获取文件大小成功')
  })

  it('does not overwrite an existing size or fetch for non-touchgal, non-otoame or disabled inputs', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const blurInput = async (selector: string) => {
      const input = container.querySelector(selector) as HTMLInputElement
      await act(async () => {
        input.dispatchEvent(
          new dom.window.FocusEvent('focusout', { bubbles: true })
        )
        await Promise.resolve()
      })
    }

    // 1. Existing non-empty size on touchgal
    const withSize = resource()
    withSize.links = [
      {
        ...withSize.links[0],
        storage: 'touchgal',
        content: 'https://pan.otoame.top/s/existing',
        size: '2 GB'
      }
    ]
    await render({ resource: withSize, reviewerRole: 4 })
    await blurInput('#workspace-link-0-content')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(
      (container.querySelector('#workspace-link-0-size') as HTMLInputElement)
        .value
    ).toBe('2 GB')

    // 2. Non-touchgal storage with pan.otoame.top link and empty size
    await act(async () => root.unmount())
    root = createRootFn(container)
    const userStorage = resource()
    userStorage.links = [
      {
        ...userStorage.links[0],
        storage: 'user',
        content: 'https://pan.otoame.top/s/user123',
        size: ''
      }
    ]
    await render({ resource: userStorage, reviewerRole: 4 })
    await blurInput('#workspace-link-0-content')
    expect(fetchMock).not.toHaveBeenCalled()

    // 3. Touchgal storage with non-otoame host
    await act(async () => root.unmount())
    root = createRootFn(container)
    const otherHost = resource()
    otherHost.links = [
      {
        ...otherHost.links[0],
        storage: 'touchgal',
        content: 'https://pan.example.com/s/other',
        size: ''
      }
    ]
    await render({ resource: otherHost, reviewerRole: 4 })
    await blurInput('#workspace-link-0-content')
    expect(fetchMock).not.toHaveBeenCalled()

    // 4. Disabled form
    await act(async () => root.unmount())
    root = createRootFn(container)
    const disabledItem = resource()
    disabledItem.links = [
      {
        ...disabledItem.links[0],
        storage: 'touchgal',
        content: 'https://pan.otoame.top/s/disabled1',
        size: ''
      }
    ]
    await render({ resource: disabledItem, reviewerRole: 4, disabled: true })
    await blurInput('#workspace-link-0-content')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows error toast on lookup failure while keeping size manually editable, and allows retry on next blur', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ size: 1024 ** 2 * 512 })
      })
    vi.stubGlobal('fetch', fetchMock)

    const item = resource()
    item.links = [
      {
        ...item.links[0],
        storage: 'touchgal',
        content: 'https://pan.otoame.top/s/retryKey',
        size: ''
      }
    ]
    await render({ resource: item, reviewerRole: 4 })

    const contentInput = container.querySelector(
      '#workspace-link-0-content'
    ) as HTMLInputElement
    const sizeInput = container.querySelector(
      '#workspace-link-0-size'
    ) as HTMLInputElement

    await act(async () => {
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
      await Promise.resolve()
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(mocks.error).toHaveBeenCalledWith(
      '获取文件大小失败，请手动填写资源大小'
    )
    expect(sizeInput.disabled).toBe(false)
    expect(sizeInput.readOnly).toBe(false)

    // Retry on next blur succeeds
    await act(async () => {
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sizeInput.value).toBe('512.000 MB')
  })

  it('dedupes repeated blurs while in flight and ignores stale responses after manual size entry, content edit or unmount', async () => {
    type Deferred = {
      resolve: (value: unknown) => void
      signal?: AbortSignal
    }
    const pending: Deferred[] = []
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise((resolve) => {
          pending.push({ resolve, signal: init?.signal ?? undefined })
        })
    )
    vi.stubGlobal('fetch', fetchMock)

    const item = resource()
    item.links = [
      {
        ...item.links[0],
        storage: 'touchgal',
        content: 'https://pan.otoame.top/s/inFlight1',
        size: ''
      }
    ]
    await render({ resource: item, reviewerRole: 4 })
    const contentInput = container.querySelector(
      '#workspace-link-0-content'
    ) as HTMLInputElement
    const sizeInput = container.querySelector(
      '#workspace-link-0-size'
    ) as HTMLInputElement

    // Blur twice for the same URL -> only 1 fetch
    await act(async () => {
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // User manually types a size before response arrives -> late response must not overwrite
    await type('#workspace-link-0-size', '3 GB')
    await act(async () => {
      pending[0].resolve({
        ok: true,
        json: async () => ({ size: 1024 ** 3 })
      })
      await Promise.resolve()
    })
    expect(sizeInput.value).toBe('3 GB')
    expect(mocks.success).not.toHaveBeenCalled()

    // Clear size, start a new fetch, then edit content -> late response must be ignored
    await type('#workspace-link-0-size', '')
    await act(async () => {
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await type('#workspace-link-0-content', 'https://pan.otoame.top/s/changed2')
    await act(async () => {
      pending[1].resolve({
        ok: true,
        json: async () => ({ size: 1024 ** 3 * 2 })
      })
      await Promise.resolve()
    })
    expect(sizeInput.value).toBe('')
    expect(mocks.success).not.toHaveBeenCalled()

    // Start fetch for changed2 then unmount -> request aborted, no late toast
    await act(async () => {
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const signalBeforeUnmount = pending[2].signal
    await act(async () => root.unmount())
    expect(signalBeforeUnmount?.aborted).toBe(true)
    await act(async () => {
      pending[2].resolve({ ok: false, status: 500 })
      await Promise.resolve()
    })
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('fetches size using the cleaned URL when pasting share text and immediately blurring', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ size: 1024 ** 3 * 3.25 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const item = resource()
    item.links = [
      {
        ...item.links[0],
        storage: 'touchgal',
        content: '',
        code: '',
        size: ''
      }
    ]
    await render({ resource: item, reviewerRole: 4 })

    const contentInput = container.querySelector(
      '#workspace-link-0-content'
    ) as HTMLInputElement
    const pasteEvent = new dom.window.Event('paste', {
      bubbles: true,
      cancelable: true
    })
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: {
        getData: () =>
          '链接：https://pan.otoame.top/s/pasted99 提取码：xy12'
      }
    })

    await act(async () => {
      contentInput.dispatchEvent(pasteEvent)
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
      await Promise.resolve()
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/cloudreve/share-size?key=pasted99'
    )
    expect(
      (container.querySelector('#workspace-link-0-size') as HTMLInputElement)
        .value
    ).toBe('3.25 GB')
    expect(
      (container.querySelector('#workspace-link-0-code') as HTMLInputElement)
        .value
    ).toBe('xy12')
  })

  it('shows error toast when pan.otoame.top link has no valid share key', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const item = resource()
    item.links = [
      {
        ...item.links[0],
        storage: 'touchgal',
        content: 'https://pan.otoame.top/',
        size: ''
      }
    ]
    await render({ resource: item, reviewerRole: 4 })

    const contentInput = container.querySelector(
      '#workspace-link-0-content'
    ) as HTMLInputElement
    await act(async () => {
      contentInput.dispatchEvent(
        new dom.window.FocusEvent('focusout', { bubbles: true })
      )
      await Promise.resolve()
    })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(
      '正在尝试从 OtoAme 官方盘获取文件大小'
    )
    expect(mocks.error).toHaveBeenCalledWith(
      '获取文件大小失败，请手动填写资源大小'
    )
  })
})
