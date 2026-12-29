import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import toast from 'react-hot-toast'
import type {
  PatchResource,
  PatchResourceAccessLink,
  PatchResourceLink,
  ResourceAccessQuota
} from '~/types/api/patch'

globalThis.React = React

const fetchMock = vi.hoisted(() => ({
  kunFetchPost: vi.fn(),
  kunFetchPut: vi.fn()
}))

const copyMock = vi.hoisted(() => ({ kunCopy: vi.fn() }))

vi.mock('~/utils/kunCopy', () => copyMock)

vi.mock('~/utils/kunFetch', () => ({
  kunFetchPost: fetchMock.kunFetchPost,
  kunFetchPut: fetchMock.kunFetchPut
}))

vi.mock('@heroui/button', () => ({
  Button: ({
    children,
    onPress,
    isLoading,
    isDisabled,
    disabled,
    startContent
  }: {
    children?: React.ReactNode
    onPress?: () => void
    isLoading?: boolean
    isDisabled?: boolean
    disabled?: boolean
    startContent?: React.ReactNode
  }) => (
    <button
      type="button"
      disabled={isDisabled || disabled || isLoading}
      onClick={onPress}
    >
      {startContent}
      {isLoading ? '加载中' : children}
    </button>
  )
}))

vi.mock('@heroui/chip', () => ({
  Chip: ({
    children,
    startContent
  }: {
    children?: React.ReactNode
    startContent?: React.ReactNode
  }) => (
    <span>
      {startContent}
      {children}
    </span>
  )
}))

vi.mock('@heroui/snippet', () => ({
  Snippet: ({
    children,
    symbol,
    className,
    classNames
  }: {
    children?: React.ReactNode
    symbol?: React.ReactNode
    className?: string
    classNames?: { base?: string; pre?: string }
  }) => (
    <span
      data-snippet=""
      className={className}
      data-base-class={classNames?.base}
      data-pre-class={classNames?.pre}
    >
      {symbol}
      {children}
    </span>
  )
}))

vi.mock('@heroui/react', async () => {
  const R = await import('react')
  return {
    Modal: ({
      isOpen,
      children
    }: {
      isOpen: boolean
      children?: React.ReactNode
    }) => (isOpen ? <div role="dialog">{children}</div> : null),
    ModalContent: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    ModalHeader: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    ModalBody: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    ModalFooter: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Button: ({
      children,
      onPress,
      isDisabled,
      isLoading,
      startContent,
      className,
      'aria-label': ariaLabel
    }: {
      children?: React.ReactNode
      onPress?: () => void
      isDisabled?: boolean
      isLoading?: boolean
      startContent?: React.ReactNode
      className?: string
      'aria-label'?: string
    }) => (
      <button
        type="button"
        aria-label={ariaLabel}
        className={className}
        disabled={isDisabled || isLoading}
        onClick={onPress}
      >
        {startContent}
        {children}
      </button>
    ),
    Checkbox: ({
      children,
      isSelected,
      onValueChange
    }: {
      children?: React.ReactNode
      isSelected?: boolean
      onValueChange?: (checked: boolean) => void
    }) => (
      <label>
        <input
          type="checkbox"
          checked={!!isSelected}
          onChange={(event) => onValueChange?.(event.target.checked)}
        />
        {children}
      </label>
    ),
    Radio: () => null,
    RadioGroup: ({ children }: { children?: React.ReactNode }) => (
      <div role="radiogroup">{children}</div>
    ),
    Popover: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    PopoverTrigger: ({ children }: { children?: React.ReactNode }) => (
      <>{children}</>
    ),
    PopoverContent: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    useDisclosure: () => {
      const [isOpen, setIsOpen] = R.useState(false)
      return {
        isOpen,
        onOpen: () => setIsOpen(true),
        onClose: () => setIsOpen(false),
        onOpenChange: setIsOpen
      }
    },
    Card: ({
      children,
      id,
      className
    }: {
      children?: React.ReactNode
      id?: string
      className?: string
    }) => (
      <div id={id} className={className}>
        {children}
      </div>
    ),
    CardBody: ({
      children,
      className
    }: {
      children?: React.ReactNode
      className?: string
    }) => <div className={className}>{children}</div>
  }
})

vi.mock('~/components/kun/external-link/ExternalLink', () => ({
  KunExternalLink: ({
    children,
    link,
    onPress,
    className
  }: {
    children?: React.ReactNode
    link: string
    onPress?: () => void
    className?: string
  }) => (
    <a
      href={link}
      className={className}
      onClick={(event) => {
        event.preventDefault()
        onPress?.()
      }}
    >
      {children}
    </a>
  )
}))

