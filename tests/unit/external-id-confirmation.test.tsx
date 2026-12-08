import React, { act, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  details: vi.fn(),
  fetched: vi.fn()
}))
vi.mock('~/utils/kunFetch', () => ({
  kunFetchGet: mocks.get,
  kunFetchPost: mocks.post
}))
vi.mock('~/utils/vndb', () => ({ fetchVNDBDetails: mocks.details }))
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() })
}))
vi.mock('@heroui/react', () => ({
  Input: ({ value, onChange, placeholder }: any) => (
    <input value={value} onChange={onChange} aria-label={placeholder} />
  ),
  Button: ({ children, onPress, isDisabled }: any) => (
    <button disabled={isDisabled} onClick={onPress}>
      {children}
    </button>
  ),
  Checkbox: ({ children, isSelected, onValueChange, isDisabled }: any) => (
    <label>
      <input
        type="checkbox"
        checked={isSelected}
        disabled={isDisabled}
        onChange={(event) => onValueChange(event.target.checked)}
      />
      {children}
    </label>
  ),
  Chip: ({ children }: any) => <span>{children}</span>
}))
import { useSoftDuplicateConfirmation } from '~/hooks/useSoftDuplicateConfirmation'
import { ExternalIdConfirmation } from '~/components/edit/components/ExternalIdConfirmation'
import { ExternalDataResidualWarning } from '~/components/edit/components/ExternalDataResidualWarning'
import { VNDBInput } from '~/components/edit/create/VNDBInput'
import { VNDBRelationInput } from '~/components/edit/create/VNDBRelationInput'
import { BangumiInput } from '~/components/edit/components/BangumiInput'
import { SteamInput } from '~/components/edit/components/SteamInput'
import { emptyPatchSubmissionPayload } from '~/store/patchSubmissionStore'
import {
  resetChangedSoftExternalIdConfirmation,
  type FetchedExternalIds
} from '~/utils/softExternalIds'

const Harness = ({
  release = false,
  selectedRelease = false
}: {
  release?: boolean
  selectedRelease?: boolean
}) => {
  const [data, set] = useState({
    ...emptyPatchSubmissionPayload,
    name: 'Main',
    vndbId: release ? '' : 'v1',
    vndbRelationId: release ? 'r1' : selectedRelease ? 'r9' : '',
    bangumiId: '2',
    steamId: '3',
    alias: ['Existing'],
    released: release ? '' : '2026-01-01'
  })
  const [fetched, setFetched] = useState<FetchedExternalIds>({})
  const setData = (next: any) =>
    set((current) =>
      resetChangedSoftExternalIdConfirmation(
        current,
        typeof next === 'function' ? next(current) : next
      )
    )
  const guard = useSoftDuplicateConfirmation(
    data,
    (isDuplicate, duplicateConfirmedKey) =>
      setData((current: any) => ({
        ...current,
        isDuplicate,
        duplicateConfirmedKey
      }))
  )
  const record = (
    source: 'vndb' | 'bangumi' | 'steam',
    id?: string,
    relationId?: string
  ) => {
    mocks.fetched(source, id, relationId)
    setFetched((current) => ({
      ...current,
      [`${source}Id`]: id,
      ...(relationId ? { vndbRelationId: relationId } : {})
    }))
  }
  const common = {
    data,
    setData,
    beforeExternalFetch: guard.beforeFetch,
    onExternalFetched: record
  }
  return (
    <>
      <VNDBInput {...common} errors={undefined} fetchDetails={mocks.details} />
      <VNDBRelationInput
        {...common}
        fetchDetails={(lookupId) =>
          mocks.post('/patch-submission/7/external-data', {
            source: 'vndb',
            lookupId
          })
        }
      />
      <BangumiInput {...common} />
      <SteamInput {...common} />
      <ExternalIdConfirmation
        result={guard.result}
        confirmed={guard.confirmed}
        onChange={guard.setConfirmed}
      />
      <ExternalDataResidualWarning data={data} fetched={fetched}>
        <button>清除信息</button>
      </ExternalDataResidualWarning>
      <button
        onClick={() =>
          setData((current: any) => ({ ...current, steamId: '4' }))
        }
      >
        修改 Steam
      </button>
      <output>{JSON.stringify(data)}</output>
    </>
  )
}

