import { createHmac } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
  patch_resource: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn()
  },
  patch: { update: vi.fn() },
  patch_resource_access: { updateMany: vi.fn() },
  patch_resource_link_check: { updateMany: vi.fn() },
  patch_resource_link_maintenance: { updateMany: vi.fn() },
  help_post: { updateMany: vi.fn(), count: vi.fn() },
  ops_case: { findMany: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
  ops_case_message: { create: vi.fn() },
  ops_case_subscriber: { findMany: vi.fn() },
  user: { findMany: vi.fn() },
  user_message: { findFirst: vi.fn(), updateMany: vi.fn() },
  admin_log: { create: vi.fn() }
}))
const effects = vi.hoisted(() => ({
  session: vi.fn(),
  verify: vi.fn(),
  content: vi.fn(),
  list: vi.fn(),
  path: vi.fn(),
  del: vi.fn(),
  message: vi.fn(),
  batch: vi.fn(),
  accounts: vi.fn(),
  sequences: vi.fn()
}))
vi.mock('~/prisma', () => ({ prisma: db }))
vi.mock('~/prisma/index', () => ({ prisma: db }))
vi.mock('~/lib/redis', () => ({ delKv: effects.del }))
vi.mock('~/lib/s3', () => ({}))
vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: effects.session
}))
vi.mock('~/app/api/utils/jwt', () => ({ verifyKunTokenResult: effects.verify }))
vi.mock('~/app/api/patch/cache', () => ({
  getPatchCacheKey: (id: string) => 'patch:' + id,
  invalidatePatchContentCache: effects.content,
  invalidatePatchListCaches: effects.list
}))
vi.mock('~/app/api/patch/revalidate', () => ({
  safeRevalidatePath: effects.path
}))
vi.mock('~/app/api/utils/message', () => ({
  createMessage: effects.message,
  createNotificationBatch: effects.batch,
  lockNotificationAccounts: effects.accounts,
  advanceNotificationSequences: effects.sequences
}))
vi.mock('~/app/api/case/rateLimit', () => ({}))
vi.mock('~/app/api/case/imageUpload', () => ({}))
vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }))

import { GET, POST } from '~/app/api/admin/resource/move/route'
import { closeCaseInternal } from '~/app/api/case/service'
import { ResourceMutationError } from '~/app/api/patch/resource/mutation'

