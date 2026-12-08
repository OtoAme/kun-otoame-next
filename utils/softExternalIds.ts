export const SOFT_EXTERNAL_ID_FIELDS = [
  'vndbId',
  'bangumiId',
  'steamId'
] as const
export type SoftExternalIdField = (typeof SOFT_EXTERNAL_ID_FIELDS)[number]
export type SoftExternalIds = Partial<
  Record<SoftExternalIdField, string | number | null>
>
export interface SoftExternalIdConfirmation extends SoftExternalIds {
  isDuplicate?: boolean
  duplicateConfirmedKey?: string
}
export interface ExternalIdDuplicate {
  uniqueId: string
  name: string
  matchedFields: string[]
}
export interface ExternalIdDuplicateResponse {
  uniqueId?: string
  matchedFields?: string[]
  duplicates?: ExternalIdDuplicate[]
  softDuplicateTotal?: number
  softDuplicatesTruncated?: boolean
}
export type FetchedExternalIds = Partial<
  Record<SoftExternalIdField | 'vndbRelationId', string>
>
export const SOFT_EXTERNAL_ID_LABELS = {
  vndbId: 'VNDB ID',
  bangumiId: 'Bangumi ID',
  steamId: 'Steam ID'
} as const
export interface ExternalFetchSource {
  field: SoftExternalIdField | 'vndbRelationId'
  actionLabel: string
}
export type ExternalFetchSourceKey =
  | 'vndb'
  | 'vndbRelation'
  | 'bangumi'
  | 'steam'
export interface BlockedExternalFetch extends ExternalFetchSource {
  sourceKey: ExternalFetchSourceKey
  blockedId: string
}
export type BeforeExternalFetch = (
  input: SoftExternalIds,
  source: ExternalFetchSource
) => Promise<boolean>

export const getMatchedSoftFields = (result: ExternalIdDuplicateResponse) => {
  const fields = new Set([
    ...(result.matchedFields ?? []),
    ...(result.duplicates ?? []).flatMap((item) => item.matchedFields)
  ])
  return SOFT_EXTERNAL_ID_FIELDS.filter((field) => fields.has(field))
}

export const parseNumericExternalId = (value?: string | number | null) => {
  const text = String(value ?? '').trim()
  if (!/^\d+$/.test(text)) return null
  const number = Number(text)
  return Number.isSafeInteger(number) && number > 0 ? number : null
}

export const normalizeSoftExternalIds = (input: SoftExternalIds) => ({
  vndbId: String(input.vndbId ?? '')
    .trim()
    .toLowerCase(),
  bangumiId: String(parseNumericExternalId(input.bangumiId) ?? ''),
  steamId: String(parseNumericExternalId(input.steamId) ?? '')
})

/** This binds an acknowledgement to the IDs, not to a frozen list of matches. */
export const buildSoftExternalIdSignature = (input: SoftExternalIds) => {
  const ids = normalizeSoftExternalIds(input)
  return JSON.stringify([ids.vndbId, ids.bangumiId, ids.steamId])
}

const parseConfirmation = (key?: string) => {
  try {
    const values: unknown = JSON.parse(key ?? '')
    if (
      !Array.isArray(values) ||
      values.length !== 3 ||
      !values.every((value) => typeof value === 'string')
    )
      return null
    return normalizeSoftExternalIds({
      vndbId: values[0],
      bangumiId: values[1],
      steamId: values[2]
    })
  } catch {
    return null
  }
}

export const getUnconfirmedMatchedSoftFields = (
  input: SoftExternalIdConfirmation,
  matchedSoftFields: readonly SoftExternalIdField[],
  options: { allowLegacyVndb?: boolean; initialConfirmedKey?: string } = {}
) => {
  const ids = normalizeSoftExternalIds(input)
  const confirmed = input.isDuplicate
    ? parseConfirmation(input.duplicateConfirmedKey)
    : null
  const initial = parseConfirmation(options.initialConfirmedKey)
  const legacyVndb =
    input.isDuplicate &&
    !input.duplicateConfirmedKey &&
    options.allowLegacyVndb &&
    ids.vndbId &&
    !ids.bangumiId &&
    !ids.steamId
  return [...new Set(matchedSoftFields)].filter(
    (field) =>
      !(
        ids[field] &&
        (confirmed?.[field] === ids[field] ||
          initial?.[field] === ids[field] ||
          (legacyVndb && field === 'vndbId'))
      )
  )
}

export const hasValidSoftExternalIdConfirmation = (
  input: SoftExternalIdConfirmation,
  allowLegacyVndb = false
) => {
  if (!input.isDuplicate) return false
  if (input.duplicateConfirmedKey) {
    return input.duplicateConfirmedKey === buildSoftExternalIdSignature(input)
  }
  const ids = normalizeSoftExternalIds(input)
  return (
    allowLegacyVndb && Boolean(ids.vndbId) && !ids.bangumiId && !ids.steamId
  )
}

export const pruneChangedSoftExternalIdConfirmation = <
  T extends SoftExternalIdConfirmation
>(
  previous: SoftExternalIdConfirmation,
  next: T
): T => {
  if (!next.isDuplicate)
    return next.duplicateConfirmedKey
      ? { ...next, duplicateConfirmedKey: '' }
      : next
  const oldIds = normalizeSoftExternalIds(previous)
  const snapshot =
    parseConfirmation(next.duplicateConfirmedKey) ??
    (!next.duplicateConfirmedKey &&
    previous.isDuplicate &&
    oldIds.vndbId &&
    !oldIds.bangumiId &&
    !oldIds.steamId
      ? { ...oldIds }
      : null)
  const ids = normalizeSoftExternalIds(next)
  const values = SOFT_EXTERNAL_ID_FIELDS.map((field) =>
    snapshot?.[field] === ids[field] ? ids[field] : ''
  )
  return {
    ...next,
    isDuplicate: values.some(Boolean),
    duplicateConfirmedKey: values.some(Boolean) ? JSON.stringify(values) : ''
  }
}

export const buildSoftDuplicateFetchMessage = (
  input: SoftExternalIds,
  unconfirmedFields: SoftExternalIdField[],
  source: ExternalFetchSource
) => {
  const labels = unconfirmedFields.map(
    (field) => SOFT_EXTERNAL_ID_LABELS[field]
  )
  const retry = `本次获取未执行；请在上方核对并勾选确认后，重新点击「${source.actionLabel}」`
  if (source.field === 'vndbRelationId' && unconfirmedFields.includes('vndbId'))
    return `该 Release 关联的 VNDB ID（${normalizeSoftExternalIds(input).vndbId}）与已收录条目重复，${retry}`
  if (unconfirmedFields.includes(source.field as SoftExternalIdField)) {
    const field = source.field as SoftExternalIdField
    const others = unconfirmedFields.filter((item) => item !== field)
    const suffix = others.length
      ? `（及 ${others.map((item) => SOFT_EXTERNAL_ID_LABELS[item]).join('、')}）`
      : ''
    return `检测到 ${SOFT_EXTERNAL_ID_LABELS[field]}${suffix} 与已收录条目重复，${retry}`
  }
  return `检测到 ${labels.join('、')} 与已收录条目重复且尚未确认，本次获取未执行；请先在上方核对并勾选确认后，重新点击「${source.actionLabel}」`
}
