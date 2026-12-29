import React, { StrictMode, act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'
import { getStarfieldParticleCount } from '~/utils/starfield'

globalThis.React = React

interface Harness {
  dom: JSDOM
  html: HTMLElement
  canvas: () => HTMLCanvasElement
  context: Record<string, ReturnType<typeof vi.fn>>
  frames: Map<number, FrameRequestCallback>
  runFrame: () => void
  setHidden: (hidden: boolean) => Promise<void>
  setReducedMotion: (reduced: boolean) => Promise<void>
  mutate: (change: (html: HTMLElement) => void) => Promise<void>
  render: (strict?: boolean) => Promise<void>
  unmount: () => Promise<void>
}

let root: Root | undefined
let harness: Harness | undefined

afterEach(async () => {
  await act(async () => {
    root?.unmount()
  })
  root = undefined
  harness?.dom.window.close()
  harness = undefined
  vi.unstubAllGlobals()
  vi.resetModules()
})

const setup = ({
  htmlClass = 'dark',
  mode = 'background',
  reducedMotion = false,
  pixelRatio = 1
}: {
  htmlClass?: string
  mode?: string
  reducedMotion?: boolean
  pixelRatio?: number
} = {}): Harness => {
  const dom = new JSDOM(
    `<!doctype html><html class="${htmlClass}" data-kun-starfield="${mode}"><body><div id="root"></div></body></html>`,
    { url: 'https://www.otoame.top/' }
  )
  const window = dom.window
  const html = window.document.documentElement
  window.localStorage.setItem('kun-starfield', mode)

  let hidden = false
  Object.defineProperty(window.document, 'hidden', {
    configurable: true,
    get: () => hidden
  })
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    value: pixelRatio
  })

  const frames = new Map<number, FrameRequestCallback>()
  let nextFrameId = 1
  window.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
    const id = nextFrameId++
    frames.set(id, callback)
    return id
  })
  window.cancelAnimationFrame = vi.fn((id: number) => {
    frames.delete(id)
  })

  const motionListeners = new Set<() => void>()
  const motionQuery = {
    matches: reducedMotion,
    addEventListener: vi.fn((_: string, listener: () => void) => {
      motionListeners.add(listener)
    }),
    removeEventListener: vi.fn((_: string, listener: () => void) => {
      motionListeners.delete(listener)
    })
  }
  window.matchMedia = vi.fn(() => motionQuery) as never

  const context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    rect: vi.fn(),
    fill: vi.fn()
  }
  window.HTMLCanvasElement.prototype.getContext = vi.fn(() => context) as never

  vi.stubGlobal('window', window)
  vi.stubGlobal('document', window.document)
  vi.stubGlobal('localStorage', window.localStorage)
  vi.stubGlobal('CustomEvent', window.CustomEvent)
  vi.stubGlobal('StorageEvent', window.StorageEvent)
  vi.stubGlobal('MutationObserver', window.MutationObserver)
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

  const created: Harness = {
    dom,
    html,
    canvas: () =>
      window.document.querySelector<HTMLCanvasElement>('canvas.kun-starfield')!,
    context,
    frames,
    runFrame: () => {
      const pending = [...frames.entries()]
      frames.clear()
      for (const [, callback] of pending) {
        callback(window.performance.now())
      }
    },
    setHidden: async (nextHidden) => {
      await act(async () => {
        hidden = nextHidden
        window.document.dispatchEvent(new window.Event('visibilitychange'))
      })
    },
    setReducedMotion: async (reduced) => {
      await act(async () => {
        motionQuery.matches = reduced
        for (const listener of motionListeners) listener()
      })
    },
    mutate: async (change) => {
      await act(async () => {
        change(html)
        // MutationObserver callbacks run as microtasks.
        await Promise.resolve()
      })
    },
    render: async (strict = false) => {
      const { KunStarfield } = await import(
        '~/components/kun/theme/KunStarfield'
      )
      root = createRoot(window.document.getElementById('root')!)
      const element = React.createElement(KunStarfield)
      await act(async () => {
        root!.render(
          strict ? React.createElement(StrictMode, null, element) : element
        )
      })
    },
    unmount: async () => {
      await act(async () => {
        root?.unmount()
      })
      root = undefined
    }
  }

  harness = created
  return created
}

