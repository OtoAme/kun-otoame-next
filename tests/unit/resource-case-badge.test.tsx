import React, { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import type { PatchCaseSummary } from '~/types/api/case'

globalThis.React = React

vi.mock('@heroui/react', () => ({
  Chip: ({
    children,
    className
  }: {
    children?: React.ReactNode
    className?: string
  }) => (
    <div data-chip className={className}>
      {children}
    </div>
  ),
  Tooltip: ({
    children,
    content
  }: {
    children?: React.ReactNode
    content?: React.ReactNode
  }) => <div data-tooltip={String(content)}>{children}</div>
}))

describe('ResourceCaseBadge', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = undefined
    dom?.window.close()
    dom = undefined
    vi.unstubAllGlobals()
  })

  const render = async (summary: PatchCaseSummary) => {
    dom = new JSDOM('<!doctype html><div id="root"></div>')
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const { ResourceCaseBadge } = await import(
      '~/components/case/ResourceCaseBadge'
    )
    const container = dom.window.document.getElementById('root')!
    root = createRoot(container)
    await act(async () => root!.render(<ResourceCaseBadge summary={summary} />))
    return {
      visible: container.querySelector('[aria-hidden="true"]')?.textContent,
      spoken: container.querySelector('.sr-only')?.textContent,
      hover: container
        .querySelector('[data-tooltip]')
        ?.getAttribute('data-tooltip')
    }
  }

  it('shows the group and count, and reads out the count without the handler', async () => {
    const badge = await render({
      group: 'resource_issue',
      reportCount: 3,
      ownerTypes: ['publisher', 'staff']
    })

    expect(badge.visible).toBe('资源问题 3')
    expect(badge.spoken).toBe('资源问题，3 人反馈')
    expect(badge.hover).toBe(badge.spoken)
    expect(badge.spoken).not.toContain('处理中')
  })

  it('shows only the group name when nobody follows the cases', async () => {
    const badge = await render({
      group: 'link_failure',
      reportCount: 0,
      ownerTypes: ['staff']
    })

    expect(badge.visible).toBe('链接失效')
    expect(badge.spoken).toBe('链接失效')
  })
})
