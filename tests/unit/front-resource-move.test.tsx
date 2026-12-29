import React, { act } from 'react'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  user: { uid: 8, role: 3 },
  get: vi.fn(),
  post: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  unmounted: vi.fn()
}))
vi.mock('~/store/userStore', () => ({
  useUserStore: (select: (state: { user: typeof mocks.user }) => unknown) =>
    select({ user: mocks.user })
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
  useSearchParams: () => new URLSearchParams()
}))
vi.mock('next/link', () => ({ default: 'a' }))
vi.mock('~/components/patch/resource/useMergedResourceNavigation', () => ({
  useMergedResourceNavigation: () => ({ relocateCachedMiss: vi.fn() })
}))
vi.mock('~/components/patch/resource/publish/PublishResource', () => ({
  PublishResource: () => null
}))
vi.mock('~/components/patch/resource/edit/EditResourceDialog', () => ({
  EditResourceDialog: () => null
}))
vi.mock('~/components/patch/resource/ResourceCreateAction', () => ({
  ResourceCreateAction: () => null
}))
vi.mock('~/components/patch/resource/ResourceInfo', () => ({
  ResourceInfo: () => null
}))
vi.mock('~/components/patch/resource/ResourceDownload', () => ({
  ResourceDownload: () => {
    React.useEffect(
      () => () => {
        mocks.unmounted()
      },
      []
    )
    return <div data-testid="download" />
  }
}))
vi.mock('~/components/case/ReportResourceButton', () => ({
  ReportResourceDialog: () => null
}))
vi.mock('~/components/case/ResourceCaseBadge', () => ({
  ResourceCaseBadge: () => null
}))
vi.mock('~/components/kun/Loading', () => ({ KunLoading: () => null }))
vi.mock('~/components/kun/Null', () => ({ KunNull: () => null }))

vi.mock('@heroui/react', () => {
  const Button = ({
    children,
    onPress,
    isDisabled,
    'aria-label': label,
    'data-resource-menu': resourceId
  }: React.PropsWithChildren<{
    isDisabled?: boolean
    onPress?: () => void
    'aria-label'?: string
    'data-resource-menu'?: number
  }>) => (
    <button
      type="button"
      aria-label={label}
      disabled={isDisabled}
      data-resource-menu={resourceId}
      onClick={onPress}
    >
      {children}
    </button>
  )
  return {
    Button,
    DropdownItem: Button,
    Dropdown: 'div',
    DropdownMenu: 'menu',
    DropdownSection: ({ children }: React.PropsWithChildren) => (
      <div>{children}</div>
    ),
    DropdownTrigger: 'div',
    Card: 'section',
    CardBody: 'div',
    CardHeader: 'header',
    Chip: 'span',
    Tabs: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
    Tab: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
    User: () => null,
    useDisclosure: () => ({ isOpen: false, onOpen: vi.fn(), onClose: vi.fn() }),
    Modal: ({
      isOpen,
      children,
      isDismissable,
      isKeyboardDismissDisabled,
      hideCloseButton,
      onClose
    }: React.PropsWithChildren<{
      isOpen: boolean
      isDismissable: boolean
      isKeyboardDismissDisabled: boolean
      hideCloseButton: boolean
      onClose: () => void
    }>) =>
      isOpen ? (
        <div
          role="dialog"
          data-locked={
            !isDismissable && isKeyboardDismissDisabled && hideCloseButton
          }
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !isKeyboardDismissDisabled) onClose()
          }}
        >
          {children}
        </div>
      ) : null,
    ModalContent: 'section',
    ModalHeader: 'h2',
    ModalBody: 'div',
    ModalFooter: 'footer',
    Input: ({
      value,
      onValueChange,
      label,
      placeholder
    }: {
      value: string
      onValueChange: (input: string) => void
      label: string
      placeholder: string
    }) => (
      <input
        type="text"
        value={value}
        onInput={(event) => onValueChange(event.currentTarget.value)}
        aria-label={label}
        placeholder={placeholder}
      />
    ),
    Checkbox: ({
      children,
      isSelected,
      isDisabled,
      onValueChange
    }: React.PropsWithChildren<{
      isSelected: boolean
      isDisabled: boolean
      onValueChange: (value: boolean) => void
    }>) => (
      <label>
        <input
          type="checkbox"
          checked={isSelected}
          disabled={isDisabled}
          readOnly
          onClick={() => onValueChange(!isSelected)}
        />
        {children}
      </label>
    ),
    Select: ({
      children,
      selectedKeys,
      onSelectionChange,
      isDisabled
    }: React.PropsWithChildren<{
      selectedKeys: string[]
      onSelectionChange: (values: Set<string>) => void
      isDisabled: boolean
    }>) => (
      <select
        disabled={isDisabled}
        value={selectedKeys[0]}
        onChange={(event) => onSelectionChange(new Set([event.target.value]))}
      >
        {React.Children.map(children, (child) =>
          React.isValidElement(child)
            ? React.cloneElement(
                child as React.ReactElement<{ value: string }>,
                { value: String(child.key) }
              )
            : child
        )}
      </select>
    ),
    SelectItem: ({
      children,
      value
    }: React.PropsWithChildren<{ value: string }>) => (
      <option value={value}>{children}</option>
    )
  }
})

