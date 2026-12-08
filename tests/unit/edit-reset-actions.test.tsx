import React, { act } from 'react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
const mocks = vi.hoisted(() => ({ clearFiles: vi.fn(), write: vi.fn() }))
vi.mock('~/utils/createPatchDraft', () => ({
  clearCreatePatchDraftFiles: mocks.clearFiles
}))
vi.mock('~/utils/kunFetch', () => ({ kunFetchPutFormData: mocks.write }))
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() })
}))
vi.mock('@bprogress/next', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('~/hooks/useSoftDuplicateConfirmation', () => ({
  useSoftDuplicateConfirmation: () => ({
    result: {},
    confirmed: false,
    setConfirmed: vi.fn(),
    beforeFetch: vi.fn()
  })
}))
vi.mock('@heroui/react', async () => {
  const { useState } = await import('react')
  const Wrapper = ({ children }: any) => <div>{children}</div>
  return {
    Card: Wrapper,
    CardBody: Wrapper,
    CardHeader: Wrapper,
    Button: ({ children, isDisabled, onPress }: any) => (
      <button type="button" disabled={isDisabled} onClick={onPress}>
        {children}
      </button>
    ),
    Input: () => null,
    Modal: ({ children, isOpen }: any) =>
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
vi.mock('~/components/edit/create/GalleryInput', () => ({
  GalleryInput: () => null
}))
vi.mock('~/components/edit/create/AliasInput', () => ({
  AliasInput: () => null
}))
vi.mock('~/components/edit/create/PublishButton', () => ({
  PublishButton: () => null
}))
vi.mock('~/components/edit/create/PatchIntroduction', () => ({
  PatchIntroduction: () => null
}))
vi.mock('~/components/edit/create/ContentLimit', () => ({
  ContentLimit: () => null
}))
vi.mock('~/components/edit/rewrite/ContentLimit', () => ({
  ContentLimit: () => null
}))
vi.mock('~/components/edit/rewrite/RewriteGalleryInput', () => ({
  RewriteGalleryInput: () => null
}))
vi.mock('~/components/edit/rewrite/RewriteBanner', () => ({
  RewriteBanner: () => null
}))
vi.mock('~/components/edit/rewrite/RewriteLeaveGuard', () => ({
  RewriteLeaveGuard: () => null
}))
vi.mock('~/components/edit/rewrite/AliasManager', () => ({
  AliasManager: () => null
}))
vi.mock('~/components/edit/rewrite/GameNameInput', () => ({
  GameNameInput: () => null
}))
vi.mock('~/components/kun/milkdown/DualEditorProvider', () => ({
  KunDualEditorProvider: () => null
}))
import { CreatePatch } from '~/components/edit/create/CreatePatch'
import { RewritePatch } from '~/components/edit/rewrite/RewritePatch'
import { initialCreatePatchData, useCreatePatchStore } from '~/store/editStore'
import {
  initialRewritePatchData,
  useRewritePatchStore
} from '~/store/rewriteStore'

describe('create clear and rewrite restore confirmation', () => {
  let dom: JSDOM
  let root: Root
  beforeEach(() => {
    vi.resetAllMocks()
    globalThis.React = React
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(document.getElementById('root')!)
    useCreatePatchStore.setState({
      data: {
        ...initialCreatePatchData,
        name: 'Keep',
        vndbId: 'v2',
        fetchedExternalIds: { vndbId: 'v1' }
      }
    })
    useRewritePatchStore.getState().seedTarget({
      ...initialRewritePatchData,
      id: 1,
      name: 'Online',
      vndbId: 'v1'
    })
    useRewritePatchStore.getState().setData((current) => ({
      ...current,
      name: 'Unsaved',
      vndbId: 'v2',
      fetchedExternalIds: { vndbId: 'v1' }
    }))
    useRewritePatchStore
      .getState()
      .setNewImages([
        { id: 'new', file: new File(['test'], 'test.png'), isNSFW: false }
      ])
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
  const press = async (label: string) =>
    act(async () => {
      ;[...document.querySelectorAll('button')]
        .find((button) => button.textContent?.trim() === label)!
        .click()
      await Promise.resolve()
    })
  it('clears the create form, fetched identities and draft files only after confirmation', async () => {
    await act(async () => root.render(<CreatePatch />))
    expect(document.body.textContent).toContain('旧资料仍然保留')
    await press('清除信息')
    await press('取消')
    expect(mocks.clearFiles).not.toHaveBeenCalled()
    expect(useCreatePatchStore.getState().data.name).toBe('Keep')
    await press('清除信息')
    await press('确认清除')
    expect(mocks.clearFiles).toHaveBeenCalledOnce()
    expect(useCreatePatchStore.getState().data).toEqual(initialCreatePatchData)
    expect(mocks.write).not.toHaveBeenCalled()
  })
  it('restores the initially loaded online record and drops pending files without writing the online entry', async () => {
    await act(async () => root.render(<RewritePatch />))
    await press('恢复为当前线上内容')
    await press('取消')
    expect(useRewritePatchStore.getState().data.name).toBe('Unsaved')
    expect(useRewritePatchStore.getState().newImages).toHaveLength(1)
    await press('恢复为当前线上内容')
    await press('确认恢复')
    expect(useRewritePatchStore.getState().data).toMatchObject({
      name: 'Online',
      vndbId: 'v1'
    })
    expect(useRewritePatchStore.getState().newImages).toEqual([])
    expect(mocks.write).not.toHaveBeenCalled()
  })
})
