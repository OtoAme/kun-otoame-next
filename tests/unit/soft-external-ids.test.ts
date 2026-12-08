import { describe, expect, it } from 'vitest'
import {
  buildSoftExternalIdSignature,
  buildSoftDuplicateFetchMessage,
  getUnconfirmedMatchedSoftFields,
  getMatchedSoftFields,
  hasValidSoftExternalIdConfirmation,
  pruneChangedSoftExternalIdConfirmation
} from '~/utils/softExternalIds'

describe('soft external ID confirmation', () => {
  it('retains unchanged confirmed slots and checks only fields actually matched', () => {
    const previous = {
      vndbId: 'v19658',
      isDuplicate: true,
      duplicateConfirmedKey: '["v19658","",""]'
    }
    const next = pruneChangedSoftExternalIdConfirmation(previous, {
      ...previous,
      bangumiId: '172612'
    })
    expect(next).toMatchObject({
      isDuplicate: true,
      duplicateConfirmedKey: previous.duplicateConfirmedKey
    })
    expect(getUnconfirmedMatchedSoftFields(next, ['vndbId'])).toEqual([])
    expect(
      getUnconfirmedMatchedSoftFields(next, ['vndbId', 'bangumiId'])
    ).toEqual(['bangumiId'])
    const confirmed = {
      ...next,
      duplicateConfirmedKey: buildSoftExternalIdSignature(next)
    }
    const changed = pruneChangedSoftExternalIdConfirmation(confirmed, {
      ...confirmed,
      vndbId: 'v20000'
    })
    expect(changed.duplicateConfirmedKey).toBe('["","172612",""]')
    expect(
      getUnconfirmedMatchedSoftFields(changed, ['vndbId', 'bangumiId'])
    ).toEqual(['vndbId'])
    expect(
      pruneChangedSoftExternalIdConfirmation(changed, {
        ...changed,
        bangumiId: ''
      })
    ).toMatchObject({ isDuplicate: false, duplicateConfirmedKey: '' })
    expect(
      pruneChangedSoftExternalIdConfirmation(confirmed, {
        ...confirmed,
        isDuplicate: false
      })
    ).toMatchObject({ isDuplicate: false, duplicateConfirmedKey: '' })
  })

  it('handles initial and legacy confirmations per field without trusting malformed snapshots', () => {
    expect(
      getUnconfirmedMatchedSoftFields(
        { vndbId: 'v1', bangumiId: '2' },
        ['vndbId', 'bangumiId'],
        { initialConfirmedKey: '["v1","",""]' }
      )
    ).toEqual(['bangumiId'])
    const legacy = { vndbId: 'v1', isDuplicate: true }
    const next = pruneChangedSoftExternalIdConfirmation(legacy, {
      ...legacy,
      bangumiId: '2'
    })
    expect(
      getUnconfirmedMatchedSoftFields(next, ['vndbId', 'bangumiId'])
    ).toEqual(['bangumiId'])
    for (const key of ['bad json', '{}', '["v1"]', '["v1",2,""]']) {
      expect(
        getUnconfirmedMatchedSoftFields(
          { ...legacy, duplicateConfirmedKey: key },
          ['vndbId'],
          { allowLegacyVndb: true }
        )
      ).toEqual(['vndbId'])
    }
    expect(
      getMatchedSoftFields({
        matchedFields: ['title', 'bangumiId'],
        duplicates: [
          {
            uniqueId: 'A',
            name: 'A',
            matchedFields: ['vndbId', 'vndbRelationId']
          }
        ]
      })
    ).toEqual(['vndbId', 'bangumiId'])
  })

  it('names the clicked duplicate first and explains a blocker from another field', () => {
    const source = {
      field: 'bangumiId' as const,
      actionLabel: '获取 Bangumi 数据'
    }
    expect(
      buildSoftDuplicateFetchMessage({}, ['vndbId', 'bangumiId'], source)
    ).toContain('Bangumi ID（及 VNDB ID）')
    expect(buildSoftDuplicateFetchMessage({}, ['vndbId'], source)).toContain(
      'VNDB ID 与已收录条目重复且尚未确认'
    )
  })
  it('binds confirmation to all normalized IDs', () => {
    const ids = { vndbId: ' V42 ', bangumiId: '0012', steamId: '34' }
    const key = buildSoftExternalIdSignature(ids)
    expect(key).toBe(
      buildSoftExternalIdSignature({
        vndbId: 'v42',
        bangumiId: '12',
        steamId: '34'
      })
    )
    expect(
      hasValidSoftExternalIdConfirmation({
        ...ids,
        isDuplicate: true,
        duplicateConfirmedKey: key
      })
    ).toBe(true)
    expect(
      hasValidSoftExternalIdConfirmation({
        ...ids,
        steamId: '35',
        isDuplicate: true,
        duplicateConfirmedKey: key
      })
    ).toBe(false)
  })

  it('only accepts legacy acknowledgement for a VNDB-only form', () => {
    expect(
      hasValidSoftExternalIdConfirmation(
        { vndbId: 'v42', isDuplicate: true },
        true
      )
    ).toBe(true)
    expect(
      hasValidSoftExternalIdConfirmation(
        { vndbId: 'v42', bangumiId: '12', isDuplicate: true },
        true
      )
    ).toBe(false)
    expect(
      hasValidSoftExternalIdConfirmation(
        { vndbId: 'v42', isDuplicate: false },
        true
      )
    ).toBe(false)
  })

  it('invalidates a saved legacy or current acknowledgement after changing IDs', () => {
    const previous = { vndbId: 'v42', isDuplicate: true }
    expect(
      pruneChangedSoftExternalIdConfirmation(previous, {
        ...previous,
        vndbId: 'v43'
      })
    ).toMatchObject({ isDuplicate: false, duplicateConfirmedKey: '' })
    expect(
      pruneChangedSoftExternalIdConfirmation(previous, {
        ...previous,
        vndbId: 'V42'
      }).isDuplicate
    ).toBe(true)
  })
})
