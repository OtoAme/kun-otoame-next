'use client'

import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'

/**
 * HeroUI Tooltip that also opens on tap. A mouse still opens it on hover and a
 * click keeps it open; touch, pen and keyboard presses toggle it, and a tap
 * outside closes it. The tooltip's own trigger closes it on every press, so
 * the state before that press is captured and restored on click.
 */
export const useTapTooltip = () => {
  const [isOpen, setIsOpen] = useState(false)
  const pressedWith = useRef<string>('mouse')
  const wasOpen = useRef(false)

  return {
    tooltipProps: {
      isOpen,
      onOpenChange: setIsOpen,
      isDismissable: true
    },
    triggerProps: {
      onPointerDown: (event: PointerEvent) => {
        pressedWith.current = event.pointerType
        wasOpen.current = isOpen
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          pressedWith.current = 'keyboard'
          wasOpen.current = isOpen
        }
      },
      onClick: () =>
        setIsOpen(pressedWith.current === 'mouse' ? true : !wasOpen.current)
    }
  }
}
