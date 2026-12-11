'use server'

import { getPatchVisibilityWhere } from '~/utils/actions/getPatchVisibilityWhere'
import { verifyHeaderCookie } from '~/utils/actions/verifyHeaderCookie'
import { safeParseSchema } from '~/utils/actions/safeParseSchema'
import {
  getProfileSchema,
  getUserProfile
} from '~/app/api/user/status/info/service'

export const kunGetActions = async (id: number) => {
  const input = safeParseSchema(getProfileSchema, { id })
  if (typeof input === 'string') {
    return input
  }
  const payload = await verifyHeaderCookie()
  if (!payload?.uid) {
    return '用户登陆失效'
  }

  const user = await getUserProfile(
    input,
    payload.uid,
    await getPatchVisibilityWhere()
  )
  return user
}
