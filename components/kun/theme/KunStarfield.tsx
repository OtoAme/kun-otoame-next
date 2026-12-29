'use client'

import { useEffect, useRef } from 'react'
import { resolveKunStarfieldMode } from '~/constants/starfield'
import { useKunStarfield } from '~/hooks/useKunStarfield'
import {
  clearStarfield,
  createStarfield,
  drawStaticStarfield,
  renderStarfieldFrame,
  resizeStarfield,
  type Starfield
} from '~/utils/starfield'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const MAX_PIXEL_RATIO = 2

/**
 * Dark-mode starfield canvas. Its markup never changes; `styles/themes.css`
 * shows it and picks its layer from `<html class="dark">` and
 * `<html data-kun-starfield>`. The drawing loop reads the same attributes and
 * runs only while the page is visible, the site is dark and the mode is not
 * `off`. With reduced motion it draws one still frame instead of animating.
 */
export const KunStarfield = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Subscribes this tab to storage and change events, which keep
  // <html data-kun-starfield> in step with other tabs and the menu.
  useKunStarfield()

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) {
      return
    }

    const root = document.documentElement
    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(REDUCED_MOTION_QUERY)
        : null

    let field: Starfield | null = null
    let frameId: number | null = null
    let disposed = false

    const isActive = () =>
      !document.hidden &&
      root.classList.contains('dark') &&
      resolveKunStarfieldMode(root.dataset.kunStarfield) !== 'off'

    const syncSize = () => {
      const width = canvas.clientWidth || window.innerWidth
      const height = canvas.clientHeight || window.innerHeight
      const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
      const bufferWidth = Math.round(width * pixelRatio)
      const bufferHeight = Math.round(height * pixelRatio)

      if (canvas.width !== bufferWidth) {
        canvas.width = bufferWidth
      }
      if (canvas.height !== bufferHeight) {
        canvas.height = bufferHeight
      }
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)

      const now = performance.now()
      if (!field) {
        field = createStarfield({ width, height, now })
      } else if (field.width !== width || field.height !== height) {
        resizeStarfield(field, width, height, now)
      }

      return field
    }

    const cancelFrame = () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId)
        frameId = null
      }
    }

    const tick = (now: number) => {
      frameId = null
      if (disposed || !field) {
        return
      }

      renderStarfieldFrame(field, context, now)
      frameId = window.requestAnimationFrame(tick)
    }

    const update = () => {
      if (disposed) {
        return
      }

      if (!isActive()) {
        cancelFrame()
        if (field) {
          clearStarfield(field, context)
        }
        return
      }

      const activeField = syncSize()

      if (motionQuery?.matches) {
        cancelFrame()
        drawStaticStarfield(activeField, context)
        return
      }

      if (frameId === null) {
        frameId = window.requestAnimationFrame(tick)
      }
    }

    const observer = new MutationObserver(update)
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['class', 'data-kun-starfield']
    })
    document.addEventListener('visibilitychange', update)
    window.addEventListener('resize', update)
    motionQuery?.addEventListener('change', update)

    update()

    return () => {
      disposed = true
      cancelFrame()
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('resize', update)
      motionQuery?.removeEventListener('change', update)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="kun-starfield pointer-events-none"
      aria-hidden
    />
  )
}
