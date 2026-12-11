import React from 'react'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getUserProfile } from '~/app/api/user/status/info/service'
import { GET } from '~/app/api/user/status/info/route'
import * as profileActions from '~/app/(site)/user/[id]/actions'
import { kunGetActions } from '~/app/(site)/user/[id]/actions'
import Kun, { generateMetadata } from '~/app/(site)/user/[id]/layout'
import { SessionUnavailableError } from '~/app/api/utils/jwt'
import { KunNull } from '~/components/kun/Null'
import { ErrorComponent } from '~/components/error/ErrorComponent'
import { UserProfile } from '~/components/user/Profile'

globalThis.React = React

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  favoriteCount: vi.fn(),
  routeIdentity: vi.fn(),
  actionIdentity: vi.fn(),
  routeVisibility: vi.fn(),
  actionVisibility: vi.fn(),
  renderState: vi.fn()
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    user: { findUnique: mocks.findUnique },
    user_patch_favorite_folder_relation: { count: mocks.favoriteCount }
  }
}))
vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: mocks.routeIdentity
}))
vi.mock('~/utils/actions/verifyHeaderCookie', () => ({
  verifyHeaderCookie: mocks.actionIdentity
}))
vi.mock('~/app/api/utils/getPatchVisibilityWhere', () => ({
  getPatchVisibilityWhere: mocks.routeVisibility
}))
vi.mock('~/utils/actions/getPatchVisibilityWhere', () => ({
  getPatchVisibilityWhere: mocks.actionVisibility
}))
vi.mock('~/utils/actions/getSessionRenderState', () => ({
  getSessionRenderState: mocks.renderState
}))
vi.mock('~/lib/redis', () => ({
  delKv: vi.fn(),
  delKvs: vi.fn(),
  getKv: vi.fn(),
  getKvs: vi.fn(),
  getPrefixedRedisKey: vi.fn(),
  redis: {},
  runRedisCommand: vi.fn(),
  setKv: vi.fn()
}))
vi.mock('~/components/user/Contributions', () => ({
  UserContributions: () => null
}))
vi.mock('~/components/user/Profile', () => ({ UserProfile: () => null }))
vi.mock('~/components/user/Stats', () => ({ UserStats: () => null }))
vi.mock('~/components/user/Activity', () => ({ UserActivity: () => null }))
vi.mock('~/components/error/ErrorComponent', () => ({
  ErrorComponent: () => null
}))

const privateFields = [
  'email',
  'password',
  'ip',
  'two_factor_secret',
  'two_factor_backup'
]
const identities = [
  { name: 'self', uid: 2, role: 1 },
  { name: 'other user', uid: 1, role: 1 },
  { name: 'admin', uid: 3, role: 3 },
  { name: 'super-admin', uid: 4, role: 4 }
]
const visibility = { content_limit: 'sfw' }
const createUser = () => ({
  id: 2,
  name: 'Profile User',
  avatar: '/profile.webp',
  bio: 'Synthetic profile',
  role: 1,
  status: 0,
  register_time: new Date('2026-08-22T00:00:00.000Z'),
  moemoepoint: 100,
  email: 'leak@example.test',
  password: 'argon2-hash',
  ip: '203.0.113.9',
  two_factor_secret: 'totp-secret',
  two_factor_backup: ['b1'],
  following: [{ follower_id: 1 }, { follower_id: 9 }],
  follower: [{ following_id: 5 }],
  _count: {
    patch: 3,
    patch_resource: 5,
    patch_comment: 7,
    patch_rating: 11,
    send_message: 13
  }
})
const request = (id = '2') =>
  new NextRequest(`http://localhost/api/user/status/info?id=${id}`)
const pageProps = (id = '2') => ({
  params: Promise.resolve({ id }),
  children: null
})

