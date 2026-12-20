import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  verifyHeaderCookie: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: mocks.verifyHeaderCookie
}))
vi.mock('~/prisma/index', () => ({
  prisma: {
    patch: { findFirst: mocks.findFirst, findMany: mocks.findMany }
  }
}))

import { GET } from '~/app/api/admin/patch/lookup/route'
import {
  adminPatchLookupSchema,
  adminResourceMoveReasonSchema
} from '~/validations/admin'
import { RESOURCE_MOVE_REASON_MAP } from '~/constants/admin'

const patch = {
  id: 12,
  unique_id: 'Ab12Cd34',
  status: 0,
  name: '月夜',
  banner: 'banner.avif',
  content_limit: 'nsfw',
  released: '2025-08-01',
  resource_count: 7
}

const request = async (
  q: string,
  options: Record<string, string> = {},
  status = 200
) => {
  const url = new URL('https://example.test/api/admin/patch/lookup')
  url.search = new URLSearchParams({ q, ...options }).toString()
  const response = await GET(new NextRequest(url))
  expect(response.status).toBe(status)
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  return response.json()
}

const expectNoLookup = () => {
  expect(mocks.findFirst).not.toHaveBeenCalled()
  expect(mocks.findMany).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.verifyHeaderCookie.mockResolvedValue({ uid: 5, role: 3 })
  mocks.findFirst.mockResolvedValue(null)
  mocks.findMany.mockResolvedValue([])
})

