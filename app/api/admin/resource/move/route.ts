import { NextRequest, NextResponse } from 'next/server'
import { PERSONALIZED_API_CACHE_CONTROL } from '~/app/api/utils/cacheHeaders'
import { verifyKunTokenResult } from '~/app/api/utils/jwt'
import { verifyHeaderCookie } from '~/middleware/_verifyHeaderCookie'
import { verifyKunCsrf } from '~/middleware/_csrf'
import {
  adminResourceMovePreflightSchema,
  adminResourceMoveReplaySchema,
  adminResourceMoveSchema
} from '~/validations/admin'
import { replayMoveCache } from '~/lib/resource/moveCache'
import { moveAdminResources, preflightResourceMove } from './service'

const privateJson = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': PERSONALIZED_API_CACHE_CONTROL }
  })

const handleMoveRequest = async (req: NextRequest) => {
  try {
    const payload = await verifyHeaderCookie(req)
    if (!payload) return privateJson('用户未登录', 401)
    if (!(payload.role >= 3)) return privateJson('本页面仅管理员可访问', 403)
    if (req.method === 'GET') {
      const parsed = adminResourceMovePreflightSchema.safeParse(
        Object.fromEntries(req.nextUrl.searchParams)
      )
      if (!parsed.success) return privateJson('资源编号不正确', 400)
      return privateJson(await preflightResourceMove(parsed.data.resourceId))
    }
    const csrfError = verifyKunCsrf(req)
    if (csrfError) return privateJson(csrfError, 403)
    const body = await req.json().catch(() => null)
    if (body?.action === 'refresh_cache') {
      const parsed = adminResourceMoveReplaySchema.safeParse(body)
      if (!parsed.success) return privateJson('缓存刷新请求无效', 400)
      const result = await replayMoveCache(
        parsed.data.cacheReplayToken,
        payload.uid
      )
      return privateJson(result, typeof result === 'string' ? 400 : 200)
    }
    const parsed = adminResourceMoveSchema.safeParse(body)
    if (!parsed.success)
      return privateJson('请核对目标条目、资源版本与移动原因', 400)
    const token = req.cookies.get('kun-galgame-patch-moe-token')?.value ?? ''
    const result = await moveAdminResources(
      parsed.data,
      payload.uid,
      async () => {
        const identity = await verifyKunTokenResult(token)
        return (
          identity.status === 'authenticated' &&
          identity.payload.uid === payload.uid &&
          identity.payload.role >= 3
        )
      }
    )
    const [first] = result.results
    if (result.results.length === 1 && first.status === 'failed')
      return privateJson(first.message, 409)
    return privateJson(result)
  } catch {
    return privateJson('请求未完成，请刷新核对资源状态', 500)
  }
}
export const GET = handleMoveRequest
export const POST = handleMoveRequest
