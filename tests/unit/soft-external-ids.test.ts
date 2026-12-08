import { describe, expect, it } from 'vitest'
import {
  buildSoftExternalIdSignature,
  hasValidSoftExternalIdConfirmation,
  resetChangedSoftExternalIdConfirmation
} from '~/utils/softExternalIds'

describe('soft external ID confirmation', () => {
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
      resetChangedSoftExternalIdConfirmation(previous, {
        ...previous,
        vndbId: 'v43'
      })
    ).toMatchObject({ isDuplicate: false, duplicateConfirmedKey: '' })
    expect(
      resetChangedSoftExternalIdConfirmation(previous, {
        ...previous,
        vndbId: 'V42'
      }).isDuplicate
    ).toBe(true)
  })
})