import { Resources } from '~/components/patch/resource/Resource'

const card = {
  id: 7,
  name: '日文版',
  section: 'galgame',
  status: 0,
  patchId: 4,
  userId: 5,
  user: { id: 5, name: '作者', role: 1 },
  links: [],
  caseSummaries: [],
  publisherLeftAt: null as string | null
}
const source = {
  id: 7,
  patchId: 4,
  name: '最新日文版',
  section: 'galgame',
  status: 0,
  patchUniqueId: 'Source04',
  patchName: '原游戏',
  patchContentLimit: 'sfw',
  updatedAt: '2026-12-19T10:00:00.000Z',
  publisherLeftAt: null
}
const preflight = {
  resource: source,
  unresolvedWrongPatchCases: [{ id: 23, revision: 5, status: 'open' }],
  linkedHelpPostCount: 3
}
const target = {
  id: 12,
  uniqueId: 'Target01',
  name: '目标游戏',
  contentLimit: 'sfw',
  banner: '',
  released: '2026-10-01',
  matchedAlias: '原名',
  resourceCount: 2
}
const lookup = { items: [target], parsedKind: 'url_slug' }
const success = {
  results: [{ resourceId: 7, status: 'moved', message: '资源已移动' }],
  cacheRefreshed: true,
  cacheReplayToken: null
}
let dom: JSDOM
let root: Root
let container: HTMLElement
let resource: typeof card
const render = async () => {
  await act(async () => root.render(<Resources id={4} vndbId="v42" />))
}
const modal = () => container.querySelector<HTMLElement>('[role="dialog"]')!
const button = (text: string) => {
  const element = [...container.querySelectorAll('button')].find(
    (node) => node.textContent === text
  )
  if (!element) throw new Error('Missing button ' + text)
  return element
}
const click = async (element: HTMLElement) => {
  await act(async () => element.click())
}
const open = async () => {
  await render()
  await click(button('移动资源'))
}
const input = () =>
  modal().querySelector<HTMLInputElement>('[aria-label="搜索目标条目"]')!
const search = async (text: string) => {
  await act(async () => {
    input().value = text
    input().dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}
const advance = async (ms = 300) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
const pick = async () => {
  await search('https://www.otoame.top/Target01?resourceId=88#resource-88')
  await advance()
  await click(modal().querySelector<HTMLButtonElement>('ul button')!)
}
const checks = () =>
  modal().querySelectorAll<HTMLInputElement>('input[type=checkbox]')

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  resource = { ...card, user: { ...card.user } }
  mocks.user = { uid: 8, role: 3 }
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/patch/resource') return [resource]
    if (url === '/admin/resource/move') return preflight
    if (url === '/admin/patch/lookup') return lookup
    throw new Error(url)
  })
  mocks.post.mockResolvedValue(success)
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://www.otoame.top/Source04'
  })
  vi.stubGlobal('React', React)
  vi.stubGlobal('window', dom.window)
  vi.stubGlobal('document', dom.window.document)
  vi.stubGlobal('HTMLElement', dom.window.HTMLElement)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.getElementById('root')!
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.useRealTimers()
  dom.window.close()
  vi.unstubAllGlobals()
})

