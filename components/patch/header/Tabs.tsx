'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { Tab, Tabs } from '@heroui/tabs'
import { scrollShadow } from '@heroui/react'
import { useDataScrollOverflow } from '@heroui/use-data-scroll-overflow'
import { IntroductionTab } from '~/components/patch/introduction/IntroductionTab'
import { ResourceTab } from '~/components/patch/resource/ResourceTab'
import { CommentTab } from '~/components/patch/comment/CommentTab'
import { RatingTab } from '~/components/patch/rating/RatingTab'
import { pickTabLabelMode, type TabLabelMode } from './tabLabelMode'
import type { PatchIntroduction } from '~/types/api/patch'
import type { Dispatch, SetStateAction } from 'react'

interface PatchHeaderProps {
  id: number
  vndbId: string
  uid?: number
  intro: PatchIntroduction
  selected: string
  setSelected: Dispatch<SetStateAction<string>>
}

/** Every tab needs a two-character short label for narrow screens. */
const TAB_LABELS = {
  introduction: { full: '游戏信息', short: '信息' },
  resources: { full: '资源链接', short: '资源' },
  comments: { full: '讨论版', short: '讨论' },
  rating: { full: '游戏评价', short: '评价' }
} as const

type TabKey = keyof typeof TAB_LABELS

const TAB_KEYS = Object.keys(TAB_LABELS) as TabKey[]

// Fades whichever edge still has tabs beyond it while the bar scrolls. The
// tab scroll margin matches the fade so a selected tab lands clear of it.
const SCROLLING_TAB_LIST_CLASS = `${scrollShadow({
  orientation: 'horizontal',
  hideScrollBar: true
})} [--scroll-shadow-size:32px]`
const SCROLLING_TAB_CLASS = 'scroll-mx-8'

const useTabLabelMode = (
  listRef: React.RefObject<HTMLDivElement | null>,
  measureRef: React.RefObject<HTMLSpanElement | null>
) => {
  // The server renders full names; the first client measurement corrects it.
  const [mode, setMode] = useState<TabLabelMode>('full')
  const [available, setAvailable] = useState(0)

  useLayoutEffect(() => {
    const list = listRef.current
    const measure = measureRef.current
    if (!list || !measure) return

    const update = () => {
      const style = getComputedStyle(list)
      const widths = (variant: 'full' | 'short') =>
        Array.from(
          measure.querySelectorAll<HTMLElement>(`[data-label="${variant}"]`),
          (label) => label.getBoundingClientRect().width
        )
      setAvailable(list.clientWidth)
      setMode(
        pickTabLabelMode({
          available: list.clientWidth,
          fullLabelWidths: widths('full'),
          shortLabelWidths: widths('short'),
          gap: parseFloat(style.columnGap) || 0,
          inlinePadding:
            (parseFloat(style.paddingLeft) || 0) +
            (parseFloat(style.paddingRight) || 0)
        })
      )
    }

    update()
    // The measuring copy resizes with font size changes, the list with width.
    const observer = new ResizeObserver(update)
    observer.observe(list)
    observer.observe(measure)
    return () => observer.disconnect()
  }, [listRef, measureRef])

  return { mode, available }
}

export const PatchHeaderTabs = ({
  id,
  vndbId,
  uid,
  intro,
  selected,
  setSelected
}: PatchHeaderProps) => {
  const listRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLSpanElement>(null)
  const { mode, available } = useTabLabelMode(listRef, measureRef)

  useDataScrollOverflow({
    domRef: listRef as React.RefObject<HTMLElement>,
    overflowCheck: 'horizontal',
    isEnabled: mode === 'scroll',
    updateDeps: [available]
  })

  // Short labels keep the full name as the accessible name.
  const tabTitle = (key: TabKey) => ({
    title: mode === 'full' ? TAB_LABELS[key].full : TAB_LABELS[key].short,
    'aria-label': mode === 'full' ? undefined : TAB_LABELS[key].full
  })

  return (
    <>
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible fixed left-0 top-0 whitespace-nowrap text-small"
      >
        {TAB_KEYS.map((key) => (
          <span key={key}>
            <span data-label="full" className="inline-block">
              {TAB_LABELS[key].full}
            </span>
            <span data-label="short" className="inline-block">
              {TAB_LABELS[key].short}
            </span>
          </span>
        ))}
      </span>

      <Tabs
        ref={listRef}
        className="w-full my-6 overflow-hidden shadow-medium rounded-large"
        classNames={
          mode === 'scroll'
            ? { tabList: SCROLLING_TAB_LIST_CLASS, tab: SCROLLING_TAB_CLASS }
            : undefined
        }
        fullWidth={true}
        defaultSelectedKey="introduction"
        onSelectionChange={(value) => {
          setSelected(value.toString())
        }}
        selectedKey={selected}
      >
        <Tab key="introduction" {...tabTitle('introduction')} className="p-0">
          <IntroductionTab intro={intro} patchId={Number(id)} uid={uid} />
        </Tab>

        <Tab key="resources" {...tabTitle('resources')} className="p-0">
          <ResourceTab id={id} vndbId={vndbId} />
        </Tab>

        <Tab key="comments" {...tabTitle('comments')} className="p-0">
          <CommentTab id={id} />
        </Tab>

        <Tab key="rating" {...tabTitle('rating')} className="p-0">
          <RatingTab id={id} />
        </Tab>
      </Tabs>
    </>
  )
}
