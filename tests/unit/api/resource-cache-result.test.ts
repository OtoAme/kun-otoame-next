import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  delKv: vi.fn(async () => undefined),
  revalidatePath: vi.fn(),
  fetch: vi.fn()
}))
vi.mock('~/lib/redis', () => ({
  delKv: mocks.delKv,
  delKvs: vi.fn(async () => undefined),
  delKvPattern: vi.fn(async () => undefined),
  getKv: vi.fn(async () => null),
  getKvs: vi.fn(async () => []),
  setKv: vi.fn(),
  consumeUpload: vi.fn(),
  finalizeUpload: vi.fn(),
  releaseUploadConsumeLock: vi.fn()
}))
vi.mock('~/prisma/index', () => ({ prisma: {} }))
vi.mock('~/lib/s3', () => ({
  cleanupLocalUpload: vi.fn(),
  deleteFileFromS3: vi.fn(),
  uploadFileToS3: vi.fn()
}))
vi.mock('~/config/moyu-moe', () => ({
  kunMoyuMoe: { domain: { main: 'https://fixture.test' } }
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

import { deletePatchResourceCache } from '~/app/api/patch/resource/_helper'
import { resourcePostCommit } from '~/app/api/patch/resource/mutation'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.fetch.mockImplementation(
    async () => new Response(JSON.stringify({ success: true }), { status: 200 })
  )
  vi.stubGlobal('fetch', mocks.fetch)
  vi.stubEnv('KUN_CF_CACHE_ZONE_ID', 'synthetic-zone')
  vi.stubEnv('KUN_CF_CACHE_PURGE_API_TOKEN', 'synthetic-token')
  vi.stubEnv('KUN_CF_CACHE_SITE_ZONE_ID', '')
  vi.stubEnv('KUN_CF_CACHE_SITE_PURGE_API_TOKEN', '')
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const refresh = () =>
  resourcePostCommit('resource-cache', () =>
    deletePatchResourceCache('fixture1')
  )

it('confirms refresh only when Redis, page revalidation and edge purges all succeed', async () => {
  expect(await refresh()).toBe(true)
  expect(mocks.revalidatePath).toHaveBeenCalledTimes(3)
  expect(mocks.fetch).toHaveBeenCalledTimes(3)
})

it.each(['page', 'api'])(
  'reports an unconfirmed refresh when one %s edge purge is rejected',
  async (kind) => {
    mocks.fetch.mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body)
      const failed =
        kind === 'api'
          ? !!body.prefixes
          : body.files?.includes('https://fixture.test/fixture1')
      return new Response(JSON.stringify({ success: !failed }), { status: 200 })
    })
    expect(await refresh()).toBe(false)
    expect(mocks.fetch).toHaveBeenCalledTimes(3)
  }
)

it.each(['http', 'unreadable', 'network'])(
  'reports an unconfirmed refresh on edge %s failure without rejecting the saved operation',
  async (kind) => {
    mocks.fetch.mockImplementation(async () => {
      if (kind === 'network') throw new Error('timeout')
      return kind === 'http'
        ? new Response(JSON.stringify({ success: false }), { status: 503 })
        : new Response('unreadable', { status: 200 })
    })
    expect(await refresh()).toBe(false)
  }
)

it.each(['/fixture1', '/', '/otomegame'])(
  'reports revalidation failure for %s while still attempting edge purges',
  async (failedPath) => {
    mocks.revalidatePath.mockImplementation((path) => {
      if (path === failedPath) throw new Error('revalidation unavailable')
    })
    expect(await refresh()).toBe(false)
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(3)
    expect(mocks.fetch).toHaveBeenCalledTimes(3)
  }
)

it('reports Redis failure without rejecting the saved operation', async () => {
  mocks.delKv.mockRejectedValueOnce(new Error('Redis unavailable'))
  expect(await refresh()).toBe(false)
})

it('does not confirm edge invalidation when purge configuration is absent', async () => {
  vi.stubEnv('KUN_CF_CACHE_ZONE_ID', '')
  vi.stubEnv('KUN_CF_CACHE_PURGE_API_TOKEN', '')
  expect(await refresh()).toBe(false)
  expect(mocks.fetch).not.toHaveBeenCalled()
})
