import { kunMoyuMoe } from '~/config/moyu-moe'

/** Public game-page path that opens the resource tab and locates one card. */
export const resourceCardHref = (patchUniqueId: string, resourceId: number) =>
  `/${patchUniqueId}?resourceId=${resourceId}`

/** Full share URL copied to clipboard from a resource card. */
export const resourceCardShareUrl = (
  patchUniqueId: string,
  resourceId: number
) =>
  `${kunMoyuMoe.domain.main.replace(/\/+$/, '')}${resourceCardHref(patchUniqueId, resourceId)}`
