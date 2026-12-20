import { z } from 'zod'
import { createHmac, timingSafeEqual } from 'node:crypto'
import {
  getPatchCacheKey,
  invalidatePatchContentCache,
  invalidatePatchListCaches
} from '~/app/api/patch/cache'
import { safeRevalidatePath } from '~/app/api/patch/revalidate'
import { delKv } from '~/lib/redis'
import type { CommittedMove } from './moveService'
import type { AdminResourceMoveCacheResult } from '~/types/api/admin'

type Targets = {
  publicUniqueIds: string[]
  nonPublicUniqueIds: string[]
  authorIds: number[]
}

const targetsFor = (moves: CommittedMove[]): Targets => {
  const published = moves.filter((move) => move.isPublic)
  return {
    publicUniqueIds: [...new Set(published.flatMap((move) => move.uniqueIds))],
    nonPublicUniqueIds: [
      ...new Set(
        moves.filter((move) => !move.isPublic).flatMap((move) => move.uniqueIds)
      )
    ],
    authorIds: [...new Set(published.map((move) => move.authorId))]
  }
}

const refresh = async ({
  publicUniqueIds,
  nonPublicUniqueIds,
  authorIds
}: Targets) => {
  const details = await Promise.allSettled([
    ...nonPublicUniqueIds.map(async (id) => {
      await delKv(getPatchCacheKey(id))
      return true
    }),
    ...publicUniqueIds.map(async (id) => invalidatePatchContentCache(id))
  ])
  const lists = publicUniqueIds.length
    ? await Promise.allSettled([
        (async () => invalidatePatchListCaches())(),
        ...authorIds
          .flatMap((id) => [`/user/${id}`, `/user/${id}/resource`])
          .map(async (path) => safeRevalidatePath(path, 'page'))
      ])
    : []
  return [...details, ...lists].every(
    (result) => result.status === 'fulfilled' && result.value === true
  )
}

const signature = (encoded: string, secret: string) =>
  createHmac('sha256', secret)
    .update('resource-move-cache:')
    .update(encoded)
    .digest('base64url')

export const refreshMovedResources = async (moves: CommittedMove[]) =>
  refresh(targetsFor(moves))

export const moveCacheResult = (
  failed: CommittedMove[],
  adminUid: number
): AdminResourceMoveCacheResult => {
  if (!failed.length) return { cacheRefreshed: true, cacheReplayToken: null }
  const secret = process.env.JWT_SECRET
  if (!secret) return { cacheRefreshed: false, cacheReplayToken: null }
  const payload = {
    ...targetsFor(failed),
    adminUid,
    expires: Date.now() + 15 * 60 * 1000
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return {
    cacheRefreshed: false,
    cacheReplayToken: `${encoded}.${signature(encoded, secret)}`
  }
}

const replayPayloadSchema = z.object({
  adminUid: z.number().int().positive(),
  expires: z.number().int().positive(),
  publicUniqueIds: z.array(z.string().min(1)),
  nonPublicUniqueIds: z.array(z.string().min(1)),
  authorIds: z.array(z.number().int().positive())
})

export const replayMoveCache = async (
  token: string,
  adminUid: number
): Promise<AdminResourceMoveCacheResult | string> => {
  const invalid = '缓存刷新凭据无效或已过期'
  const secret = process.env.JWT_SECRET
  const parts = token.split('.')
  if (!secret || parts.length !== 2) return invalid
  const [encoded, provided] = parts
  const expected = Buffer.from(signature(encoded, secret))
  const received = Buffer.from(provided)
  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  )
    return invalid
  let payload: z.infer<typeof replayPayloadSchema>
  try {
    payload = replayPayloadSchema.parse(
      JSON.parse(Buffer.from(encoded, 'base64url').toString())
    )
  } catch {
    return invalid
  }
  if (payload.adminUid !== adminUid || payload.expires <= Date.now())
    return invalid
  const cacheRefreshed = await refresh(payload)
  return { cacheRefreshed, cacheReplayToken: cacheRefreshed ? null : token }
}
