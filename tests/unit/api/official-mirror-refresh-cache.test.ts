import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  verifyHeaderCookie: vi.fn(),
  refreshAfterCommit: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: mocks.verifyHeaderCookie
}))
vi.mock('~/lib/officialMirror/cache', () => ({
  refreshAfterCommit: mocks.refreshAfterCommit
}))

import { POST } from '~/app/api/admin/resource-merges/refresh-cache/route'

const body = { uniqueIds: ['abcd1234'], authorIds: [7, 8] }
const request = (input: unknown = body) =>
  new NextRequest('http://localhost/api/admin/resource-merges/refresh-cache', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input)
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.verifyHeaderCookie.mockResolvedValue({ uid: 3, role: 3 })
  mocks.refreshAfterCommit.mockResolvedValue(true)
})

describe('resource merge cache refresh', () => {
  it.each([
    [null, '用户未登录'],
    [{ uid: 7, role: 2 }, '本页面仅管理员可访问']
  ])(
    'rejects an unauthorized caller %j before refreshing',
    async (identity, message) => {
      mocks.verifyHeaderCookie.mockResolvedValue(identity)
      const response = await POST(request())
      expect(await response.json()).toBe(message)
      expect(mocks.refreshAfterCommit).not.toHaveBeenCalled()
      expect(response.headers.get('cache-control')).toBe('private, no-store')
    }
  )

  it.each([
    { uniqueIds: [], authorIds: [7] },
    { uniqueIds: ['invalid'], authorIds: [7] },
    { uniqueIds: ['abcd1234'], authorIds: [0] }
  ])('rejects invalid cache targets %j', async (input) => {
    const response = await POST(request(input))
    expect(typeof (await response.json())).toBe('string')
    expect(mocks.refreshAfterCommit).not.toHaveBeenCalled()
  })

  it.each([true, false])(
    'preserves the target and cache result when refreshed is %s',
    async (cacheRefreshed) => {
      mocks.refreshAfterCommit.mockResolvedValue(cacheRefreshed)
      const response = await POST(request())
      expect(await response.json()).toEqual({ ...body, cacheRefreshed })
      expect(mocks.refreshAfterCommit).toHaveBeenCalledWith(
        'resource-merges-refresh-cache',
        body
      )
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(response.headers.get('cdn-cache-control')).toBe('no-store')
      expect(response.headers.get('vary')).toBe('Cookie')
    }
  )
})
