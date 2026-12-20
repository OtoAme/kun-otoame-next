import { NextRequest } from 'next/server'
import { inboxJson } from '../../inbox/response'
import { RESOURCE_REVIEW_CHANGED } from '~/constants/admin'
import { LINK_HEALTH_ERRORS } from '~/constants/linkHealth'
import { verifyHeaderCookie } from '~/middleware/_verifyHeaderCookie'
import { kunParsePutBody } from '~/app/api/utils/parseQuery'
import { declinePatchResourceSchema } from '~/validations/admin'
import { declinePatchResource } from '../service'

export const PUT = async (req: NextRequest) => {
  const payload = await verifyHeaderCookie(req)
  if (!payload) {
    return inboxJson('未登录')
  }
  if (payload.role < 3) {
    return inboxJson('权限不足')
  }

  const input = await kunParsePutBody(req, declinePatchResourceSchema)
  if (typeof input === 'string') {
    return inboxJson(input)
  }

  const response = await declinePatchResource(input, payload.uid)
  if (response === RESOURCE_REVIEW_CHANGED) return inboxJson(response, 409)
  if (response === LINK_HEALTH_ERRORS.resource_busy.message)
    return inboxJson(response, 503)
  return inboxJson(response)
}
