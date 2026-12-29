import { describe, expect, it } from 'vitest'
import {
  pickTabLabelMode,
  TAB_LABEL_INSET
} from '~/components/patch/header/tabLabelMode'

// Label widths measured at 14px on the detail page: 游戏信息 / 资源链接 /
// 讨论版 / 游戏评价 and 信息 / 资源 / 讨论 / 评价.
const fullLabelWidths = [56, 56, 42, 56]
const shortLabelWidths = [28, 28, 28, 28]
const gap = 8
const inlinePadding = 8

const fullNeeded =
  56 + 56 + 42 + 56 + 4 * TAB_LABEL_INSET + 3 * gap + inlinePadding
const shortNeeded = 4 * 28 + 4 * TAB_LABEL_INSET + 3 * gap + inlinePadding

const pick = (available: number, overrides = {}) =>
  pickTabLabelMode({
    available,
    fullLabelWidths,
    shortLabelWidths,
    gap,
    inlinePadding,
    ...overrides
  })

describe('pickTabLabelMode', () => {
  it('keeps full names while they fit, including the exact boundary', () => {
    expect(pick(336)).toBe('full')
    expect(pick(fullNeeded)).toBe('full')
  })

  it('switches to two-character names once full names stop fitting', () => {
    expect(pick(fullNeeded - 1)).toBe('short')
    expect(pick(shortNeeded)).toBe('short')
  })

  it('scrolls when even the two-character names do not fit', () => {
    expect(pick(shortNeeded - 1)).toBe('scroll')
  })

  it('reacts to larger text, where the same width no longer fits', () => {
    const enlarged = {
      fullLabelWidths: fullLabelWidths.map((width) => width * 1.5),
      shortLabelWidths: shortLabelWidths.map((width) => width * 1.5)
    }
    expect(pick(296)).toBe('full')
    expect(pick(296, enlarged)).toBe('short')
  })

  it('accounts for every added tab', () => {
    expect(
      pick(296, {
        fullLabelWidths: [...fullLabelWidths, 56],
        shortLabelWidths: [...shortLabelWidths, 28]
      })
    ).toBe('short')
  })
})
