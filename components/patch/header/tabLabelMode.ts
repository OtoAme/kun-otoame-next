/**
 * How the game detail tab bar labels its tabs at the current width:
 * full names when they fit, two-character names when only those fit, and
 * two-character names in a horizontally scrolling bar otherwise.
 */
export type TabLabelMode = 'full' | 'short' | 'scroll'

/** Breathing room kept around each label so tabs never sit edge to edge. */
export const TAB_LABEL_INSET = 8

export interface TabBarMetrics {
  /** Inner width of the tab list, including its own inline padding. */
  available: number
  fullLabelWidths: readonly number[]
  shortLabelWidths: readonly number[]
  /** Gap between adjacent tabs. */
  gap: number
  /** Left plus right padding of the tab list. */
  inlinePadding: number
}

const requiredWidth = (
  labelWidths: readonly number[],
  gap: number,
  inlinePadding: number
) =>
  labelWidths.reduce((sum, width) => sum + width + TAB_LABEL_INSET, 0) +
  gap * Math.max(labelWidths.length - 1, 0) +
  inlinePadding

export const pickTabLabelMode = ({
  available,
  fullLabelWidths,
  shortLabelWidths,
  gap,
  inlinePadding
}: TabBarMetrics): TabLabelMode => {
  if (requiredWidth(fullLabelWidths, gap, inlinePadding) <= available) {
    return 'full'
  }
  if (requiredWidth(shortLabelWidths, gap, inlinePadding) <= available) {
    return 'short'
  }
  return 'scroll'
}