const url = 'https://site.example/api/admin/resource/move'
const updated = new Date('2026-10-12T00:00:00.000Z')
const item = (resourceId = 8, expectedStatus = 0) => ({
  resourceId,
  expectedStatus,
  expectedFromPatchId: 12,
  expectedUpdatedAt: updated.toISOString(),
  expectedFromContentLimit: 'sfw'
})
const input = {
  items: [item()],
  targetPatchId: 5,
  expectedTargetContentLimit: 'sfw',
  reason: 'split_edition'
}
const batch = { ...input, items: [item(8), item(9), item(10)] }
const admin = { uid: 4, role: 3 }
const wrongCase = {
  id: 70,
  revision: 5,
  kind: 'resource_wrong_patch',
  target_id: 8,
  target_type: 'resource',
  owner_type: 'staff',
  status: 'open',
  public: false,
  reporter_id: 6,
  status_changed_at: updated,
  queue_entered_at: updated,
  first_owner_response_at: null
}
const closeWrongPatchCase = { caseId: 70, expectedRevision: 5 }
const resource = {
  id: 8,
  user_id: 6,
  name: '作品',
  section: 'galgame',
  status: 0,
  patch_id: 12,
  publisher_left_at: null as Date | null,
  updated
}
const from = {
  id: 12,
  unique_id: 'From0001',
  name: '源',
  status: 0,
  content_limit: 'sfw'
}
const target = {
  id: 5,
  unique_id: 'Target01',
  name: '目标',
  status: 0,
  content_limit: 'sfw'
}
let current: typeof resource
let source: typeof from
let destination: typeof target
let actor: { role: number; status: number }
let sql: string[]
let cases: (typeof wrongCase)[]
const post = async (body: unknown, origin = 'https://site.example') => {
  const response = await POST(
    new NextRequest(url, {
      method: 'POST',
      headers: {
        origin,
        'X-Requested-With': 'kun-fetch',
        cookie: 'kun-galgame-patch-moe-token=fixture'
      },
      body: JSON.stringify(body)
    })
  )
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  return response.json()
}
const get = () => GET(new NextRequest(url + '?resourceId=8'))
const statuses = (response: { results: { status: string }[] }) =>
  response.results.map((item) => item.status)
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('JWT_SECRET', 'unit-test-signing-key')
  vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV', 'https://site.example')
  vi.stubEnv('NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD', '')
  current = { ...resource }
  source = { ...from }
  destination = { ...target }
  actor = { role: 3, status: 1 }
  sql = []
  cases = []
  effects.session.mockResolvedValue(admin)
  effects.verify.mockResolvedValue({ status: 'authenticated', payload: admin })
  effects.content.mockResolvedValue(true)
  effects.list.mockResolvedValue(true)
  effects.path.mockReturnValue(true)
  effects.accounts.mockResolvedValue(new Set([4, 6]))
  effects.message.mockResolvedValue({ id: 80 })
  db.$transaction.mockImplementation((work) => work(db))
  db.$queryRaw.mockImplementation(
    ({ sql: raw, values }: { sql: string; values: number[] }) => {
      const query = raw.replace(/\s+/g, ' ').trim()
      sql.push(query)
      if (query.includes('FROM patch_resource WHERE'))
        return [{ ...current, id: values[0] }]
      if (query.includes('FROM patch_resource_link WHERE'))
        return [{ id: 27, resource_id: values[0], version: 3 }]
      if (query.includes('patch_resource_link_maintenance')) return []
      if (query.includes('FROM ops_case')) return cases
      if (query.includes('FROM patch WHERE')) return [destination, source]
      if (query.includes('FROM help_post')) return [{ id: 10 }]
      if (query.includes('FOR SHARE NOWAIT'))
        return [{ ...actor, id: 4, name: '管理员' }]
      if (query.includes('FOR KEY SHARE')) return values.map((id) => ({ id }))
      throw new Error(query)
    }
  )
  db.patch_resource.findUnique.mockResolvedValue({ ...current, patch: from })
  db.patch_resource.findMany.mockResolvedValue([])
  db.patch_resource.updateMany.mockResolvedValue({ count: 1 })
  db.patch.update.mockImplementation(({ where }) => ({
    unique_id: where.id === 5 ? target.unique_id : from.unique_id
  }))
  db.ops_case.findMany.mockResolvedValue([
    { id: 70, status: 'open', created: updated, revision: 5 }
  ])
  db.help_post.count.mockResolvedValue(2)
  db.ops_case.findUnique.mockResolvedValue(wrongCase)
  db.ops_case.updateMany.mockResolvedValue({ count: 1 })
  db.ops_case_subscriber.findMany.mockResolvedValue([{ user_id: 11 }])
  db.user.findMany.mockResolvedValue([{ id: 4 }, { id: 7 }])
  db.user_message.findFirst.mockResolvedValue({ content_version: 3 })
  db.user_message.updateMany.mockResolvedValue({ count: 1 })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('admin move boundary', () => {
  it.each([null, { role: 1 }, { role: 2 }])(
    'rejects %j before any reads',
    async (identity) => {
      effects.session.mockResolvedValue(identity)
      const response = await get()
      expect(response.headers.get('Cache-Control')).toBe('private, no-store')
      expect(await post({})).toBe(await response.json())
      expect(db.patch_resource.findUnique).not.toHaveBeenCalled()
      expect(db.$transaction).not.toHaveBeenCalled()
    }
  )
  it('returns the confirmation snapshot and only counts attached, live posts', async () => {
    expect(await (await get()).json()).toEqual({
      resource: {
        id: 8,
        name: '作品',
        section: 'galgame',
        status: 0,
        patchId: 12,
        patchName: '源',
        patchUniqueId: 'From0001',
        patchContentLimit: 'sfw',
        publisherLeftAt: null,
        updatedAt: updated.toISOString()
      },
      unresolvedWrongPatchCases: [
        { id: 70, revision: 5, status: 'open', created: updated.toISOString() }
      ],
      linkedHelpPostCount: 2
    })
    expect(db.help_post.count).toHaveBeenCalledWith({
      where: { resource_id: 8, patch_id: 12, deleted_at: null }
    })
    expect(db.ops_case.findMany.mock.calls[0][0].where).toMatchObject({
      target_type: 'resource',
      target_id: 8,
      kind: 'resource_wrong_patch',
      status: {
        in: expect.arrayContaining([
          'open',
          'waiting_owner',
          'waiting_reporter'
        ])
      }
    })
  })
  it('rejects cross-site requests and invalid batches', async () => {
    expect(typeof (await post(input, 'https://outside.example'))).toBe('string')
    for (const body of [
      { ...input, items: [] },
      { ...input, items: [item(), item()] },
      { ...input, items: Array.from({ length: 51 }, (_, i) => item(i + 1)) },
      { ...batch, closeWrongPatchCase },
      { ...input, targetPatchId: 10_000_000 },
      { ...input, reason: 'free text' }
    ])
      expect(typeof (await post(body))).toBe('string')
    expect(db.$transaction).not.toHaveBeenCalled()
  })
  it('stops before the next item when the original cookie is revoked', async () => {
    effects.verify.mockResolvedValueOnce({ status: 'anonymous' })
    expect(statuses(await post(batch))).toEqual([
      'moved',
      'not_started',
      'not_started'
    ])
    expect(effects.verify).toHaveBeenCalledExactlyOnceWith('fixture')
    expect(db.$transaction).toHaveBeenCalledTimes(1)
    expect(effects.list).toHaveBeenCalledOnce()
  })
  it.each([
    { role: 2, status: 0 },
    { role: 3, status: 2 }
  ])('stops on live operator change %j', async (changed) => {
    actor = changed
    expect(statuses(await post(batch))).toEqual([
      'failed',
      'not_started',
      'not_started'
    ])
    expect(db.patch_resource.updateMany).not.toHaveBeenCalled()
    expect(effects.list).not.toHaveBeenCalled()
  })
})

