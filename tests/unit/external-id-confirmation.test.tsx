import React, { act, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import toast from 'react-hot-toast'
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  details: vi.fn(),
  fetched: vi.fn(),
  inputChanges: new Map<
    string,
    (event: { target: { value: string } }) => void
  >()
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
  Input: ({ value, onChange, placeholder }: any) => {
    mocks.inputChanges.set(placeholder, onChange)
    return <input value={value} onChange={onChange} aria-label={placeholder} />
  },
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
  pruneChangedSoftExternalIdConfirmation,
  type FetchedExternalIds
} from '~/utils/softExternalIds'

const Harness = ({
  release = false,
  selectedRelease = false,
  onlyVndb = false,
  initialConfirmedKey,
  initialIds
}: {
  release?: boolean
  selectedRelease?: boolean
  onlyVndb?: boolean
  initialConfirmedKey?: string
  initialIds?: FetchedExternalIds
}) => {
  const [data, set] = useState({
    ...emptyPatchSubmissionPayload,
    name: 'Main',
    vndbId: release ? '' : 'v1',
    vndbRelationId: release ? 'r1' : selectedRelease ? 'r9' : '',
    bangumiId: onlyVndb ? '' : '2',
    steamId: onlyVndb ? '' : '3',
    ...initialIds,
    alias: ['Existing'],
    released: release ? '' : '2026-01-01'
  })
  const [fetched, setFetched] = useState<FetchedExternalIds>({})
  const setData = (next: any) =>
    set((current) =>
      pruneChangedSoftExternalIdConfirmation(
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
      })),
    { initialConfirmedKey }
  )
  const record = (
    source: 'vndb' | 'bangumi' | 'steam',
    id?: string,
    relationId?: string
  ) => {
    mocks.fetched(source, id, relationId)
    guard.clearBlockedFetch(source, relationId)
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
      <ExternalIdConfirmation
        result={guard.result}
        error={guard.error}
        confirmed={guard.confirmed}
        unconfirmedFields={guard.unconfirmedFields}
        blockedFetches={guard.blockedFetches}
        onChange={guard.setConfirmed}
      />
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
      <ExternalDataResidualWarning data={data} fetched={fetched}>
        <button>清除信息</button>
      </ExternalDataResidualWarning>
      <button
        onClick={() =>
          setData((current: any) => ({ ...current, bangumiId: '2' }))
        }
      >
        新增重复 Bangumi
      </button>
      <button
        onClick={() =>
          setData((current: any) => ({ ...current, bangumiId: '22' }))
        }
      >
        新增不重复 Bangumi
      </button>
      <button
        onClick={() =>
          setData((current: any) => ({ ...current, bangumiId: '' }))
        }
      >
        清空 Bangumi
      </button>
      <button onClick={guard.reset}>重置提醒</button>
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
    mocks.inputChanges.clear()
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
                matchedFields: ['vndbId', 'bangumiId', 'steamId'].filter(
                  (field) => input[field] && input[field] !== '22'
                )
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
  const changeInput = async (label: string, value: string) =>
    act(async () => mocks.inputChanges.get(label)!({ target: { value } }))

  const reminder = () => document.querySelector('[role="alert"]')
  const checked = () =>
    (document.querySelector('input[type="checkbox"]') as HTMLInputElement)
      ?.checked

  it('immediately removes the old blocked Bangumi reminder when replacing its ID and restores retained VNDB confirmation', async () => {
    vi.useFakeTimers()
    try {
      await act(async () => root.render(<Harness onlyVndb />))
      await press('获取 VNDB 数据')
      await confirm()
      await press('获取 VNDB 数据')
      await changeInput('请输入 Bangumi 条目 ID, 例如 172612', '2')
      await press('获取 Bangumi 数据')
      expect(reminder()).not.toBeNull()
      await changeInput('请输入 Bangumi 条目 ID, 例如 172612', '22')
      expect(reminder()).toBeNull()
      await act(async () => vi.advanceTimersByTimeAsync(401))
      expect(checked()).toBe(true)
      expect(reminder()).toBeNull()
      expect(mocks.fetched).toHaveBeenCalledExactlyOnceWith(
        'vndb',
        'v1',
        undefined
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    [
      'Bangumi',
      'bangumiId',
      'https://bgm.tv/subject/2',
      '2',
      '请输入 Bangumi 条目 ID, 例如 172612'
    ],
    [
      'Steam',
      'steamId',
      'https://store.steampowered.com/app/3',
      '3',
      '请输入 Steam App ID, 例如 3655150'
    ],
    [
      'VNDB',
      'vndbId',
      'https://vndb.org/v1',
      'v1',
      '请输入 VNDB ID, 例如 v19658'
    ],
    ['VNDB', 'vndbId', 'V1', 'v1', '请输入 VNDB ID, 例如 v19658'],
    [
      'Release',
      'vndbRelationId',
      'https://vndb.org/r1',
      'r1',
      '请输入 Release ID, 例如 r5879'
    ]
  ])(
    'normalizes directly changed %s input %s=%s before showing a usable duplicate confirmation',
    async (source, field, raw, normalized, label) => {
      await act(async () =>
        root.render(
          <Harness initialIds={{ vndbId: '', bangumiId: '', steamId: '' }} />
        )
      )
      await changeInput(label, raw)
      expect(
        JSON.parse(document.querySelector('output')!.textContent!)[field]
      ).toBe(raw)
      await press(`获取 ${source} 数据`)
      expect(
        (document.querySelector(`[aria-label="${label}"]`) as HTMLInputElement)
          .value
      ).toBe(normalized)
      expect(
        JSON.parse(document.querySelector('output')!.textContent!)
      ).toMatchObject({ [field]: normalized, alias: ['Existing'] })
      expect(mocks.fetched).not.toHaveBeenCalled()
      expect(document.querySelector('a[href="/existing"]')).not.toBeNull()
      expect(document.querySelector('input[type="checkbox"]')).not.toBeNull()
      expect(reminder()?.textContent).toContain(`「获取 ${source} 数据」`)
      await confirm()
      expect(checked()).toBe(true)
      expect(reminder()?.textContent).toContain('已勾选确认，请重新点击下方的')
      await press(`获取 ${source} 数据`)
      expect(mocks.fetched).toHaveBeenCalledOnce()
      expect(reminder()).toBeNull()
    }
  )

  it.each([
    [
      'Bangumi',
      'https://bgm.tv/subject/2',
      '请输入 Bangumi 条目 ID, 例如 172612'
    ],
    [
      'Steam',
      'https://store.steampowered.com/app/3',
      '请输入 Steam App ID, 例如 3655150'
    ],
    ['VNDB', 'https://vndb.org/v1', '请输入 VNDB ID, 例如 v19658']
  ])(
    'fetches a directly changed %s URL on the first click when it has no duplicates',
    async (source, raw, label) => {
      mocks.get.mockResolvedValue({})
      await act(async () =>
        root.render(
          <Harness initialIds={{ vndbId: '', bangumiId: '', steamId: '' }} />
        )
      )
      await changeInput(label, raw)
      await press(`获取 ${source} 数据`)
      expect(mocks.fetched).toHaveBeenCalledOnce()
      expect(toast.error).not.toHaveBeenCalled()
      expect(reminder()).toBeNull()
    }
  )

  it('keeps a blocked Bangumi reminder across whitespace-only changes and confirmation', async () => {
    await act(async () => root.render(<Harness />))
    await press('获取 Bangumi 数据')
    await changeInput('请输入 Bangumi 条目 ID, 例如 172612', ' 2 ')
    expect(reminder()).not.toBeNull()
    await confirm()
    expect(checked()).toBe(true)
    expect(reminder()?.textContent).toContain('已勾选确认，请重新点击下方的')
  })

  it('compares normalized Release IDs when preserving and clearing blocked reminders', async () => {
    await act(async () => root.render(<Harness release />))
    await press('获取 Release 数据')
    await changeInput(
      '请输入 Release ID, 例如 r5879',
      '  https://vndb.org/R1  '
    )
    expect(reminder()?.textContent).toContain('「获取 Release 数据」')
    await confirm()
    expect(checked()).toBe(true)
    expect(reminder()).not.toBeNull()
    await changeInput('请输入 Release ID, 例如 r5879', 'r2')
    expect(reminder()).toBeNull()
    expect(checked()).toBe(true)
  })

  it('names only newly duplicated Bangumi after confirming and fetching VNDB, and keeps retry reminder until success', async () => {
    await act(async () => root.render(<Harness onlyVndb />))
    await press('获取 VNDB 数据')
    await confirm()
    await press('获取 VNDB 数据')
    expect(reminder()).toBeNull()
    await press('新增重复 Bangumi')
    vi.mocked(toast.error).mockClear()
    await press('获取 Bangumi 数据')
    expect(mocks.post).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      '检测到 Bangumi ID 与已收录条目重复，本次获取未执行；请在上方核对并勾选确认后，重新点击「获取 Bangumi 数据」'
    )
    expect(checked()).toBe(false)
    expect(document.body.textContent).toContain(
      'VNDB ID、Bangumi ID（其中 Bangumi ID 尚未确认）'
    )
    expect(reminder()?.textContent).toContain(
      '请先勾选下方确认，再重新点击「获取 Bangumi 数据」获取资料'
    )
    expect(reminder()?.className).toContain('font-bold')
    expect(reminder()?.className).toContain('dark:text-danger-300')
    await confirm()
    expect(reminder()?.textContent).toContain(
      '已勾选确认，请重新点击下方的「获取 Bangumi 数据」获取资料'
    )
    mocks.post.mockResolvedValueOnce('暂时无法获取')
    await press('获取 Bangumi 数据')
    expect(reminder()).not.toBeNull()
    await press('获取 Bangumi 数据')
    expect(mocks.fetched).toHaveBeenLastCalledWith('bangumi', '2', undefined)
    expect(reminder()).toBeNull()
  })

  it('fetches an unmatched Bangumi ID directly after VNDB confirmation without a blocking toast', async () => {
    await act(async () => root.render(<Harness onlyVndb />))
    await press('获取 VNDB 数据')
    await confirm()
    await press('获取 VNDB 数据')
    await press('新增不重复 Bangumi')
    vi.mocked(toast.error).mockClear()
    await press('获取 Bangumi 数据')
    expect(toast.error).not.toHaveBeenCalled()
    expect(mocks.fetched).toHaveBeenLastCalledWith('bangumi', '22', undefined)
    expect(checked()).toBe(true)
    expect(reminder()).toBeNull()
  })

  it('clears a blocked action when its input is emptied or the editor is reset', async () => {
    await act(async () => root.render(<Harness />))
    await press('获取 Bangumi 数据')
    expect(reminder()).not.toBeNull()
    await press('清空 Bangumi')
    expect(reminder()).toBeNull()
    await press('获取 VNDB 数据')
    expect(reminder()).not.toBeNull()
    await press('重置提醒')
    expect(reminder()).toBeNull()
  })

  it('shows a bold automatic warning before any fetch is attempted', async () => {
    vi.useFakeTimers()
    try {
      await act(async () => root.render(<Harness onlyVndb />))
      await act(async () => vi.advanceTimersByTimeAsync(401))
      expect(document.body.textContent).toContain('相同的 VNDB ID')
      expect(document.querySelector('strong')?.textContent).toBe(
        '勾选确认后，需重新获取外部资料。'
      )
      expect(reminder()).toBeNull()
      expect(toast.error).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('clears the old blocked action after successfully fetching a changed ID', async () => {
    await act(async () => root.render(<Harness />))
    await press('获取 Bangumi 数据')
    await confirm()
    await press('新增不重复 Bangumi')
    await press('获取 Bangumi 数据')
    expect(mocks.fetched).toHaveBeenLastCalledWith('bangumi', '22', undefined)
    expect(reminder()).toBeNull()
  })

  it('clears all acknowledgements on manual uncheck while keeping the retry reminder', async () => {
    await act(async () => root.render(<Harness />))
    await press('获取 Bangumi 数据')
    await confirm()
    await confirm()
    expect(
      JSON.parse(document.querySelector('output')!.textContent!)
    ).toMatchObject({ isDuplicate: false, duplicateConfirmedKey: '' })
    expect(checked()).toBe(false)
    expect(reminder()?.textContent).toContain('请先勾选下方确认')
    await press('获取 Bangumi 数据')
    expect(mocks.post).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenLastCalledWith(
      expect.stringContaining('Bangumi ID（及 VNDB ID、Steam ID）')
    )
  })

  it('keeps a clicked lookup active when automatic checking starts for the same IDs', async () => {
    vi.useFakeTimers()
    try {
      let finish!: (value: unknown) => void
      mocks.get.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )
      await act(async () => root.render(<Harness onlyVndb />))
      await press('获取 VNDB 数据')
      await act(async () => vi.advanceTimersByTimeAsync(401))
      await act(async () => {
        finish({
          uniqueId: 'A',
          matchedFields: ['vndbId'],
          duplicates: [
            { uniqueId: 'A', name: 'Shared', matchedFields: ['vndbId'] }
          ]
        })
        await Promise.resolve()
      })
      expect(toast.error).toHaveBeenCalledTimes(1)
      expect(reminder()?.textContent).toContain('「获取 VNDB 数据」')
    } finally {
      vi.useRealTimers()
    }
  })

  it('removes retry reminders when the form no longer matches any soft duplicate', async () => {
    vi.useFakeTimers()
    try {
      await act(async () => root.render(<Harness />))
      await press('获取 Bangumi 数据')
      expect(reminder()).not.toBeNull()
      mocks.get.mockResolvedValue({})
      await press('新增不重复 Bangumi')
      await act(async () => vi.advanceTimersByTimeAsync(401))
      expect(
        document.querySelector('[aria-label="外部 ID 重复确认"]')
      ).toBeNull()
      mocks.get.mockResolvedValue({
        uniqueId: 'A',
        duplicates: [
          { uniqueId: 'A', name: 'Shared', matchedFields: ['vndbId'] }
        ]
      })
      await press('修改 Steam')
      await act(async () => vi.advanceTimersByTimeAsync(401))
      expect(
        document.querySelector('[aria-label="外部 ID 重复确认"]')
      ).not.toBeNull()
      expect(reminder()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the bold retry reminder visible when automatic duplicate rechecking fails', async () => {
    vi.useFakeTimers()
    try {
      await act(async () => root.render(<Harness />))
      await press('获取 Bangumi 数据')
      await confirm()
      mocks.get.mockRejectedValueOnce(new Error('暂时无法查重'))
      await act(async () => vi.advanceTimersByTimeAsync(401))
      expect(document.body.textContent).toContain('查重失败：暂时无法查重')
      expect(
        [...document.querySelectorAll('[role="alert"]')].some((node) =>
          node.textContent?.includes(
            '请重新点击下方的「获取 Bangumi 数据」获取资料'
          )
        )
      ).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('retains unaffected initial IDs when adding a duplicate field in the formal editor', async () => {
    await act(async () =>
      root.render(<Harness onlyVndb initialConfirmedKey={'["v1","",""]'} />)
    )
    await press('获取 VNDB 数据')
    expect(mocks.fetched).toHaveBeenCalledWith('vndb', 'v1', undefined)
    await press('新增重复 Bangumi')
    await press('获取 Bangumi 数据')
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      '检测到 Bangumi ID 与已收录条目重复，本次获取未执行；请在上方核对并勾选确认后，重新点击「获取 Bangumi 数据」'
    )
  })

  it.each(['success', 'message', 'error'])(
    'discards a stale duplicate lookup %s after an editor reset',
    async (outcome) => {
      let finish!: (value: unknown) => void
      mocks.get.mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            finish = (value) =>
              outcome === 'error'
                ? reject(new Error('查重服务不可用'))
                : resolve(outcome === 'message' ? '暂时无法查重' : value)
          })
      )
      await act(async () => root.render(<Harness />))
      await press('获取 Bangumi 数据')
      await press('重置提醒')
      await act(async () => {
        finish({
          uniqueId: 'A',
          matchedFields: ['bangumiId'],
          duplicates: [
            { uniqueId: 'A', name: 'Shared', matchedFields: ['bangumiId'] }
          ]
        })
        await Promise.resolve()
      })
      expect(toast.error).not.toHaveBeenCalled()
      expect(mocks.fetched).not.toHaveBeenCalled()
      expect(reminder()).toBeNull()
    }
  )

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
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith(
      '该 Release 关联的 VNDB ID（v1）与已收录条目重复，本次获取未执行；请在上方核对并勾选确认后，重新点击「获取 Release 数据」'
    )
    expect(reminder()?.textContent).toContain(
      '再重新点击「获取 Release 数据」获取资料'
    )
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
    expect(reminder()?.textContent).toContain('已勾选确认，请重新点击下方的')
    await press('获取 Release 数据')
    expect(reminder()).toBeNull()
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

  it('clears both work and release retry reminders after successful release synchronization', async () => {
    await act(async () => root.render(<Harness release />))
    await press('获取 Release 数据')
    await press('获取 VNDB 数据')
    expect(reminder()?.textContent).toContain(
      '「获取 Release 数据」、「获取 VNDB 数据」'
    )
    await confirm()
    expect(reminder()?.textContent).toContain('已勾选确认，请重新点击下方的')
    await press('获取 Release 数据')
    expect(reminder()).toBeNull()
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