vi.mock('react-hot-toast', () => ({
  default: {
    error: vi.fn(),
    success: vi.fn()
  }
}))

const previewLink: PatchResourceLink = {
  id: 21,
  storage: 'user',
  size: '2 GB',
  hash: '',
  sortOrder: 0,
  download: 0
}

const resource: PatchResource = {
  id: 11,
  name: '测试资源',
  section: 'galgame',
  uniqueId: 'ABCDEFGH',
  type: ['game'],
  language: ['zh'],
  platform: ['windows'],
  note: '',
  links: [previewLink],
  likeCount: 0,
  download: 0,
  isLike: false,
  status: 0,
  userId: 3,
  patchId: 7,
  created: '2026-07-06T00:00:00.000Z',
  user: {
    id: 3,
    name: 'Saya',
    avatar: '',
    patchCount: 1,
    role: 2
  }
}

const classTokens = (value: string | null | undefined) =>
  (value ?? '').split(/\s+/).filter(Boolean)

const lowQuota: ResourceAccessQuota = {
  scope: 'visitor',
  resourceKind: 'galgame',
  remaining: { daily: 2, weekly: 17 },
  resetsAt: {
    daily: '2026-07-10T16:00:00.000Z',
    weekly: '2026-07-12T16:00:00.000Z'
  }
}

