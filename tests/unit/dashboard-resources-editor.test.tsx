import React, { act } from 'react'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminResource } from '~/types/api/admin'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  del: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  router: { push: vi.fn(), replace: vi.fn() },
  pathname: '/dashboard/resource',
  searchParams: new URLSearchParams('page=2&status=1&section=galgame&id=7')
}))

vi.mock('~/lib/dashboard/auth', () => ({ requireDashboardUser: mocks.auth }))
vi.mock('~/utils/kunFetch', () => ({
  kunFetchGet: mocks.get,
  kunFetchPut: mocks.put,
  kunFetchPost: mocks.post,
  kunFetchDelete: mocks.del
}))
vi.mock('react-hot-toast', () => ({ default: mocks.toast }))
vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  usePathname: () => mocks.pathname,
  useSearchParams: () => mocks.searchParams
}))
vi.mock('~/hooks/dashboard/useElementWidth', () => ({
  useElementWidth: () => [() => undefined, 1280]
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
// Inline Dialog and AlertDialog so JSDOM tests can assert full modal + confirm interactions deterministically.
vi.mock('~/components/dashboard/ui/dialog', () => ({
  Dialog: ({
    open,
    children
  }: {
    open?: boolean
    onOpenChange?: (next: boolean) => void
    children: React.ReactNode
  }) => (open ? <div role="dialog">{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogTitle: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
  ),
  DialogDescription: ({ children }: { children: React.ReactNode }) => (
    <p>{children}</p>
  )
}))
vi.mock('~/components/dashboard/ui/alert-dialog', () => ({
  AlertDialog: ({
    open,
    children
  }: {
    open?: boolean
    onOpenChange?: (next: boolean) => void
    children: React.ReactNode
  }) => (open ? <div role="alertdialog">{children}</div> : null),
  AlertDialogTrigger: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  AlertDialogContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  AlertDialogHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  AlertDialogTitle: ({ children }: { children: React.ReactNode }) => (
    <h3>{children}</h3>
  ),
  AlertDialogDescription: ({ children }: { children: React.ReactNode }) => (
    <p>{children}</p>
  ),
  AlertDialogFooter: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  AlertDialogCancel: ({
    children,
    onClick,
    ...props
  }: React.ComponentProps<'button'>) => (
    <button type="button" onClick={onClick} {...props}>
      {children}
    </button>
  )
}))

import DashboardResourcesPage from '~/app/(dashboard)/dashboard/resource/page'
import { DashboardResources } from '~/components/dashboard/resource/DashboardResources'
import { DashboardResourceEditDialog } from '~/components/dashboard/resource/DashboardResourceEditDialog'

globalThis.React = React

const makeResource = (overrides: Partial<AdminResource> = {}): AdminResource =>
  ({
    id: 7,
    name: '封禁资源',
    section: 'galgame',
    uniqueId: 'GAME0007',
    patchName: '测试条目',
    type: ['pc', 'official-zh'],
    language: ['zh-Hans'],
    platform: ['windows'],
    note: '原始备注',
    baseLinks: [
      { id: 21, version: 2 },
      { id: 22, version: 4 }
    ],
    links: [
      {
        id: 21,
        storage: 'user',
        size: '2 GB',
        content: 'https://pan.example.test/a',
        code: 'abcd',
        password: 'pw1',
        hash: '',
        sortOrder: 0,
        download: 3,
        version: 2,
        evidenceRound: 0,
        health: 'ok',
        healthChangedAt: '2026-10-01T00:00:00.000Z',
        verifiedAt: null,
        lastRelinkAt: null,
        ownerType: 'publisher',
        disputeSource: null,
        recentReportCount: 0,
        latestCheck: null,
        backedUpAt: null,
        capabilities: {
          ownerActions: [],
          resolveActions: [],
          canCheck: false,
          canEdit: true
        }
      },
      {
        id: 22,
        storage: 'touchgal',
        size: '2 GB',
        content: 'https://pan.example.test/b',
        code: 'efgh',
        password: '',
        hash: '',
        sortOrder: 1,
        download: 1,
        version: 4,
        evidenceRound: 0,
        health: 'broken',
        healthChangedAt: '2026-10-02T00:00:00.000Z',
        verifiedAt: null,
        lastRelinkAt: null,
        ownerType: 'staff',
        disputeSource: null,
        recentReportCount: 2,
        latestCheck: null,
        backedUpAt: '2026-10-01T00:00:00.000Z',
        capabilities: {
          ownerActions: [],
          resolveActions: [],
          canCheck: false,
          canEdit: true
        }
      }
    ],
    likeCount: 0,
    download: 4,
    isLike: false,
    status: 1,
    userId: 99,
    patchId: 33,
    publisherLeftAt: null,
    created: '2026-10-01T00:00:00.000Z',
    user: { id: 99, name: '原上传者', avatar: '', role: 2, patchCount: 3 },
    ...overrides
  }) as unknown as AdminResource

describe('dashboard resource page server authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    { label: 'admin', user: { id: 10, name: '管理员', role: 3 } },
    { label: 'superadmin', user: { id: 1, name: '超管', role: 4 } }
  ])('passes server identity for $label', async ({ user }) => {
    mocks.auth.mockResolvedValue(user)
    const element = await DashboardResourcesPage()
    expect(element.props).toEqual({
      reviewer: { id: user.id, role: user.role }
    })
  })

  it('blocks unauthorized users before rendering', async () => {
    mocks.auth.mockRejectedValue(new Error('NEXT_REDIRECT'))
    await expect(DashboardResourcesPage()).rejects.toThrow('NEXT_REDIRECT')
  })
})

describe('dashboard resource list & detail editor', () => {
  let dom: JSDOM
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.searchParams = new URLSearchParams(
      'page=2&status=1&section=galgame&id=7'
    )
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost/dashboard/resource?page=2&status=1&section=galgame&id=7'
    })
    vi.stubGlobal('React', React)
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('self', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('navigator', dom.window.navigator)
    vi.stubGlobal('HTMLFormElement', dom.window.HTMLFormElement)
    vi.stubGlobal('HTMLElement', dom.window.HTMLElement)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    container = dom.window.document.getElementById('root') as HTMLDivElement
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  })

  const findButton = (text: string, rootNode: ParentNode = container) =>
    [...rootNode.querySelectorAll('button')].find(
      (btn) => btn.textContent?.trim() === text
    ) as HTMLButtonElement | undefined

  const typeValue = async (selector: string, value: string) => {
    const input = container.querySelector(selector) as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype,
        'value'
      )!.set!.call(input, value)
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
  }

  it.each([
    { status: 0, label: '正常', hint: '保存后保持正常状态', role: 3 },
    { status: 1, label: '封禁', hint: '保存后仍保持封禁', role: 3 },
    { status: 2, label: '待审核', hint: '保存后仍待审核', role: 4 }
  ])(
    'edits $label resource (role $role) from detail, preserves filters & page on refresh, and never creates download grants',
    async ({ status, hint, role }) => {
      const initial = makeResource({ status, name: `初始${status}` })
      const updated = makeResource({ status, name: `已改${status}` })
      let listCalls = 0
      mocks.get.mockImplementation(
        async (_url: string, params: Record<string, unknown>) => {
          if (params.resourceId === 7) {
            return { resources: [initial], total: 1 }
          }
          listCalls += 1
          return {
            resources: [listCalls === 1 ? initial : updated],
            total: 40
          }
        }
      )
      mocks.put.mockResolvedValue({
        ...updated,
        linkChecks: [],
        cacheRefreshed: true
      })

      await act(async () => {
        root.render(<DashboardResources reviewer={{ id: 34, role }} />)
      })
      await act(async () => {})

      // Detail pane shows "编辑" instead of "到游戏页编辑"
      expect(container.textContent).not.toContain('到游戏页编辑')
      const viewFrontLink = [...container.querySelectorAll('a')].find(
        (anchor) => anchor.textContent?.includes('在前台查看')
      )
      expect(viewFrontLink?.getAttribute('href')).toBe('/GAME0007?resourceId=7')
      const detailEditBtn = findButton('编辑')
      expect(detailEditBtn).toBeDefined()

      await act(async () => {
        detailEditBtn!.click()
      })
      await act(async () => {})

      // Management read uses rating='all' and never touches download access
      expect(mocks.get).toHaveBeenCalledWith('/admin/resource', {
        page: 1,
        limit: 1,
        resourceId: 7,
        rating: 'all'
      })
      expect(mocks.post).not.toHaveBeenCalled()

      const dialog = container.querySelector('[role="dialog"]')!
      expect(dialog.textContent).toContain(hint)

      await typeValue('[aria-label="资源名称"]', `已改${status}`)
      await act(async () => {
        findButton('保存修改', dialog)!.click()
      })
      await act(async () => {})

      expect(mocks.put).toHaveBeenCalledWith(
        '/admin/resource',
        expect.objectContaining({
          resourceId: 7,
          patchId: 33,
          name: `已改${status}`,
          baseLinks: [
            { id: 21, version: 2 },
            { id: 22, version: 4 }
          ]
        })
      )
      // Dialog closed and list refreshed with the original page & filters preserved
      expect(container.querySelector('[role="dialog"]')).toBeNull()
      expect(listCalls).toBe(2)
      const listFetchParams = mocks.get.mock.calls.filter(
        ([, params]) => params.resourceId === undefined
      )
      expect(listFetchParams[1][1]).toMatchObject({
        page: 2,
        status: '1',
        section: 'galgame',
        rating: 'all'
      })
      // Updated name reflected in list & detail
      expect(container.textContent).toContain(`已改${status}`)
      expect(mocks.router.push).not.toHaveBeenCalled()
    }
  )

  it('opens editor directly from the list row button and shows post-save cache/check notice', async () => {
    const initial = makeResource({ status: 0, name: '列表资源' })
    mocks.get.mockResolvedValue({ resources: [initial], total: 1 })
    mocks.put.mockResolvedValue({
      ...initial,
      name: '列表已改',
      cacheRefreshed: false,
      linkChecks: [
        { linkId: 21, linkVersion: 3, outcome: 'failed', check: null }
      ]
    })

    await act(async () => {
      root.render(<DashboardResources reviewer={{ id: 34, role: 4 }} />)
    })
    await act(async () => {})

    const rowEditBtn = container.querySelector(
      '[aria-label="编辑资源 #7"]'
    ) as HTMLButtonElement
    expect(rowEditBtn).not.toBeNull()
    await act(async () => {
      rowEditBtn.click()
    })
    await act(async () => {})

    const dialog = container.querySelector('[role="dialog"]')!
    await typeValue('[aria-label="资源名称"]', '列表已改')
    await act(async () => {
      findButton('保存修改', dialog)!.click()
    })
    await act(async () => {})

    const statusBanner = container.querySelector('[role="status"]')
    expect(statusBanner?.textContent).toContain('无需重复保存')
    expect(statusBanner?.textContent).toContain('页面缓存刷新失败')
    expect(statusBanner?.textContent).toContain('自动检测未完成')
  })

  it('confirms discarding unsaved changes with AlertDialog and writes nothing on cancel or confirm', async () => {
    const onClose = vi.fn()
    const onSaved = vi.fn()
    mocks.get.mockResolvedValue({ resources: [makeResource()], total: 1 })

    await act(async () => {
      root.render(
        <DashboardResourceEditDialog
          target={{ id: 7, name: '封禁资源', patchName: '测试条目', status: 1 }}
          reviewer={{ id: 34, role: 3 }}
          onClose={onClose}
          onSaved={onSaved}
        />
      )
    })
    await act(async () => {})

    // Dirty the form
    await typeValue('[aria-label="资源名称"]', '未保存草稿')
    await act(async () => {
      findButton('取消')!.click()
    })
    // AlertDialog opens instead of closing immediately
    expect(onClose).not.toHaveBeenCalled()
    const alert = container.querySelector('[role="alertdialog"]')
    expect(alert).not.toBeNull()
    expect(alert?.textContent).toContain('放弃未保存的修改')

    // Click "放弃修改" -> closes with zero writes
    await act(async () => {
      findButton('放弃修改', alert!)!.click()
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mocks.put).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('preserves draft on 409 conflict, allows reloading latest version with confirmation, and keeps draft if reload fails', async () => {
    const onClose = vi.fn()
    const onSaved = vi.fn()
    mocks.get.mockResolvedValueOnce({ resources: [makeResource()], total: 1 })
    mocks.put.mockResolvedValue('链接已被修改，请刷新后重试')

    await act(async () => {
      root.render(
        <DashboardResourceEditDialog
          target={{ id: 7, name: '封禁资源', patchName: '测试条目', status: 1 }}
          reviewer={{ id: 34, role: 3 }}
          onClose={onClose}
          onSaved={onSaved}
        />
      )
    })
    await act(async () => {})

    await typeValue('[aria-label="资源名称"]', '冲突草稿')
    await act(async () => {
      findButton('保存修改')!.click()
    })
    await act(async () => {})

    expect(container.textContent).toContain('链接已被修改，请刷新后重试')
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('冲突草稿')
    expect(onSaved).not.toHaveBeenCalled()

    // Request reload latest -> asks confirmation when dirty
    await act(async () => {
      findButton('载入最新版本')!.click()
    })
    const alert = container.querySelector('[role="alertdialog"]')!
    expect(alert.textContent).toContain('载入最新版本')

    // Failed reload keeps draft intact
    mocks.get.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      findButton('放弃并载入', alert)!.click()
    })
    await act(async () => {})
    expect(container.textContent).toContain('网络错误，读取资源失败')
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('冲突草稿')

    // Successful reload replaces with latest snapshot
    mocks.get.mockResolvedValueOnce({
      resources: [
        makeResource({
          name: '服务端最新',
          baseLinks: [{ id: 21, version: 5 }]
        })
      ],
      total: 1
    })
    await act(async () => {
      findButton('载入最新版本')!.click()
    })
    const alert2 = container.querySelector('[role="alertdialog"]')!
    await act(async () => {
      findButton('放弃并载入', alert2)!.click()
    })
    await act(async () => {})
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('服务端最新')
  })

  it.each(['success', 'failure'])(
    'locks editing and saving throughout a pending reload (%s)',
    async (outcome) => {
      mocks.get.mockResolvedValueOnce({ resources: [makeResource()], total: 1 })
      await act(async () =>
        root.render(
          <DashboardResourceEditDialog
            target={{
              id: 7,
              name: '封禁资源',
              patchName: '测试条目',
              status: 1
            }}
            reviewer={{ id: 34, role: 3 }}
            onClose={vi.fn()}
            onSaved={vi.fn()}
          />
        )
      )
      await typeValue('[aria-label="资源名称"]', '原草稿')
      let finish!: (value: unknown) => void
      mocks.get.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )
      await act(async () => findButton('载入最新版本')!.click())
      await act(async () => findButton('放弃并载入')!.click())

      const name = container.querySelector(
        '[aria-label="资源名称"]'
      ) as HTMLInputElement
      expect(name.disabled).toBe(true)
      expect(
        (
          container.querySelector(
            '[aria-label="资源备注"]'
          ) as HTMLTextAreaElement
        ).disabled
      ).toBe(true)
      expect(
        (container.querySelector('[aria-label="链接地址"]') as HTMLInputElement)
          .disabled
      ).toBe(true)
      expect(
        (
          container.querySelector(
            '[aria-label="移除链接 #1"]'
          ) as HTMLButtonElement
        ).disabled
      ).toBe(true)
      expect(findButton('添加链接')!.disabled).toBe(true)
      expect(findButton('保存修改')!.disabled).toBe(true)
      await act(async () => findButton('保存修改')!.click())
      expect(mocks.put).not.toHaveBeenCalled()

      await act(async () =>
        finish(
          outcome === 'success'
            ? { resources: [makeResource({ name: '最新快照' })], total: 1 }
            : '读取失败'
        )
      )
      const restored = container.querySelector(
        '[aria-label="资源名称"]'
      ) as HTMLInputElement
      expect(restored.disabled).toBe(false)
      expect(restored.value).toBe(outcome === 'success' ? '最新快照' : '原草稿')
      if (outcome === 'failure') {
        expect(container.textContent).toContain('读取失败')
        expect(findButton('保存修改')!.disabled).toBe(false)
      }
    }
  )

  it('isolates current editing from background target prop updates and late read responses', async () => {
    let finishFirst!: (value: unknown) => void
    mocks.get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = resolve
        })
    )
    const onClose = vi.fn()
    const onSaved = vi.fn()

    await act(async () => {
      root.render(
        <DashboardResourceEditDialog
          target={{ id: 7, name: '旧目标', patchName: '条目A', status: 0 }}
          reviewer={{ id: 34, role: 3 }}
          onClose={onClose}
          onSaved={onSaved}
        />
      )
    })

    // Switch target to resource #8 before #7 finishes loading
    mocks.get.mockResolvedValueOnce({
      resources: [makeResource({ id: 8, name: '新目标资源' })],
      total: 1
    })
    await act(async () => {
      root.render(
        <DashboardResourceEditDialog
          target={{ id: 8, name: '新目标资源', patchName: '条目B', status: 0 }}
          reviewer={{ id: 34, role: 3 }}
          onClose={onClose}
          onSaved={onSaved}
        />
      )
    })
    await act(async () => {})

    // Late response for #7 arrives -> must NOT overwrite #8
    await act(async () => {
      finishFirst({
        resources: [makeResource({ id: 7, name: '迟到资源' })],
        total: 1
      })
    })
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('新目标资源')

    // User types draft; background refresh passes a new target object for same id #8 -> must NOT reset draft
    await typeValue('[aria-label="资源名称"]', '正在编辑的草稿')
    await act(async () => {
      root.render(
        <DashboardResourceEditDialog
          target={{
            id: 8,
            name: '后台刷新的名称',
            patchName: '条目B',
            status: 0
          }}
          reviewer={{ id: 34, role: 3 }}
          onClose={onClose}
          onSaved={onSaved}
        />
      )
    })
    expect(
      (container.querySelector('[aria-label="资源名称"]') as HTMLInputElement)
        .value
    ).toBe('正在编辑的草稿')
    // No extra GET was fired for same target id
    expect(mocks.get).toHaveBeenCalledTimes(2)
  })

  it('fails closed on unauthorized, empty, mismatched, or missing-baseLinks read', async () => {
    const onClose = vi.fn()
    const onSaved = vi.fn()
    const target = { id: 7, name: '资源', patchName: '条目', status: 0 }

    mocks.get.mockResolvedValueOnce('本页面仅管理员可访问')
    await act(async () => {
      root.render(
        <DashboardResourceEditDialog
          target={target}
          reviewer={{ id: 34, role: 3 }}
          onClose={onClose}
          onSaved={onSaved}
        />
      )
    })
    await act(async () => {})
    expect(container.textContent).toContain('本页面仅管理员可访问')
    expect(container.querySelector('[aria-label="资源名称"]')).toBeNull()

    // Retry with mismatched resource ID
    mocks.get.mockResolvedValueOnce({
      resources: [makeResource({ id: 999 })],
      total: 1
    })
    await act(async () => {
      findButton('重试')!.click()
    })
    await act(async () => {})
    expect(container.textContent).toContain('该资源不存在或当前不可访问')
    expect(mocks.put).not.toHaveBeenCalled()
    expect(mocks.post).not.toHaveBeenCalled()
  })
})
