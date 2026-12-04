import React from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

globalThis.React = React
const mocks = vi.hoisted(() => ({ auth: vi.fn(), redirect: vi.fn() }))
vi.mock('~/lib/dashboard/auth', () => ({ requireDashboardUser: mocks.auth }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not-found')
  },
  redirect: mocks.redirect
}))
vi.mock('~/components/dashboard/resource/ResourceLinkEditor', () => ({
  ResourceLinkEditor: () => null
}))
import Page from '~/app/(dashboard)/dashboard/resource/link/[id]/page'
import LegacyPage from '~/app/(site)/admin/resource/link/[id]/page'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ id: 34, name: '管理员', role: 3 })
})
const input = (id = '7', linkId: string | string[] = '21') => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve({ linkId })
})

it('passes server identity and the selected link into the console editor', async () => {
  const page = await Page(input())
  expect(page.props).toEqual({
    resourceId: 7,
    focusLinkId: 21,
    reviewerId: 34,
    reviewerRole: 3
  })
})
it.each(['0', '-1', '01', '7x', '1.2', '2147483648'])(
  'rejects invalid resource ID %s',
  async (id) => {
    await expect(Page(input(id))).rejects.toThrow('not-found')
  }
)
it.each(['0', '-2', '1.5', '2147483648', ['21', '22']])(
  'ignores unusable link selection %j',
  async (linkId) => {
    expect((await Page(input('7', linkId))).props.focusLinkId).toBeUndefined()
  }
)
it('checks permission before rendering the new page or forwarding the old one', async () => {
  mocks.auth.mockRejectedValue(new Error('unauthorized'))
  await expect(Page(input())).rejects.toThrow('unauthorized')
  await expect(LegacyPage(input())).rejects.toThrow('unauthorized')
  expect(mocks.redirect).not.toHaveBeenCalled()
})
it('forwards old bookmarks with the resource and link selection intact', async () => {
  await LegacyPage(input())
  expect(mocks.redirect).toHaveBeenCalledWith(
    '/dashboard/resource/link/7?linkId=21'
  )
})