describe('resource move transaction', () => {
  it('locks in ownership order, preserves access versions, and updates the destination timestamp only', async () => {
    cases = [wrongCase]
    const result = await post(input)
    expect(statuses(result)).toEqual(['moved'])
    expect(sql.slice(0, 8)).toEqual([
      expect.stringMatching(/FROM patch_resource WHERE .* FOR NO KEY UPDATE$/),
      expect.stringMatching(
        /FROM patch_resource_link WHERE .* ORDER BY id ASC FOR NO KEY UPDATE OF patch_resource_link NOWAIT/
      ),
      expect.stringContaining('FROM patch_resource_link_maintenance '),
      expect.stringContaining('FROM patch_resource_link_maintenance_event'),
      expect.stringMatching(
        /FROM ops_case .*ORDER BY id ASC FOR NO KEY UPDATE/
      ),
      expect.stringMatching(
        /FROM patch WHERE .*ORDER BY id ASC FOR NO KEY UPDATE NOWAIT/
      ),
      expect.stringMatching(
        /FROM help_post .*ORDER BY id ASC FOR NO KEY UPDATE/
      ),
      expect.stringMatching(/FROM "user" .*FOR SHARE NOWAIT/)
    ])
    expect(db.$queryRaw.mock.calls[5][0].values).toEqual([5, 12])
    expect(db.patch_resource.updateMany.mock.calls[0][0].where).toEqual({
      id: 8,
      patch_id: 12,
      status: 0,
      updated
    })
    expect(db.patch_resource_access.updateMany.mock.calls[0][0]).toEqual({
      where: { resource_id: 8 },
      data: { patch_id: 5, updated: expect.any(Date) }
    })
    for (const table of [
      db.patch_resource_link_check,
      db.patch_resource_link_maintenance
    ])
      expect(table.updateMany).toHaveBeenCalledWith({
        where: { resource_id: 8, link_id: { in: [27] } },
        data: { patch_id: 5 }
      })
    expect(db.help_post.updateMany.mock.calls[0][0]).toEqual({
      where: { resource_id: 8, patch_id: 12 },
      data: { resource_id: null, updated: expect.any(Date) }
    })
    expect(db.ops_case.updateMany.mock.calls[0][0].data.patch_id).toBe(5)
    expect(db.patch.update.mock.calls.map(([arg]) => arg.where.id)).toEqual([
      5, 12
    ])
    expect(
      db.patch.update.mock.calls[0][0].data.resource_update_time
    ).toBeInstanceOf(Date)
    expect(db.patch.update.mock.calls[1][0].data).not.toHaveProperty(
      'resource_update_time'
    )
    expect(db.patch_resource.findMany.mock.calls[0][0].where).toMatchObject({
      status: 0,
      patch_id: 5
    })
    expect(db.admin_log.create.mock.calls[0][0].data).toMatchObject({
      type: 'resource_move',
      content: expect.stringContaining('拆分本体、FD 或合集')
    })
    expect(effects.message.mock.calls[0][0]).toMatchObject({
      recipient_id: 6,
      event_type: 'content-adjusted',
      link: '/Target01?resourceId=8'
    })
    expect(effects.content).toHaveBeenCalledTimes(2)
    expect(effects.list).toHaveBeenCalledOnce()
    expect(effects.path).toHaveBeenCalledTimes(2)
  })
  it.each([1, 2])(
    'keeps nonpublic status %i and clears only detail counts',
    async (status) => {
      current.status = status
      expect(
        statuses(await post({ ...input, items: [item(8, status)] }))
      ).toEqual(['moved'])
      expect(
        db.patch_resource.updateMany.mock.calls[0][0].data
      ).not.toHaveProperty('status')
      expect(db.patch.update).not.toHaveBeenCalled()
      expect(effects.content).not.toHaveBeenCalled()
      expect(effects.list).not.toHaveBeenCalled()
      expect(effects.del).toHaveBeenCalledTimes(2)
      expect(effects.message.mock.calls[0][0].link).toBe(
        '/workspace/resources/8'
      )
    }
  )
  it('skips an already moved resource with no effects', async () => {
    current.patch_id = 5
    expect(await post(input)).toBe('目标条目必须与当前条目不同')
    expect(statuses(await post(batch))).toEqual([
      'skipped',
      'skipped',
      'skipped'
    ])
    expect(db.patch_resource.updateMany).not.toHaveBeenCalled()
    expect(db.admin_log.create).not.toHaveBeenCalled()
    expect(effects.message).not.toHaveBeenCalled()
  })
  it.each([{ patch_id: 18 }, { status: 2 }, { updated: new Date(0) }])(
    'rejects a stale snapshot %j',
    async (change) => {
      Object.assign(current, change)
      expect(await post(input)).toContain('已变化')
      expect(db.patch_resource.updateMany).not.toHaveBeenCalled()
    }
  )
  it.each([
    ['sfw', 'nsfw'],
    ['nsfw', 'sfw']
  ])(
    'requires confirmation across %s to %s and rechecks both ratings',
    async (a, b) => {
      source.content_limit = a
      destination.content_limit = b
      const request = {
        ...input,
        items: [{ ...item(), expectedFromContentLimit: a }],
        expectedTargetContentLimit: b
      }
      expect(await post(request)).toBe('跨内容分级移动需要先勾选确认')
      source.content_limit = b
      expect(await post({ ...request, crossRatingConfirmed: true })).toContain(
        '分级已变化'
      )
      source.content_limit = a
      destination.content_limit = a
      expect(await post({ ...request, crossRatingConfirmed: true })).toContain(
        '分级已变化'
      )
      expect(db.patch_resource.updateMany).not.toHaveBeenCalled()
    }
  )
  it.each(['55P03', '40001', '40P01', 'P2034'])(
    'bounds rolled back conflicts %s',
    async (code) => {
      db.$transaction.mockRejectedValue({ code })
      expect(await post(input)).toContain('请稍后重试')
      expect(db.$transaction).toHaveBeenCalledTimes(3)
      expect(effects.list).not.toHaveBeenCalled()
    }
  )
  it('publishes only a committed notification after an adapter rollback', async () => {
    const committed: number[] = []
    let staged: number[] = []
    effects.message.mockImplementation(() => {
      staged.push(6)
      return { id: 80 }
    })
    db.$transaction.mockImplementation(async (work) => {
      staged = []
      const result = await work(db)
      if (db.$transaction.mock.calls.length === 1)
        throw { name: 'DriverAdapterError', cause: { originalCode: '55P03' } }
      committed.push(...staged)
      return result
    })
    expect(statuses(await post(input))).toEqual(['moved'])
    expect(committed).toEqual([6])
    expect(effects.list).toHaveBeenCalledOnce()
  })
})