describe('front resource menu', () => {
  it.each([
    [0, 0],
    [8, 1],
    [5, 1],
    [5, 2]
  ])('hides move for uid %i role %i', async (uid, role) => {
    mocks.user = { uid, role }
    await render()
    expect(container.textContent).not.toContain('移动资源')
    if (uid === 5) expect(container.textContent).toContain('编辑')
    expect(mocks.get).toHaveBeenCalledTimes(1)
  })
  it.each([
    [1, null],
    [3, null],
    [1, '2026-12-01T00:00:00Z']
  ] as const)(
    'opens a separate modal for publisher role %s, handover %s',
    async (role, left) => {
      resource.user.role = role
      resource.publisherLeftAt = left
      await open()
      expect(container.querySelector('menu')?.textContent).toBe(
        '复制分享链接遇到问题编辑移动资源删除'
      )
      expect(modal().closest('menu')).toBeNull()
      expect(mocks.get).toHaveBeenCalledWith('/admin/resource/move', {
        resourceId: 7
      })
      expect(modal().textContent).toContain('最新日文版')
      expect(modal().textContent).toContain('Source04')
      expect(modal().textContent).toContain('3 条原条目求助帖')
      expect(checks()[0].checked).toBe(false)
      await click(button('取消'))
      expect(modal()).toBeNull()
      expect(mocks.post).not.toHaveBeenCalled()
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        '资源操作'
      )
    }
  )
})

