import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import type { PatchSubmission } from '~/types/api/patchSubmission'

globalThis.React = React

const fetchMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  formData: vi.fn()
}))

const editorMocks = vi.hoisted(() => ({
  payloadFlush: vi.fn(),
  orderFlush: vi.fn(),
  cancelPending: vi.fn(),
  clearStorage: vi.fn()
}))
vi.mock('~/utils/patchSubmissionUploadDraft', () => ({
  clearPatchSubmissionDraftStorage: editorMocks.clearStorage
}))

vi.mock('~/components/message/NotificationTargetReady', () => ({
  NotificationTargetReady: () => null
}))
vi.mock('~/utils/kunFetch', () => ({
  kunFetchGet: fetchMocks.get,
  kunFetchPost: fetchMocks.post,
  kunFetchFormData: fetchMocks.formData
}))

vi.mock('~/utils/vndb', () => ({ fetchVNDBDetails: vi.fn() }))
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() })
}))
vi.mock('@bprogress/next', () => ({
  useRouter: () => ({ refresh: vi.fn() })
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

vi.mock('@heroui/input', () => ({
  Input: ({
    label,
    placeholder,
    value,
    isReadOnly,
    onChange
  }: {
    label?: string
    placeholder?: string
    value?: string
    isReadOnly?: boolean
    onChange?: React.ChangeEventHandler<HTMLInputElement>
  }) => (
    <input
      aria-label={label ?? placeholder}
      value={value ?? ''}
      readOnly={isReadOnly}
      onChange={onChange}
    />
  )
}))
vi.mock('@heroui/react', () => {
  const Input = ({
    label,
    placeholder,
    value,
    isReadOnly,
    isDisabled,
    onChange,
    onValueChange,
    onPaste
  }: {
    label?: string
    placeholder?: string
    value?: string
    isReadOnly?: boolean
    isDisabled?: boolean
    onChange?: React.ChangeEventHandler<HTMLInputElement>
    onValueChange?: (value: string) => void
    onPaste?: React.ClipboardEventHandler<HTMLInputElement>
  }) => (
    <input
      aria-label={label ?? placeholder}
      value={value ?? ''}
      readOnly={isReadOnly}
      disabled={isDisabled}
      onChange={(event) => {
        onChange?.(event)
        onValueChange?.(event.target.value)
      }}
      onPaste={onPaste}
    />
  )

  return {
    Avatar: () => null,
    Button: ({
      children,
      isDisabled,
      onPress,
      'aria-label': ariaLabel
    }: {
      children?: React.ReactNode
      isDisabled?: boolean
      onPress?: () => void
      'aria-label'?: string
    }) => (
      <button aria-label={ariaLabel} disabled={isDisabled} onClick={onPress}>
        {children}
      </button>
    ),
    Card: ({ children }: { children?: React.ReactNode }) => (
      <section>{children}</section>
    ),
    CardBody: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    CardHeader: ({ children }: { children?: React.ReactNode }) => (
      <header>{children}</header>
    ),
    Checkbox: ({
      children,
      isDisabled,
      isSelected,
      onValueChange
    }: {
      children?: React.ReactNode
      isDisabled?: boolean
      isSelected?: boolean
      onValueChange?: (selected: boolean) => void
    }) => (
      <label>
        <input
          type="checkbox"
          disabled={isDisabled}
          checked={isSelected}
          onChange={(event) => onValueChange?.(event.target.checked)}
        />
        {children}
      </label>
    ),
    Chip: ({
      children,
      onClose
    }: {
      children?: React.ReactNode
      onClose?: () => void
    }) => (
      <span>
        {children}
        {onClose && (
          <button aria-label="删除别名" onClick={onClose}>
            ×
          </button>
        )}
      </span>
    ),
    Image: ({ src, alt }: { src?: string; alt?: string }) => (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt} />
    ),
    Input,
    Modal: ({
      children,
      isOpen
    }: {
      children?: React.ReactNode
      isOpen?: boolean
    }) => (isOpen ? <div role="dialog">{children}</div> : null),
    ModalContent: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    ModalHeader: ({ children }: { children?: React.ReactNode }) => (
      <h2>{children}</h2>
    ),
    ModalBody: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    ModalFooter: ({ children }: { children?: React.ReactNode }) => (
      <footer>{children}</footer>
    ),
    Switch: ({
      children,
      isDisabled,
      isSelected,
      onValueChange
    }: {
      children?: React.ReactNode
      isDisabled?: boolean
      isSelected?: boolean
      onValueChange?: (selected: boolean) => void
    }) => (
      <label>
        <input
          aria-label="文章内容分级"
          type="checkbox"
          disabled={isDisabled}
          checked={isSelected}
          onChange={(event) => onValueChange?.(event.target.checked)}
        />
        {children}
      </label>
    ),
    Textarea: ({
      placeholder,
      value,
      isReadOnly,
      onChange
    }: {
      placeholder?: string
      value?: string
      isReadOnly?: boolean
      onChange?: React.ChangeEventHandler<HTMLTextAreaElement>
    }) => (
      <textarea
        aria-label={placeholder}
        value={value ?? ''}
        readOnly={isReadOnly}
        onChange={onChange}
      />
    )
  }
})

vi.mock('~/components/edit/components/FetchPreview', () => ({
  FetchPreview: () => <div />
}))
vi.mock('~/utils/resizeImage', () => ({
  checkImageValid: () => true,
  compressDataURLToWebp: async () =>
    new Blob(['banner-original'], { type: 'image/webp' }),
  resizeImage: async () => ''
}))
// The real cropper needs a canvas. What the guard cares about is only that a
// cropped cover and its original have been handed over, so the mock exposes the
// two callbacks that do that.
vi.mock('~/components/kun/cropper/KunImageCropper', () => ({
  KunImageCropper: ({
    onImageComplete,
    onOriginalImageComplete
  }: {
    onImageComplete?: (image: string) => void
    onOriginalImageComplete?: (image: string) => void | Promise<void>
  }) => (
    <>
      <button
        onClick={() => onImageComplete?.('data:image/webp;base64,Y3JvcA==')}
      >
        选择封面
      </button>
      <button
        onClick={() =>
          void onOriginalImageComplete?.('data:image/webp;base64,b3JpZw==')
        }
      >
        生成封面原图
      </button>
    </>
  )
}))
vi.mock('~/components/submission/SubmissionGalleryInput', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    SubmissionGalleryInput: forwardRef(
      function MockSubmissionGalleryInput(_props, ref) {
        useImperativeHandle(ref, () => ({
          flushOrder: editorMocks.orderFlush
        }))
        return <div>游戏截图</div>
      }
    )
  }
})
vi.mock('~/components/submission/SubmissionIntroduction', () => ({
  SubmissionIntroduction: ({ editable }: { editable: boolean }) => (
    <textarea aria-label="游戏介绍" readOnly={!editable} />
  )
}))
vi.mock('~/components/submission/SubmissionPreview', () => ({
  SubmissionPreview: ({ flush }: { flush: () => Promise<unknown> }) => (
    <button onClick={() => void flush()}>预览</button>
  )
}))
vi.mock('~/hooks/usePatchSubmissionAutosave', () => ({
  usePatchSubmissionAutosave: () => ({
    queueSave: vi.fn(),
    flush: editorMocks.payloadFlush,
    cancelPending: editorMocks.cancelPending
  })
}))

