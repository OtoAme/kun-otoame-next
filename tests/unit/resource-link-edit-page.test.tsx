import React, { act } from 'react'
import type { Root } from 'react-dom/client'
import { JSDOM } from 'jsdom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  kunFetchGet: vi.fn(),
  kunFetchPost: vi.fn(),
  kunFetchPut: vi.fn(),
  router: { push: vi.fn() }
}))

vi.mock('react-hot-toast', () => ({ default: mocks.toast }))
vi.mock('~/utils/kunFetch', () => ({
  kunFetchGet: mocks.kunFetchGet,
  kunFetchPost: mocks.kunFetchPost,
  kunFetchPut: mocks.kunFetchPut
}))
vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router
}))
vi.mock('~/hooks/dashboard/use-mobile', () => ({
  useIsMobile: () => false
}))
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

import { ResourceLinkEditor } from '~/components/dashboard/resource/ResourceLinkEditor'
import type { AdminResource } from '~/types/api/admin'

globalThis.React = React

const adminResource = (): AdminResource =>
  ({
    id: 7,
    name: '隐藏资源',
    section: 'galgame',
    uniqueId: 'HIDEXXXX',
    patchName: '条目A',
    type: ['pc', 'official-zh'],
    language: ['zh-Hans'],
    platform: ['windows'],
    note: '',
    links: [
      {
        id: 21,
        storage: 'touchgal',
        size: '2 GB',
        content: 'https://pan.example.com/share',
        code: 'abcd',
        password: 'secret',
        hash: '',
        sortOrder: 1,
        download: 0,
        version: 2,
        evidenceRound: 1,
        health: 'broken',
        healthChangedAt: '2026-10-08T00:00:00.000Z',
        verifiedAt: null,
        lastRelinkAt: null,
        ownerType: 'staff',
        disputeSource: null,
        recentReportCount: 4,
        latestCheck: null,
        capabilities: {
          ownerActions: [],
          resolveActions: [],
          canCheck: false,
          canEdit: true
        }
      }
    ],
    baseLinks: [{ id: 21, version: 2 }],
    likeCount: 0,
    download: 0,
    isLike: false,
    status: 1,
    userId: 3,
    patchId: 3,
    created: '2026-07-06T00:00:00.000Z',
    user: { id: 3, name: 'Uploader', avatar: '', patchCount: 1, role: 1 }
  }) as unknown as AdminResource

