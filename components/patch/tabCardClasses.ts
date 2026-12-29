// The game detail tabs (and the submission preview that mirrors them) wrap
// their content in one card. On phones that card would be the outermost of
// several nested frames, so below sm it becomes plain content: no background,
// shadow or side padding, and nothing clipped at its edges.
export const PATCH_TAB_CARD_CLASS =
  'p-1 sm:p-8 max-sm:overflow-visible max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none'

export const PATCH_TAB_SECTION_CLASS = 'p-4 max-sm:px-0'