describe('KunStarfield canvas', () => {
  it('renders one static, hidden-from-AT canvas', async () => {
    const h = setup()
    await h.render()

    const canvas = h.canvas()
    expect(canvas).not.toBeNull()
    expect(canvas.getAttribute('aria-hidden')).toBe('true')
    expect(canvas.className).toContain('kun-starfield')
    expect(canvas.className).toContain('pointer-events-none')
  })

  it('animates in dark mode and stops in light mode', async () => {
    const h = setup()
    await h.render()

    expect(h.frames.size).toBe(1)
    h.runFrame()
    expect(h.context.clearRect).toHaveBeenCalled()
    expect(h.context.fill).toHaveBeenCalled()
    expect(h.frames.size).toBe(1)

    await h.mutate((html) => {
      html.classList.remove('dark')
      html.classList.add('light')
    })
    expect(h.frames.size).toBe(0)

    h.context.fill.mockClear()
    h.runFrame()
    expect(h.context.fill).not.toHaveBeenCalled()

    await h.mutate((html) => {
      html.classList.replace('light', 'dark')
    })
    expect(h.frames.size).toBe(1)
  })

  it('does not start in light mode', async () => {
    const h = setup({ htmlClass: 'light' })
    await h.render()

    expect(h.frames.size).toBe(0)
    expect(h.context.fill).not.toHaveBeenCalled()
  })

  it('stops when switched off and resumes for overlay', async () => {
    const h = setup()
    await h.render()
    expect(h.frames.size).toBe(1)

    await h.mutate((html) => {
      html.dataset.kunStarfield = 'off'
    })
    expect(h.frames.size).toBe(0)
    expect(h.context.clearRect).toHaveBeenCalled()

    await h.mutate((html) => {
      html.dataset.kunStarfield = 'overlay'
    })
    expect(h.frames.size).toBe(1)
  })

  it('does not start when the stored mode is off', async () => {
    const h = setup({ mode: 'off' })
    await h.render()

    expect(h.frames.size).toBe(0)
  })

  it('pauses while the document is hidden', async () => {
    const h = setup()
    await h.render()
    expect(h.frames.size).toBe(1)

    await h.setHidden(true)
    expect(h.frames.size).toBe(0)

    await h.setHidden(false)
    expect(h.frames.size).toBe(1)
  })

  it('draws one still frame under reduced motion and follows the setting', async () => {
    const h = setup({ reducedMotion: true })
    await h.render()

    const count = getStarfieldParticleCount(h.dom.window.innerWidth)
    expect(h.frames.size).toBe(0)
    expect(h.context.fill).toHaveBeenCalledTimes(count)

    h.context.fill.mockClear()
    await h.mutate((html) => {
      html.dataset.kunStarfield = 'overlay'
    })
    expect(h.frames.size).toBe(0)
    expect(h.context.fill).toHaveBeenCalledTimes(count)

    await h.setReducedMotion(false)
    expect(h.frames.size).toBe(1)

    await h.setReducedMotion(true)
    expect(h.frames.size).toBe(0)
  })

  it('resizes the buffer with the pixel ratio capped at 2 and redraws the still frame', async () => {
    const h = setup({ reducedMotion: true, pixelRatio: 3 })
    await h.render()

    const window = h.dom.window
    expect(h.canvas().width).toBe(window.innerWidth * 2)
    expect(h.canvas().height).toBe(window.innerHeight * 2)
    expect(h.context.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0)

    h.context.fill.mockClear()
    await act(async () => {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: 500
      })
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: 400
      })
      window.dispatchEvent(new window.Event('resize'))
    })

    expect(h.canvas().width).toBe(1000)
    expect(h.canvas().height).toBe(800)
    expect(h.context.fill).toHaveBeenCalledTimes(getStarfieldParticleCount(500))
  })

  it('removes the loop and every listener on unmount', async () => {
    const h = setup()
    await h.render()
    expect(h.frames.size).toBe(1)

    await h.unmount()
    expect(h.frames.size).toBe(0)

    await h.mutate((html) => {
      html.dataset.kunStarfield = 'overlay'
      html.classList.toggle('dark')
      html.classList.toggle('dark')
    })
    await h.setHidden(true)
    await h.setHidden(false)
    await act(async () => {
      h.dom.window.dispatchEvent(new h.dom.window.Event('resize'))
    })
    await h.setReducedMotion(true)
    await h.setReducedMotion(false)

    expect(h.frames.size).toBe(0)
  })

  it('keeps a single loop under StrictMode remounting', async () => {
    const h = setup()
    await h.render(true)

    expect(h.frames.size).toBe(1)
    h.runFrame()
    h.runFrame()
    expect(h.frames.size).toBe(1)

    await h.unmount()
    expect(h.frames.size).toBe(0)
  })
})
