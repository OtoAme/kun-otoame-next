import React, { act, type PropsWithChildren } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import type { CreatePatchRequestData } from '~/store/editStore'

vi.mock('localforage', () => ({
  default: { getItem: vi.fn(async () => null) }
}))
vi.mock('~/hooks/useSoftDuplicateConfirmation', () => ({
  useSoftDuplicateConfirmation: () => ({
    result: {},
    confirmed: false,
    setConfirmed: vi.fn(),
    beforeFetch: vi.fn()
  })
}))
vi.mock('@heroui/react', () => {
  const Wrapper = ({ children }: PropsWithChildren) => <div>{children}</div>
  return {
    Card: Wrapper,
    CardBody: Wrapper,
    CardHeader: Wrapper,
    Input: () => null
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
vi.mock('~/components/edit/components/ExternalIdConfirmation', () => ({
  ExternalIdConfirmation: () => null
}))
vi.mock('~/components/edit/components/ExternalDataResidualWarning', () => ({
  ExternalDataResidualWarning: () => null
}))
vi.mock('~/components/edit/create/ClearCreatePatchDraftButton', () => ({
  ClearCreatePatchDraftButton: () => null
}))
vi.mock('~/components/edit/create/DuplicateCheckButton', () => ({
  DuplicateCheckButton: () => null
}))
vi.mock('~/components/edit/create/GalleryInput', () => ({
  GalleryInput: () => null
}))
vi.mock('~/components/edit/create/AliasInput', () => ({
  AliasInput: () => null
}))
vi.mock('~/components/edit/create/ContentLimit', () => ({
  ContentLimit: () => null
}))
vi.mock('~/components/kun/milkdown/DualEditorProvider', () => ({
  KunDualEditorProvider: () => null
}))
vi.mock('~/components/edit/create/BannerImage', () => ({
  BannerImage: ({ errors }: { errors?: string }) => (
    <div data-testid="banner">{errors}</div>
  )
}))
vi.mock('~/components/edit/create/PublishButton', () => ({
  PublishButton: ({
    setErrors
  }: {
    setErrors: (
      errors: Partial<Record<keyof CreatePatchRequestData, string>>
    ) => void
  }) => (
    <>
      <button
        type="button"
        onClick={() =>
          setErrors({ introduction: '游戏介绍是必填项, 最少 10 个字符' })
        }
      >
        介绍校验
      </button>
      <button
        type="button"
        onClick={() => setErrors({ banner: '请上传游戏封面' })}
      >
        封面校验
      </button>
    </>
  )
}))

import { CreatePatch } from '~/components/edit/create/CreatePatch'
import { initialCreatePatchData, useCreatePatchStore } from '~/store/editStore'

describe('create patch introduction validation', () => {
  let dom: JSDOM
  let root: Root
  beforeEach(() => {
    dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        throw new Error('Unexpected network access')
      })
    )
    useCreatePatchStore.setState({ data: { ...initialCreatePatchData } })
    root = createRoot(document.getElementById('root')!)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  })
  const introductionRegion = () => {
    const heading = [...document.querySelectorAll('h2')].find((element) =>
      element.textContent?.startsWith('游戏介绍')
    )!
    expect(heading.textContent).toBe('游戏介绍 (必须)')
    return heading.parentElement!
  }
  const press = async (label: string) =>
    act(async () => {
      ;[...document.querySelectorAll('button')]
        .find((button) => button.textContent === label)!
        .click()
    })
  it('shows the introduction error exactly once inside the required introduction section', async () => {
    await act(async () => root.render(<CreatePatch />))
    await press('介绍校验')
    const error = '游戏介绍是必填项, 最少 10 个字符'
    expect(introductionRegion().textContent?.split(error)).toHaveLength(2)
    expect(document.body.textContent?.split(error)).toHaveLength(2)
    expect(document.querySelector('[data-testid="banner"]')!.textContent).toBe(
      ''
    )
  })
  it('keeps a cover error in the cover section and out of the introduction section', async () => {
    await act(async () => root.render(<CreatePatch />))
    await press('封面校验')
    expect(document.querySelector('[data-testid="banner"]')!.textContent).toBe(
      '请上传游戏封面'
    )
    expect(introductionRegion().textContent).not.toContain('请上传游戏封面')
  })
})
