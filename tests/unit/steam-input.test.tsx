import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'

globalThis.React = React

const fetchMock = vi.hoisted(() => ({
  kunFetchGet: vi.fn(),
  kunFetchPost: vi.fn()
}))

const toastMock = vi.hoisted(() => {
  const toast = vi.fn()
  return Object.assign(toast, {
    error: vi.fn(),
    success: vi.fn()
  })
})

vi.mock('~/utils/kunFetch', () => ({
  kunFetchGet: fetchMock.kunFetchGet,
  kunFetchPost: fetchMock.kunFetchPost
}))

vi.mock('react-hot-toast', () => ({
  default: toastMock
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

vi.mock('@heroui/react', () => ({
  Button: ({
    children,
    onPress
  }: {
    children?: React.ReactNode
    onPress?: () => void
  }) => <button onClick={onPress}>{children}</button>,
  Input: ({
    value,
    onChange,
    onPaste
  }: {
    value?: string
    onChange?: React.ChangeEventHandler<HTMLInputElement>
    onPaste?: React.ClipboardEventHandler<HTMLInputElement>
  }) => <input value={value} onChange={onChange} onPaste={onPaste} />
}))

vi.mock('~/components/edit/components/FetchPreview', () => ({
  FetchPreview: () => <div data-testid="fetch-preview" />
}))

const createData = () => ({
  name: 'Steam Shared Bundle',
  vndbId: '',
  vndbRelationId: '',
  bangumiId: '',
  steamId: '3655150',
  dlsiteCode: '',
  dlsiteCircleName: '',
  dlsiteCircleLink: '',
  vndbDevelopers: [],
  bangumiTags: [],
  bangumiDevelopers: [],
  steamTags: [],
  steamDevelopers: [],
  steamAliases: [],
  alias: [],
  introduction: '',
  officialUrl: '',
  released: '',
  tag: [],
  contentLimit: 'sfw',
  isDuplicate: false
})

describe('SteamInput', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  beforeEach(() => {
    fetchMock.kunFetchGet.mockReset()
    fetchMock.kunFetchPost.mockReset()
    toastMock.mockClear()
    toastMock.error.mockClear()
    toastMock.success.mockClear()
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

  it.each([true, false])(
    'fetches shared Steam metadata only with confirmation: %s',
    async (confirmed) => {
      fetchMock.kunFetchGet.mockResolvedValueOnce({
        uniqueId: 'steam123',
        matchedFields: ['steamId']
      })
      fetchMock.kunFetchPost.mockResolvedValueOnce({
        name: 'Shared Steam Bundle',
        aliases: {},
        releaseDate: '2026-07-09',
        tags: ['Otome'],
        developers: []
      })
      const data = createData()
      data.isDuplicate = confirmed
      const confirmedData = {
        ...data,
        duplicateConfirmedKey: confirmed ? '["","","3655150"]' : ''
      }
      const setData = vi.fn()
      const onExternalFetched = vi.fn()

      dom = new JSDOM('<!doctype html><div id="root"></div>', {
        url: 'http://localhost'
      })
      vi.stubGlobal('window', dom.window)
      vi.stubGlobal('document', dom.window.document)
      vi.stubGlobal('React', React)
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

      const { SteamInput } = await import(
        '~/components/edit/components/SteamInput'
      )
      const container = dom.window.document.getElementById('root')
      expect(container).not.toBeNull()
      root = createRoot(container!)

      await act(async () => {
        root!.render(
          <SteamInput
            data={confirmedData}
            setData={setData}
            onExternalFetched={onExternalFetched}
          />
        )
      })

      await act(async () => {
        container!.querySelector('button')?.click()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(fetchMock.kunFetchGet).toHaveBeenCalledWith('/edit/duplicate', {
        steamId: '3655150',
        vndbId: '',
        bangumiId: ''
      })
      if (confirmed) {
        expect(fetchMock.kunFetchPost).toHaveBeenCalledWith('/edit/steam', {
          steamId: '3655150'
        })
        expect(onExternalFetched).toHaveBeenCalledWith('steam', '3655150')
      } else {
        expect(fetchMock.kunFetchPost).not.toHaveBeenCalled()
        expect(onExternalFetched).not.toHaveBeenCalled()
        expect(toastMock.error).toHaveBeenCalledExactlyOnceWith(
          '检测到 Steam ID 与已收录条目重复，本次获取未执行；请在上方核对并勾选确认后，重新点击「获取 Steam 数据」'
        )
      }
    }
  )
})