describe('case closure and author notifications', () => {
  it('rejects a changed case revision and an unrelated case before any move', async () => {
    cases = [wrongCase]
    for (const close of [
      { caseId: 70, expectedRevision: 4 },
      { caseId: 71, expectedRevision: 5 }
    ])
      expect(await post({ ...input, closeWrongPatchCase: close })).toContain(
        '关联问题已变化'
      )
    expect(db.patch_resource.updateMany).not.toHaveBeenCalled()
    expect(db.admin_log.create).not.toHaveBeenCalled()
  })
  it('does not notify a former publisher solely for authorship on an ordinary private closure', async () => {
    const row = { ...wrongCase, reporter_id: 9 }
    cases = [row]
    db.ops_case.findUnique.mockResolvedValue(row)
    db.patch_resource.findUnique.mockResolvedValue({
      ...current,
      patch: source,
      publisher_left_at: updated
    })
    await closeCaseInternal(db as never, {
      caseId: 70,
      expectedStatuses: ['open'],
      resolution: 'not_established',
      actorType: 'staff',
      actorId: 4
    })
    const recipients = effects.batch.mock.calls[0][0].map(
      (message: { recipient_id: number }) => message.recipient_id
    )
    expect(recipients).toEqual(expect.arrayContaining([7, 9, 11]))
    expect(recipients).not.toContain(6)
  })
  it('closes the confirmed case and keeps just one reporter entry for an author', async () => {
    cases = [wrongCase]
    const result = await post({ ...input, closeWrongPatchCase })
    expect(result).toMatchObject({ results: [{ status: 'moved' }] })
    expect(
      db.admin_log.create.mock.calls.map(([arg]) => arg.data.type)
    ).toEqual(['case_resource_move', 'case_close'])
    expect(db.ops_case.updateMany.mock.calls[1][0]).toMatchObject({
      where: { id: 70, revision: 5 },
      data: {
        revision: { increment: 1 },
        resolution: 'moved',
        status: 'resolved',
        dedup_key: null
      }
    })
    expect(db.ops_case_message.create.mock.calls[0][0].data.event).toBe('moved')
    expect(effects.message).not.toHaveBeenCalled()
    const recipients = effects.batch.mock.calls[0][0]
    expect(recipients).toHaveLength(3)
    expect(recipients).toContainEqual(
      expect.objectContaining({ recipient_id: 6, event_type: 'case-update' })
    )
    expect(recipients).toContainEqual(
      expect.objectContaining({ recipient_id: 7, link: '/dashboard/case/70' })
    )
    expect(recipients).toContainEqual(
      expect.objectContaining({ recipient_id: 11, event_type: 'case-follow' })
    )
  })
  it('keeps an independent reporter notice after handover but suppresses authorship', async () => {
    current.publisher_left_at = updated
    expect(statuses(await post(input))).toEqual(['moved'])
    expect(effects.message).not.toHaveBeenCalled()
    cases = [wrongCase]
    await post({ ...input, closeWrongPatchCase })
    expect(effects.batch.mock.calls[0][0]).toContainEqual(
      expect.objectContaining({ recipient_id: 6, event_type: 'case-update' })
    )
  })
  it('replaces an author follower notice with a mandatory safe adjustment', async () => {
    const row = { ...wrongCase, reporter_id: 9 }
    cases = [row]
    db.ops_case.findUnique.mockResolvedValue(row)
    db.ops_case_subscriber.findMany.mockResolvedValue([{ user_id: 6 }])
    await post({ ...input, closeWrongPatchCase })
    const notices = effects.batch.mock.calls[0][0].filter(
      (notice: { recipient_id: number }) => notice.recipient_id === 6
    )
    expect(notices).toMatchObject([
      { event_type: 'content-adjusted', link: '/Target01?resourceId=8' }
    ])
  })
  it('merges only committed unread author notices and advances the review sequence', async () => {
    expect(statuses(await post(batch))).toEqual(['moved', 'moved', 'moved'])
    expect(effects.message).toHaveBeenCalledOnce()
    expect(db.user_message.updateMany.mock.calls[1][0]).toMatchObject({
      where: { id: 80, recipient_id: 6, status: 0, content_version: 3 },
      data: {
        link: '/workspace/resources',
        aggregate_count: { increment: 1 },
        content_version: { increment: 1 },
        content: expect.stringContaining('3 份资源')
      }
    })
    expect(effects.sequences).toHaveBeenCalledTimes(2)
    expect(effects.sequences).toHaveBeenCalledWith(db, [
      { type: 'system', recipient_id: 6, event_type: 'content-adjusted' }
    ])
  })
  it.each(['read', 'cas'])(
    'starts a new unread group after a %s race',
    async (race) => {
      effects.message
        .mockResolvedValueOnce({ id: 80 })
        .mockResolvedValueOnce({ id: 81 })
      if (race === 'read') db.user_message.findFirst.mockResolvedValueOnce(null)
      else db.user_message.updateMany.mockResolvedValueOnce({ count: 0 })
      expect(statuses(await post(batch))).toEqual(['moved', 'moved', 'moved'])
      expect(effects.message).toHaveBeenCalledTimes(2)
      expect(db.user_message.updateMany.mock.calls.at(-1)?.[0]).toMatchObject({
        where: { id: 81 },
        data: { content: expect.stringContaining('2 份资源') }
      })
    }
  )
  it('discards the notice id of a rolled-back item', async () => {
    db.$transaction.mockImplementationOnce(async (work) => {
      await work(db)
      throw new ResourceMutationError('rollback')
    })
    effects.message
      .mockResolvedValueOnce({ id: 50 })
      .mockResolvedValueOnce({ id: 51 })
    expect(statuses(await post(batch))).toEqual(['failed', 'moved', 'moved'])
    expect(db.user_message.findFirst).toHaveBeenCalledTimes(1)
    expect(db.user_message.findFirst.mock.calls[0][0].where.id).toBe(51)
  })
})