import { SubmissionEditor } from '~/components/submission/SubmissionEditor'
import {
  usePatchSubmissionStore,
  emptyPatchSubmissionPayload
} from '~/store/patchSubmissionStore'

const rejectedSubmission: PatchSubmission = {
  id: 41,
  status: 'rejected',
  payload: {
    name: 'Rejected game',
    introduction: 'Rejected introduction',
    vndbId: 'v41',
    vndbRelationId: 'r41',
    bangumiId: '41',
    steamId: '410',
    dlsiteCode: '',
    dlsiteCircleName: '',
    dlsiteCircleLink: '',
    vndbTags: [],
    vndbDevelopers: [],
    bangumiTags: ['乙女'],
    bangumiDevelopers: [],
    steamTags: [],
    steamDevelopers: [],
    steamAliases: [],
    officialUrl: 'https://example.test',
    alias: ['Rejected alias'],
    tag: ['Manual tag'],
    released: '2026-08-28',
    contentLimit: 'sfw',
    isDuplicate: false
  },
  payloadVersion: 1,
  revision: 2,
  heldAmount: 10,
  roleAtCreation: 1,
  reviewReason: '不在收录范围内',
  reviewedAt: '2026-08-28T00:00:00.000Z',
  patchUniqueId: null,
  bannerUrl: null,
  externalSource: 'vndb',
  externalFetchedAt: '2026-08-27T00:00:00.000Z',
  gallery: [],
  submittedAt: '2026-08-27T00:00:00.000Z',
  created: '2026-08-27T00:00:00.000Z',
  updated: '2026-08-28T00:00:00.000Z'
}

