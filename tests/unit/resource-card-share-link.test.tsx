import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import type { PatchResource } from '~/types/api/patch'

globalThis.React = React

const navState = vi.hoisted(() => ({
  searchParams: new URLSearchParams()
}))

const userState = vi.hoisted(() => ({
  user: { uid: 0, role: 1 }
}))

vi.mock('next/navigation', () => ({
  useSearchParams: () => navState.searchParams
}))

vi.mock('~/store/userStore', () => ({
  useUserStore: (selector: (state: typeof userState) => unknown) =>
    selector(userState)
}))

vi.mock('~/components/patch/resource/ResourceInfo', () => ({
  ResourceInfo: () => <div data-testid="resource-info" />
}))

vi.mock('~/components/patch/resource/ResourceDownload', () => ({
  ResourceDownload: () => <div data-testid="resource-download" />
}))

vi.mock('~/components/case/ReportResourceButton', () => ({
  ReportResourceDialog: () => <div data-testid="report-resource-dialog" />
}))

vi.mock('~/components/case/ResourceCaseBadge', () => ({
  ResourceCaseBadge: () => <div data-testid="resource-case-badge" />
}))

vi.mock('~/components/patch/resource/accessResourceLinksForEdit', () => ({
  accessResourceLinksForEdit: vi.fn()
}))

vi.mock('~/components/kun/Loading', () => ({
  KunLoading: () => <div data-testid="loading" />
}))

vi.mock('~/components/kun/Null', () => ({
  KunNull: ({ message }: { message: string }) => <div>{message}</div>
}))

vi.mock('next/link', () => ({
  default: ({
    children,
    href
  }: {
    children?: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>
}))

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() }
}))

vi.mock('@heroui/react', () => ({
  Button: ({
    children,
    onPress,
    isDisabled: _isDisabled,
    isIconOnly: _isIconOnly,
    isLoading: _isLoading,
    startContent: _startContent,
    ...props
  }: {
    children?: React.ReactNode
    onPress?: () => void
    [key: string]: unknown
  }) => (
    <button type="button" onClick={onPress} {...props}>
      {children}
    </button>
  ),
  Card: ({
    children,
    id,
    className
  }: {
    children?: React.ReactNode
    id?: string
    className?: string
  }) => (
    <section id={id} className={className}>
      {children}
    </section>
  ),
  CardHeader: ({ children }: { children?: React.ReactNode }) => (
    <header>{children}</header>
  ),
  CardBody: ({
    children,
    className
  }: {
    children?: React.ReactNode
    className?: string
  }) => <div className={className}>{children}</div>,
  Chip: ({ children }: { children?: React.ReactNode }) => (
    <span>{children}</span>
  ),
  Dropdown: ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownItem: ({
    children,
    onPress
  }: {
    children?: React.ReactNode
    onPress?: () => void
  }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
  DropdownMenu: ({ children }: { children?: React.ReactNode }) => (
    <div role="menu">{children}</div>
  ),
  DropdownSection: ({ children }: { children?: React.ReactNode }) => (
    <div role="group">{children}</div>
  ),
  DropdownTrigger: ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  ),
  User: ({ name }: { name?: string }) => <div>{name}</div>,
  Tab: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Tabs: ({
    children,
    selectedKey
  }: {
    children?: React.ReactNode
    selectedKey?: string
  }) => <div data-selected-section={selectedKey}>{children}</div>,
  useDisclosure: () => ({ isOpen: false, onOpen: vi.fn(), onClose: vi.fn() })
}))

const patchResource: PatchResource = {
  id: 10,
  name: '汉化补丁',
  section: 'patch',
  uniqueId: 'abc12345',
  type: ['patch'],
  language: ['zh-Hans'],
  platform: ['windows'],
  note: '',
  links: [],
  likeCount: 0,
  download: 0,
  isLike: false,
  status: 0,
  userId: 7,
  patchId: 30,
  created: '2026-06-29T00:00:00.000Z',
  user: {
    id: 7,
    name: '资源作者',
    avatar: '',
    patchCount: 1,
    role: 1
  }
}