const expectPublicProfile = (value: unknown, uid: number) => {
  const data = createUser()
  expect(value).toMatchObject({
    id: data.id,
    requestUserUid: uid,
    name: data.name,
    avatar: data.avatar,
    bio: data.bio,
    role: data.role,
    status: data.status,
    registerTime: String(data.register_time),
    moemoepoint: data.moemoepoint,
    follower: 2,
    following: 1,
    isFollow: uid === 1,
    _count: { ...data._count, patch_favorite: 17 }
  })
  const serialized = JSON.stringify(value)
  for (const field of privateFields) {
    expect(value).not.toHaveProperty(field)
    expect(serialized).not.toContain(`"${field}"`)
  }
  expect(serialized).not.toContain('leak@example.test')
}

const expectSafeProfileQuery = () => {
  expect(mocks.findUnique).toHaveBeenCalledOnce()
  const [arg] = mocks.findUnique.mock.calls[0]
  expect(arg.select).toEqual(expect.any(Object))
  expect(Object.keys(arg.select).length).toBeGreaterThan(0)
  expect(arg.include).toBeUndefined()
  for (const field of privateFields) {
    expect(arg.select).not.toHaveProperty(field)
  }
}

const expectNoProfileQueries = () => {
  expect(mocks.routeVisibility).not.toHaveBeenCalled()
  expect(mocks.actionVisibility).not.toHaveBeenCalled()
  expect(mocks.findUnique).not.toHaveBeenCalled()
  expect(mocks.favoriteCount).not.toHaveBeenCalled()
}

const findElement = (
  node: React.ReactNode,
  type: React.ElementType
): React.ReactElement<{ children?: React.ReactNode }> | undefined => {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) {
      continue
    }
    if (child.type === type) {
      return child
    }
    const match = findElement(child.props.children, type)
    if (match) {
      return match
    }
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.findUnique.mockResolvedValue(createUser())
  mocks.favoriteCount.mockResolvedValue(17)
  mocks.routeIdentity.mockResolvedValue({ uid: 1, role: 1 })
  mocks.actionIdentity.mockResolvedValue({ uid: 1, role: 1 })
  mocks.routeVisibility.mockResolvedValue(visibility)
  mocks.actionVisibility.mockResolvedValue(visibility)
  mocks.renderState.mockResolvedValue({
    identity: 'synthetic-session',
    browsingKey: '["sfw",[]]'
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('service / route / actions', () => {
  it.each(identities)(
    'returns only public service data for $name',
    async ({ uid }) => {
      expectPublicProfile(await getUserProfile({ id: 2 }, uid, visibility), uid)
      expectSafeProfileQuery()
    }
  )

  it.each(identities)(
    'returns only public action data for $name',
    async ({ uid, role }) => {
      mocks.actionIdentity.mockResolvedValue({ uid, role })
      expectPublicProfile(await kunGetActions(2), uid)
      expectSafeProfileQuery()
    }
  )

  it.each(identities)(
    'returns only public GET data for $name',
    async ({ uid, role }) => {
      mocks.routeIdentity.mockResolvedValue({ uid, role })
      const response = await GET(request())
      expect(response.status).toBe(200)
      expectPublicProfile(await response.json(), uid)
      expectSafeProfileQuery()
      expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    }
  )

  it('selects public profile columns without loading sensitive user columns', async () => {
    await getUserProfile({ id: 2 }, 1, visibility)
    expectSafeProfileQuery()
  })

  it('rejects an unauthenticated GET without profile or visibility queries', async () => {
    mocks.routeIdentity.mockResolvedValue(null)
    const response = await GET(request())
    expect(response.status).toBe(401)
    expect(await response.json()).toBe('请先登录')
    expectNoProfileQueries()
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('rejects an unauthenticated action without profile or visibility queries', async () => {
    mocks.actionIdentity.mockResolvedValue(null)
    expect(await kunGetActions(2)).toBe('用户登陆失效')
    expectNoProfileQueries()
  })

  it.each(['GET', 'action'])(
    'propagates session unavailability from %s without queries',
    async (entry) => {
      const error = new SessionUnavailableError()
      mocks.routeIdentity.mockRejectedValue(error)
      mocks.actionIdentity.mockRejectedValue(error)
      await expect(
        entry === 'GET' ? GET(request()) : kunGetActions(2)
      ).rejects.toBe(error)
      expectNoProfileQueries()
    }
  )

  it.each(['0', 'abc'])(
    'validates GET id=%s before authentication or queries',
    async (id) => {
      const response = await GET(request(id))
      expect(response.status).toBe(200)
      const body = await response.json()
      expect(typeof body).toBe('string')
      expect(JSON.parse(body)).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: ['id'] })])
      )
      expect(mocks.routeIdentity).not.toHaveBeenCalled()
      expectNoProfileQueries()
      expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    }
  )

  it.each(['0', 'abc'])(
    'validates action id=%s before authentication or queries',
    async (id) => {
      const result = await kunGetActions(Number(id))
      expect(typeof result).toBe('string')
      expect(JSON.parse(result as string)).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: ['id'] })])
      )
      expect(mocks.actionIdentity).not.toHaveBeenCalled()
      expectNoProfileQueries()
    }
  )

  it('preserves not-found results through the service, action and GET', async () => {
    mocks.findUnique.mockResolvedValue(null)
    expect(await getUserProfile({ id: 2 }, 1, visibility)).toBe('未找到用户')
    expect(await kunGetActions(2)).toBe('未找到用户')
    const response = await GET(request())
    expect(response.status).toBe(200)
    expect(await response.json()).toBe('未找到用户')
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  })
})