describe('rejected patch submission controls', () => {
  let dom: JSDOM
  let root: Root

  beforeEach(() => {
    vi.clearAllMocks()
    usePatchSubmissionStore.getState().reset()
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost/submission/41'
    })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(dom.window.document.getElementById('root')!)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  })

  it('keeps the form visible while disabling every editing and fetch control', async () => {
    await act(async () => {
      root.render(<SubmissionEditor submission={rejectedSubmission} />)
      await Promise.resolve()
    })

    expect(
      dom.window.document.querySelector('a[href="/workspace/entries"]')
        ?.textContent
    ).toContain('返回工作台')

    const buttons = [...dom.window.document.querySelectorAll('button')]
    for (const label of [
      '获取 VNDB 数据',
      '获取 Release 数据',
      '获取 Bangumi 数据',
      '获取 Steam 数据'
    ]) {
      const button = buttons.find((item) => item.textContent === label)
      expect(button, `${label} should remain visible`).toBeDefined()
      expect(button?.disabled, `${label} should be disabled`).toBe(true)
    }

    for (const label of [
      '游戏名称',
      '请输入 VNDB ID, 例如 v19658',
      '请输入 Release ID, 例如 r5879',
      '请输入 Bangumi 条目 ID, 例如 172612',
      '请输入 Steam App ID, 例如 3655150',
      '输入 Steam 商店链接或官方网站链接',
      '发售日期',
      '输入后点击加号添加'
    ]) {
      const input = dom.window.document.querySelector<HTMLInputElement>(
        `input[aria-label="${label}"]`
      )
      expect(input, `${label} should remain visible`).not.toBeNull()
      expect(input?.readOnly, `${label} should be read-only`).toBe(true)
    }

    const tags = dom.window.document.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label^="批量添加标签"]'
    )
    expect(tags?.readOnly).toBe(true)
    expect(
      dom.window.document.querySelector<HTMLInputElement>(
        'input[aria-label="文章内容分级"]'
      )?.disabled
    ).toBe(true)
    expect(
      dom.window.document.querySelector<HTMLButtonElement>(
        'button[aria-label="添加 OtomeGame 别名"]'
      )?.disabled
    ).toBe(true)
    expect(
      dom.window.document.querySelector('button[aria-label="删除别名"]')
    ).toBeNull()
    expect(dom.window.document.body.textContent).toContain('Rejected alias')
    expect(dom.window.document.body.textContent).toContain('暂无可显示的封面')
    expect(buttons.some((button) => button.textContent === '选择封面')).toBe(
      false
    )
    expect(buttons.some((button) => button.textContent === '保存草稿')).toBe(
      false
    )
    expect(buttons.some((button) => button.textContent === '提交审核')).toBe(
      false
    )

    buttons.find((button) => button.textContent === '获取 VNDB 数据')?.click()
    expect(fetchMocks.get).not.toHaveBeenCalled()
    expect(fetchMocks.post).not.toHaveBeenCalled()
  })
})

const draftSubmission: PatchSubmission = {
  ...rejectedSubmission,
  id: 42,
  status: 'draft',
  reviewReason: null,
  reviewedAt: null
}

