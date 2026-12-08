export interface PatchFormDataShape {
  name: string
  vndbId: string
  vndbRelationId: string
  bangumiId: string
  steamId: string
  dlsiteCode: string
  dlsiteCircleName: string
  dlsiteCircleLink: string
  vndbTags: string[]
  vndbDevelopers: string[]
  bangumiTags: string[]
  bangumiDevelopers: string[]
  steamTags: string[]
  steamDevelopers: string[]
  steamAliases: string[]
  alias: string[]
  tag: string[]
  released: string
  introduction?: string
  officialUrl?: string
  contentLimit?: string
  isDuplicate?: boolean
  duplicateConfirmedKey?: string
  fetchedExternalIds?: import('~/utils/softExternalIds').FetchedExternalIds
}

export type PatchFormDataSetter<T extends PatchFormDataShape> = (
  data: T | ((current: T) => T)
) => void
