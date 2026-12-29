import React, { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { createRoot, type Root } from 'react-dom/client'

globalThis.React = React

describe('useTapTooltip', () => {
  let root: Root | undefined
  let dom: JSDOM | undefined

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = undefined
    dom?.window.close()
    dom = undefined
    vi.unstubAllGlobals()
  })

  const mount = async () => {
    dom = new JSDOM('<!doctype html><div id="root"></div>')
    vi.stubGlobal('window', dom.window)
    vi.stubGlobal('document', dom.window.document)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const { useTapTooltip } = await import('~/hooks/useTapTooltip')

    // Like HeroUI's trigger: hover opens, and every press closes first.
    const Harness = () => {
      const { tooltipProps, triggerProps } = useTapTooltip()
      return (
        <div>
          <button
            type="button"
            onMouseEnter={() => tooltipProps.onOpenChange(true)}
            onPointerDown={(event) => {
              tooltipProps.onOpenChange(false)
              triggerProps.onPointerDown(event)
            }}
            onKeyDown={(event) => {
              tooltipProps.onOpenChange(false)
              triggerProps.onKeyDown(event)
            }}
            onClick={triggerProps.onClick}
          >
            trigger
          </button>
          <output>{tooltipProps.isOpen ? 'open' : 'closed'}</output>
        </div>
      )
    }

    const container = dom.window.document.getElementById('root')!
    root = createRoot(container)
    await act(async () => root!.render(<Harness />))
    const button = container.querySelector('button')!
    const state = () => container.querySelector('output')!.textContent
    const press = async (pointerType: string) => {
      await act(async () => {
        const down = new dom!.window.MouseEvent('pointerdown', {
          bubbles: true
        })
        Object.defineProperty(down, 'pointerType', { value: pointerType })
        button.dispatchEvent(down)
      })
      await act(async () => button.click())
    }
    return { button, state, press }
  }

  it('toggles on touch taps', async () => {
    const { state, press } = await mount()
    expect(state()).toBe('closed')
    await press('touch')
    expect(state()).toBe('open')
    await press('touch')
    expect(state()).toBe('closed')
  })

  it('keeps a hovered tooltip open when the mouse clicks it', async () => {
    const { button, state, press } = await mount()
    await act(async () => {
      button.dispatchEvent(
        new dom!.window.MouseEvent('mouseover', { bubbles: true })
      )
    })
    expect(state()).toBe('open')
    await press('mouse')
    expect(state()).toBe('open')
  })

  it('toggles with Enter from the keyboard', async () => {
    const { button, state } = await mount()
    const enter = async () => {
      await act(async () => {
        button.dispatchEvent(
          new dom!.window.KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true
          })
        )
      })
      await act(async () => button.click())
    }
    await enter()
    expect(state()).toBe('open')
    await enter()
    expect(state()).toBe('closed')
  })
})