describe('front resource move', () => {
  it('uses the latest preflight, strips query parameters and sends only the selected closure', async () => {
    await open()
    await search('https://www.otoame.top/Target01?resourceId=88')
    await advance(299)
    expect(mocks.get).toHaveBeenCalledTimes(2)
    await advance(1)
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/patch/lookup', {
      q: 'https://www.otoame.top/Target01',
      excludePatchId: 4,
      limit: 8
    })
    const candidate = modal().querySelector<HTMLButtonElement>('ul button')!
    for (const text of [
      '目标游戏',
      '别名：原名',
      'Target01',
      '#12',
      '全年龄',
      '资源 2',
      '2026-10-01'
    ])
      expect(candidate.textContent).toContain(text)
    await click(candidate)
    await click(checks()[0])
    const select = modal().querySelector('select')!
    await act(async () => {
      select.value = 'split_edition'
      select.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    })
    await click(button('确认移动'))
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith('/admin/resource/move', {
      items: [
        {
          resourceId: 7,
          expectedFromPatchId: 4,
          expectedStatus: 0,
          expectedFromContentLimit: 'sfw',
          expectedUpdatedAt: source.updatedAt
        }
      ],
      targetPatchId: 12,
      expectedTargetContentLimit: 'sfw',
      crossRatingConfirmed: false,
      reason: 'split_edition',
      closeWrongPatchCase: { caseId: 23, expectedRevision: 5 }
    })
    expect(modal()).toBeNull()
    expect(container.querySelector('#resource-7')).toBeNull()
    expect(mocks.unmounted).toHaveBeenCalledOnce()
    const toast = renderToStaticMarkup(mocks.success.mock.calls[0][0])
    expect(toast).toContain('目标游戏')
    expect(toast).toContain('href="/Target01?resourceId=7"')
    expect(container.textContent).not.toContain('仅刷新缓存')
  })
  it.each([
    ['sfw', 'nsfw', '全年龄 → 成人向'],
    ['nsfw', 'sfw', '成人向 → 全年龄']
  ])(
    'requires a new confirmation for %s to %s',
    async (original, next, warning) => {
      mocks.get
        .mockResolvedValueOnce([resource])
        .mockResolvedValueOnce({
          ...preflight,
          resource: { ...source, patchContentLimit: original }
        })
        .mockResolvedValue({
          ...lookup,
          items: [{ ...target, contentLimit: next }]
        })
      await open()
      await pick()
      expect(button('确认移动').disabled).toBe(true)
      expect(modal().textContent).toContain(warning)
      expect(modal().textContent).toContain('无法撤回')
      await click(checks()[1])
      expect(button('确认移动').disabled).toBe(false)
      await click(button('更换'))
      await pick()
      expect(button('确认移动').disabled).toBe(true)
      await click(checks()[1])
      await click(button('确认移动'))
      expect(mocks.post.mock.calls[0][1]).toMatchObject({
        reason: 'wrong_patch',
        crossRatingConfirmed: true,
        expectedTargetContentLimit: next
      })
      expect(mocks.post.mock.calls[0][1]).not.toHaveProperty(
        'closeWrongPatchCase'
      )
    }
  )
  it('keeps the link and retries only the signed cache action', async () => {
    mocks.post
      .mockResolvedValueOnce({
        ...success,
        cacheRefreshed: false,
        cacheReplayToken: 'fixture-token'
      })
      .mockResolvedValueOnce('刷新失败')
      .mockResolvedValueOnce({ cacheRefreshed: true, cacheReplayToken: null })
    await open()
    await pick()
    await click(button('确认移动'))
    expect(container.textContent).toContain('资源 #7 已成功移动至《目标游戏》')
    expect(
      container.querySelector('[role="status"] a')?.getAttribute('href')
    ).toBe('/Target01?resourceId=7')
    await click(button('仅刷新缓存'))
    expect(container.textContent).toContain('刷新失败')
    await click(button('仅刷新缓存'))
    expect(mocks.post.mock.calls.slice(1)).toEqual(
      Array(2).fill([
        '/admin/resource/move',
        { action: 'refresh_cache', cacheReplayToken: 'fixture-token' }
      ])
    )
    expect(container.textContent).not.toContain('仅刷新缓存')
    expect(mocks.success).toHaveBeenLastCalledWith('缓存刷新已确认完成')
  })
  it('retries preflight but blocks a card already moved elsewhere', async () => {
    mocks.get
      .mockResolvedValueOnce([resource])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({
        ...preflight,
        resource: { ...source, patchId: 99 }
      })
    await open()
    await click(button('重试'))
    expect(modal().textContent).toContain('已移至其他条目')
    expect(button('确认移动').disabled).toBe(true)
    expect(mocks.post).not.toHaveBeenCalled()
  })
  it('ignores an obsolete search and keeps the failed input for retry', async () => {
    await open()
    let finish!: (value: unknown) => void
    mocks.get
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [], hint: '该条目正是当前资源所在条目' })
    await search('old')
    await advance()
    await search('#4')
    await advance()
    expect(input().value).toBe('#4')
    await click(button('重试'))
    await advance()
    await act(async () => finish(lookup))
    expect(modal().textContent).toContain('该条目正是当前资源所在条目')
    expect(modal().querySelector('ul')).toBeNull()
  })
  it('retains the card on conflict and clears the modal draft on cancellation', async () => {
    mocks.post.mockResolvedValueOnce(
      '该资源状态或所属条目已变化，请刷新重新确认'
    )
    await open()
    await pick()
    await click(checks()[0])
    await click(button('确认移动'))
    expect(modal().querySelector('[role="alert"]')?.textContent).toContain(
      '请刷新重新确认'
    )
    await click(button('取消'))
    await click(button('移动资源'))
    expect(input().value).toBe('')
    expect(checks()[0].checked).toBe(false)
    expect(mocks.post).toHaveBeenCalledOnce()
  })
  it('prevents duplicate writes and closing while saving and blocks uncertain retries', async () => {
    let reject!: (reason: Error) => void
    mocks.post.mockImplementation(
      () =>
        new Promise((_, fail) => {
          reject = fail
        })
    )
    await open()
    await pick()
    const submit = button('确认移动')
    await act(async () => {
      submit.click()
      submit.click()
    })
    expect(modal().dataset.locked).toBe('true')
    expect(button('取消').disabled).toBe(true)
    await act(async () => reject(new Error('offline')))
    expect(modal().textContent).toContain('移动结果未确认')
    expect(modal().textContent).not.toContain('确认移动')
    expect(container.querySelector('#resource-7')).not.toBeNull()
    expect(mocks.post).toHaveBeenCalledOnce()
  })
})
