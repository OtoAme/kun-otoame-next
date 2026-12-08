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

export const resetChangedSoftExternalIdConfirmation = <
  T extends SoftExternalIdConfirmation
>(
  previous: SoftExternalIds,
  next: T
): T =>
  buildSoftExternalIdSignature(previous) === buildSoftExternalIdSignature(next)
    ? next
    : { ...next, isDuplicate: false, duplicateConfirmedKey: '' }

export const SOFT_DUPLICATE_CONFIRMATION_MESSAGE =
  '检测到已收录条目使用了相同外部 ID，请先在下方核对并勾选确认后再获取数据'
