import React, { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import type { PatchResource } from '~/types/api/patch'

globalThis.React = React

vi.mock('@heroui/react', () => ({
  Chip: ({
    children,
    color
  }: {
    children?: React.ReactNode
    color?: string
  }) => <span data-chip={color ?? 'default'}>{children}</span>,
  Tooltip: ({
    children,
    content
  }: {
    children?: React.ReactNode
    content?: React.ReactNode
  }) => <span data-tooltip={String(content)}>{children}</span>
}))

vi.mock('~/components/kun/PatchAttribute', () => ({
  KunPatchAttribute: () => <span data-testid="attributes" />
}))

const baseResource = {
  id: 10,
  name: '资源',
  section: 'galgame',
  uniqueId: 'abc12345',
  type: ['pc'],
  language: ['zh-Hans'],
  platform: ['windows'],
  note: '',
  likeCount: 0,
  download: 0,
  isLike: false,
  status: 0,
  userId: 7,
  patchId: 30,
  created: '2026-06-29T00:00:00.000Z',
  user: { id: 7, name: '作者', avatar: '', patchCount: 1, role: 1 },
  hasStaffBackup: true,
  links: [
    {
      id: 1,
      storage: 'touchgal',
      size: '1 GB',
      hash: '',
      sortOrder: 0,
      download: 0,
      backedUpAt: '2026-10-15T16:40:00.000Z'
    }
  ],
  caseSummaries: [
    { group: 'resource_issue', reportCount: 2, ownerTypes: ['publisher'] }
  ]
} as unknown as PatchResource

describe('ResourceStatusChips', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = undefined
    dom?.window.close()
    dom = undefined
    vi.unstubAllGlobals()
  })

  const render = async (
    node: (
      mod: typeof import('~/components/patch/resource/ResourceInfo')
    ) => React.ReactNode
  ) => {
    dom = new JSDOM('<!doctype html><div id="root"></div>')
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const mod = await import('~/components/patch/resource/ResourceInfo')
    const container = dom.window.document.getElementById('root')!
    root = createRoot(container)
    await act(async () => root!.render(<>{node(mod)}</>))
    return container
  }

  it('shows 站方备份 as a success chip before the issue badges, with the time on demand', async () => {
    const container = await render(({ ResourceStatusChips }) => (
      <ResourceStatusChips resource={baseResource} showCases />
    ))
    const chips = [...container.querySelectorAll('[data-chip]')]
    expect(chips.map((chip) => chip.getAttribute('data-chip'))).toEqual([
      'success',
      'danger'
    ])
    expect(chips[0].textContent).toBe(
      '站方备份，备份于 2026-10-16 00:40 UTC+08:00'
    )
    expect(
      chips[0].closest('[data-tooltip]')?.getAttribute('data-tooltip')
    ).toBe('备份于 2026-10-16 00:40 UTC+08:00')
    expect(chips[0].textContent).not.toContain('站方已备份')
  })

  it('keeps issue badges out of the plain ResourceInfo and hides status on request', async () => {
    const container = await render(({ ResourceInfo }) => (
      <>
        <div data-testid="with-status">
          <ResourceInfo resource={baseResource} />
        </div>
        <div data-testid="without-status">
          <ResourceInfo resource={baseResource} hideStatus />
        </div>
      </>
    ))
    const withStatus = container.querySelector('[data-testid="with-status"]')!
    expect(
      [...withStatus.querySelectorAll('[data-chip]')].map((chip) =>
        chip.getAttribute('data-chip')
      )
    ).toEqual(['success'])
    expect(
      container
        .querySelector('[data-testid="without-status"]')!
        .querySelectorAll('[data-chip]')
    ).toHaveLength(0)
  })

  it('uses the latest staff backup time of the resource, or says it is missing', async () => {
    const latest = await render(({ ResourceStatusChips }) => (
      <ResourceStatusChips
        resource={{ ...baseResource, backedUpAt: '2026-11-06T04:00:00.000Z' }}
      />
    ))
    expect(
      latest.querySelector('[data-tooltip]')?.getAttribute('data-tooltip')
    ).toBe('备份于 2026-11-06 12:00 UTC+08:00')

    await act(async () => root?.unmount())
    const missing = await render(({ ResourceStatusChips }) => (
      <ResourceStatusChips
        resource={{
          ...baseResource,
          backedUpAt: null,
          links: [{ ...baseResource.links[0], backedUpAt: null }]
        }}
      />
    ))
    expect(
      missing.querySelector('[data-tooltip]')?.getAttribute('data-tooltip')
    ).toBe('备份时间未记录')
  })

  it('does not label an official resource as staff backed up', async () => {
    const container = await render(({ ResourceStatusChips }) => (
      <ResourceStatusChips
        resource={{
          ...baseResource,
          caseSummaries: [],
          user: { ...baseResource.user, role: 3 }
        }}
        showCases
      />
    ))
    expect(container.innerHTML).toBe('')
  })
})
