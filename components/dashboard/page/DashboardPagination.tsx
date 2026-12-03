'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode
} from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { Button } from '~/components/dashboard/ui/button'
import { Input } from '~/components/dashboard/ui/input'
import { cn } from '~/lib/dashboard/utils'

function parsePageInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isSafeInteger(value) && value >= 1 ? value : null
}

export function DashboardPagination({
  page,
  totalPages,
  total,
  unit,
  disabled,
  onPageChange,
  children,
  className
}: {
  page: number
  totalPages: number
  total?: number
  unit?: string
  disabled?: boolean
  onPageChange: (page: number) => void
  /** Extra controls such as a page-size select. */
  children?: ReactNode
  className?: string
}) {
  const pages = Math.max(1, totalPages)
  const pagesId = useId()
  const [draft, setDraft] = useState(String(page))
  const draftRef = useRef(String(page))
  const skipBlurCommitRef = useRef(false)

  const updateDraft = (next: string) => {
    draftRef.current = next
    setDraft(next)
  }

  useEffect(() => {
    skipBlurCommitRef.current = false
    updateDraft(String(page))
  }, [page])

  const goTo = (next: number) => {
    if (disabled) return
    const clamped = Math.min(pages, Math.max(1, next))
    updateDraft(String(clamped))
    if (clamped !== page) onPageChange(clamped)
  }

  const commitDraft = () => {
    if (disabled) {
      updateDraft(String(page))
      return
    }
    const parsed = parsePageInput(draftRef.current)
    if (parsed === null || parsed === page) {
      updateDraft(String(page))
      return
    }
    goTo(parsed)
  }

  const handleBlur = () => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false
      return
    }
    commitDraft()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter') {
      event.preventDefault()
      commitDraft()
      skipBlurCommitRef.current = true
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      skipBlurCommitRef.current = true
      updateDraft(String(page))
      event.currentTarget.blur()
    }
  }

  return (
    <div
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t bg-card px-3 py-2.5 text-sm text-muted-foreground',
        className
      )}
    >
      {typeof total === 'number' ? (
        <span className="tabular-nums">
          共 {total}
          {unit ? ` ${unit}` : ''}
        </span>
      ) : null}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {children}
        <div
          data-page-nav
          className="flex shrink-0 flex-nowrap items-center gap-1"
        >
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="上一页"
            disabled={disabled || page <= 1}
            onClick={() => goTo(page - 1)}
          >
            <ChevronLeft />
          </Button>
          <Input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-label="页码"
            aria-describedby={pagesId}
            disabled={disabled}
            value={draft}
            onFocus={() => {
              skipBlurCommitRef.current = false
            }}
            onChange={(event) => {
              skipBlurCommitRef.current = false
              updateDraft(event.target.value)
            }}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            className="h-8 w-12 px-1 text-center text-sm tabular-nums md:text-sm"
          />
          <span id={pagesId} className="px-0.5 tabular-nums">
            / {pages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="下一页"
            disabled={disabled || page >= pages}
            onClick={() => goTo(page + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  )
}
