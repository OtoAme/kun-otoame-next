import { NextRequest, NextResponse } from 'next/server'
import { PERSONALIZED_API_CACHE_CONTROL } from '~/app/api/utils/cacheHeaders'
import { kunParseGetQuery } from '~/app/api/utils/parseQuery'
import { verifyHeaderCookie } from '~/middleware/_verifyHeaderCookie'
import { adminPatchLookupSchema } from '~/validations/admin'
import { lookupAdminPatches } from './service'

const privateJson = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': PERSONALIZED_API_CACHE_CONTROL }
  })

export async function GET(req: NextRequest) {
  try {
    const payload = await verifyHeaderCookie(req)
    if (!payload) return privateJson('用户未登录')
    if (!Number.isInteger(payload.role) || payload.role < 3) {
      return privateJson('本页面仅管理员可访问')
    }

    const input = kunParseGetQuery(req, adminPatchLookupSchema)
    if (typeof input === 'string') return privateJson(input)

    return privateJson(await lookupAdminPatches(input))
  } catch {
    return privateJson('查询游戏条目失败，请稍后重试', 500)
  }
}
