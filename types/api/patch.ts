import { Tag } from './tag'
import { Company } from './company'
import type { MoemoepointBalance } from './moemoepoint'
import type { PatchCaseSummary } from './case'
import type { z } from 'zod'
import type {
  LinkCheckSummary,
  LinkHealthSummary,
  LinkVersionBase
} from './linkHealth'
import type { ResourceDiskKind } from '~/utils/resourceDiskKind'
import type {
  patchResourceStableEditFormSchema,
  patchResourceStableUpdateSchema
} from '~/validations/patch'

export interface Patch {
  id: number
  uniqueId: string
  vndbId: string | null
  vndbRelationId: string | null
  bangumiId: number | null
  steamId: number | null
  dlsiteCode: string | null
  name: string
  banner: string
  introduction: string
  status: number
  view: number
  download: number
  alias: string[]
  type: string[]
  language: string[]
  platform: string[]
  tags: string[]
  isFavorite: boolean
  isDuplicate: boolean
  contentLimit: string
  ratingSummary: PatchRatingSummary
  user: {
    id: number
    name: string
    avatar: string
  }
  created: string
  updated: string
  _count: {
    favorite_folder: number
    resource: number
    comment: number
  }
}

export interface PatchRatingSummary {
  average: number
  count: number
  histogram: { score: number; count: number }[]
  recommend: {
    strong_no: number
    no: number
    neutral: number
    yes: number
    strong_yes: number
  }
}

export interface PatchImage {
  id: number
  url: string
  thumbnailUrl?: string | null
  isNSFW: boolean
}

export interface PatchIntroduction {
  vndbId: string | null
  vndbRelationId?: string | null
  bangumiId?: number | null
  steamId?: number | null
  dlsiteCode?: string | null
  introduction: string
  officialUrl: string
  released: string
  alias: string[]
  tag: Tag[]
  company: Company[]
  images: PatchImage[]
  resourceUpdateTime: Date | string
  created: Date | string
  updated: Date | string
}

export interface PatchUpdate {
  name: string
  alias: string[]
  introduction: string
}

export interface PatchResourceLink {
  id: number
  storage: string
  size: string
  hash: string
  sortOrder: number
  download: number
  obtained?: boolean
  obtainedExpiresAt?: string
  /** Latest unexpired current-version reveal for this viewer. */
  revealedExpiresAt?: string
  revealed?: boolean
  /** Touchgal link-change time. Null for every other storage. */
  backedUpAt?: string | null
  /** 公开列表下发的存储种类，不含地址。 */
  diskKind?: ResourceDiskKind
  code?: string
  password?: string
  content?: string
}

export interface PatchResourceAccessLink {
  id: number
  storage: string
  size: string
  content: string
  code: string
  password: string
  hash: string
  revealedExpiresAt?: string
}

export type ResourceAccessQuotaWindow = 'daily' | 'weekly'

export interface ResourceAccessQuota {
  scope: 'visitor'
  resourceKind: 'galgame'
  remaining: Record<ResourceAccessQuotaWindow, number>
  resetsAt: Record<ResourceAccessQuotaWindow, string>
}

export type PatchResourceAccessKind =
  | 'resource_granted'
  | 'link_revealed'
  | 'reused'

export interface PatchResourceAccessResponse {
  link: PatchResourceAccessLink
  access: {
    kind: PatchResourceAccessKind
    actorType: 'visitor' | 'user'
    cost: 0
    obtainedExpiresAt: string
  }
  quota?: ResourceAccessQuota
}

export interface PatchResourceAccessRestoreResponse {
  links: PatchResourceAccessLink[]
  obtainedExpiresAt: string | null
}

/** Required 04/05/10 projection, adopted with the stable-slot reader/writer. */
export interface PatchResourceHealthLink
  extends Omit<
      PatchResourceLink,
      'content' | 'code' | 'password' | 'backedUpAt'
    >,
    LinkHealthSummary {
  backedUpAt: string | null
}

export interface PatchResourceHealthAccessLink extends PatchResourceAccessLink {
  /** Version of the very same snapshot that supplies content/code/password. */
  version: number
}

export interface PatchResourceHealthAccessResponse
  extends Omit<PatchResourceAccessResponse, 'link'> {
  link: PatchResourceHealthAccessLink
}

export interface PatchResourceHealthAccessRestoreResponse
  extends Omit<PatchResourceAccessRestoreResponse, 'links'> {
  links: PatchResourceHealthAccessLink[]
}

export type PatchResourceStableEditForm = z.output<
  typeof patchResourceStableEditFormSchema
>
export type PatchResourceStableUpdateRequest = z.output<
  typeof patchResourceStableUpdateSchema
>

/** Private editor hydration; capture baseLinks once, never at submit time. */
export interface PatchResourceHealthEditData {
  baseLinks: LinkVersionBase[]
  links: (PatchResourceHealthLink & PatchResourceHealthAccessLink)[]
}

export interface PatchResource {
  id: number
  name: string
  section: string
  uniqueId: string
  type: string[]
  language: string[]
  platform: string[]
  note: string
  links: PatchResourceLink[]
  likeCount: number
  download: number
  isLike: boolean
  status: number
  userId: number
  patchId: number
  /** Public operations badges; never include case text or resource links. */
  caseSummaries?: PatchCaseSummary[]
  patchName?: string
  updated?: string
  created: string
  user: KunUser & {
    patchCount: number
    role: number
  }
  /** ISO time the publisher handed maintenance to the site. Null while they still maintain it. */
  publisherLeftAt?: string | null
  /** True when the card has a touchgal backup link. */
  hasStaffBackup?: boolean
  /** Latest touchgal link-change time, or null when the card has no staff backup. */
  backedUpAt?: string | null
}

export interface PatchResourceCreateResponse extends PatchResource {
  moemoepointBalance: MoemoepointBalance
}

export interface PatchResourceHealth
  extends Omit<
    PatchResource,
    'links' | 'publisherLeftAt' | 'hasStaffBackup' | 'backedUpAt'
  > {
  links: PatchResourceHealthLink[]
  publisherLeftAt: string | null
  hasStaffBackup: boolean
  backedUpAt: string | null
}

/** Saving is committed before these checks; failed checks never undo it. */
export interface PatchResourceStableUpdateResponse extends PatchResourceHealth {
  /** Whether post-commit page/list cache invalidation succeeded. */
  cacheRefreshed?: boolean
  linkChecks: (
    | {
        linkId: number
        linkVersion: number
        outcome: 'observed' | 'failed'
        check: LinkCheckSummary
      }
    | {
        linkId: number
        linkVersion: number
        outcome: 'superseded'
        check: null
      }
  )[]
}

export interface PatchComment {
  id: number
  uniqueId: string
  content: string
  isLike: boolean
  likeCount: number
  parentId: number | null
  userId: number
  patchId: number
  created: string
  updated: string
  reply: PatchComment[]
  user: KunUser
  quotedContent?: string | null
  quotedUsername?: string | null
  replyToUser?: KunUser | null
}

export interface PatchCommentResponse {
  comments: PatchComment[]
  total: number
  currentPage: number
}
