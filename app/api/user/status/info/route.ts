import { NextRequest, NextResponse } from 'next/server'
import { kunParseGetQuery } from '~/app/api/utils/parseQuery'
import { getPatchVisibilityWhere } from '~/app/api/utils/getPatchVisibilityWhere'
import { verifyHeaderCookie } from '~/middleware/_verifyHeaderCookie'
import { getProfileSchema, getUserProfile } from './service'

export async function GET(req: NextRequest) {
  const input = kunParseGetQuery(req, getProfileSchema)
  if (typeof input === 'string') {
    return NextResponse.json(input, {
      headers: { 'Cache-Control': 'private, no-store' }
    })
  }
  const payload = await verifyHeaderCookie(req)
  if (!payload?.uid) {
    return NextResponse.json('请先登录', {
      status: 401,
      headers: { 'Cache-Control': 'private, no-store' }
    })
  }

  const user = await getUserProfile(
    input,
    payload.uid,
    await getPatchVisibilityWhere(req)
  )
  return NextResponse.json(user, {
    headers: { 'Cache-Control': 'private, no-store' }
  })
}
