import React, { act, type PropsWithChildren } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'

const mocks = vi.hoisted(() => ({
  values: new Map<string, unknown>(),
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  request: vi.fn(),
  push: vi.fn(),
  balance: vi.fn()
}))
vi.mock('localforage', () => ({ default: mocks }))
vi.mock('~/utils/kunFetch', () => ({ kunFetchFormData: mocks.request }))
vi.mock('~/store/userStore', () => ({
  useUserStore: (select: (state: unknown) => unknown) =>
    select({ setMoemoepointBalance: mocks.balance })
}))
vi.mock('@bprogress/next', () => ({
  useRouter: () => ({ push: mocks.push })
}))
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() })
}))
vi.mock('~/hooks/useSoftDuplicateConfirmation', () => ({
  useSoftDuplicateConfirmation: () => ({
    result: {},
    confirmed: false,
    setConfirmed: vi.fn(),
    beforeFetch: vi.fn()
  })
}))
vi.mock('next/link', () => ({
  default: ({ children }: PropsWithChildren) => <a>{children}</a>
}))
vi.mock('@heroui/react', async () => {
  const { useState } = await import('react')
  const Wrapper = ({ children }: PropsWithChildren) => <div>{children}</div>
  return {
    Card: Wrapper,
    CardBody: Wrapper,
    CardHeader: Wrapper,
    Button: ({
      children,
      isDisabled,
      isLoading,
      onPress
    }: PropsWithChildren<{
      isDisabled?: boolean
      isLoading?: boolean
      onPress?: () => void
    }>) => (
      <button
        type="button"
        disabled={isDisabled}
        aria-busy={!!isLoading}
        onClick={onPress}
      >
        {children}
      </button>
    ),
    Switch: ({
      children,
      isSelected,
      onValueChange
    }: PropsWithChildren<{
      isSelected?: boolean
      onValueChange?: (value: boolean) => void
    }>) => (
      <label>
        <input
          type="checkbox"
          role="switch"
          checked={!!isSelected}
          onChange={(event) => onValueChange?.(event.target.checked)}
        />
        {children}
      </label>
    ),
    Checkbox: () => null,
    Input: () => null,
    Modal: ({ children, isOpen }: PropsWithChildren<{ isOpen: boolean }>) =>
      isOpen ? <div role="dialog">{children}</div> : null,
    ModalContent: Wrapper,
    ModalBody: Wrapper,
    ModalHeader: Wrapper,
    ModalFooter: Wrapper,
    useDisclosure: () => {
      const [isOpen, set] = useState(false)
      return { isOpen, onOpen: () => set(true), onClose: () => set(false) }
    }
  }
})
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: PropsWithChildren) => <>{children}</>,
  DragOverlay: () => null,
  closestCenter: vi.fn(),
  defaultDropAnimationSideEffects: vi.fn(),
  KeyboardSensor: vi.fn(),
  PointerSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn()
}))
vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: PropsWithChildren) => <>{children}</>,
  arrayMove: vi.fn(),
  rectSortingStrategy: vi.fn(),
  sortableKeyboardCoordinates: vi.fn(),
  useSortable: () => ({ attributes: {}, listeners: {}, setNodeRef: vi.fn() })
}))
vi.mock('@dnd-kit/utilities', () => ({
  CSS: { Transform: { toString: vi.fn() } }
}))
vi.mock('react-dropzone', () => ({
  useDropzone: () => ({ getRootProps: () => ({}), getInputProps: () => ({}) })
}))
vi.mock('~/components/kun/image-viewer/ImageViewer', () => ({
  KunImageViewer: ({
    children
  }: {
    children: (open: () => void) => React.ReactNode
  }) => children(() => {})
}))
vi.mock('~/components/edit/create/VNDBInput', () => ({ VNDBInput: () => null }))
vi.mock('~/components/edit/create/VNDBRelationInput', () => ({
  VNDBRelationInput: () => null
}))
vi.mock('~/components/edit/components/BangumiInput', () => ({
  BangumiInput: () => null
}))
vi.mock('~/components/edit/components/SteamInput', () => ({
  SteamInput: () => null
}))
vi.mock('~/components/edit/components/BatchTag', () => ({
  BatchTag: () => null
}))
vi.mock('~/components/edit/components/ReleaseDateInput', () => ({
  ReleaseDateInput: () => null
}))
vi.mock('~/components/edit/create/DuplicateCheckButton', () => ({
  DuplicateCheckButton: () => null
}))
vi.mock('~/components/edit/create/BannerImage', () => ({
  BannerImage: () => null
}))
vi.mock('~/components/edit/create/AliasInput', () => ({
  AliasInput: () => null
}))
vi.mock('~/components/edit/create/PatchIntroduction', () => ({
  PatchIntroduction: () => null
}))
vi.mock('~/components/edit/create/ContentLimit', () => ({
  ContentLimit: () => null
}))