describe('draft submission order synchronization', () => {
  let dom: JSDOM
  let root: Root

  const submitButton = () =>
    [...dom.window.document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === '提交审核'
    )

  const findButton = (label: string) =>
    [...dom.window.document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === label
    )

  const press = async (label: string) => {
    await act(async () => {
      findButton(label)?.click()
      for (let tick = 0; tick < 8; tick += 1) await Promise.resolve()
    })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    editorMocks.payloadFlush.mockResolvedValue({ ok: true })
    editorMocks.orderFlush.mockResolvedValue({ ok: true })
    fetchMocks.post.mockResolvedValue({})
    usePatchSubmissionStore.getState().reset()
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost/submission/42'
    })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(dom.window.document.getElementById('root')!)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  })

  it('keeps submission available and synchronizes order on meaningful actions', async () => {
    await act(async () => {
      root.render(<SubmissionEditor submission={draftSubmission} />)
      await Promise.resolve()
    })
    await act(async () => {
      usePatchSubmissionStore.setState({ assetDraftLoaded: true })
      await Promise.resolve()
    })
    expect(submitButton()?.disabled).toBe(false)

    await act(async () => {
      usePatchSubmissionStore.setState({ assetOrderDirty: true })
      await Promise.resolve()
    })

    expect(submitButton()?.disabled).toBe(false)

    await press('保存草稿')
    await press('预览')
    await press('提交审核')

    expect(editorMocks.payloadFlush).toHaveBeenCalledTimes(3)
    expect(editorMocks.orderFlush).toHaveBeenCalledTimes(3)
    expect(fetchMocks.post).toHaveBeenCalledWith('/patch-submission/42/submit')
  })

  it('stops submission when automatic order synchronization fails', async () => {
    editorMocks.orderFlush.mockResolvedValue({
      ok: false,
      reason: 'error',
      message: '截图列表已变化, 请刷新后重新排序'
    })
    await act(async () => {
      root.render(<SubmissionEditor submission={draftSubmission} />)
      await Promise.resolve()
    })
    await act(async () => {
      usePatchSubmissionStore.setState({
        assetDraftLoaded: true,
        assetOrderDirty: true
      })
      await Promise.resolve()
    })

    await press('提交审核')

    expect(editorMocks.payloadFlush).toHaveBeenCalledOnce()
    expect(editorMocks.orderFlush).toHaveBeenCalledOnce()
    expect(fetchMocks.post).not.toHaveBeenCalled()
    expect(submitButton()?.disabled).toBe(false)
  })

  it('cancels clear without any server or browser-storage writes', async () => {
    await act(async () => {
      root.render(<SubmissionEditor submission={draftSubmission} />)
    })
    await press('清除信息')
    expect(dom.window.document.body.textContent).toContain(
      '草稿、投稿状态和押金均保留'
    )
    await press('取消')
    expect(fetchMocks.post).not.toHaveBeenCalled()
    expect(editorMocks.cancelPending).not.toHaveBeenCalled()
    expect(editorMocks.clearStorage).not.toHaveBeenCalled()
    expect(usePatchSubmissionStore.getState().payload.name).toBe(
      draftSubmission.payload.name
    )
  })

  it('waits for sent saves, clears in place and resets local cover/gallery state only after confirmation', async () => {
    fetchMocks.post.mockResolvedValue({
      ...draftSubmission,
      revision: 3,
      payload: emptyPatchSubmissionPayload,
      fetchedExternalIds: {},
      bannerUrl: null,
      gallery: []
    })
    await act(async () => {
      root.render(<SubmissionEditor submission={draftSubmission} />)
    })
    await press('选择封面')
    await press('清除信息')
    expect(fetchMocks.post).not.toHaveBeenCalled()
    await press('确认清除')
    expect(editorMocks.cancelPending).toHaveBeenCalledBefore(fetchMocks.post)
    expect(fetchMocks.post).toHaveBeenCalledWith('/patch-submission/42/clear')
    expect(editorMocks.clearStorage).toHaveBeenCalledWith(42)
    expect(usePatchSubmissionStore.getState()).toMatchObject({
      revision: 3,
      payload: { name: '', isDuplicate: false },
      gallery: [],
      bannerUrl: null
    })
    expect(editorMocks.payloadFlush).not.toHaveBeenCalled()
  })

  it('uses the authenticated submission endpoint for all external fetches', async () => {
    fetchMocks.get.mockResolvedValue({})
    fetchMocks.post.mockImplementation(
      async (url: string, body?: Record<string, unknown>) => {
        if (url !== '/patch-submission/42/external-data') return {}
        if (body?.source === 'vndb') {
          return {
            titles: ['Game'],
            released: '2026-08-30',
            tags: [],
            developers: ['VNDB Studio'],
            producers: []
          }
        }
        if (body?.source === 'bangumi') {
          return {
            name: 'Game',
            nameCn: '',
            summary: '',
            tags: [],
            developers: ['Bangumi Studio'],
            companyReferences: []
          }
        }
        return {
          name: 'Game',
          aliases: {},
          releaseDate: '',
          tags: [],
          developers: [{ name: 'Steam Studio', link: 'https://example.test' }]
        }
      }
    )
    await act(async () => {
      root.render(<SubmissionEditor submission={draftSubmission} />)
      await Promise.resolve()
    })

    await press('获取 VNDB 数据')
    await press('获取 Bangumi 数据')
    await press('获取 Steam 数据')

    expect(fetchMocks.post).toHaveBeenCalledWith(
      '/patch-submission/42/external-data',
      { source: 'vndb', lookupId: 'v41' }
    )
    expect(fetchMocks.post).toHaveBeenCalledWith(
      '/patch-submission/42/external-data',
      { source: 'bangumi', lookupId: '41' }
    )
    expect(fetchMocks.post).toHaveBeenCalledWith(
      '/patch-submission/42/external-data',
      { source: 'steam', lookupId: '410' }
    )
    expect(fetchMocks.post).not.toHaveBeenCalledWith(
      '/edit/bangumi',
      expect.anything()
    )
    expect(fetchMocks.post).not.toHaveBeenCalledWith(
      '/edit/steam',
      expect.anything()
    )
  })

  it.each(['VNDB', 'Bangumi', 'Steam'])(
    'clears the %s retry reminder only after authenticated metadata retrieval succeeds',
    async (source) => {
      const field = `${source.toLowerCase()}Id`
      fetchMocks.get.mockResolvedValue({
        uniqueId: 'shared',
        duplicates: [
          { uniqueId: 'shared', name: 'Shared game', matchedFields: [field] }
        ]
      })
      fetchMocks.post.mockResolvedValue(
        source === 'VNDB'
          ? { titles: ['Game'], released: '', tags: [], developers: [] }
          : source === 'Bangumi'
            ? {
                name: 'Game',
                nameCn: '',
                summary: '',
                tags: [],
                developers: []
              }
            : { name: 'Game', aliases: {}, tags: [], developers: [] }
      )
      await act(async () =>
        root.render(<SubmissionEditor submission={draftSubmission} />)
      )
      await press(`获取 ${source} 数据`)
      const reminder = () =>
        [...document.querySelectorAll('[role="alert"]')].find((node) =>
          node.textContent?.includes('重新点击')
        )
      const confirmationSection = document.querySelector(
        '[aria-label="外部 ID 重复确认"]'
      )
      const vndbHeading = [...document.querySelectorAll('h2')].find((node) =>
        node.textContent?.includes('VNDB ID')
      )
      expect(
        confirmationSection &&
          vndbHeading &&
          Boolean(
            confirmationSection.compareDocumentPosition(vndbHeading) &
              dom.window.Node.DOCUMENT_POSITION_FOLLOWING
          )
      ).toBe(true)
      expect(reminder()?.textContent).toContain(`「获取 ${source} 数据」`)
      expect(fetchMocks.post).not.toHaveBeenCalled()
      await act(async () =>
        (
          document.querySelector('input[type="checkbox"]') as HTMLInputElement
        ).click()
      )
      expect(reminder()?.textContent).toContain('已勾选确认，请重新点击下方的')
      await press(`获取 ${source} 数据`)
      expect(fetchMocks.post).toHaveBeenCalledWith(
        '/patch-submission/42/external-data',
        expect.objectContaining({ source: source.toLowerCase() })
      )
      expect(reminder()).toBeUndefined()
    }
  )
})