describe('layout / generateMetadata', () => {
  it('renders the login prompt before calling the real action or querying a profile', async () => {
    mocks.actionIdentity.mockResolvedValue(null)
    const action = vi.spyOn(profileActions, 'kunGetActions')
    const element = await Kun(pageProps())
    expect(findElement(element, KunNull)?.props).toMatchObject({
      message: '请登录后查看用户个人信息'
    })
    expect(action).not.toHaveBeenCalled()
    expect(mocks.renderState).not.toHaveBeenCalled()
    expectNoProfileQueries()
  })

  it('returns empty metadata when the real action rejects null identity before queries', async () => {
    mocks.actionIdentity.mockResolvedValue(null)
    const action = vi.spyOn(profileActions, 'kunGetActions')
    expect(await generateMetadata(pageProps())).toEqual({})
    expect(action).toHaveBeenCalledWith(2)
    expectNoProfileQueries()
  })

  it.each(['layout', 'metadata'])(
    'propagates session unavailability from %s without queries',
    async (entry) => {
      const error = new SessionUnavailableError()
      mocks.actionIdentity.mockRejectedValue(error)
      await expect(
        entry === 'layout' ? Kun(pageProps()) : generateMetadata(pageProps())
      ).rejects.toBe(error)
      expectNoProfileQueries()
    }
  )

  it('renders the profile branch for an authenticated viewer', async () => {
    const action = vi.spyOn(profileActions, 'kunGetActions')
    const element = await Kun(pageProps())
    const profile = findElement(element, UserProfile)
    expect(profile).toBeDefined()
    expect(profile?.props).toMatchObject({ user: { id: 2, requestUserUid: 1 } })
    expect(findElement(element, KunNull)).toBeUndefined()
    expect(action).toHaveBeenCalledWith(2)
    expect(mocks.renderState).toHaveBeenCalledOnce()
  })

  it('renders a parameter error for NaN before authentication or queries', async () => {
    const action = vi.spyOn(profileActions, 'kunGetActions')
    const element = await Kun(pageProps('abc'))
    expect(element.type).toBe(ErrorComponent)
    expect(element.props).toMatchObject({ error: '提取页面参数错误' })
    expect(action).not.toHaveBeenCalled()
    expect(mocks.actionIdentity).not.toHaveBeenCalled()
    expect(mocks.renderState).not.toHaveBeenCalled()
    expectNoProfileQueries()
  })
})