describe('unified resource card links and deep-link section resolution', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  beforeEach(() => {
    navState.searchParams = new URLSearchParams()
    userState.user = { uid: 0, role: 1 }
  })

  afterEach(async () => {
    await act(async () => {
      root?.unmount()
    })
    root = undefined
    dom?.window.close()
    dom = undefined
    vi.unstubAllGlobals()
  })

  it('generates the same concise ?resourceId= path across frontend share and admin/site jumps', async () => {
    const { kunMoyuMoe } = await import('~/config/moyu-moe')
    const { resourceShareLink } = await import(
      '~/components/patch/resource/resourceShare'
    )
    const { cardPageHref } = await import(
      '~/components/dashboard/official-mirror/merge/mergeDisplay'
    )
    const { resolvedResourceHref } = await import(
      '~/components/patch/resource/mergedResourceLocation'
    )

    const shareUrl = resourceShareLink(patchResource)
    const expectedOrigin = kunMoyuMoe.domain.main.replace(/\/+$/, '')

    expect(shareUrl).toBe(`${expectedOrigin}/abc12345?resourceId=10`)
    expect(
      cardPageHref({ patchUniqueId: 'abc12345', section: 'patch', id: 10 })
    ).toBe('/abc12345?resourceId=10')
    expect(
      resolvedResourceHref({
        patchId: 30,
        patchUniqueId: 'abc12345',
        section: 'patch',
        resourceId: 10
      })
    ).toBe('/abc12345?resourceId=10')
  })

  it('falls back to execCommand copy without throwing when navigator.clipboard is undefined on HTTP LAN (dev:lan)', async () => {
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://192.168.1.10:3000/abc12345'
    })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    Object.defineProperty(dom.window.navigator, 'clipboard', {
      value: undefined,
      configurable: true
    })
    vi.stubGlobal('navigator', dom.window.navigator)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

    let copiedSelection = ''
    const execCommand = vi.fn((command: string) => {
      if (command !== 'copy') return false
      const textarea = dom!.window.document.querySelector('textarea')
      copiedSelection = textarea?.value ?? ''
      return true
    })
    Object.defineProperty(dom.window.document, 'execCommand', {
      value: execCommand,
      configurable: true
    })

    const toast = (await import('react-hot-toast')).default
    const { kunMoyuMoe } = await import('~/config/moyu-moe')
    const { ResourceTabs } = await import('~/components/patch/resource/Tabs')
    const container = dom.window.document.getElementById('root')!
    root = createRoot(container)

    await act(async () => {
      root!.render(
        <ResourceTabs
          vndbId="v1"
          patchId={30}
          resources={[patchResource]}
          setEditResource={vi.fn()}
          onOpenEdit={vi.fn()}
          onOpenMove={vi.fn()}
          onOpenDelete={vi.fn()}
          selectedSection="patch"
          setSelectedSection={vi.fn()}
        />
      )
    })

    const button = [...container.querySelectorAll('button')].find(
      (node) => node.textContent === '复制分享链接'
    ) as HTMLButtonElement
    button.focus()

    await act(async () => {
      button.click()
    })

    const expectedUrl = `${kunMoyuMoe.domain.main.replace(/\/+$/, '')}/abc12345?resourceId=10`
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(copiedSelection).toBe(expectedUrl)
    expect(dom.window.document.querySelector('textarea')).toBeNull()
    expect(dom.window.document.activeElement).toBe(button)
    expect(toast.success).toHaveBeenCalledWith('资源分享链接已复制')

    // When fallback copy is also rejected by the browser, report toast error cleanly
    vi.mocked(toast.error).mockClear()
    execCommand.mockReturnValueOnce(false)
    await act(async () => {
      button.click()
    })
    expect(toast.error).toHaveBeenCalledWith('复制失败，请更换浏览器后重试')

    // When navigator.clipboard.writeText is available (secure context), prefer it directly
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(dom.window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    })
    execCommand.mockClear()
    vi.mocked(toast.success).mockClear()
    await act(async () => {
      button.click()
    })
    expect(writeText).toHaveBeenCalledWith(expectedUrl)
    expect(execCommand).not.toHaveBeenCalled()
    expect(toast.success).toHaveBeenCalledWith('资源分享链接已复制')
  })

  it('locates and highlights a card from ?resourceId= alone, even if a legacy link carries a stale resourceSection', async () => {
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost/abc12345?resourceId=10'
    })
    const scrollIntoView = vi.fn()
    dom.window.HTMLElement.prototype.scrollIntoView = scrollIntoView
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

    const { ResourceTabs } = await import('~/components/patch/resource/Tabs')
    const container = dom.window.document.getElementById('root')!
    root = createRoot(container)

    const setSelectedSection = vi.fn()

    navState.searchParams = new URLSearchParams('resourceId=10')
    await act(async () => {
      root!.render(
        <ResourceTabs
          vndbId="v1"
          patchId={30}
          resources={[patchResource]}
          setEditResource={vi.fn()}
          onOpenEdit={vi.fn()}
          onOpenMove={vi.fn()}
          onOpenDelete={vi.fn()}
          selectedSection="galgame"
          setSelectedSection={setSelectedSection}
        />
      )
    })

    expect(setSelectedSection).toHaveBeenCalledWith('patch')
    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'center'
    })
    expect(container.querySelector('#resource-10')?.className).toContain(
      'ring-primary'
    )

    // Legacy link with stale resourceSection=galgame still selects the resource's actual section ('patch')
    setSelectedSection.mockClear()
    navState.searchParams = new URLSearchParams(
      'tab=resources&resourceSection=galgame&resourceId=10'
    )
    await act(async () => {
      root!.render(
        <ResourceTabs
          vndbId="v1"
          patchId={30}
          resources={[patchResource]}
          setEditResource={vi.fn()}
          onOpenEdit={vi.fn()}
          onOpenMove={vi.fn()}
          onOpenDelete={vi.fn()}
          selectedSection="galgame"
          setSelectedSection={setSelectedSection}
        />
      )
    })
    expect(setSelectedSection).toHaveBeenCalledWith('patch')

    // Section-only link without resourceId still honors resourceSection
    setSelectedSection.mockClear()
    navState.searchParams = new URLSearchParams(
      'tab=resources&resourceSection=patch'
    )
    await act(async () => {
      root!.render(
        <ResourceTabs
          vndbId="v1"
          patchId={30}
          resources={[patchResource]}
          setEditResource={vi.fn()}
          onOpenEdit={vi.fn()}
          onOpenMove={vi.fn()}
          onOpenDelete={vi.fn()}
          selectedSection="galgame"
          setSelectedSection={setSelectedSection}
        />
      )
    })
    expect(setSelectedSection).toHaveBeenCalledWith('patch')
  })
})
