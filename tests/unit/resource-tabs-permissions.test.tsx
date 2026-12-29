import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import type { PatchResource } from '~/types/api/patch'

globalThis.React = React

const userState = vi.hoisted(() => ({
  user: { uid: 0, role: 1 }
}))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams()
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
  ReportResourceDialog: ({ isOpen }: { isOpen: boolean }) => (
    <div data-testid="report-resource-dialog" data-open={String(isOpen)} />
  )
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

vi.mock('~/config/moyu-moe', () => ({
  kunMoyuMoe: {
    titleShort: 'OtoAme',
    domain: { forum: 'https://forum.example.com' }
  }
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
  default: { error: vi.fn() }
}))

vi.mock('lucide-react', () => ({
  ArrowRightLeft: () => <span data-testid="move-icon" />,
  Edit: () => <span data-testid="edit-icon" />,
  Flag: () => <span data-testid="flag-icon" />,
  MoreHorizontal: () => <span data-testid="more-icon" />,
  Share2: () => <span data-testid="share-icon" />,
  Trash2: () => <span data-testid="trash-icon" />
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
  Tabs: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  useDisclosure: () => {
    const [isOpen, setIsOpen] = React.useState(false)
    return {
      isOpen,
      onOpen: () => setIsOpen(true),
      onClose: () => setIsOpen(false)
    }
  }
}))

const resource: PatchResource = {
  id: 10,
  name: '测试资源',
  section: 'galgame',
  uniqueId: 'abc12345',
  type: ['pc'],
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

describe('ResourceTabs resource operation visibility', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  const renderTabs = async () => {
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost/game'
    })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

    const { ResourceTabs } = await import('~/components/patch/resource/Tabs')
    const container = dom.window.document.getElementById('root')
    expect(container).not.toBeNull()

    root = createRoot(container!)
    await act(async () => {
      root!.render(
        <ResourceTabs
          vndbId="vndb-1"
          patchId={1}
          resources={[resource]}
          setEditResource={vi.fn()}
          onOpenEdit={vi.fn()}
          onOpenMove={vi.fn()}
          onOpenDelete={vi.fn()}
          selectedSection="galgame"
          setSelectedSection={vi.fn()}
        />
      )
    })

    return container!
  }

  beforeEach(() => {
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
    vi.resetModules()
  })

  const menuText = (container: HTMLElement) =>
    container.querySelector('[role="menu"]')?.textContent ?? ''

  it.each([
    ['guest', 0, 1],
    ['another ordinary user', 8, 1],
    ['creator without ownership', 8, 2]
  ])(
    'offers only share and report in the menu for a %s',
    async (_label, uid, role) => {
      userState.user = { uid, role }
      const container = await renderTabs()

      expect(container.querySelector('[aria-label="资源操作"]')).not.toBeNull()
      expect(menuText(container)).toBe('复制分享链接遇到问题')
    }
  )

  it.each([
    ['the resource owner', 7, 1, '复制分享链接遇到问题编辑删除'],
    ['an administrator', 8, 3, '复制分享链接遇到问题编辑移动资源删除']
  ])(
    'adds management items to the menu for %s',
    async (_label, uid, role, expected) => {
      userState.user = { uid, role }
      const container = await renderTabs()

      expect(menuText(container)).toBe(expected)
    }
  )

  it('opens the issue dialog from the menu item', async () => {
    const container = await renderTabs()
    const dialog = () =>
      container.querySelector('[data-testid="report-resource-dialog"]')
    const reportItem = [...container.querySelectorAll('button')].find(
      (node) => node.textContent === '遇到问题'
    )

    expect(dialog()?.getAttribute('data-open')).toBe('false')
    await act(async () => reportItem!.click())
    expect(dialog()?.getAttribute('data-open')).toBe('true')
  })
})