describe('dashboard authorized link editor (broken-link inbox)', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    act(() => {
      root?.unmount()
    })
    root = undefined
    dom?.window.close()
    dom = undefined
    vi.unstubAllGlobals()
  })

  const mount = async () => {
    act(() => {
      root?.unmount()
    })
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost'
    })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('self', dom.window)
    vi.stubGlobal('navigator', dom.window.navigator)
    vi.stubGlobal('HTMLElement', dom.window.HTMLElement)
    vi.stubGlobal('HTMLFormElement', dom.window.HTMLFormElement)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const { createRoot } = await import('react-dom/client')
    const container = dom.window.document.getElementById('root')!
    root = createRoot(container)
    await act(async () => {
      root!.render(
        <ResourceLinkEditor
          resourceId={7}
          focusLinkId={21}
          reviewerId={34}
          reviewerRole={3}
        />
      )
    })
    await act(async () => {})
    return container
  }

  const findButton = (container: HTMLElement, text: string) =>
    [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes(text)
    )

  const changeName = async (container: HTMLElement) => {
    const input = container.querySelector(
      '[aria-label="资源名称"]'
    ) as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        dom!.window.HTMLInputElement.prototype,
        'value'
      )!.set!.call(input, '修改后的资源')
      input.dispatchEvent(new dom!.window.Event('input', { bubbles: true }))
    })
  }

  it('hydrates the authorized DTO (incl. hidden resources) and saves with the full baseline, never touching download access', async () => {
    mocks.kunFetchGet.mockResolvedValue({
      resources: [adminResource()],
      total: 1
    })
    mocks.kunFetchPut.mockResolvedValue({
      ...adminResource(),
      linkChecks: []
    })

    const container = await mount()
    expect(mocks.kunFetchGet).toHaveBeenCalledWith('/admin/resource', {
      page: 1,
      limit: 1,
      resourceId: 7,
      rating: 'all'
    })
    // 绝不为编辑制造下载授权
    expect(mocks.kunFetchPost).not.toHaveBeenCalled()
    expect(container.querySelector('[aria-label="资源名称"]')).not.toBeNull()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('链接 #1')
    expect(container.textContent).not.toContain('保存后仍待审核')

    await changeName(container)
    await act(async () => {
      findButton(container, '保存')!.click()
    })
    await act(async () => {})

    expect(mocks.kunFetchPut).toHaveBeenCalledTimes(1)
    const [url, body] = mocks.kunFetchPut.mock.calls[0]
    expect(url).toBe('/admin/resource')
    expect(body.resourceId).toBe(7)
    expect(body.baseLinks).toEqual([{ id: 21, version: 2 }])
    expect(body.links[0].id).toBe(21)
    expect(body.links[0].content).toBe('https://pan.example.com/share')
    // 成功后回到问题处理页的资源盘链接失效列表（列表与计数由读面刷新）
    expect(mocks.router.push).toHaveBeenCalledWith(
      '/dashboard/case?view=broken-link'
    )
  })

  it('cancels without any write and returns to the broken-link list', async () => {
    mocks.kunFetchGet.mockResolvedValue({
      resources: [adminResource()],
      total: 1
    })
    const container = await mount()

    await act(async () => {
      findButton(container, '取消')!.click()
    })
    await act(async () => {})
    expect(mocks.kunFetchPut).not.toHaveBeenCalled()
    expect(mocks.router.push).toHaveBeenCalledWith(
      '/dashboard/case?view=broken-link'
    )
  })

  it('keeps the draft and does not navigate away on a stale-baseline 409', async () => {
    mocks.kunFetchGet.mockResolvedValue({
      resources: [adminResource()],
      total: 1
    })
    mocks.kunFetchPut.mockResolvedValue('该资源已被他人修改，请刷新后重试')
    const container = await mount()

    await changeName(container)
    await act(async () => {
      findButton(container, '保存')!.click()
    })
    await act(async () => {})
    expect(mocks.kunFetchPut).toHaveBeenCalledTimes(1)
    expect(mocks.toast.error).toHaveBeenCalledWith(
      '该资源已被他人修改，请刷新后重试'
    )
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('修改后的资源')
    expect(mocks.router.push).not.toHaveBeenCalled()
  })

  it('shows truthful guidance on empty, mismatched or unauthorized responses', async () => {
    mocks.kunFetchGet.mockResolvedValueOnce({ resources: [], total: 0 })
    let container = await mount()
    expect(container.textContent).toContain('该资源不存在或当前不可访问')
    expect(container.querySelector('[aria-label="资源名称"]')).toBeNull()

    act(() => {
      root?.unmount()
    })
    root = undefined
    mocks.kunFetchGet.mockResolvedValueOnce({
      resources: [{ ...adminResource(), id: 99 }],
      total: 1
    })
    container = await mount()
    expect(container.textContent).toContain('该资源不存在或当前不可访问')

    act(() => {
      root?.unmount()
    })
    root = undefined
    mocks.kunFetchGet.mockResolvedValueOnce('本页面仅管理员可访问')
    container = await mount()
    expect(container.textContent).toContain('本页面仅管理员可访问')
    expect(mocks.kunFetchPut).not.toHaveBeenCalled()
    expect(mocks.kunFetchPost).not.toHaveBeenCalled()
  })

  it('does not replace the current resource with an old read response', async () => {
    let finish!: (value: unknown) => void
    mocks.kunFetchGet.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const container = await mount()
    mocks.kunFetchGet.mockResolvedValueOnce({
      resources: [{ ...adminResource(), id: 8, name: '另一份资源' }],
      total: 1
    })
    await act(async () =>
      root!.render(
        <ResourceLinkEditor resourceId={8} reviewerId={34} reviewerRole={3} />
      )
    )
    await act(async () => finish({ resources: [adminResource()], total: 1 }))
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('另一份资源')
    expect(mocks.kunFetchPost).not.toHaveBeenCalled()
  })

  it('keeps the editor open on an unknown save result', async () => {
    mocks.kunFetchGet.mockResolvedValue({
      resources: [adminResource()],
      total: 1
    })
    mocks.kunFetchPut.mockResolvedValue({})
    const container = await mount()
    await changeName(container)
    await act(async () => findButton(container, '保存')!.click())
    expect(container.textContent).toContain('没有确认这次保存是否已经写入')
    expect(mocks.router.push).not.toHaveBeenCalled()
  })

  it('retries a failed read and prevents removal of the last link', async () => {
    mocks.kunFetchGet.mockRejectedValueOnce(new Error('offline'))
    const container = await mount()
    expect(container.textContent).toContain('网络错误')
    mocks.kunFetchGet.mockResolvedValueOnce({
      resources: [adminResource()],
      total: 1
    })
    await act(async () => findButton(container, '重试')!.click())
    expect(
      (
        container.querySelector(
          '[aria-label="移除链接 #1"]'
        ) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(mocks.kunFetchPut).not.toHaveBeenCalled()
  })

  it('keeps existing touchgal size on blur until cleared, then auto-fetches replacement pan.otoame.top size', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ size: 1024 ** 3 * 2.5 })
    })
    vi.stubGlobal('fetch', fetchMock)
    mocks.kunFetchGet.mockResolvedValue({
      resources: [adminResource()],
      total: 1
    })
    const container = await mount()
    const contentInput = container.querySelector(
      '#workspace-link-0-content'
    ) as HTMLInputElement
    const sizeInput = container.querySelector(
      '#workspace-link-0-size'
    ) as HTMLInputElement

    const setValue = async (input: HTMLInputElement, value: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          dom!.window.HTMLInputElement.prototype,
          'value'
        )!.set!.call(input, value)
        input.dispatchEvent(new dom!.window.Event('input', { bubbles: true }))
      })
    }

    // Replace broken URL while old size '2 GB' is still filled -> must NOT overwrite
    await setValue(contentInput, 'https://pan.otoame.top/s/newBrokenFix')
    await act(async () => {
      contentInput.dispatchEvent(
        new dom!.window.FocusEvent('focusout', { bubbles: true })
      )
      await Promise.resolve()
    })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sizeInput.value).toBe('2 GB')

    // Clear size and blur again -> auto-fetches new size
    await setValue(sizeInput, '')
    await act(async () => {
      contentInput.dispatchEvent(
        new dom!.window.FocusEvent('focusout', { bubbles: true })
      )
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/cloudreve/share-size?key=newBrokenFix'
    )
    expect(sizeInput.value).toBe('2.5 GB')
  })
})