import { CreatePatch } from '~/components/edit/create/CreatePatch'
import { initialCreatePatchData, useCreatePatchStore } from '~/store/editStore'
import {
  CREATE_GALLERY_DRAFT_KEY,
  CREATE_GALLERY_WATERMARK_KEY,
  CREATE_PATCH_CREATED_PATCH_KEY,
  type CreateGalleryDraftImage
} from '~/utils/createGalleryDraft'
import { CREATE_PATCH_BANNER_KEY } from '~/utils/createPatchDraft'

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

describe('create gallery watermark from switch to published upload', () => {
  let dom: JSDOM
  let root: Root
  const button = (label: string) => {
    const found = [...document.querySelectorAll('button')].find(
      (element) => element.textContent?.trim() === label
    )
    expect(found, label).toBeDefined()
    return found!
  }
  const control = () =>
    document.querySelector('input[role="switch"]') as HTMLInputElement
  const press = async (label: string) =>
    act(async () => {
      button(label).click()
    })
  const toggle = async () =>
    act(async () => {
      control().click()
    })
  const mount = async () =>
    act(async () => {
      root.render(<CreatePatch />)
    })
  const uploads = () =>
    mocks.request.mock.calls.filter(([path]) => path === '/edit/gallery')
  const creates = () =>
    mocks.request.mock.calls.filter(([path]) => path === '/edit')
  const seedDraft = (ids = ['shot']) => {
    useCreatePatchStore.setState({
      data: {
        ...initialCreatePatchData,
        name: '测试游戏',
        introduction: '用于水印行为测试的游戏介绍'
      }
    })
    mocks.values.set(
      CREATE_PATCH_BANNER_KEY,
      new Blob(['banner'], { type: 'image/jpeg' })
    )
    mocks.values.set(
      CREATE_GALLERY_DRAFT_KEY,
      ids.map((id) => ({
        id,
        blob: new Blob([id], { type: 'image/jpeg' }),
        url: '',
        isNSFW: false,
        uploadStatus: 'pending'
      }))
    )
  }
  const assertUploadedWatermark = (index: number, expected: boolean) => {
    const form = uploads()[index]?.[1] as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(form.get('watermark')).toBe(String(expected))
  }

  beforeEach(() => {
    vi.resetAllMocks()
    mocks.values.clear()
    globalThis.React = React
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('Event', dom.window.Event)
    vi.stubGlobal(
      'URL',
      Object.assign(dom.window.URL, {
        createObjectURL: vi.fn(() => 'blob:test'),
        revokeObjectURL: vi.fn()
      })
    )
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    // Any unexpected external service call fails the test immediately.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        throw new Error('Unexpected network access')
      })
    )
    mocks.getItem.mockImplementation(
      async (key: string) => mocks.values.get(key) ?? null
    )
    mocks.setItem.mockImplementation(async (key: string, value: unknown) => {
      mocks.values.set(key, value)
      return value
    })
    mocks.removeItem.mockImplementation(async (key: string) => {
      mocks.values.delete(key)
    })
    mocks.request.mockImplementation(async (path: string) => {
      if (path === '/edit')
        return {
          patchId: 41,
          uniqueId: 'game-41',
          moemoepointBalance: 100,
          warnings: []
        }
      if (path === '/edit/gallery')
        return {
          imageId: 51,
          url: 'https://img.example/51.avif',
          thumbnailUrl: null
        }
      throw new Error('Unexpected endpoint')
    })
    seedDraft()
    root = createRoot(document.getElementById('root')!)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('defaults off without persisting a missing preference and publishes without a watermark', async () => {
    await mount()
    expect(control().checked).toBe(false)
    expect(mocks.setItem).not.toHaveBeenCalledWith(
      CREATE_GALLERY_WATERMARK_KEY,
      expect.anything()
    )
    await press('提交')
    assertUploadedWatermark(0, false)
    expect(mocks.push).toHaveBeenCalledWith('/game-41')
    expect(document.querySelector('button[aria-busy="true"]')).toBeNull()
    expect(mocks.setItem).not.toHaveBeenCalledWith(
      CREATE_GALLERY_WATERMARK_KEY,
      expect.anything()
    )
  })

  it('restores an explicit opt-in once and submits the displayed choice', async () => {
    mocks.values.set(CREATE_GALLERY_WATERMARK_KEY, true)
    await mount()
    expect(control().checked).toBe(true)
    expect(
      mocks.getItem.mock.calls.filter(
        ([key]) => key === CREATE_GALLERY_WATERMARK_KEY
      )
    ).toHaveLength(1)
    await press('提交')
    assertUploadedWatermark(0, true)
    expect(
      mocks.getItem.mock.calls.filter(
        ([key]) => key === CREATE_GALLERY_WATERMARK_KEY
      )
    ).toHaveLength(1)
  })

  it('waits for an in-flight preference read when submit is pressed immediately', async () => {
    const stored = deferred<boolean | null>()
    mocks.getItem.mockImplementation(async (key: string) =>
      key === CREATE_GALLERY_WATERMARK_KEY
        ? stored.promise
        : (mocks.values.get(key) ?? null)
    )
    await mount()
    expect(control().checked).toBe(false)
    await press('提交')
    expect(uploads()).toHaveLength(0)
    expect(button('提交').disabled).toBe(true)
    await act(async () => {
      stored.resolve(true)
      await stored.promise
    })
    expect(control().checked).toBe(true)
    assertUploadedWatermark(0, true)
    expect(document.querySelector('button[aria-busy="true"]')).toBeNull()
  })

  it.each(['resolve', 'reject'] as const)(
    'keeps a manual choice ahead of a late restore that will %s',
    async (settlement) => {
      const stored = deferred<boolean | null>()
      mocks.getItem.mockImplementation(async (key: string) =>
        key === CREATE_GALLERY_WATERMARK_KEY
          ? stored.promise
          : (mocks.values.get(key) ?? null)
      )
      await mount()
      await toggle()
      expect(control().checked).toBe(true)
      await press('提交')
      // A manual choice is ready for publishing even while the read is pending.
      assertUploadedWatermark(0, true)
      await act(async () => {
        if (settlement === 'resolve') stored.resolve(false)
        else stored.reject(new Error('read unavailable'))
        await stored.promise.catch(() => {})
      })
      expect(control().checked).toBe(true)
      expect(mocks.setItem).toHaveBeenCalledWith(
        CREATE_GALLERY_WATERMARK_KEY,
        true
      )
    }
  )

  it('keeps an explicit off choice ahead of a late stored opt-in', async () => {
    const stored = deferred<boolean | null>()
    mocks.getItem.mockImplementation(async (key: string) =>
      key === CREATE_GALLERY_WATERMARK_KEY
        ? stored.promise
        : (mocks.values.get(key) ?? null)
    )
    await mount()
    await toggle()
    await toggle()
    expect(control().checked).toBe(false)
    await press('提交')
    assertUploadedWatermark(0, false)
    await act(async () => {
      stored.resolve(true)
      await stored.promise
    })
    expect(control().checked).toBe(false)
  })

  it('uses the latest manual choice if it changes while submit waits for restoration', async () => {
    const stored = deferred<boolean | null>()
    mocks.getItem.mockImplementation(async (key: string) =>
      key === CREATE_GALLERY_WATERMARK_KEY
        ? stored.promise
        : (mocks.values.get(key) ?? null)
    )
    await mount()
    await press('提交')
    await toggle()
    await act(async () => {
      stored.resolve(false)
      await stored.promise
    })
    expect(control().checked).toBe(true)
    assertUploadedWatermark(0, true)
  })

  it('falls back off and releases submit when an in-flight preference read rejects', async () => {
    const stored = deferred<boolean | null>()
    mocks.getItem.mockImplementation(async (key: string) =>
      key === CREATE_GALLERY_WATERMARK_KEY
        ? stored.promise
        : (mocks.values.get(key) ?? null)
    )
    await mount()
    await press('提交')
    await act(async () => {
      stored.reject(new Error('read unavailable'))
      await stored.promise.catch(() => {})
    })
    expect(control().checked).toBe(false)
    assertUploadedWatermark(0, false)
    expect(console.error).toHaveBeenCalledWith(
      'Failed to restore gallery watermark option:',
      expect.any(Error)
    )
    expect(document.querySelector('button[aria-busy="true"]')).toBeNull()
    expect(mocks.setItem).not.toHaveBeenCalledWith(
      CREATE_GALLERY_WATERMARK_KEY,
      expect.anything()
    )
  })

  it('publishes the visible manual choice even when preference writes fail', async () => {
    await mount()
    mocks.setItem.mockImplementation(async (key: string, value: unknown) => {
      if (key === CREATE_GALLERY_WATERMARK_KEY)
        throw new Error('write unavailable')
      mocks.values.set(key, value)
      return value
    })
    await toggle()
    expect(control().checked).toBe(true)
    expect(console.error).toHaveBeenCalledWith(
      'Failed to save gallery watermark option:',
      expect.any(Error)
    )
    await press('提交')
    assertUploadedWatermark(0, true)
    expect(document.querySelector('button[aria-busy="true"]')).toBeNull()
  })

  it('freezes one choice across a batch, then retries only failed screenshots with the new choice', async () => {
    seedDraft(['first', 'second'])
    const first = deferred<unknown>()
    mocks.request.mockImplementation(async (path: string, form: FormData) => {
      if (path === '/edit')
        return {
          patchId: 41,
          uniqueId: 'game-41',
          moemoepointBalance: 100,
          warnings: []
        }
      if (form.get('displayOrder') === '0') return first.promise
      return 'upload unavailable'
    })
    await mount()
    await press('提交')
    await toggle()
    expect(control().checked).toBe(true)
    await act(async () => {
      first.resolve({
        imageId: 51,
        url: 'https://img.example/51.avif',
        thumbnailUrl: null
      })
      await first.promise
    })
    assertUploadedWatermark(0, false)
    assertUploadedWatermark(1, false)
    expect(button('重试上传失败截图').disabled).toBe(false)
    expect(mocks.push).not.toHaveBeenCalled()
    const retained = mocks.values.get(
      CREATE_GALLERY_DRAFT_KEY
    ) as CreateGalleryDraftImage[]
    expect(retained.map((image) => image.uploadStatus)).toEqual([
      'uploaded',
      'failed'
    ])
    mocks.request.mockResolvedValue({
      imageId: 52,
      url: 'https://img.example/52.avif',
      thumbnailUrl: null
    })
    await press('重试上传失败截图')
    expect(creates()).toHaveLength(1)
    expect(uploads()).toHaveLength(3)
    assertUploadedWatermark(2, true)
    expect((uploads()[2]![1] as FormData).get('displayOrder')).toBe('1')
    expect(mocks.push).toHaveBeenCalledWith('/game-41')
  })

  it('clears a partially published target and starts a fresh entry with the switch off', async () => {
    mocks.values.set(CREATE_GALLERY_WATERMARK_KEY, true)
    mocks.request.mockImplementation(async (path: string) =>
      path === '/edit'
        ? {
            patchId: 41,
            uniqueId: 'game-41',
            moemoepointBalance: 100,
            warnings: []
          }
        : 'upload unavailable'
    )
    await mount()
    await press('提交')
    expect(button('重试上传失败截图').disabled).toBe(false)
    await press('清除信息')
    await press('确认清除')
    expect(control().checked).toBe(false)
    expect(document.body.textContent).not.toContain('游戏主体已发布')
    expect(mocks.values.has(CREATE_PATCH_CREATED_PATCH_KEY)).toBe(false)
    await act(async () => {
      seedDraft()
    })
    mocks.request.mockImplementation(async (path: string) =>
      path === '/edit'
        ? {
            patchId: 42,
            uniqueId: 'game-42',
            moemoepointBalance: 100,
            warnings: []
          }
        : {
            imageId: 52,
            url: 'https://img.example/52.avif',
            thumbnailUrl: null
          }
    )
    await press('提交')
    expect(creates()).toHaveLength(2)
    expect((uploads()[1]![1] as FormData).get('patchId')).toBe('42')
    assertUploadedWatermark(1, false)
    expect(mocks.push).toHaveBeenCalledWith('/game-42')
  })

  it('ignores a read from the cleared draft while restoring the new generation', async () => {
    const oldRead = deferred<boolean | null>()
    mocks.getItem.mockImplementation(async (key: string) =>
      key === CREATE_GALLERY_WATERMARK_KEY
        ? oldRead.promise
        : (mocks.values.get(key) ?? null)
    )
    await mount()
    await toggle()
    mocks.getItem.mockImplementation(
      async (key: string) => mocks.values.get(key) ?? null
    )
    await press('清除信息')
    await press('确认清除')
    await act(async () => {
      oldRead.resolve(true)
      await oldRead.promise
    })
    expect(control().checked).toBe(false)
    expect(
      mocks.getItem.mock.calls.filter(
        ([key]) => key === CREATE_GALLERY_WATERMARK_KEY
      )
    ).toHaveLength(2)
  })

  it('ignores a late opt-in from an unmounted creation page', async () => {
    const oldRead = deferred<boolean | null>()
    mocks.getItem.mockImplementation(async (key: string) =>
      key === CREATE_GALLERY_WATERMARK_KEY
        ? oldRead.promise
        : (mocks.values.get(key) ?? null)
    )
    await mount()
    await act(async () => root.unmount())
    mocks.getItem.mockImplementation(
      async (key: string) => mocks.values.get(key) ?? null
    )
    root = createRoot(document.getElementById('root')!)
    await mount()
    await act(async () => {
      oldRead.resolve(true)
      await oldRead.promise
    })
    expect(control().checked).toBe(false)
    await press('提交')
    assertUploadedWatermark(0, false)
  })
})