describe('GET /api/admin/patch/lookup', () => {
  it.each([
    [null, '用户未登录'],
    [{ uid: 5 }, '本页面仅管理员可访问'],
    [{ uid: 5, role: 1 }, '本页面仅管理员可访问'],
    [{ uid: 5, role: 2 }, '本页面仅管理员可访问']
  ] as const)(
    'checks %j before validating or searching',
    async (identity, error) => {
      mocks.verifyHeaderCookie.mockResolvedValue(identity)
      expect(await request(' ', { limit: '21' })).toBe(error)
      expect(await request('#12')).toBe(error)
      expect(await request('月夜')).toBe(error)
      expectNoLookup()
    }
  )

  it('returns private errors on authentication and lookup failures', async () => {
    mocks.verifyHeaderCookie.mockRejectedValueOnce(
      new Error('session unavailable')
    )
    expect(await request('#12', {}, 500)).toBe('查询游戏条目失败，请稍后重试')
    expectNoLookup()
    mocks.findFirst.mockRejectedValueOnce(new Error('query failed'))
    expect(await request('#12', {}, 500)).toBe('查询游戏条目失败，请稍后重试')
  })

  it('searches for literal LIKE wildcard characters in names and aliases', async () => {
    await request('100%_')
    const [prefix, title, alias] = mocks.findMany.mock.calls.map(
      ([args]) => args
    )
    expect(prefix.where.name.startsWith).toBe('100\\%\\_')
    expect(title.where.name.contains).toBe('100\\%\\_')
    expect(alias.where.alias.some.name.contains).toBe('100\\%\\_')
  })

  it.each([3, 4])(
    'lets role %i see all ratings with SFW preferences',
    async (role) => {
      mocks.verifyHeaderCookie.mockResolvedValue({
        uid: 5,
        role,
        nsfw_mode: 'sfw',
        blocked_tag_ids: [9]
      })
      mocks.findFirst.mockResolvedValue(patch)
      expect(await request('#12')).toEqual({
        parsedKind: 'exact_id',
        items: [
          {
            id: 12,
            uniqueId: 'Ab12Cd34',
            name: '月夜',
            banner: 'banner.avif',
            contentLimit: 'nsfw',
            released: '2025-08-01',
            resourceCount: 7,
            matchedAlias: null
          }
        ]
      })
      expect(mocks.findFirst.mock.calls[0][0].where).toEqual({
        status: 0,
        id: 12
      })
      expect(mocks.findMany).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['  ', {}],
    ['a'.repeat(301), {}],
    ['月夜', { limit: '0' }],
    ['月夜', { limit: '21' }],
    ['月夜', { limit: '1.5' }],
    ['月夜', { excludePatchId: '0' }],
    ['月夜', { excludePatchId: '1.5' }],
    ['月夜', { excludePatchId: '10000000' }]
  ] as const)('rejects invalid query %s %j', async (q, options) => {
    expect(typeof (await request(q, options))).toBe('string')
    expectNoLookup()
  })

  it.each([
    ['#10000000', 'invalid_id', '条目 ID 超出有效范围'],
    ['/resource', 'invalid_url', '该链接不是游戏条目详情页地址'],
    ['https://other.test/Ab12Cd34', 'invalid_url', '仅支持本站游戏条目链接']
  ])('returns a hint without searching for %s', async (q, parsedKind, hint) => {
    expect(await request(q)).toEqual({ items: [], parsedKind, hint })
    expectNoLookup()
  })

  it('uses a case-sensitive code and checks the public ID range and status', async () => {
    const rows = [
      patch,
      { ...patch, id: 10_000_000, unique_id: 'HighId00' },
      { ...patch, id: 13, status: 1, unique_id: 'Hidden00' }
    ]
    mocks.findFirst.mockImplementation(({ where }) =>
      rows.find(
        (row) =>
          row.unique_id === where.unique_id &&
          row.status === where.status &&
          row.id >= where.id.gte &&
          row.id <= where.id.lte
      )
    )
    expect((await request('/Ab12Cd34?resourceId=12')).items).toMatchObject([
      { id: 12 }
    ])
    for (const link of ['/ab12cd34', '/HighId00', '/Hidden00']) {
      expect(await request(link)).toEqual({ items: [], parsedKind: 'url_slug' })
    }
    expect(mocks.findMany).not.toHaveBeenCalled()
  })

  it('keeps an older exact hit ahead of a full page of title matches', async () => {
    mocks.findFirst.mockResolvedValue(patch)
    const titles = [31, 30, 29].map((id) => ({
      ...patch,
      id,
      name: 'ab12cd34 ' + id
    }))
    mocks.findMany.mockImplementation(({ take }) => titles.slice(0, take))
    const result = await request(' Ab12Cd34 ', { limit: '2' })
    expect(result.items).toMatchObject([{ id: 12 }, { id: 31 }])
    expect(mocks.findFirst.mock.calls[0][0].where.unique_id).toBe('Ab12Cd34')
    expect(mocks.findMany.mock.calls[0][0].where).toEqual({
      status: 0,
      id: { gte: 1, lte: 9_999_999, notIn: [12] },
      name: { startsWith: 'Ab12Cd34', mode: 'insensitive' }
    })
    expect(mocks.findMany).toHaveBeenCalledTimes(1)
  })

  it('keeps numeric titles and fills the limit by prefix, substring and matching alias', async () => {
    mocks.findFirst.mockResolvedValue({ ...patch, id: 999 })
    mocks.findMany
      .mockResolvedValueOnce([{ ...patch, id: 1, name: '999' }])
      .mockResolvedValueOnce([{ ...patch, id: 4, name: '第999夜' }])
      .mockResolvedValueOnce([{ ...patch, id: 9, alias: [{ name: '梦999' }] }])
    const result = await request('999')
    expect(result.items).toMatchObject([
      { id: 999, matchedAlias: null },
      { id: 1, matchedAlias: null },
      { id: 4, matchedAlias: null },
      { id: 9, matchedAlias: '梦999' }
    ])
    expect(mocks.findFirst.mock.calls[0][0].where).toEqual({
      id: 999,
      status: 0
    })
    const [prefix, title, alias] = mocks.findMany.mock.calls.map(
      ([args]) => args
    )
    const contains = { contains: '999', mode: 'insensitive' }
    expect(prefix.where.name).toEqual({
      startsWith: '999',
      mode: 'insensitive'
    })
    expect(title.where.name).toEqual(contains)
    expect(alias.where.alias).toEqual({ some: { name: contains } })
    expect(alias.where.id.notIn).toEqual([999, 1, 4])
    expect(alias.select.alias).toMatchObject({
      where: { name: contains },
      orderBy: { id: 'asc' },
      take: 1
    })
    for (const query of [prefix, title, alias]) {
      expect(query.where).toMatchObject({
        status: 0,
        id: { gte: 1, lte: 9_999_999 }
      })
      expect(query.orderBy).toEqual({ id: 'desc' })
    }
  })

  it.each(['#12', 'https://www.otoame.top/Ab12Cd34'])(
    'explains a source hit for %s',
    async (q) => {
      mocks.findFirst.mockResolvedValue(patch)
      expect(await request(q, { excludePatchId: '12' })).toMatchObject({
        items: [],
        hint: '该条目正是当前资源所在条目'
      })
      expect(mocks.findMany).not.toHaveBeenCalled()
    }
  )

  it('fills the result even when the source is the first title hit', async () => {
    mocks.findMany.mockImplementation(({ take }) =>
      [patch, { ...patch, id: 8 }].slice(0, take)
    )
    expect(
      await request('月夜', { excludePatchId: '12', limit: '1' })
    ).toMatchObject({
      items: [{ id: 8 }],
      hint: '该条目正是当前资源所在条目'
    })
    expect(mocks.findFirst).not.toHaveBeenCalled()
  })
})

describe('admin patch lookup and resource move validation', () => {
  it('trims the query, defaults to ten and accepts the inclusive limits', () => {
    expect(adminPatchLookupSchema.parse({ q: '  月夜 ' })).toEqual({
      q: '月夜',
      limit: 10
    })
    expect(
      adminPatchLookupSchema.parse({
        q: 'a'.repeat(300),
        excludePatchId: '9999999',
        limit: '20'
      })
    ).toMatchObject({
      excludePatchId: 9_999_999,
      limit: 20
    })
  })

  it('accepts the fixed reasons only', () => {
    for (const reason of Object.keys(RESOURCE_MOVE_REASON_MAP)) {
      expect(adminResourceMoveReasonSchema.parse(reason)).toBe(reason)
    }
    expect(adminResourceMoveReasonSchema.safeParse('custom').success).toBe(
      false
    )
  })
})