describe('segmented move cache invalidation', () => {
  it('flushes committed moves and stops remaining work after an infrastructure failure', async () => {
    db.$transaction
      .mockImplementationOnce((work) => work(db))
      .mockRejectedValueOnce(new Error('service unavailable'))
    const response = await post(batch)
    expect(statuses(response)).toEqual(['moved', 'failed', 'not_started'])
    expect(effects.list).toHaveBeenCalledOnce()
    expect(effects.message).toHaveBeenCalledOnce()
    expect(effects.content).toHaveBeenCalledTimes(2)
  })
  it('flushes each public rating change and batches every ten public moves', async () => {
    destination.content_limit = 'nsfw'
    await post({
      ...batch,
      expectedTargetContentLimit: 'nsfw',
      crossRatingConfirmed: true
    })
    expect(effects.list).toHaveBeenCalledTimes(3)
    effects.list.mockClear()
    destination.content_limit = 'sfw'
    await post({
      ...batch,
      items: Array.from({ length: 11 }, (_, i) => item(i + 1))
    })
    expect(effects.list).toHaveBeenCalledTimes(2)
  })
  it.each([
    '{',
    'null',
    JSON.stringify({
      adminUid: 4,
      expires: Date.now() + 60000,
      publicUniqueIds: 'invalid',
      nonPublicUniqueIds: [],
      authorIds: []
    })
  ])(
    'rejects malformed signed cache payloads with a client error',
    async (raw) => {
      const encoded = Buffer.from(raw).toString('base64url')
      const mac = createHmac('sha256', 'unit-test-signing-key')
        .update('resource-move-cache:')
        .update(encoded)
        .digest('base64url')
      const response = await POST(
        new NextRequest(url, {
          method: 'POST',
          headers: {
            origin: 'https://site.example',
            'X-Requested-With': 'kun-fetch'
          },
          body: JSON.stringify({
            action: 'refresh_cache',
            cacheReplayToken: `${encoded}.${mac}`
          })
        })
      )
      expect(response.status).toBe(400)
      expect(await response.json()).toBe('缓存刷新凭据无效或已过期')
      expect(effects.list).not.toHaveBeenCalled()
    }
  )
  it('continues after partial failure and allows only the admin to replay signed targets for 15 minutes', async () => {
    effects.content.mockRejectedValueOnce(new Error('cache unavailable'))
    const response = await post(input)
    expect(response.cacheRefreshed).toBe(false)
    expect(response.cacheReplayToken).toBeTypeOf('string')
    expect(effects.content).toHaveBeenCalledTimes(2)
    expect(effects.path).toHaveBeenCalledTimes(2)
    expect(effects.list).toHaveBeenCalledOnce()
    const replay = {
      action: 'refresh_cache',
      cacheReplayToken: response.cacheReplayToken
    }
    for (const invalid of [
      { ...replay, cacheReplayToken: 'x' + replay.cacheReplayToken },
      { ...replay, publicUniqueIds: ['Other123'] }
    ])
      expect(typeof (await post(invalid))).toBe('string')
    effects.session
      .mockResolvedValueOnce({ uid: 7, role: 3 })
      .mockResolvedValueOnce({ uid: 4, role: 2 })
    expect(typeof (await post(replay))).toBe('string')
    expect(typeof (await post(replay))).toBe('string')
    expect(typeof (await post(replay, 'https://outside.example'))).toBe(
      'string'
    )
    expect(effects.list).toHaveBeenCalledOnce()
    expect(await post(replay)).toEqual({
      cacheRefreshed: true,
      cacheReplayToken: null
    })
    vi.useFakeTimers()
    vi.setSystemTime(Date.now() + 16 * 60 * 1000)
    expect(typeof (await post(replay))).toBe('string')
    expect(effects.list).toHaveBeenCalledTimes(2)
    expect(db.$transaction).toHaveBeenCalledOnce()
    expect(effects.message).toHaveBeenCalledOnce()
  })
  it('replays only failed segments and keeps successful commits on false acknowledgments', async () => {
    effects.list.mockResolvedValueOnce(false)
    const result = await post(input)
    expect(result).toMatchObject({
      cacheRefreshed: false,
      results: [{ status: 'moved' }]
    })
    expect(result.cacheReplayToken).toBeTypeOf('string')
  })
  it('attempts public invalidation even when a nonpublic count key fails', async () => {
    effects.del.mockRejectedValueOnce(new Error('redis'))
    db.$transaction.mockImplementationOnce(async (work) => {
      current.status = 2
      const result = await work(db)
      current.status = 0
      return result
    })
    const result = await post({ ...input, items: [item(8, 2), item(9)] })
    expect(statuses(result)).toEqual(['moved', 'moved'])
    expect(result.cacheRefreshed).toBe(false)
    expect(effects.list).toHaveBeenCalledOnce()
    expect(effects.path).toHaveBeenCalledTimes(2)
  })
})