describe('ResourceDownloadCard access flow', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  const renderCard = async ({
    resource: resourceValue = resource,
    link = previewLink,
    restoredLink,
    restoredObtainedExpiresAt,
    preview = false
  }: {
    resource?: PatchResource
    link?: PatchResourceLink
    restoredLink?: PatchResourceAccessLink
    restoredObtainedExpiresAt?: string
    preview?: boolean
  } = {}) => {
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost'
    })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

    const { ResourceDownloadCard } = await import(
      '~/components/patch/resource/DownloadCard'
    )
    const container = dom.window.document.getElementById('root')
    expect(container).not.toBeNull()

    root = createRoot(container!)
    await act(async () => {
      root!.render(
        <ResourceDownloadCard
          resource={resourceValue}
          link={link}
          linkIndex={1}
          restoredLink={restoredLink}
          restoredObtainedExpiresAt={restoredObtainedExpiresAt}
          preview={preview}
        />
      )
    })

    return { container: container! }
  }

  beforeEach(() => {
    fetchMock.kunFetchPost.mockReset()
    fetchMock.kunFetchPut.mockReset()
    vi.mocked(toast.error).mockClear()
  })

  // The backup time lives in the resource card's 站方备份 chip, not on links.
  it.each([
    ['a community staff backup', 1, 'touchgal', '2026-05-29T02:07:00.000Z'],
    ['a community staff backup without a time', 2, 'touchgal', null],
    ['an official staff backup', 3, 'touchgal', '2026-05-29T02:07:00.000Z'],
    ['an external link', 1, 'user', '2026-05-29T02:07:00.000Z']
  ] as const)(
    'never shows a backup time on %s',
    async (_label, role, storage, backedUpAt) => {
      const { container } = await renderCard({
        resource: { ...resource, user: { ...resource.user, role } },
        link: { ...previewLink, storage, backedUpAt }
      })
      expect(container.textContent).not.toContain('备份于')
      expect(container.textContent).not.toContain('备份时间未记录')
      expect(container.querySelector('time')).toBeNull()
    }
  )

  it('shows the link number as a chip and the BLACK3 hash only after access', async () => {
    const objectLink: PatchResourceLink = {
      ...previewLink,
      storage: 's3',
      hash: 'b3:abc123'
    }
    const hidden = await renderCard({ link: objectLink })
    expect(hidden.container.textContent).toContain('链接 #1')
    expect(hidden.container.textContent).toContain('获取下载链接')
    expect(hidden.container.textContent).not.toContain('BLACK3')
    expect(hidden.container.textContent).not.toContain('abc123')

    await act(async () => root?.unmount())
    const shown = await renderCard({
      link: { ...objectLink, obtained: true, revealed: true },
      restoredLink: {
        id: objectLink.id,
        storage: 's3',
        size: '2 GB',
        content: 'https://storage.example.com/file.zip',
        code: '',
        password: '',
        hash: 'b3:abc123'
      },
      restoredObtainedExpiresAt: '2026-07-11T00:00:00.000Z'
    })
    expect(shown.container.textContent).toContain('BLACK3 校验码')
    expect(shown.container.textContent).toContain('abc123')
    expect(shown.container.textContent).not.toContain('b3:abc123')
  })

  it('shows authorized preview links without revealing or counting downloads', async () => {
    const { container } = await renderCard({
      preview: true,
      link: {
        ...previewLink,
        content: 'https://example.com/review-only',
        code: '1234'
      }
    })
    expect(container.textContent).toContain('https://example.com/review-only')
    expect(container.textContent).toContain('1234')
    expect(container.textContent).not.toContain('获取下载链接')
    const link = container.querySelector('a')
    expect(link).not.toBeNull()
    await act(async () =>
      link!.dispatchEvent(
        new window.MouseEvent('click', { bubbles: true, cancelable: true })
      )
    )
    expect(fetchMock.kunFetchPost).not.toHaveBeenCalled()
    expect(fetchMock.kunFetchPut).not.toHaveBeenCalled()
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

  it('fetches and displays a sensitive link only after the user requests it', async () => {
    fetchMock.kunFetchPost.mockResolvedValueOnce({
      link: {
        id: 21,
        storage: 'user',
        size: '2 GB',
        content: 'https://pan.example.com/share',
        code: 'abcd',
        password: 'secret',
        hash: ''
      },
      access: {
        kind: 'resource_granted',
        actorType: 'visitor',
        cost: 0,
        obtainedExpiresAt: '2026-07-09T00:00:00.000Z'
      },
      quota: lowQuota
    })

    const { container } = await renderCard()

    expect(container.textContent).toContain('获取下载链接')
    expect(container.textContent).not.toContain('https://pan.example.com/share')

    const button = container.querySelector('button')
    expect(button).not.toBeNull()
    await act(async () => {
      button!.click()
    })

    expect(fetchMock.kunFetchPost).toHaveBeenCalledWith(
      '/patch/resource/download/access',
      { patchId: 7, resourceId: 11, linkId: 21 }
    )
    expect(container.textContent).toContain('https://pan.example.com/share')
    expect(container.textContent).toContain('提取码')
    expect(container.textContent).toContain('abcd')
    expect(container.textContent).toContain('解压码')
    expect(container.textContent).toContain('secret')
    expect(container.textContent).not.toContain('24 小时内无需重新获取')
    expect(container.textContent).toContain(
      '您当前是游客，今日还可获取 2 个游戏资源条目'
    )
    expect(container.querySelector('[role="status"]')).not.toBeNull()
  })

  it('keeps active grant actions without repeating the grant duration', async () => {
    const obtainedLink: PatchResourceLink = {
      ...previewLink,
      obtained: true,
      obtainedExpiresAt: '2026-07-09T00:00:00.000Z',
      revealed: true
    }
    fetchMock.kunFetchPost.mockResolvedValueOnce({
      link: {
        id: 21,
        storage: 'user',
        size: '2 GB',
        content: 'https://pan.example.com/share',
        code: '',
        password: '',
        hash: ''
      },
      access: {
        kind: 'reused',
        actorType: 'visitor',
        cost: 0,
        obtainedExpiresAt: '2026-07-09T00:00:00.000Z'
      },
      quota: lowQuota
    })

    const { ResourceDownloadCard } = await import(
      '~/components/patch/resource/DownloadCard'
    )
    const { container } = await renderCard()

    await act(async () => {
      root!.render(
        <ResourceDownloadCard
          resource={resource}
          link={obtainedLink}
          linkIndex={1}
        />
      )
    })

    expect(container.textContent).toContain('查看已获取链接')
    expect(container.textContent).not.toContain('24 小时内无需重新获取')
    expect(container.textContent).not.toContain('https://pan.example.com/share')

    const button = container.querySelector('button')
    expect(button).not.toBeNull()
    await act(async () => {
      button!.click()
    })

    expect(fetchMock.kunFetchPost).toHaveBeenCalledWith(
      '/patch/resource/download/access',
      { patchId: 7, resourceId: 11, linkId: 21 }
    )
    expect(container.textContent).toContain('https://pan.example.com/share')
    expect(container.textContent).not.toContain('24 小时内无需重新获取')
    expect(container.textContent).not.toContain('您当前是游客，今日还可获取')
  })

  it('shows a user-visible error when access fails', async () => {
    fetchMock.kunFetchPost.mockResolvedValueOnce('该资源不可访问')

    const { container } = await renderCard()
    const button = container.querySelector('button')
    expect(button).not.toBeNull()

    await act(async () => {
      button!.click()
    })

    expect(toast.error).toHaveBeenCalledWith('该资源不可访问')
    expect(container.textContent).toContain('该资源不可访问')
  })

  it('reveals an unvisited mirror without showing product quota feedback', async () => {
    const obtainedButUnrevealed: PatchResourceLink = {
      ...previewLink,
      obtained: true,
      obtainedExpiresAt: '2026-07-11T00:00:00.000Z',
      revealed: false
    }
    fetchMock.kunFetchPost.mockResolvedValueOnce({
      link: {
        id: 21,
        storage: 'user',
        size: '2 GB',
        content: 'https://pan.example.com/another-mirror',
        code: '',
        password: '',
        hash: ''
      },
      access: {
        kind: 'link_revealed',
        actorType: 'visitor',
        cost: 0,
        obtainedExpiresAt: '2026-07-11T00:00:00.000Z'
      },
      quota: lowQuota
    })

    const { container } = await renderCard({
      link: obtainedButUnrevealed
    })

    expect(container.textContent).toContain('获取下载链接')
    expect(container.textContent).not.toContain('查看已获取链接')
    expect(container.textContent).not.toContain('24 小时内无需重新获取')

    await act(async () => {
      container.querySelector('button')!.click()
    })

    expect(container.textContent).toContain(
      'https://pan.example.com/another-mirror'
    )
    expect(container.textContent).not.toContain('您当前是游客，今日还可获取')
  })

  it('keeps a single-link retry action when a revealed mirror was not restored', async () => {
    const revealedLink: PatchResourceLink = {
      ...previewLink,
      obtained: true,
      obtainedExpiresAt: '2026-07-11T00:00:00.000Z',
      revealed: true
    }

    const { container } = await renderCard({ link: revealedLink })

    expect(container.textContent).toContain('查看已获取链接')
    expect(container.textContent).not.toContain(
      'https://pan.example.com/restored'
    )
  })

  it('hydrates a matching restored mirror without another manual request', async () => {
    const restoredLink: PatchResourceAccessLink = {
      id: 21,
      storage: 'user',
      size: '2 GB',
      content: 'https://pan.example.com/restored',
      code: 'restore-code',
      password: 'restore-password',
      hash: ''
    }

    const { container } = await renderCard({
      link: { ...previewLink, obtained: true, revealed: true },
      restoredLink,
      restoredObtainedExpiresAt: '2026-07-11T00:00:00.000Z'
    })

    await act(async () => {
      await Promise.resolve()
    })
    expect(container.textContent).toContain(restoredLink.content)
    expect(container.textContent).toContain('restore-code')
    expect(fetchMock.kunFetchPost).not.toHaveBeenCalled()
  })

  it('keeps the revealed download url clickable only on the link text', async () => {
    const restoredLink: PatchResourceAccessLink = {
      id: 21,
      storage: 'user',
      size: '2 GB',
      content: 'https://pan.example.com/short',
      code: '',
      password: '',
      hash: ''
    }

    const { container } = await renderCard({
      link: { ...previewLink, obtained: true, revealed: true },
      restoredLink,
      restoredObtainedExpiresAt: '2026-07-11T00:00:00.000Z'
    })

    const url = [...container.querySelectorAll('a')].find(
      (el) => el.getAttribute('href') === restoredLink.content
    )
    expect(url).toBeTruthy()
    expect(url!.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['w-fit', 'max-w-full', 'break-all'])
    )
    expect(url!.parentElement?.tagName).toBe('DIV')
    expect(classTokens(url!.parentElement?.className)).toEqual(
      expect.arrayContaining(['min-w-0', 'max-w-full'])
    )
    expect(url!.parentElement?.querySelector('a')).toBe(url)
  })

  it('wraps revealed download credentials so they stay inside the card', async () => {
    const restoredLink: PatchResourceAccessLink = {
      id: 21,
      storage: 'user',
      size: '2 GB',
      content:
        'https://pan.quark.cn/s/ui479c1agwgas-very-long-share-path-that-must-wrap',
      code: 'EXTRACT_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      password: 'UNZIP_BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      hash: ''
    }

    const { container } = await renderCard({
      link: { ...previewLink, obtained: true, revealed: true },
      restoredLink,
      restoredObtainedExpiresAt: '2026-07-11T00:00:00.000Z'
    })

    const url = [...container.querySelectorAll('a')].find(
      (el) => el.getAttribute('href') === restoredLink.content
    )
    expect(url).toBeTruthy()
    expect(classTokens(url!.className)).toEqual(
      expect.arrayContaining([
        'min-w-0',
        'w-fit',
        'max-w-full',
        'break-all',
        '[overflow-wrap:anywhere]'
      ])
    )
    expect(classTokens(url!.parentElement?.className)).toEqual(
      expect.arrayContaining(['min-w-0', 'max-w-full'])
    )

    const copyButtons = [
      ...container.querySelectorAll<HTMLButtonElement>(
        'button[aria-label^="复制"]'
      )
    ]
    expect(
      copyButtons.map((button) => button.getAttribute('aria-label'))
    ).toEqual([
      `复制提取码 ${restoredLink.code}`,
      `复制解压码 ${restoredLink.password}`
    ])
    for (const button of copyButtons) {
      expect(classTokens(button.className)).toEqual(
        expect.arrayContaining([
          'min-w-0',
          'max-w-full',
          'h-auto',
          'whitespace-normal',
          'break-all',
          '[overflow-wrap:anywhere]'
        ])
      )
    }
    await act(async () => copyButtons[0].click())
    expect(copyMock.kunCopy).toHaveBeenCalledWith(restoredLink.code)

    // Every wrapper between the address and the card root must be allowed to
    // shrink, or a long address would push the link block wider than the card.
    for (
      let wrapper = url!.parentElement;
      wrapper && wrapper !== container;
      wrapper = wrapper.parentElement
    ) {
      expect(classTokens(wrapper.className)).toEqual(
        expect.arrayContaining(['min-w-0', 'max-w-full'])
      )
    }
  })

  it('ignores a restored mirror with a different link ID', async () => {
    const mismatchedLink: PatchResourceAccessLink = {
      id: 22,
      storage: 'user',
      size: '3 GB',
      content: 'https://pan.example.com/wrong-link',
      code: 'wrong-code',
      password: 'wrong-password',
      hash: ''
    }

    const { container } = await renderCard({
      link: { ...previewLink, obtained: true, revealed: true },
      restoredLink: mismatchedLink,
      restoredObtainedExpiresAt: '2026-07-11T00:00:00.000Z'
    })

    await act(async () => {
      await Promise.resolve()
    })
    expect(container.textContent).not.toContain(mismatchedLink.content)
    expect(container.textContent).toContain('查看已获取链接')
  })

  it('clears restore-derived sensitive fields when a new restore omits the mirror', async () => {
    const restoredLink: PatchResourceAccessLink = {
      id: 21,
      storage: 'user',
      size: '2 GB',
      content: 'https://pan.example.com/stale-restored-link',
      code: 'stale-code',
      password: 'stale-password',
      hash: ''
    }
    const revealedLink = { ...previewLink, obtained: true, revealed: true }
    const { container } = await renderCard({
      link: revealedLink,
      restoredLink,
      restoredObtainedExpiresAt: '2026-07-11T00:00:00.000Z'
    })
    expect(container.textContent).toContain(restoredLink.content)

    const { ResourceDownloadCard } = await import(
      '~/components/patch/resource/DownloadCard'
    )
    await act(async () => {
      root!.render(
        <ResourceDownloadCard
          resource={resource}
          link={revealedLink}
          linkIndex={1}
        />
      )
    })

    expect(container.textContent).not.toContain(restoredLink.content)
    expect(container.textContent).not.toContain('stale-code')
    expect(container.textContent).toContain('查看已获取链接')
  })

  it('keeps a manual access result after a restore prop is later removed', async () => {
    const manualLink: PatchResourceAccessLink = {
      id: 21,
      storage: 'user',
      size: '2 GB',
      content: 'https://pan.example.com/manual-link',
      code: 'manual-code',
      password: 'manual-password',
      hash: ''
    }
    const restoredLink: PatchResourceAccessLink = {
      ...manualLink,
      content: 'https://pan.example.com/restored-prop-link'
    }
    const revealedLink = { ...previewLink, obtained: true, revealed: true }
    fetchMock.kunFetchPost.mockResolvedValueOnce({
      link: manualLink,
      access: {
        kind: 'reused',
        actorType: 'visitor',
        cost: 0,
        obtainedExpiresAt: '2026-07-11T00:00:00.000Z'
      }
    })
    const { container } = await renderCard({ link: revealedLink })
    await act(async () => {
      container.querySelector('button')!.click()
    })
    expect(container.textContent).toContain(manualLink.content)

    const { ResourceDownloadCard } = await import(
      '~/components/patch/resource/DownloadCard'
    )
    await act(async () => {
      root!.render(
        <ResourceDownloadCard
          resource={resource}
          link={revealedLink}
          linkIndex={1}
          restoredLink={restoredLink}
          restoredObtainedExpiresAt="2026-07-11T00:00:00.000Z"
        />
      )
    })
    await act(async () => {
      root!.render(
        <ResourceDownloadCard
          resource={resource}
          link={revealedLink}
          linkIndex={1}
        />
      )
    })

    expect(container.textContent).toContain(manualLink.content)
    expect(container.textContent).toContain('manual-code')
    expect(container.textContent).not.toContain(restoredLink.content)
  })
})
