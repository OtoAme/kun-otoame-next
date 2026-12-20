import React, { act } from 'react'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminPatchLookupItem } from '~/types/api/admin'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  width: 1280,
  params: new URLSearchParams('id=7')
}))
vi.mock('~/utils/kunFetch', () => ({
  kunFetchGet: mocks.get,
  kunFetchPost: mocks.post,
  kunFetchDelete: vi.fn()
}))
vi.mock('react-hot-toast', () => ({
  default: { success: mocks.success, error: mocks.error }
}))
vi.mock('next/navigation', () => ({
  useSearchParams: () => mocks.params,
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  usePathname: () => '/dashboard/resource'
}))
vi.mock('~/hooks/dashboard/useElementWidth', () => ({
  useElementWidth: () => [() => undefined, mocks.width]
}))
vi.mock('~/components/dashboard/resource/DashboardResourceEditDialog', () => ({
  DashboardResourceEditDialog: () => null
}))
vi.mock('~/components/dashboard/inbox/ResourceEditForm', () => ({
  describePostSaveNotice: vi.fn()
}))
vi.mock('~/components/dashboard/ui/input', () => ({
  Input: ({ onChange, ...props }: React.ComponentProps<'input'>) => (
    <input
      {...props}
      onInput={onChange as React.FormEventHandler<HTMLInputElement>}
    />
  )
}))
vi.mock('~/components/dashboard/ui/checkbox', () => ({
  Checkbox: ({
    checked,
    onCheckedChange,
    ...props
  }: React.ComponentProps<'input'> & {
    onCheckedChange: (checked: boolean) => void
  }) => (
    <input
      {...props}
      type="checkbox"
      checked={checked}
      readOnly
      onClick={() => onCheckedChange(!checked)}
    />
  )
}))
vi.mock('~/components/dashboard/ui/dialog', () => ({
  Dialog: ({ children }: React.PropsWithChildren) => (
    <div role="dialog">{children}</div>
  ),
  DialogContent: ({
    children,
    onCloseAutoFocus,
    onEscapeKeyDown
  }: React.PropsWithChildren<{
    onCloseAutoFocus: (event: Event) => void
    onEscapeKeyDown: (event: React.KeyboardEvent) => void
  }>) => {
    const close = React.useRef(onCloseAutoFocus)
    React.useEffect(() => () => close.current(new window.Event('close')), [])
    return (
      <div
        onKeyDown={(event) => {
          if (event.key === 'Escape') onEscapeKeyDown(event)
        }}
      >
        {children}
      </div>
    )
  },
  DialogHeader: 'header',
  DialogTitle: 'h2',
  DialogDescription: 'p',
  DialogFooter: 'footer'
}))
vi.mock('~/components/dashboard/ui/select', () => ({
  Select: ({
    value,
    onValueChange,
    children,
    disabled
  }: {
    value: string
    onValueChange: (value: string) => void
    children: React.ReactNode
    disabled?: boolean
  }) => (
    <select
      value={value}
      disabled={disabled}
      onChange={(event) => onValueChange(event.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectContent: React.Fragment,
  SelectValue: () => null,
  SelectItem: 'option'
}))

import { AdminPatchLookupPicker } from '~/components/dashboard/resource/AdminPatchLookupPicker'
import {
  DashboardResourceMoveDialog,
  type DashboardResourceMoveTarget
} from '~/components/dashboard/resource/DashboardResourceMoveDialog'
import { DashboardResources } from '~/components/dashboard/resource/DashboardResources'

const patch: AdminPatchLookupItem = {
  id: 12,
  uniqueId: 'Ab12Cd34',
  name: '月之扉',
  banner: '',
  released: '2026-12-01',
  resourceCount: 9,
  contentLimit: 'sfw',
  matchedAlias: 'Moon Gate'
}
const row = (id = 7, patchId = 3) => ({
  id,
  name: '资源甲',
  status: 2,
  updated: '2026-01-01T00:00:00.000Z',
  patchContentLimit: 'sfw',
  patchId,
  patchName: '原条目',
  uniqueId: 'Source03',
  section: 'galgame',
  language: [],
  platform: [],
  type: [],
  download: 1,
  user: { id: 22, name: '作者', avatar: '' },
  links: [],
  created: '2026-01-01T00:00:00.000Z'
})
const preflight = {
  resource: {
    ...row(),
    patchUniqueId: 'Source03',
    updatedAt: row().updated,
    publisherLeftAt: null
  },
  unresolvedWrongPatchCases: [{ id: 42, revision: 8, status: 'open' }],
  linkedHelpPostCount: 2
}
const moved = {
  results: [{ resourceId: 7, status: 'moved', message: '资源已移动' }],
  cacheRefreshed: true,
  cacheReplayToken: null
}
let dom: JSDOM
let root: Root
let container: HTMLElement
let trigger: HTMLButtonElement
const close = vi.fn()
const onResult = vi.fn()
const render = async (element: React.ReactNode) => {
  await act(async () => root.render(element))
}
const dialog = () => container.querySelector<HTMLElement>('[role="dialog"]')!
const button = (text: string, scope: ParentNode = container) => {
  const found = [...scope.querySelectorAll('button')].find(
    (element) => element.textContent?.trim() === text
  )
  if (!found) throw new Error('Missing button ' + text)
  return found
}
const click = async (element: HTMLElement) => {
  await act(async () => element.click())
}
const search = async (value: string) => {
  const input = container.querySelector<HTMLInputElement>(
    'input[placeholder^="输入游戏标题"]'
  )!
  await act(async () => {
    input.value = value
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}
const advance = async (ms = 300) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
const choose = async () => {
  await search('月之扉')
  await advance()
  await click(
    container.querySelector<HTMLButtonElement>(
      'ul[aria-label="搜索结果"] button'
    )!
  )
}
const open = async (
  target: DashboardResourceMoveTarget = { mode: 'single', resourceId: 7 }
) =>
  render(
    <DashboardResourceMoveDialog
      target={target}
      triggerElement={trigger}
      onClose={close}
      onResult={onResult}
    />
  )
const page = () => render(<DashboardResources reviewer={{ id: 1, role: 3 }} />)

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  mocks.width = 1280
  mocks.params = new URLSearchParams('id=7')
  mocks.get.mockImplementation(async (path: string) => {
    if (path === '/admin/patch/lookup') return { items: [patch] }
    if (path === '/admin/resource/move') return preflight
    if (path === '/admin/resource')
      return { resources: [row(), row(8, 4)], total: 2 }
    throw new Error(path)
  })
  mocks.post.mockResolvedValue(moved)
  dom = new JSDOM('<button id="trigger">打开</button><div id="root"></div>', {
    url: 'https://site.example/dashboard/resource'
  })
  vi.stubGlobal('React', React)
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('self', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('navigator', dom.window.navigator)
  vi.stubGlobal('HTMLElement', dom.window.HTMLElement)
  vi.stubGlobal('HTMLFormElement', dom.window.HTMLFormElement)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  trigger = document.querySelector<HTMLButtonElement>('#trigger')!
  container = document.getElementById('root')!
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  dom.window.close()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('AdminPatchLookupPicker', () => {
  it('cleans pasted links, debounces input and selects a full matching alias', async () => {
    const pick = vi.fn()
    await render(<AdminPatchLookupPicker onPick={pick} excludePatchId={3} />)
    await search('https://www.otoame.top/Ab12Cd34?resourceId=92#resource-92')
    await advance(299)
    expect(mocks.get).not.toHaveBeenCalled()
    await advance(1)
    expect(mocks.get).toHaveBeenCalledExactlyOnceWith('/admin/patch/lookup', {
      q: 'https://www.otoame.top/Ab12Cd34',
      excludePatchId: 3,
      limit: 8
    })
    const candidate = container.querySelector<HTMLButtonElement>('ul button')!
    for (const text of [
      '月之扉',
      '别名：Moon Gate',
      '全年龄',
      'Ab12Cd34',
      '#12',
      '资源 9',
      '2026-12-01'
    ])
      expect(candidate.textContent).toContain(text)
    await click(candidate)
    expect(pick).toHaveBeenCalledWith(patch)
  })
  it('ignores late results, preserves failed input and retries with a source hint', async () => {
    let resolve!: (value: unknown) => void
    mocks.get
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done
          })
      )
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [], hint: '该条目正是当前资源所在条目' })
    await render(<AdminPatchLookupPicker onPick={vi.fn()} />)
    await search('old')
    await advance()
    await search('#3')
    await advance()
    expect(container.querySelector('[role="alert"]')).not.toBeNull()
    expect(container.querySelector('input')?.value).toBe('#3')
    await click(button('重试'))
    await advance()
    await act(async () => resolve({ items: [patch] }))
    expect(container.textContent).toContain('该条目正是当前资源所在条目')
    expect(container.textContent).not.toContain('月之扉')
  })
})

describe('DashboardResourceMoveDialog', () => {
  it('takes a fresh snapshot, opts into one linked closure and keeps the chosen reason', async () => {
    await open()
    expect(mocks.get).toHaveBeenCalledWith('/admin/resource/move', {
      resourceId: 7
    })
    expect(dialog().textContent).toContain('待审核')
    expect(dialog().textContent).toContain('2 条原条目求助帖')
    const check = dialog().querySelector<HTMLInputElement>('#move-close-case')!
    expect(check.checked).toBe(false)
    await click(check)
    await choose()
    const select = dialog().querySelector('select')!
    await act(async () => {
      select.value = 'dedup_entry'
      select.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    })
    await click(button('确认移动'))
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith('/admin/resource/move', {
      items: [
        {
          resourceId: 7,
          expectedStatus: 2,
          expectedFromPatchId: 3,
          expectedFromContentLimit: 'sfw',
          expectedUpdatedAt: row().updated
        }
      ],
      targetPatchId: 12,
      expectedTargetContentLimit: 'sfw',
      reason: 'dedup_entry',
      crossRatingConfirmed: false,
      closeWrongPatchCase: { caseId: 42, expectedRevision: 8 }
    })
    expect(close).toHaveBeenCalledOnce()
    expect(onResult).toHaveBeenCalledWith(moved)
  })
  it.each([
    ['sfw', 'nsfw', '全年龄 → 成人向'],
    ['nsfw', 'sfw', '成人向 → 全年龄']
  ])(
    'requires renewed consent for %s to %s',
    async (source, target, warning) => {
      mocks.get
        .mockResolvedValueOnce({
          ...preflight,
          resource: { ...preflight.resource, patchContentLimit: source }
        })
        .mockResolvedValue({ items: [{ ...patch, contentLimit: target }] })
      await open()
      await choose()
      expect(dialog().textContent).toContain(warning)
      expect(dialog().textContent).toContain('无法撤回')
      expect(button('确认移动').disabled).toBe(true)
      await click(dialog().querySelector<HTMLElement>('#move-rating')!)
      expect(button('确认移动').disabled).toBe(false)
      await click(button('更换'))
      expect(button('确认移动').disabled).toBe(true)
      await choose()
      expect(button('确认移动').disabled).toBe(true)
      await click(dialog().querySelector<HTMLElement>('#move-rating')!)
      await click(button('确认移动'))
      expect(mocks.post.mock.calls[0][1].crossRatingConfirmed).toBe(true)
      expect(mocks.post.mock.calls[0][1]).not.toHaveProperty(
        'closeWrongPatchCase'
      )
    }
  )
  it('allows retry after failed preflight, and cancellation returns focus with zero writes', async () => {
    mocks.get.mockResolvedValueOnce('暂时不可用')
    await open()
    expect(dialog().textContent).toContain('暂时不可用')
    await click(button('重试'))
    await choose()
    await click(button('取消'))
    expect(close).toHaveBeenCalledOnce()
    await render(null)
    expect(document.activeElement).toBe(trigger)
    expect(mocks.post).not.toHaveBeenCalled()
  })
  it('locks submission against double clicks and Escape, then blocks an uncertain retry', async () => {
    let reject!: (reason: Error) => void
    mocks.post.mockImplementation(
      () =>
        new Promise((_, fail) => {
          reject = fail
        })
    )
    await open()
    await choose()
    const confirm = button('确认移动')
    await act(async () => {
      confirm.click()
      confirm.click()
      confirm.dispatchEvent(
        new dom.window.KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true
        })
      )
    })
    expect(button('取消').disabled).toBe(true)
    expect(close).not.toHaveBeenCalled()
    expect(mocks.post).toHaveBeenCalledOnce()
    await act(async () => reject(new Error('offline')))
    expect(dialog().textContent).toContain('移动结果未确认')
    expect(dialog().textContent).not.toContain('确认移动')
    expect(onResult).not.toHaveBeenCalled()
  })
  it('retains opening versions, skips existing destinations and renders each partial outcome', async () => {
    const rows = [row(), row(8, 12), row(9), row(10)]
    const results = [
      moved.results[0],
      { resourceId: 8, status: 'skipped', message: '已在目标' },
      { resourceId: 9, status: 'failed', message: '版本已变化' },
      { resourceId: 10, status: 'not_started', message: '权限已失效' }
    ]
    mocks.post.mockResolvedValue({ ...moved, results })
    await open({ mode: 'batch', rows })
    expect(mocks.get).not.toHaveBeenCalled()
    await choose()
    await open({
      mode: 'batch',
      rows: rows.map((item) => ({ ...item, updated: 'new' }))
    })
    expect(dialog().textContent).toContain('其中 1 份已在目标条目中')
    await click(button('确认移动 3 份资源'))
    expect(mocks.post.mock.calls[0][1].items).toEqual(
      rows.map((item) => ({
        resourceId: item.id,
        expectedFromPatchId: item.patchId,
        expectedStatus: 2,
        expectedUpdatedAt: item.updated,
        expectedFromContentLimit: 'sfw'
      }))
    )
    expect(onResult).toHaveBeenCalledOnce()
    expect(close).not.toHaveBeenCalled()
    expect(dialog().querySelectorAll('li')).toHaveLength(4)
    expect(dialog().textContent).toContain('版本已变化')
    expect(dialog().textContent).toContain('权限已失效')
    expect(dialog().textContent).not.toContain('确认移动')
  })
})