describe('unified external ID fetching and confirmation', () => {
  let dom: JSDOM
  let root: Root
  beforeEach(() => {
    vi.resetAllMocks()
    globalThis.React = React
    dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' })
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(document.getElementById('root')!)
    mocks.get.mockImplementation(async (_url, input) =>
      input.vndbRelationId
        ? {}
        : {
            uniqueId: 'existing',
            softDuplicateTotal: 1,
            duplicates: [
              {
                uniqueId: 'existing',
                name: 'Shared',
                matchedFields: ['vndbId', 'bangumiId', 'steamId']
              }
            ]
          }
    )
    mocks.details.mockResolvedValue({
      titles: ['Main', 'VN alias'],
      released: '2001-01-01',
      tags: [],
      developers: ['Studio'],
      producers: []
    })
    mocks.post.mockImplementation(async (url) =>
      url === '/edit/vndb/relation'
        ? { vndbId: 'v1', titles: ['Release alias'], released: '2026-12-01' }
        : url.includes('external-data')
          ? {
              titles: ['VN alias'],
              released: '2001-01-01',
              tags: [],
              developers: ['Studio'],
              producers: []
            }
          : url === '/edit/steam'
            ? { name: 'Steam', aliases: {}, tags: [], developers: [] }
            : {
                name: 'Bangumi',
                nameCn: '',
                summary: '',
                tags: [],
                developers: []
              }
    )
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    dom.window.close()
    vi.unstubAllGlobals()
  })
  const press = async (label: string) =>
    act(async () => {
      ;[...document.querySelectorAll('button')]
        .find((button) => button.textContent === label)!
        .click()
      await Promise.resolve()
    })
  const confirm = async () =>
    act(async () => {
      ;(
        document.querySelector('input[type="checkbox"]') as HTMLInputElement
      ).click()
    })

  it.each(['VNDB', 'Bangumi', 'Steam'])(
    'blocks %s metadata until the single checkbox is selected and invalidates it after ID changes',
    async (source) => {
      await act(async () => root.render(<Harness />))
      await press(`获取 ${source} 数据`)
      expect(mocks.details).not.toHaveBeenCalled()
      expect(mocks.post).not.toHaveBeenCalled()
      expect(document.querySelectorAll('input[type="checkbox"]')).toHaveLength(
        1
      )
      expect(document.querySelectorAll('a[href="/existing"]')).toHaveLength(1)
      await confirm()
      await press(`获取 ${source} 数据`)
      expect(mocks.fetched).toHaveBeenCalled()
      await press('修改 Steam')
      expect(
        (
          document.querySelector(
            'input[type="checkbox"]'
          ) as HTMLInputElement | null
        )?.checked ?? false
      ).toBe(false)
      if (source === 'Steam')
        expect(document.body.textContent).toContain('旧资料仍然保留')
    }
  )

  it('stages only resolved IDs before release acknowledgement and then uses the owned snapshot endpoint', async () => {
    await act(async () => root.render(<Harness release />))
    await press('获取 Release 数据')
    expect(mocks.post).toHaveBeenCalledWith('/edit/vndb/relation', {
      relationId: 'r1'
    })
    expect(mocks.post).not.toHaveBeenCalledWith(
      '/patch-submission/7/external-data',
      expect.anything()
    )
    let data = JSON.parse(document.querySelector('output')!.textContent!)
    expect(data).toMatchObject({
      vndbId: 'v1',
      vndbRelationId: 'r1',
      alias: ['Existing'],
      released: '',
      vndbDevelopers: []
    })
    await confirm()
    await press('获取 Release 数据')
    expect(mocks.post).toHaveBeenCalledWith(
      '/patch-submission/7/external-data',
      { source: 'vndb', lookupId: 'v1' }
    )
    data = JSON.parse(document.querySelector('output')!.textContent!)
    expect(data.alias).toEqual(['Existing', 'Release alias', 'VN alias'])
    expect(data.released).toBe('2026-12-01')
    expect(mocks.fetched).toHaveBeenCalledWith('vndb', 'v1', 'r1')
  })
  it('refuses an occupied release before any external request', async () => {
    mocks.get.mockResolvedValue({
      uniqueId: 'taken',
      matchedFields: ['vndbRelationId']
    })
    await act(async () => root.render(<Harness release />))
    await press('获取 Release 数据')
    expect(mocks.post).not.toHaveBeenCalled()
  })
  it('merges VNDB aliases and preserves an already selected release date', async () => {
    mocks.get.mockResolvedValue({})
    await act(async () => root.render(<Harness selectedRelease />))
    await press('获取 VNDB 数据')
    const data = JSON.parse(document.querySelector('output')!.textContent!)
    expect(data.alias).toEqual(['Existing', 'VN alias'])
    expect(data.released).toBe('2026-01-01')
  })

  it('discards metadata that arrives after the author changes its external ID', async () => {
    let finish!: (value: unknown) => void
    mocks.post.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    await act(async () => root.render(<Harness />))
    await press('获取 Steam 数据')
    await confirm()
    await press('获取 Steam 数据')
    await press('修改 Steam')
    await act(async () => {
      finish({
        name: 'Old shop',
        aliases: { english: 'Stale alias' },
        tags: ['Stale tag'],
        developers: []
      })
      await Promise.resolve()
    })
    expect(mocks.fetched).not.toHaveBeenCalled()
    expect(
      JSON.parse(document.querySelector('output')!.textContent!).alias
    ).toEqual(['Existing'])
    expect(document.body.textContent).not.toContain('Stale alias')
  })
})