/**
 * A cropped cover lives only in the banner input's React state. Saving the draft
 * writes everything else to the server, so walking past it silently is how a
 * crop disappears on the next reload.
 */
describe('draft submission unsaved cover guard', () => {
  let dom: JSDOM
  let root: Root

  const findButton = (label: string) =>
    [...dom.window.document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === label
    )

  const dialog = () => dom.window.document.querySelector('[role="dialog"]')

  const press = async (label: string) => {
    await act(async () => {
      findButton(label)?.click()
      for (let tick = 0; tick < 8; tick += 1) await Promise.resolve()
    })
  }

  /** Hands the banner input a crop and its original, as the cropper would. */
  const cropCover = async () => {
    await press('选择封面')
    await press('生成封面原图')
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    editorMocks.payloadFlush.mockResolvedValue({ ok: true })
    editorMocks.orderFlush.mockResolvedValue({ ok: true })
    fetchMocks.post.mockResolvedValue({})
    fetchMocks.formData.mockResolvedValue({
      bannerKey: 'banner/42.avif',
      bannerUrl: 'https://cdn.example/worktrees/wt-a/banner/42.avif'
    })
    usePatchSubmissionStore.getState().reset()
    dom = new JSDOM('<!doctype html><div id="root"></div>', {
      url: 'http://localhost/submission/42'
    })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(dom.window.document.getElementById('root')!)
    await act(async () => {
      root.render(<SubmissionEditor submission={draftSubmission} />)
      await Promise.resolve()
    })
    await act(async () => {
      usePatchSubmissionStore.setState({ assetDraftLoaded: true })
      await Promise.resolve()
    })
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  })

  it('saves the draft straight away when no cover is waiting', async () => {
    await press('保存草稿')

    expect(dialog()).toBeNull()
    expect(editorMocks.payloadFlush).toHaveBeenCalledOnce()
  })

  it('asks before saving a draft that would leave the crop behind', async () => {
    await cropCover()
    await press('保存草稿')

    expect(dialog()).not.toBeNull()
    // Nothing has been saved yet: the question is asked instead of after the
    // fact, so choosing to upload still happens before the draft write.
    expect(editorMocks.payloadFlush).not.toHaveBeenCalled()

    await press('上传封面并保存')

    expect(fetchMocks.formData).toHaveBeenCalledOnce()
    const [route, formData] = fetchMocks.formData.mock.calls[0] as [
      string,
      FormData
    ]
    expect(route).toBe('/patch-submission/asset')
    expect(formData.get('kind')).toBe('banner')
    expect(formData.get('submissionId')).toBe('42')
    expect(formData.get('banner')).toBeInstanceOf(Blob)
    expect(formData.get('bannerOriginal')).toBeInstanceOf(Blob)
    expect(usePatchSubmissionStore.getState().bannerUrl).toBe(
      'https://cdn.example/worktrees/wt-a/banner/42.avif'
    )
    expect(editorMocks.payloadFlush).toHaveBeenCalledOnce()
    expect(dialog()).toBeNull()
  })

  it('lets the author save the draft without the cover', async () => {
    await cropCover()
    await press('保存草稿')
    await press('仅保存草稿')

    expect(fetchMocks.formData).not.toHaveBeenCalled()
    expect(editorMocks.payloadFlush).toHaveBeenCalledOnce()
    expect(dialog()).toBeNull()
  })

  it('keeps the question open and saves nothing when the cover upload fails', async () => {
    fetchMocks.formData.mockResolvedValue('封面上传失败')
    await cropCover()
    await press('保存草稿')
    await press('上传封面并保存')

    expect(fetchMocks.formData).toHaveBeenCalledOnce()
    expect(editorMocks.payloadFlush).not.toHaveBeenCalled()
    // Still up, so the author can retry or decide to go on without the cover.
    expect(dialog()).not.toBeNull()
  })

  it('asks before submitting and submits once the cover has landed', async () => {
    await cropCover()
    await press('提交审核')

    expect(dialog()).not.toBeNull()
    expect(fetchMocks.post).not.toHaveBeenCalled()

    await press('上传封面并提交')

    expect(fetchMocks.formData).toHaveBeenCalledOnce()
    expect(fetchMocks.post).toHaveBeenCalledWith('/patch-submission/42/submit')
  })

  it('stops asking once the cover has been uploaded on its own', async () => {
    await cropCover()
    await press('保存封面')
    await press('保存草稿')

    expect(dialog()).toBeNull()
    expect(editorMocks.payloadFlush).toHaveBeenCalledOnce()
  })
})