describe('DashboardResources move entry points', () => {
  it.each([1280, 360])(
    'opens the action for a %i px list without navigating',
    async (width) => {
      mocks.width = width
      mocks.params = new URLSearchParams()
      await page()
      await click(
        container.querySelector<HTMLButtonElement>(
          '[aria-label="移动资源 #7"]'
        )!
      )
      expect(dialog().textContent).toContain('资源 #7')
      expect(mocks.push).not.toHaveBeenCalled()
      expect(mocks.replace).not.toHaveBeenCalled()
    }
  )
  it('opens from detail, refreshes the current list and retries only the signed cache operation', async () => {
    await page()
    await click(button('移动资源'))
    await choose()
    mocks.post
      .mockResolvedValueOnce({
        ...moved,
        cacheRefreshed: false,
        cacheReplayToken: 'retry-1'
      })
      .mockResolvedValueOnce('暂时无法刷新')
      .mockResolvedValueOnce({ cacheRefreshed: true, cacheReplayToken: null })
    await click(button('确认移动'))
    expect(dialog()).toBeNull()
    expect(
      mocks.get.mock.calls.filter(([url]) => url === '/admin/resource')
    ).toHaveLength(2)
    await click(button('仅刷新缓存'))
    expect(container.textContent).toContain('公开缓存尚未全部确认刷新')
    await click(button('仅刷新缓存'))
    expect(mocks.post).toHaveBeenLastCalledWith('/admin/resource/move', {
      action: 'refresh_cache',
      cacheReplayToken: 'retry-1'
    })
    expect(container.textContent).not.toContain('仅刷新缓存')
    expect(mocks.success).toHaveBeenCalledWith('缓存刷新已确认完成')
  })
  it('keeps one checked row in batch mode without offering to close a case', async () => {
    await page()
    await click(
      container.querySelector<HTMLElement>('[aria-label="选择资源 7"]')!
    )
    await click(button('批量移动'))
    expect(dialog().textContent).toContain('已选 1 份资源')
    expect(dialog().querySelector('#move-close-case')).toBeNull()
    expect(mocks.get).not.toHaveBeenCalledWith(
      '/admin/resource/move',
      expect.anything()
    )
  })
  it('retains the latest cache warning when a previous refresh finishes late', async () => {
    await page()
    let finish!: (result: unknown) => void
    mocks.post
      .mockResolvedValueOnce({
        ...moved,
        cacheRefreshed: false,
        cacheReplayToken: 'first'
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )
      .mockResolvedValueOnce({
        ...moved,
        cacheRefreshed: false,
        cacheReplayToken: 'second'
      })
    for (const attempt of [1, 2]) {
      await click(button('移动资源'))
      await choose()
      await click(button('确认移动'))
      if (attempt === 1) await click(button('仅刷新缓存'))
    }
    await act(async () =>
      finish({ cacheRefreshed: true, cacheReplayToken: null })
    )
    await click(button('仅刷新缓存'))
    expect(mocks.post).toHaveBeenLastCalledWith('/admin/resource/move', {
      action: 'refresh_cache',
      cacheReplayToken: 'second'
    })
  })
  it('opens a batch from the checked rows, clears selection and refreshes after success', async () => {
    await page()
    for (const id of [7, 8])
      await click(
        container.querySelector<HTMLElement>(`[aria-label="选择资源 ${id}"]`)!
      )
    await click(button('批量移动'))
    expect(dialog().textContent).toContain('已选 2 份资源')
    await choose()
    mocks.post.mockResolvedValueOnce({
      ...moved,
      results: [
        moved.results[0],
        { resourceId: 8, status: 'moved', message: '资源已移动' }
      ]
    })
    await click(button('确认移动 2 份资源'))
    expect(dialog()).toBeNull()
    expect(container.textContent).not.toContain('批量移动')
    expect(mocks.success).toHaveBeenCalledWith('已移动 2 份资源（跳过 0 份）')
  })
})
